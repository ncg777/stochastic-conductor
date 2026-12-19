namespace SC {
  export interface Move {revision?:number; features?:Features; terms?:Record<string,number>; title:string; detail:string; score:Score; cost:number; weight:number; family:number}
  export type Model="Sentiment"|"Novelty"|"Uniform"|"Boltzmann"|"Continuity"
  type Emit=(title:string,detail:string,cost:number,edit:(s:Score)=>void)=>void
  export type Operator=(s:Score,r:()=>number,emit:Emit,past:Score[])=>void
  const pick=<T>(a:T[],r:()=>number)=>a[Math.floor(r()*a.length)]
  const names=(pcs:number[])=>pcs.map(x=>notes[x]).join("  ")
  const harmony:Operator=({pcs},r,emit)=>{
    const extra=pick(notes.map((_,i)=>i).filter(x=>!pcs.includes(x)),r), old=pick(pcs,r)
    const partners=relatedZ(pcs)
    if(partners.length){
      const z=pick(partners,r)
      emit("Z relation","Same interval vector · "+fullName(z),.62,s=>changeField(s,z))
    }
    const shift=pick([-5,-2,-1,1,2,5,7],r)
    const set=(title:string,detail:string,cost:number,a:number[])=>emit(title,detail,cost,s=>{changeField(s,a.sort((a,b)=>a-b))})
    if(pcs.length<12)set("Harmonic bloom","Add "+notes[extra]+" to the collection",.24,[...pcs,extra])
    set("Thin harmony","Remove "+notes[old]+" from the collection",.3,pcs.filter(x=>x!==old))
    if(pcs.length<12)set("Tone exchange","Replace "+notes[old]+" with "+notes[extra],.42,pcs.map(x=>x===old?extra:x))
    set("Transpose","Shift all voices "+(shift>0?"+":"")+shift+" semitones",.45+Math.abs(shift)/20,pcs.map(x=>mod(x+shift)))
  }
  const rhythm:Operator=({groups},r,emit)=>{
    const section=Math.floor(r()*groups.length)
    const a=randomPolynomial(16,r)
    emit("Polynomial",groups[section].name+" · ["+a.join(", ")+"] mod 16",.56,s=>mapPattern(s.groups[section],polynomial(16,a)!))
    groups.forEach((g,i)=>{
      const shift=pick([1,2,3,5],r)
      emit("Phase shift",g.name+" · rotate "+shift+(shift===1?" step":" steps"),.24+shift/20,s=>{
        for(const p of s.groups[i].players) if(!p.source&&(!p.rhythm||p.rhythm.kind==='Pattern'))p.pattern=p.pattern.map(x=>mod(x+shift,16)).sort((a,b)=>a-b)
      })
      const rank=Math.floor(r()*factorial(16))
      emit("Rhythm shuffle",g.name+" · Lehmer #"+rank,.68,s=>permuteSteps(s.groups[i],rank))
    })
  }
  const texture:Operator=({groups,pcs},r,emit)=>{
    if(pcs.length>=4){
      const rank=Math.floor(r()*wordCount(balanced(pcs.length)))
      emit("Partition","Balanced allocation #"+rank,.55,s=>partition(s,rank))
    }
    groups.forEach((g,i)=>{
      for(const delta of [-20,20]){
        const next=g.activity+delta
        emit(delta>0?"Build density":"Ease density",g.name+" · activity "+next+"%",.22,s=>{s.groups[i].activity=next})
      }
      const p=pick(g.players,r)
      emit(p.enabled?"Voice fade":"Voice return",(p.enabled?"Rest ":"Activate ")+p.name,.52,s=>{
        s.groups[i].players[g.players.indexOf(p)].enabled=!p.enabled
      })
    })
  }
  const register:Operator=({groups},r,emit,past)=>{
    groups.forEach((g,i)=>{
      const sorted=g.players.map((p,j)=>j).sort((a,b)=>g.players[a].octave-g.players[b].octave)
      const lo=sorted[0],hi=sorted.at(-1)!
      if(hi===lo) return
      const up=g.players[hi].octave<6 && (g.players[lo].octave===2||r()>.5)
      emit("Open register",g.name+" · widen by an octave",.5,s=>{s.groups[i].players[up?hi:lo].octave+=up?1:-1})
      if(g.players[hi].octave>g.players[lo].octave)
        emit("Close register",g.name+" · narrow by an octave",.36,s=>{s.groups[i].players[hi].octave--})
    })
    if(past.length){
      const motif=pick(past.slice(-16),r)
      emit("Motif recall","Return to "+names(motif.pcs),.6,s=>Object.assign(s,structuredClone(motif)))
    }
  }
  export const operators:Operator[]=[harmony,rhythm,texture,register]

  export const defaults={limit:100,common:0,novelty:0,diversity:40,budget:40}
  export interface SentimentPreset {name:string;scores:number[]}
  export type Settings=typeof defaults & {target?:number;preset?:SentimentPreset}
  export function sentiment(pcs:number[],settings:Settings=defaults){
    return (settings.preset?.scores??fifth)[mask(pcs)]
  }
  function validPreset(p:SentimentPreset){
    return !!p&&typeof p.name==="string"&&p.name.trim().length>0&&p.name.length<=128&&
      Array.isArray(p.scores)&&p.scores.length===4096&&p.scores.every(x=>Number.isFinite(x)&&Math.abs(x)<=1)
  }
  export function importSentiment(data:any):SentimentPreset{
    const p=data?.preset??data, table=p?.snapshot?.predictedSentimentScores
    if(data?.schemaVersion!==1||p?.schemaVersion!==1||!table||Object.keys(table).length!==4096)
      throw Error("Expected a trained KComplexExplorer v1 preset with 4096 predictions.")
    const preset={name:p.name,scores:Array.from({length:4096},(_,i)=>table[fullName(pitchesOf(i))])}
    if(!validPreset(preset))throw Error("Check preset name, Forte rotations and score range.")
    return preset
  }
  export const bounds:Record<keyof typeof defaults,number[]>={limit:[0,100],common:[0,12],novelty:[0,16],diversity:[0,100],budget:[1,128]}
  export function settingsOK(x:Settings){
    return !!x&&(x.target===undefined||int(x.target,-100,100))&&
      (x.preset===undefined||validPreset(x.preset))&&Object.entries(bounds).every(([k,[a,b]])=>int(x[k as keyof typeof defaults],a,b))
  }
  export function features(a:Score,b:Score,past:Score[]){
    const common=a.pcs.filter(x=>b.pcs.includes(x)).length
    const distance=(x:number[],y:number[],period:number)=>x.reduce((sum,t)=>sum+Math.min(...y.map(u=>Math.min(Math.abs(t-u),period-Math.abs(t-u)))),0)
    const both=(x:number[],y:number[],period:number)=>distance(x,y,period)+distance(y,x,period)
    let onset=0,register=0,texture=0
    const players=musicians(a)
    for(const q of musicians(b)){
      const p=players.find(p=>p.id===q.id)
      if(!p){texture++;continue}
      onset+=both(p.pattern,q.pattern,16)
      register+=Math.abs(q.octave-p.octave)
      texture+=Number(q.enabled!==p.enabled)
    }
    a.groups.forEach((g,i)=>texture+=Math.abs(g.activity-b.groups[i].activity)/20)
    return {common,distance:both(a.pcs,b.pcs,12),onset,register,texture,
      repetition:past.slice(-16).filter(s=>mask(s.pcs)===mask(b.pcs)).length}
  }
  export type Features=ReturnType<typeof features>
  export interface Scorer {id:string;version:number;controls:string[];terms:(f:Features,cost:number,pcs:number[],settings:Settings)=>Record<string,number>}
  export const models:Record<Model,Scorer>={
    Sentiment:{id:"sentiment",version:1,controls:["explore","target"],terms:(_,cost,pcs,settings)=>({
      sentimentGap:Math.abs(sentiment(pcs,settings)-(settings.target??100)/100),operator:.15*cost
    })},
    Novelty:{id:"novelty",version:1,controls:["explore"],terms:f=>({
      memory:f.repetition*.16,proximity:1/(1+f.distance),rhythm:.5/(1+f.onset),register:.25/(1+f.register)
    })},
    Uniform:{id:"uniform",version:1,controls:[],terms:()=>({uniform:0})},
    Boltzmann:{id:"boltzmann",version:1,controls:["explore"],terms:(_,cost)=>({operator:cost})},
    Continuity:{id:"continuity",version:1,controls:["explore"],terms:f=>({
      distance:f.distance*.06,onsets:f.onset*.015,register:f.register*.25,
      texture:f.texture*.18,repetition:f.repetition*.04,shared:1/(1+f.common)
    })}
  }
  export const traits=["common","distance","onset","register","texture","repetition"] as const
  export interface Preferences {enabled:boolean;counts:number[];weights?:number[]}
  function normalized(f:Features){
    const scale=[12,12,32,4,4,16]
    return traits.map((k,i)=>Math.min(1,f[k]/scale[i]))
  }
  const dot=(a:number[],b:number[])=>a.reduce((sum,x,i)=>sum+x*b[i],0)
  // One bounded pairwise logistic update per committed human selection.
  export function learnChoice(p:Preferences,chosen:Move,choices:Move[]){
    if(!p.enabled||!chosen.features||choices.length<2)return
    const weights=p.weights??traits.map(()=>0)
    const selected=normalized(chosen.features)
    const gradient=traits.map(()=>0)
    for(const other of choices){
      if(other===chosen||!other.features)continue
      const difference=normalized(other.features).map((v,i)=>selected[i]-v)
      const loss=1/(1+Math.exp(dot(weights,difference)))
      difference.forEach((x,i)=>gradient[i]+=x*loss)
    }
    p.weights=weights.map((w,i)=>clamp(.996*w+.15*gradient[i]/(choices.length-1),-2,2))
  }
  export const neutral=():Preferences=>({enabled:false,counts:[0,0,0,0]})
  export const preferencesOK=(p:Preferences)=>!!p&&typeof p.enabled==="boolean"&&Array.isArray(p.counts)&&p.counts.length===4&&p.counts.every(x=>int(x,0,9999))&&
    (p.weights===undefined||Array.isArray(p.weights)&&p.weights.length===traits.length&&p.weights.every(x=>Number.isFinite(x)&&Math.abs(x)<=2))
  export function propose(score:Score,seed:number,past:Score[],model:Model,explore:number,settings:Settings=defaults,revision=0,preferences=neutral()){
    const rng=random(seed), seen=new Set([JSON.stringify(score)])
    const pool:Move[]=[], choices:Move[]=[], rejected:Record<string,number>={}
    const reject=(why:string)=>{rejected[why]=(rejected[why]??0)+1}
    let evaluations=0
    operators.forEach((op,family)=>op(score,rng,(title,detail,cost,edit)=>{
      if(++evaluations>settings.budget)return reject("Evaluation budget")
      const next=structuredClone(score)
      edit(next)
      const id=JSON.stringify(next)
      if(!valid(next))return reject("Invalid arrangement or range")
      if(seen.has(id))return reject("Duplicate or unchanged")
      seen.add(id)
      const f=features(score,next,past)
      if(f.common<settings.common)return reject("Common-tone minimum")
      if(cost*100>settings.limit)return reject("Change limit")
      if(settings.novelty&&past.slice(-settings.novelty).some(s=>JSON.stringify(s)===id))return reject("Recent score")
      const terms=models[model].terms(f,cost,next.pcs,settings)
      if(preferences.enabled&&model==="Continuity"){
        if(preferences.weights)terms.learned=-.1*dot(preferences.weights,normalized(f))
        const counts=preferences.counts
        terms.preference=.25*(Math.max(...counts)-counts[family])/(4+counts.reduce((a,b)=>a+b,0))
      }
      const total=Object.values(terms).reduce((a,b)=>a+b,0)
      const weight=Math.exp(-total/(.07+explore*.0093))
      pool.push({title,detail,cost:total,weight,score:next,family,revision,features:f,terms})
    },past))
    for(let i=0;i<4;i++){
      const rest=pool.filter(x=>!choices.includes(x))
      const family=rest.filter(x=>x.family===i)
      // Keep a harmonic choice available even when many gestures keep the current field.
      const candidates=model==="Sentiment"&&i>0?rest:family.length?family:rest
      if(candidates.length)choices.push(sample(candidates,rng,m=>m.weight/(1+settings.diversity/25*
        choices.filter(x=>mask(x.score.pcs)===mask(m.score.pcs)).length)))
    }
    return {pool,choices,rejected}
  }
  export function sample(list:Move[],r:()=>number,weight=(m:Move)=>m.weight){
    let v=r()*list.reduce((a,x)=>a+weight(x),0)
    return list.find(x=>(v-=weight(x))<=0)??list.at(-1)!
  }
}
