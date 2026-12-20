namespace SC {
  export const contracts={behaviour:1,operator:1,scorer:1,renderer:1,personality:1} as const
  export function wav(buffer:AudioBuffer){
    const bytes=new ArrayBuffer(44+buffer.length*4), view=new DataView(bytes)
    const str=(i:number,s:string)=>[...s].forEach((c,j)=>view.setUint8(i+j,c.charCodeAt(0)))
    const u16=(i:number,x:number)=>view.setUint16(i,x,true)
    const u32=(i:number,x:number)=>view.setUint32(i,x,true)
    str(0,"RIFF");u32(4,bytes.byteLength-8);str(8,"WAVEfmt ");u32(16,16)
    u16(20,1);u16(22,2);u32(24,buffer.sampleRate);u32(28,buffer.sampleRate*4)
    u16(32,4);u16(34,16);str(36,"data");u32(40,buffer.length*4)
    for(let c=0;c<2;c++){
      const samples=buffer.getChannelData(c)
      for(let i=0;i<samples.length;i++)view.setInt16(44+i*4+c*2,Math.round(clamp(samples[i],-1,1)*32767),true)
    }
    return new Blob([bytes],{type:"audio/wav"})
  }
  export async function bounce(tape:Bar[],level:number){
    const duration=tape.reduce((t,b)=>t+240/b.bpm,0)+4
    if(duration>304)throw Error("WAV export supports up to five minutes per take.")
    const ctx=new OfflineAudioContext(2,Math.ceil(duration*44100),44100)
    const synth=new Synth(ctx)
    synth.master.gain.value=level
    let t=0,count=0
    for(const bar of tape){
      synth.mix(bar.mix,t)
      for(const e of plan(bar)){
        if(++count>24000)throw Error("Too many notes for offline rendering. Try a shorter take.")
        synth.play(e,t+e.beat*60/bar.bpm,e.length*60/bar.bpm)
      }
      t+=240/bar.bpm
    }
    return wav(await ctx.startRendering())
  }
  export const methods=["Sample","Index","Grammar","Evolution"] as const
  export interface Search {
    score:Score;seed:number;settings:Settings;model:Model;explore:number;revision:number
    preferences?:Preferences;method:typeof methods[number];depth:number;past:Score[]
  }
  export function continuations(q:Search){
    const rng=random(q.seed)
    const paths:Move[][]=[[],[]]
    for(let step=0;step<clamp(q.depth,1,8);step++){
      for(const [i,path] of paths.entries()){
        const score=path.at(-1)?.score??q.score
        const history=q.past.concat(path.map(m=>m.score)).slice(-16)
        const {pool}=propose(score,q.seed+step*31,history,q.model,q.explore,q.settings,q.revision,q.preferences)
        const available=pool.filter(m=>step||!i||JSON.stringify(m.score)!==JSON.stringify(paths[0][0]?.score))
        if(!available.length)continue
        let move=sample(available,rng)
        if(q.method==="Grammar"){
          const family=[[0,1,2,3],[2,3,0,1]][i][step%4]
          const eligible=available.filter(m=>m.family===family)
          if(eligible.length)move=sample(eligible,rng)
        }else if(q.method==="Index"){
          // Sample a non-empty 12-bit combination directly.
          for(let j=0;j<32;j++){
            const pcs=pitchesOf(1+Math.floor(rng()*4095))
            const next=structuredClone(score)
            changeField(next,pcs)
            const f=features(score,next,history)
            const cost=(pcs.length+score.pcs.length-2*f.common)/12
            if(valid(next)&&!transition(score.pcs,pcs,q.settings).reason&&f.common>=q.settings.common&&cost>0&&cost*100<=q.settings.limit&&
              !(q.settings.novelty&&history.slice(-q.settings.novelty).some(s=>mask(s.pcs)===mask(pcs)))){
              move={...move,title:"Index "+fullName(pcs),detail:pcs.join(" "),family:0,score:next,cost,features:f}
              break
            }
          }
        }else if(q.method==="Evolution"){
          // Tournament selection followed by a bounded mutation search.
          for(let j=0;j<4;j++){
            const rival=sample(available,rng)
            if(rival.cost<move.cost)move=rival
          }
          const mutations=propose(move.score,q.seed+step+i,history,q.model,q.explore,q.settings,q.revision,q.preferences).pool
          for(const mutant of mutations.slice(0,8)){
            const f=features(score,mutant.score,history)
            if(!transition(score.pcs,mutant.score.pcs,q.settings).reason&&f.common>=q.settings.common&&mutant.cost<move.cost&&JSON.stringify(mutant.score)!==JSON.stringify(score))
              move={...mutant,revision:q.revision,title:"Mutation · "+mutant.title}
          }
        }
        path.push(move)
      }
    }
    return paths
  }
  export async function wavetable(ctx:AudioContext,destination:AudioNode,pitch:number){
    if(!ctx.audioWorklet)throw Error("AudioWorklet requires a supported secure context.")
    const code=`class Table extends AudioWorkletProcessor {
      constructor(options){
        super()
        this.t=0
        this.hz=options.processorOptions.hz
        this.wave=Float32Array.from({length:2048},(_,i)=>Math.sin(i*Math.PI/1024+0.7*Math.sin(i*Math.PI/512)))
      }
      process(_,outputs){
        const out=outputs[0][0]
        for(let i=0;i<out.length;i++){
          const t=this.t++/sampleRate
          out[i]=t<2?this.wave[Math.floor(t*this.hz*2048)%2048]*.12*Math.sin(Math.PI*t/2):0
        }
        return this.t<2*sampleRate
      }
    }
    registerProcessor('sc-table',Table)`
    if(!loaded.has(ctx)){
      const url="data:text/javascript;charset=utf-8,"+encodeURIComponent(code)
      await ctx.audioWorklet.addModule(url);loaded.add(ctx)
    }
    const node=new AudioWorkletNode(ctx,"sc-table",{processorOptions:{hz:440*2**((pitch-69)/12)}})
    node.connect(destination)
    setTimeout(()=>node.disconnect(),2200)
  }
  const loaded=new WeakSet<AudioContext>()
}

