namespace SC {
  export const versions={version:2,planner:3,random:1,models:1}
  export interface Fork {id:number;parent:number;score:Score;title:string}
  export const barSeed=(seed:number,n:number)=>(seed+Math.imul(n,2654435761))>>>0
  // Scores are shared by the recording, proposals and history. Freeze each only once.
  function immutable<T>(x:T):T{
    if(x&&typeof x==="object"&&!Object.isFrozen(x)){
      Object.freeze(x)
      for(const value of Object.values(x))immutable(value)
    }
    return x
  }
  export class Conductor {
    private pending?:Move
    private learnPending=false
    configureLearning(p:Preferences){
      if(!preferencesOK(p))throw Error("Invalid preferences")
      this.preferences=structuredClone(p)
      this.resample()
    }
    private form=emptyForm()
    private position=0
    private sceneTarget?:number
    setForm(form:Form){
      if(!formOK(form))throw Error("Invalid form")
      this.form=structuredClone(form)
      this.position=0
      this.cancel()
      this.setTarget(sceneAt(this.form,0)?.scene.target)
    }
    private hold=false
    private age=0
    private bar=0
    private revision=0
    private memory:Memory={}
    private move="Initial state"
    private result:ReturnType<typeof propose>
    private forks:Fork[]
    private cursor=0
    constructor(private score=initial(),private seed=777,private past:Score[]=[],private round=0,
      private model:Model="Sentiment",private explore=42,private settings:Settings=defaults,forks?:Fork[],cursor=0,private preferences=neutral()){
      this.forks=forks??[{id:0,parent:-1,score,title:this.move}]
      this.cursor=cursor
      this.result=this.generate()
    }
    get snapshot(){
      const {score,pending,hold,age,bar,move,round,past,result,revision,seed,forks,cursor,memory}=this
      return immutable({form:this.form,position:this.position,preferences:structuredClone(this.preferences),score,pending,hold,age,bar,move,round,past:past.slice(),result,revision,seed,forks:forks.slice(),cursor,memory} as const)
    }
    get effectiveSettings():Settings{
      const target=this.sceneTarget
      return target===undefined?this.settings:{...this.settings,target}
    }
    private setTarget(target:number|undefined){
      if(target===this.sceneTarget)return
      this.sceneTarget=target
      if(this.model==="Sentiment"){
        this.revision++
        this.result=this.generate()
      }
    }
    private generate():ReturnType<typeof propose>{
      try{
        return propose(this.score,(this.seed+Math.imul(this.round,7919))>>>0,this.past,this.model,this.explore,this.effectiveSettings,this.revision,this.preferences)
      }catch{
        return {pool:[],choices:[],rejected:{"Model failed":1}}
      }
    }
    resample(model=this.model,explore=this.explore,settings=this.settings){
      this.model=model;this.explore=explore;this.settings=settings
      this.cancel()
      this.round++;this.revision++
      this.result=this.generate()
    }
    private path:Move[]=[]
    private wait=false
    follow(path:Move[],wait:boolean){
      let previous=this.pending?.score??this.score
      if(path.length>7)throw Error("Invalid continuation")
      for(const m of path){
        if(!valid(m.score)||transition(previous.pcs,m.score.pcs,this.settings).reason)throw Error("Invalid continuation")
        previous=m.score
      }
      this.path=path.slice();this.wait=wait
    }
    cancel(){this.learnPending=false;this.pending=undefined;this.path=[];this.wait=false}
    toggleHold(){this.hold=!this.hold;if(this.hold)this.cancel()}
    resetAge(){this.age=0}
    rewind(){
      this.position=this.age=this.bar=0
      this.memory={}
      this.cancel()
      this.setTarget(sceneAt(this.form,0)?.scene.target)
    }
    choose(m:Move,live:boolean){
      if(m.revision!==undefined&&m.revision!==this.revision||!valid(m.score)||transition(this.score.pcs,m.score.pcs,this.settings).reason)return false
      this.path=[];this.wait=false
      this.learnPending=this.preferences.enabled&&this.result.choices.includes(m)
      if(live)this.pending=this.pending===m?undefined:m
      else this.commit(m)
      if(!this.pending)this.learnPending=false
      return true
    }
    private commit(m:Move){
      if(this.learnPending){
        learnChoice(this.preferences,m,this.result.choices)
        this.preferences.counts[m.family]=Math.min(9999,this.preferences.counts[m.family]+1)
        this.learnPending=false
      }
      if(m.title==="Back")this.past.pop()
      else {this.past.push(this.score);if(this.past.length>128)this.past.shift()}
      const origin=this.forks.find(f=>f.score===m.score)
      const id=this.forks.at(-1)!.id+1
      this.forks.push({id,parent:origin?.id??this.cursor,title:m.title,score:m.score})
      if(this.forks.length>128)this.forks.shift()
      this.cursor=id
      this.score=m.score;this.move=m.title;this.age=0
      this.resample()
    }
    advance(auto:boolean,rate:number,bpm:number,mix:number[],editing=false):Bar{
      const running=this.form.enabled&&!this.hold&&!editing
      const manual=!!this.pending||!!this.path.length||this.wait
      const pos=running&&!manual?this.position:Math.max(0,this.position-1)
      const cue=sceneAt(this.form,pos)
      this.setTarget(cue?.scene.target)
      if(editing){ /* freeze pending decisions while editing */ }
      else if(this.wait)this.wait=false
      else if(this.pending||this.path.length){
        const move=this.pending??this.path.shift()!
        const rest=this.path
        this.commit(move)
        this.path=rest
      }
      else if(running&&cue?.offset===0){
        const arrival=destination(this.score,cue.scene)
        const {reason}=transition(this.score.pcs,arrival.score.pcs,this.settings)
        if(reason)this.move="Scene held - "+reason
        else this.commit(arrival)
      }
      else if(!this.hold&&auto&&this.age>=rate&&this.result.choices.length)
        this.commit(sample(this.result.choices,random(this.seed^Math.imul(this.bar,104729))))
      const arranged=orchestrate(this.score,this.form,pos,this.seed)
      if(running&&!manual)this.position++
      const b={score:arranged,window:this.bar,seed:barSeed(this.seed,++this.bar),bpm:cue?sceneValues(cue.scene,cue.offset,bpm).bpm:bpm,move:this.move,mix,memory:this.memory}
      this.memory=renderWindow(b).memory
      this.age++
      return b
    }
  }
  export function previewBars(scores:Score[],seed:number,bar:number,bpm:number,mix:number[],memory:Memory){
    return scores.slice(0,8).map((score,i)=>{
      const b={score,seed:barSeed(seed,bar+i+1),window:bar+i,bpm,mix,memory,move:"Preview"}
      memory=renderWindow(b).memory
      return b
    })
  }
  export function memoryOK(m:Memory|undefined){
    return m===undefined||!!m&&typeof m==="object"&&!Array.isArray(m)&&Object.keys(m).length<=16&&
      Object.entries(m).every(([k,v])=>int(+k,1,1000000)&&Array.isArray(v)&&v.length<=48&&v.every(e=>
        e&&Number.isFinite(e.beat)&&e.beat>=0&&e.beat<4&&int(e.pitch,0,127)&&Number.isFinite(e.length)&&e.length>0&&e.length<=4))
  }
  export function migrate(d:any){
    if(d.version===2&&d.planner===2){
      for(const b of d.tape)b.classic=true
      d.planner=versions.planner
    }
    if(d.version===1){
      for(const score of [d.score,...d.past,...d.tape.map((b:Bar)=>b.score)]){
        score.groups.forEach((g:Group,i:number)=>g.players.forEach((p,j)=>p.id=1+i*5+j))
      }
      for(const b of d.tape)b.legacy=true
      Object.assign(d,versions,{settings:{...defaults}})
    }
    if(d.bookmarks!==undefined&&(!Array.isArray(d.bookmarks)||d.bookmarks.length>32||!d.bookmarks.every(valid)))throw Error("Invalid bookmarks")
    if(d.form!==undefined&&!formOK(d.form))throw Error("Invalid form")
    if(d.mapping!==undefined&&(!Array.isArray(d.mapping)||d.mapping.length!==commands.length||!d.mapping.every((n:number)=>int(n,-1,127))))throw Error("Invalid mapping")
    d.preferences??=neutral()
    if(!preferencesOK(d.preferences))throw Error('Invalid preference counts')
    if(Object.entries(versions).some(([k,v])=>d[k]!==v)||!settingsOK(d.settings))throw Error("Unsupported version")
    if(d.forks!==undefined&&(!Array.isArray(d.forks)||!int(d.forks.length,1,128)||!d.forks.every((f:Fork,i:number)=>
      valid(f.score)&&int(f.id,0,Number.MAX_SAFE_INTEGER)&&int(f.parent,-1,f.id-1)&&(!i||d.forks[i-1].id<f.id)&&typeof f.title==="string"&&f.title.length<=64)
      ||d.cursor!==d.forks.at(-1).id))throw Error("Invalid history")
    return d
  }
}
