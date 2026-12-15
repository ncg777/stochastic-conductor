namespace SC {
  export interface Clock {readonly currentTime:number}
  export interface Renderer {
    ctx:Clock
    play(e:Event,t:number,seconds:number):void
    mix(levels:number[],time?:number):void
    reset():void
    readonly voices:number
  }
  export class MockRenderer implements Renderer {
    ctx={currentTime:0}
    events:Event[]=[]
    ends:number[]=[]
    get voices(){return this.ends.filter(t=>t>this.ctx.currentTime).length}
    play(e:Event,t:number,seconds:number){this.events.push(e);this.ends.push(t+seconds)}
    mix(){}
    reset(){this.ends=[]}
  }
  export class Synth<C extends BaseAudioContext=AudioContext> implements Renderer {
    get voices(){return this.active.size}
    ctx:C
    constructor(context:C=new AudioContext() as unknown as C){
      this.ctx=context
      this.master=context.createGain()
      this.meter=context.createAnalyser()
      this.noise=context.createBuffer(1,context.sampleRate,context.sampleRate)
      this.setup()
    }
    master:GainNode
    meter:AnalyserNode
    noise:AudioBuffer
    buses:GainNode[]=[]
    delay!:DelayNode
    active=new Set<AudioScheduledSourceNode>()
    private setup(){
      const c=this.ctx, limit=c.createDynamicsCompressor(),rng=random(777)
      limit.threshold.value=-12
      limit.ratio.value=8
      this.master.connect(limit).connect(this.meter).connect(c.destination)
      this.meter.fftSize=512
      const data=this.noise.getChannelData(0)
      for(let i=0;i<data.length;i++) data[i]=rng()*2-1
      this.reset()
    }
    reset(){
      const c=this.ctx
      const old=this.buses,delay=this.delay
      for(const b of old) b.gain.cancelScheduledValues(c.currentTime).setTargetAtTime(0,c.currentTime,.004)
      for(const node of this.active) node.stop(c.currentTime+.025)
      // Keep stopped sources counted until the audio thread fires ended.
      if(delay){
        delay.disconnect()
        setTimeout(()=>old.forEach(b=>b.disconnect()),40)
      }
      this.delay=c.createDelay()
      this.delay.delayTime.value=.36
      const wet=c.createGain(),feedback=c.createGain(),filter=c.createBiquadFilter()
      wet.gain.value=.22
      feedback.gain.value=.38
      filter.frequency.value=2300
      this.delay.connect(wet).connect(this.master)
      this.delay.connect(filter).connect(feedback).connect(this.delay)
      this.buses=Array.from({length:4},()=>{
        const b=c.createGain()
        b.connect(this.master)
        b.connect(this.delay)
        return b
      })
    }
    mix(levels:number[],time=this.ctx.currentTime){
      levels.forEach((x,i)=>this.buses[i].gain.setValueAtTime(x,time))
    }
    play(e:Event,t:number,seconds:number){
      const c=this.ctx, env=c.createGain(), pan=c.createStereoPanner()
      const freq=440*2**((e.pitch-69)/12)
      const [attack,release,level]={
        Prism:[.06,1.1,.066],Orbit:[.14,.72,.075],Velvet:[.24,.7,.09],Reed:[.11,.42,.082],Glass:[.006,1.3,.065],Mallet:[.005,.39,.092],
        Sub:[.003,.19,.23],Dust:[.003,.065,.052],Air:[.075,.39,.095],Pluck:[.004,.52,.11]
      }[e.patch]
      const short=["Dust","Sub","Glass","Mallet","Pluck"].includes(e.patch)
      const peak=t+Math.min(attack,seconds*.45),end=(short?peak:t+seconds)+release
      env.gain.setValueAtTime(0,t).linearRampToValueAtTime(level*e.gain,peak)
      if(!short) env.gain.linearRampToValueAtTime(level*e.gain*.7,t+seconds)
      env.gain.exponentialRampToValueAtTime(.00001,end)
      pan.pan.value=e.pan
      env.connect(pan).connect(this.buses[e.group])
      const start=(node:AudioScheduledSourceNode)=>{
        this.active.add(node)
        node.onended=()=>this.active.delete(node)
        node.start(t)
        node.stop(end+.01)
      }
      const tone=(ratio=1,amplitude=1,type:OscillatorType="sine")=>{
        const o=c.createOscillator(),gain=c.createGain()
        o.type=type
        o.frequency.setValueAtTime(freq*ratio,t)
        gain.gain.value=amplitude
        o.connect(gain).connect(env)
        if(e.patch==="Sub") o.frequency.exponentialRampToValueAtTime(freq*.65,t+.095)
        start(o)
      }
      switch(e.patch){
        case "Prism":
          for(const [i,k] of [1,2,3,5,8,13].entries())if(freq*k<c.sampleRate*.46)tone(k,1/(i+1))
          break
        case "Orbit":{
          const carrier=c.createOscillator(),modulator=c.createOscillator(),depth=c.createGain()
          carrier.frequency.value=freq
          modulator.frequency.value=freq*2.003
          depth.gain.setValueAtTime(freq*2,t)
          depth.gain.exponentialRampToValueAtTime(freq*.045,t+seconds)
          modulator.connect(depth).connect(carrier.frequency)
          carrier.connect(env)
          start(modulator);start(carrier)
          break
        }
        case "Velvet": tone(.998,.68,"triangle"); tone(1.002,.61); tone(2,.14); break
        case "Reed": tone(1,1,"triangle"); tone(3,.13); break
        case "Glass": tone(); tone(2.006,.32); tone(4.11,.09); break
        case "Mallet": tone(); tone(3.01,.25); break
        case "Pluck": tone(1,1,"triangle"); tone(2,.36); break
        case "Air": tone(); tone(1.004,.23); tone(2,.1); break
        case "Sub": tone(1.85); break
        case "Dust":{
          const src=c.createBufferSource(),filter=c.createBiquadFilter()
          src.buffer=this.noise
          filter.type="highpass"
          filter.frequency.value=5500
          src.connect(filter).connect(env)
          start(src)
        }
      }
    }
  }

  export class Transport {
    start=0
    next=0
    period=0
    timer=0
    events:Event[]=[]
    index=0
    constructor(public synth:Renderer,private getBar:()=>Bar|undefined,private done:()=>void,private clock:Clock=synth.ctx,private midi?:MidiRouter){}
    late=0
    peak=0
    private generation=0
    run(){
      if(this.timer)this.stop()
      const generation=++this.generation
      this.events=[];this.index=0
      this.next=this.clock.currentTime+.045
      this.timer=window.setInterval(()=>{if(generation===this.generation)this.tick()},22)
      this.tick()
    }
    stop(){
      this.generation++
      clearInterval(this.timer)
      this.timer=0
      this.midi?.panic()
      this.synth.reset()
    }
    tick(){
      const now=this.clock.currentTime, horizon=now+.105
      if(this.next<horizon){
        this.schedule(now,horizon)
        if(this.next<now)this.late++
        const bar=this.getBar()
        if(!bar){
          // Allow the last bar to finish before clearing its voices.
          this.events=[]
          this.next=Math.max(this.next,now)
          clearInterval(this.timer)
          const generation=this.generation
          this.timer=window.setTimeout(()=>{if(generation===this.generation)this.done()},(this.next-now)*1000)
          return
        }
        this.start=Math.max(now+.003,this.next)
        this.period=240/bar.bpm
        this.next=this.start+this.period
        this.events=plan(bar)
        this.midi?.begin(bar,this.events,this.start,this.clock)
        this.index=0
        this.synth.mix(bar.mix,this.start)
      }
      this.schedule(now,horizon)
    }
    private schedule(now:number,horizon:number){
      while(this.index<this.events.length){
        const e=this.events[this.index], t=this.start+e.beat*this.period/4
        if(t>horizon) break
        if(t>=now){
          this.midi?.play(e,t,this.clock)
          this.synth.play(e,t,e.length*this.period/4)
        }
        else this.late++
        this.peak=Math.max(this.peak,this.synth.voices)
        this.index++
      }
    }
  }
}
