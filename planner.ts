namespace SC {
  export const rhythms=["Pattern","Euclidean","Walsh","Sparse","Free","Polynomial"] as const
  export const relations=["Imitation","Canon","Response"] as const
  export type Relation=typeof relations[number]
  export interface Rhythm {coefficients?:number[];kind:typeof rhythms[number];period:number;amount:number}
  type Note=Pick<Event,"beat"|"length"|"pitch">
  export type Memory=Record<number,Note[]>
  export const musicians=(s:Score)=>s.groups.flatMap(g=>g.players)
  export function identify(s:Score){
    let id=Math.max(0,...musicians(s).map(p=>p.id??0))
    for(const p of musicians(s))p.id??=++id
  }
  export function validArrangement(s:Score){
    const players=musicians(s),ids=new Set(players.map(p=>p.id))
    if(ids.size!==players.length||!players.every(p=>int(p.id!,1,1000000)))return false
    let union=0
    for(const [i,g] of s.groups.entries()){
      if(!int(g.parent??-1,-1,3)||!int(g.bits??4095,1,4095)||!allocation(s,i))return false
      union|=allocation(s,i)
    }
    if(union!==mask(s.pcs))return false
    for(const p of players){
      const r=p.rhythm
      if(r!==undefined&&(!r||!rhythms.includes(r.kind)||!int(r.period,1,64)||!int(r.amount,1,r.period)))return false
      if(r?.kind==="Polynomial"&&!polynomial(r.period,r.coefficients??[0,1]))return false
      if(p.source!==undefined&&(!ids.has(p.source)||!relations.includes(p.relation!)||typeof p.delayed!=="boolean"))return false
      const seen=new Set<Player>()
      let q:Player|undefined=p
      while(q?.source!==undefined&&!q.delayed){
        if(seen.has(q))return false
        seen.add(q)
        q=players.find(x=>x.id===q!.source)
      }
    }
    return true
  }
  export interface BehaviourInput {root:number;degree:number;k:number;gap:number;n:number;rng:()=>number}
  export type Behaviour=(input:BehaviourInput)=>[degree:number,length:number]
  export const behaviours:Record<Player["role"],Behaviour>={
    Drone:({root,gap})=>[root,gap],
    Chords:({root,k,gap})=>[root+2*k,gap*.96],
    Melody:({degree,rng,gap})=>[degree+Math.floor(rng()*5)-2,gap*.72],
    Arpeggio:({root,k})=>[root+[0,2,4,3,5,2][k%6],.64],
    Texture:({rng,n})=>[Math.floor(rng()*n),1.6],
    Pulse:()=>[0,.21]
  }
  export function onsets(p:Player,window:number,rng:()=>number){
    const r=p.rhythm
    if(!r||r.kind==="Pattern")return [...p.pattern].sort((a,b)=>a-b)
    const hits=r.kind==="Polynomial"?new Set(polynomial(r.period,r.coefficients??[0,1])!.slice(0,r.amount)):undefined
    const steps:number[]=[]
    for(let i=0;i<16;i++){
      const x=(window*16+i)%r.period
      if(hits){
        if(hits.has(x))steps.push(i)
      }else if(r.kind==="Free"){
        if(rng()<r.amount/r.period)steps.push(i+rng()*.97)
      }else if(r.kind==="Sparse"){
        if(rng()<r.amount/r.period)steps.push(i)
      }else if(r.kind==="Euclidean"){
        if((x*r.amount)%r.period<r.amount)steps.push(i)
      }else{
        let parity=0
        for(let v=x&(r.amount-1);v;v&=v-1)parity^=1
        if(!parity)steps.push(i)
      }
    }
    return steps
  }
  // Degree contours from arp and riseandfalls. Keep the two endpoints of
  // expanding runs distinct in register even when they repeat a pitch class.
  const runs=[
    [0,1,2,3], [3,3,2,3,2,1,3,2,1,0], [0,1,2,3,2,1],
    [3,2,1,0], [0,0,1,0,1,2,0,1,2,3], [3,2,1,0,1,2]
  ]
  const arcs=[
    [0,4,2], [0,2,4,3,2,1], [0,1,2,3,4,2],
    [0,3,6,4,2], [0,2,4,6,3], [0,6,4,2]
  ]
  function phrase(p:Player,pcs:number[],base:number,seed:number,window:number){
    const phase=window%4, n=pcs.length, melody=p.role==="Melody"
    // Undo only the within-phrase seed advance. Seeking and previewing any
    // single bar reconstructs both lines without consuming the activity RNG.
    const phraseSeed=barSeed(seed,-phase)
    const shared=random(phraseSeed^(phraseSeed>>>16)), rng=random(phraseSeed^Math.imul(p.id!,0x85ebca6b))
    const choose=(bank:number[][])=>bank[(Math.floor(shared()*bank.length)+p.id!)%bank.length]
    const a=choose(melody?arcs:runs), b=choose(melody?runs:arcs)
    const start=Math.floor(rng()*n), stride=n>=5&&!melody?2:1
    const highFirst=rng()<.5?1:0
    const at=(line:number[],i:number)=>line[i%line.length]
    const tone=(degree:number)=>pcs[mod(degree,n)]+12*Math.floor(degree/n)
    // Shift a complete contour into range before folding individual extremes.
    const bounds=a.map(x=>tone(start+(x-a[0])*stride))
    const shift=12*Math.round((5.5-(Math.min(...bounds)+Math.max(...bounds))/2)/12)
    return (i:number,last:boolean,previous?:number)=>{
      // State, sequence, weave two opposing lines, then recall and resolve.
      const k=phase===2?Math.floor(i/2):i
      const offset=phase===2&&i%2 ? b[0]-at(b,k+1) : at(a,k)-a[0]
      const degree=start+(phase===1?1:0)+(phase===3&&last?0:offset*stride)
      const raw=tone(degree)+shift
      const low=base-6+mod(raw+6)
      let pitch=phase===1?low+12*((i+highFirst)%2):base+raw
      if(pitch<base-6)pitch=low
      if(pitch>base+17)pitch=low+12
      if(pitch===previous)pitch+=pitch<base+6?12:-12
      return pitch
    }
  }
  export function renderWindow({score,seed,legacy=false,classic=false,window=0,memory={}}:Bar){
    const out:Event[]=[], next:Memory={}
    const root=Math.floor(random(seed)()*score.pcs.length)
    const voices=score.groups.flatMap((g,i)=>g.players.map((p,j)=>({g,i,p,j})))
    function perform({g,i,p,j}:typeof voices[number]):Note[]{
      const id=p.id!
      if(next[id])return next[id]
      const track:Note[]=next[id]=[]
      if(!p.enabled)return track
      const pcs=pitchesOf(allocation(score,i)),n=pcs.length,base=12*(p.octave+1)
      const rng=random(seed ^ Math.imul(id,0x9e3779b9))
      const emit=(beat:number,length:number,pitch:number)=>{
        track.push({beat,length,pitch})
        out.push({...(legacy?{}:{channel:p.channel??(i*4+j+1)}),beat,length,pitch,patch:p.patch,group:i,pan:[-.34,.36,.04,-.12][i]+(j%2?.13:-.13),
          gain:g.level/100*(.72+.28*rng())*(beat%1?.78:1)*(p.role==="Chords"?.54:1)})
      }
      if(p.source!==undefined){
        const source=p.delayed?memory[p.source]??[]:perform(voices.find(v=>v.p.id===p.source)!)
        for(const e of source){
          if(p.relation==="Response"&&e.beat>=2)continue
          const t=e.beat+(p.relation==="Response"?2:p.relation==="Canon"&&!p.delayed?1:0)
          if(t>=4)continue
          const nearest=pcs.reduce((a,b)=>Math.abs(b-e.pitch%12)<Math.abs(a-e.pitch%12)?b:a)
          emit(t,Math.min(e.length,4-t),base+nearest)
        }
        return track
      }
      const steps=onsets(p,window,rng)
      if(!legacy&&!classic&&(p.role==="Melody"||p.role==="Arpeggio")){
        const pitch=phrase(p,pcs,base,seed,window)
        const hits=steps.filter((_,k)=>!k||rng()*100<g.activity)
        hits.forEach((step,k)=>{
          const last=k===hits.length-1
          const gap=((hits[k+1]??16)-step)/4
          const gate=last ? .96 : p.role==="Melody" ? (k%3===1 ? .58 : .88) : (k%2 ? .55 : .8)
          emit(step/4,Math.min(gap*gate,p.role==="Melody"?4:1),pitch(k,last,track.at(-1)?.pitch))
        })
        return track
      }
      let degree=root+j
      steps.forEach((step,k)=>{
        if(k && rng()*100>=g.activity)return
        const gap=((steps[k+1]??16)-step)/4
        const [selected,length]=behaviours[p.role]({root,degree,k,gap,n,rng})
        degree=selected
        const tones=(p.role==="Chords"?[0,2,4]:[0]).map(x=>pcs[mod(degree+x,n)])
        const chord=legacy?tones:new Set(tones)
        let voice=0
        for(const pc of chord){
          const previous=memory[id]?.[voice++]
          let pitch=base+pc
          if(previous){
            const target=clamp(previous.pitch,base,base+11)
            pitch=[pitch,pitch-12,pitch+12].reduce((a,b)=>Math.abs(b-target)<Math.abs(a-target)?b:a)
          }
          emit(step/4,length,pitch)
        }
      })
      return track
    }
    voices.forEach(perform)
    return {events:out.sort((a,b)=>a.beat-b.beat),memory:next}
  }
  export const plan=(bar:Bar)=>renderWindow(bar).events
}

