namespace SC {
  // Lexicographic rank/unrank of words with a fixed multiplicity per symbol.
  export const factorial=(n:number):number=>n<=1?1:n*factorial(n-1)
  export function wordCount(counts:number[]){
    return counts.reduce((n,k)=>n/factorial(k),factorial(counts.reduce((a,b)=>a+b,0)))
  }
  export function wordAt(counts:number[],rank:number){
    if(!int(rank,0,wordCount(counts)-1))throw RangeError("Word rank")
    if(counts.every(x=>x===1)){
      const digits=counts.map((_,i)=>i),order:number[]=[]
      while(digits.length){
        const block=factorial(digits.length-1)
        order.push(digits.splice(Math.floor(rank/block),1)[0])
        rank%=block
      }
      return order
    }
    const left=counts.slice(),word:number[]=[]
    while(left.some(Boolean)){
      for(let i=0;i<left.length;i++){
        if(!left[i])continue
        left[i]--
        const size=wordCount(left)
        if(rank<size){word.push(i);break}
        rank-=size
        left[i]++
      }
    }
    return word
  }
  export function wordRank(word:number[],counts:number[]){
    const left=counts.slice()
    let rank=0
    for(const letter of word){
      if(!left[letter])throw RangeError("Unexpected symbol")
      for(let i=0;i<letter;i++)if(left[i]){
        left[i]--;rank+=wordCount(left);left[i]++
      }
      left[letter]--
    }
    if(left.some(Boolean))throw RangeError("Incomplete word")
    return rank
  }
  export const balanced=(n:number)=>[0,1,2,3].map(i=>Math.floor((n+3-i)/4))
  export function partition(s:Score,rank:number,counts=balanced(s.pcs.length)){
    if(counts.length!==4||!counts.every(x=>int(x,1,12))||counts.reduce((a,b)=>a+b,0)!==s.pcs.length)
      throw RangeError("Section sizes must cover the field")
    const word=wordAt(counts,rank)
    s.groups.forEach((g,i)=>g.bits=mask(s.pcs.filter((_,j)=>word[j]===i)))
  }
  export function permuteSteps(g:Group,rank:number){
    mapPattern(g,wordAt(Array(16).fill(1),rank))
  }
  export const motions=["Static","Phase","Register","Density","Walsh","Euclidean","Lehmer","Polynomial"] as const
  export interface SectionRule {kind:typeof motions[number];every:number;chance:number}
  export interface Scene {name:string;bars:number;forte:string;bpm:number;density:number;endBpm?:number;endDensity?:number;target?:number}
  export interface Form {enabled:boolean;loop:boolean;scenes:Scene[];rules:SectionRule[]}
  export function emptyForm():Form{
    return {enabled:false,loop:true,scenes:[],rules:Array.from({length:4},()=>({kind:"Static",every:4,chance:100}))}
  }
  export function formOK(f:Form){
    return !!f&&typeof f.enabled==="boolean"&&typeof f.loop==="boolean"&&Array.isArray(f.scenes)&&
      int(f.scenes.length,0,32)&&f.scenes.every(x=>x&&typeof x.name==="string"&&x.name.trim()&&x.name.length<=24&&
        typeof x.forte==="string"&&x.forte.length<=16&&(!x.forte||parseForte(x.forte)?.length)&&
        int(x.bars,1,1024)&&(x.bpm===0||int(x.bpm,20,140))&&int(x.density,1,150)&&
        (x.target===undefined||int(x.target,-100,100))&&(x.endBpm===undefined||int(x.endBpm,20,140))&&
        (x.endDensity===undefined||int(x.endDensity,1,150)))&&
      Array.isArray(f.rules)&&f.rules.length===4&&f.rules.every(x=>x&&motions.includes(x.kind)&&int(x.every,1,128)&&int(x.chance,0,100))
  }
  export function sceneAt(form:Form,position:number){
    const length=form.scenes.reduce((n,x)=>n+x.bars,0)
    if(!form.enabled||!length)return
    let offset=form.loop?position%length:position
    for(const scene of form.scenes){
      if(offset<scene.bars)return {scene,offset}
      offset-=scene.bars
    }
  }
  export function sceneValues(scene:Scene,offset:number,transport:number){
    const t=scene.bars===1?0:offset/(scene.bars-1)
    const ramp=(a:number,b=a)=>Math.round(a+(b-a)*t)
    return {bpm:ramp(scene.bpm||transport,scene.endBpm),density:ramp(scene.density,scene.endDensity)}
  }
  // Overlay local decisions without contaminating the conductor's score or undo history.
  export function orchestrate(score:Score,f:Form,pos:number,seed:number){
    if(!f.enabled)return score
    const s=structuredClone(score),cue=sceneAt(f,pos)
    const density=cue?sceneValues(cue.scene,cue.offset,0).density:100
    s.groups.forEach((g,i)=>{
      const rule=f.rules[i],epoch=Math.floor(pos/rule.every)
      const rng=random(seed^Math.imul(epoch+1,0x9e3779b9)^Math.imul(i+1,7919))
      if(rng()*100<rule.chance){
        const shift=1+Math.floor(15*rng())
        if(rule.kind==="Polynomial")mapPattern(g,polynomial(16,randomPolynomial(16,rng))!)
        if(rule.kind==="Lehmer")permuteSteps(g,Math.floor(rng()*factorial(16)))
        if(rule.kind==="Density")g.activity=20+Math.floor(81*rng())
        for(const p of g.players){
          if(p.source)continue
          switch(rule.kind){
            case "Phase":p.pattern=p.pattern.map(x=>mod(x+shift,16)).sort((a,b)=>a-b);break
            case "Register":p.octave=clamp(p.octave+(shift%2?1:-1),2,6);break
            case "Walsh":case "Euclidean":p.rhythm={kind:rule.kind,period:16,amount:shift};break
          }
        }
      }
      if(cue)g.activity=clamp(Math.round(g.activity*density/100),20,100)
    })
    return s
  }
  export function destination(s:Score,scene:Scene):Move{
    const next=structuredClone(s)
    if(scene.forte){
      changeField(next,parseForte(scene.forte)!)
      if(!valid(next))redistribute(next,"All")
    }
    return {score:next,family:0,title:"Scene · "+scene.name,detail:scene.forte,weight:1,cost:0}
  }
}
