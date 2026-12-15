namespace SC {
  export const commands=["choice0","choice1","choice2","choice3","hold","shuffle","play","stop","record","auto","back"]
  export const factoryMap=()=>commands.map((_,i)=>i<6?60+i:-1)
  export type MidiNote={beat:number,end:number,ch:number,key:number,velocity:number}
  // A retrigger owns the pitch from its onset. Never let an older release cut it off.
  export function midiNotes(b:Bar,events=plan(b)){
    const notes:MidiNote[]=[],latest=new Map<number,MidiNote>()
    for(const e of events){
      if(!b.mix[e.group]||!e.gain||e.channel===0)continue
      const ch=(e.channel??(e.group*4+1))-1,key=e.pitch
      const prev=latest.get(ch*128+key)
      const velocity=clamp(Math.round(e.gain*127),1,127)
      if(prev?.beat===e.beat){prev.velocity=Math.max(prev.velocity,velocity);continue}
      if(prev)prev.end=Math.min(prev.end,e.beat)
      const note={beat:e.beat,end:Math.min(4,e.beat+e.length),ch,key,velocity}
      latest.set(ch*128+key,note);notes.push(note)
    }
    return notes
  }
  export function midiFile(tape:Bar[]){
    const bytes:number[]=[]
    function word(n:number){bytes.push(n>>8&255,n&255)}
    function long(n:number){word(n>>>16);word(n)}
    function tag(s:string){for(const c of s)bytes.push(c.charCodeAt(0))}
    function delta(n:number){
      const parts=[n&127]
      while(n>>=7)parts.unshift(128|(n&127))
      bytes.push(...parts)
    }
    tag("MThd");long(6);word(0);word(1);word(480)
    tag("MTrk");long(0)
    let cursor=0
    const write=(tick:number,msg:number[])=>{delta(tick-cursor);cursor=tick;bytes.push(...msg)}
    let bpm=0
    tape.forEach((b,i)=>{
      const start=i*1920
      if(b.bpm!==bpm){
        bpm=b.bpm
        const us=Math.round(60000000/bpm)
        write(start,[255,81,3,us>>16,us>>8&255,us&255])
      }
      const row:{tick:number;msg:number[]}[]=[]
      for(const n of midiNotes(b)){
        const tick=Math.floor(n.beat*480)
        row.push({tick,msg:[144+n.ch,n.key,n.velocity]},
          {tick:Math.max(tick+1,Math.floor(n.end*480)),msg:[128+n.ch,n.key,0]})
      }
      row.sort((a,b)=>a.tick-b.tick||a.msg[0]-b.msg[0])
      for(const {tick,msg} of row)write(start+tick,msg)
    })
    write(tape.length*1920,[255,47,0])
    const data=new Uint8Array(bytes)
    new DataView(data.buffer).setUint32(18,data.length-22)
    return data
  }

  export class MidiRouter {
    access?:MIDIAccess
    output?:MIDIOutput
    source="*"
    map=factoryMap()
    learning=-1
    clock=false
    private running=false
    private used=new Set<number>()
    private releases=new Map<Event,{end:number;velocity:number}>()
    private inputPorts:MIDIInput[]=[]
    constructor(private status:(text:string)=>void,private command:(id:string)=>void,private update:()=>void){}
    async connect(){
      if(!navigator.requestMIDIAccess)return this.status("Web MIDI unavailable. Use a supported browser on localhost or HTTPS.")
      this.status("Waiting for MIDI permission…")
      try{
        this.access??=await navigator.requestMIDIAccess()
        this.access.onstatechange=()=>this.refresh()
        this.refresh()
      }catch(e){
        this.status((e as Error).name==="NotAllowedError"?"MIDI permission denied. Allow MIDI in site settings and retry.":"MIDI access failed. Check device availability and browser permissions.")
      }
    }
    refresh(){
      if(!this.access)return
      if(this.output&&(!this.access.outputs.has(this.output.id)||this.output.state==="disconnected"))this.select()
      this.inputPorts.forEach(p=>{if(!this.access!.inputs.has(p.id))p.onmidimessage=null})
      this.inputPorts=[]
      this.access.inputs.forEach(p=>{
        if(p.state==="connected"&&(this.source==="*"||p.id===this.source)){
          this.inputPorts.push(p)
          p.onmidimessage=e=>{if(e.data)this.receive(e.data)}
        }else p.onmidimessage=null
      })
      this.update()
      this.status((this.inputPorts.length?this.inputPorts.length+" input(s)":"No active input")+" · "+(this.output?.name||"Output off"))
    }
    select(port?:MIDIOutput){
      this.panic()
      this.output=port
    }
    receive(data:Uint8Array){
      const [status,n,v]=data
      if((status&240)!==144||!v)return
      this.status("Note "+n+" · channel "+(1+(status&15)))
      if(this.learning>=0){
        this.map=this.map.map((key,i)=>i===this.learning?n:key===n?-1:key)
        this.learning=-1;this.update()
      }else{
        const id=commands[this.map.indexOf(n)]
        if(id)this.command(id)
      }
    }
    // Chrome exposes send() without clear(). Keep future packets cancellable locally.
    private queue:{msg:number[];time:number}[]=[]
    private timer=0
    private flush=()=>{
      this.timer=0
      const now=performance.now()
      while(this.queue.length&&this.queue[0].time<=now){
        const {msg,time}=this.queue.shift()!
        // Skip stale attacks and clock ticks after a stall, but always release notes.
        if(now-time<100||((msg[0]&240)!==144&&msg[0]!==248))this.send(msg)
      }
      if(this.queue.length)this.timer=window.setTimeout(this.flush,Math.max(1,this.queue[0].time-now))
    }
    private send(msg:number[],time?:number){
      if(time!==undefined){
        const index=this.queue.findIndex(p=>p.time>time)
        this.queue.splice(index<0?this.queue.length:index,0,{msg,time})
        if(index===0||!this.timer){
          clearTimeout(this.timer)
          this.timer=window.setTimeout(this.flush,Math.max(0,time-performance.now()))
        }
        return
      }
      try{this.output?.send(msg)}
      catch{this.output=undefined;this.status("MIDI output lost");this.update()}
    }
    begin(b:Bar,events:Event[],start:number,ctx:Clock){
      this.releases.clear()
      if(!this.output)return
      const notes=midiNotes(b,events)
      const lookup=new Map(notes.map(n=>[[n.beat,n.ch,n.key].join(),n]))
      for(const e of events){
        const key=[e.beat,(e.channel??(e.group*4+1))-1,e.pitch].join()
        const n=lookup.get(key)
        if(n){this.releases.set(e,{end:start+n.end*60/b.bpm,velocity:n.velocity});lookup.delete(key)}
      }
      if(this.clock){
        const t=performance.now()+(start-ctx.currentTime)*1000
        if(!this.running)this.send([250],t)
        this.running=true
        for(let i=0;i<96;i++)this.send([248],t+i*2500/b.bpm)
      }
    }
    play(e:Event,t:number,ctx:Clock){
      const n=this.releases.get(e)
      if(!this.output||!n)return
      const ch=(e.channel??(e.group*4+1))-1,offset=performance.now()-ctx.currentTime*1000
      this.used.add(ch)
      this.send([144+ch,e.pitch,n.velocity],offset+t*1000)
      this.send([128+ch,e.pitch,0],offset+n.end*1000)
    }
    panic(){
      this.releases.clear()
      clearTimeout(this.timer);this.timer=0;this.queue=[]
      if(this.running)this.send([252])
      this.running=false
      for(const ch of this.used)for(const cc of [64,123,120])this.send([176+ch,cc,0])
      this.used.clear()
    }
  }
}
