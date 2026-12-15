namespace SC {
  export const mask=(pcs:number[])=>pcs.reduce((m,x)=>m|(1<<x),0)
  export const pitchesOf=(m:number)=>notes.flatMap((_,i)=>m&(1<<i)?[i]:[])
  export function vector(pcs:number[]){
    const v=[0,0,0,0,0,0]
    pcs.forEach((x,i)=>pcs.slice(i+1).forEach(y=>{
      const d=Math.abs(y-x)
      v[Math.min(d,12-d)-1]++
    }))
    return v
  }
  export const sets=new Map<number,{id:string,name:string,t:number,pcs:number[],iv:string}>()
  for(const [id,name,base] of catalogue){
    for(let t=0;t<12;t++){
      const pcs=base.map(x=>mod(x+t)).sort((a,b)=>a-b)
      if(!sets.has(mask(pcs)))sets.set(mask(pcs),{id,name,t,pcs,iv:vector(pcs).join(" ")})
    }
  }
  export const forte=(pcs:number[])=>sets.get(mask(pcs))!
  export const fullName=(pcs:number[])=>forte(pcs).id+"."+String(forte(pcs).t).padStart(2,"0")
  export function harmonic(pcs:number[]){
    const {id,name}=forte(pcs)
    return [id,name||pcs.length+" tones"]
  }
  export function parseForte(key:string){
    const [id,t,extra]=key.trim().toUpperCase().split(".")
    const row=catalogue.find(([k])=>k.toUpperCase()===id)
    if(!row||extra!==undefined||t!==undefined&&!/^(0?[0-9]|1[01])$/.test(t))return
    return row[2].map(x=>mod(x+Number(t||0))).sort((a,b)=>a-b)
  }
  const byVector=new Map<string,number[][]>()
  for(const {pcs,iv} of sets.values()){
    if(!byVector.has(iv))byVector.set(iv,[])
    byVector.get(iv)!.push(pcs)
  }
  export function relatedZ(pcs:number[]){
    const {iv,id}=forte(pcs)
    return byVector.get(iv)!.filter(x=>forte(x).id.replace(/[AB]$/,"")!==id.replace(/[AB]$/,""))
  }
  export function related(pcs:number[],mode:string){
    const a=mask(pcs), source=forte(pcs)
    return [...sets].filter(([b,target])=>{
      if(!b||a===b)return false
      switch(mode){
        case "Subset":return (a&b)===b
        case "Superset":return (a&b)===a
        case "Complement":return (a^b)===4095
        case "Z-related":return source.iv===target.iv&&source.id.replace(/[AB]$/,"")!==target.id.replace(/[AB]$/,"")
        case "Same vector":return source.iv===target.iv
      }
    }).map(([,x])=>x.pcs)
  }
  // A section inherits the intersection of every ancestor's allocation.
  export function allocation(s:Score,i:number){
    let bits=mask(s.pcs)
    const visited=new Set<number>()
    while(i>=0){
      if(visited.has(i)||!s.groups[i])return 0
      visited.add(i)
      bits&=s.groups[i].bits??4095
      i=s.groups[i].parent??-1
    }
    return bits
  }
  export function redistribute(s:Score,action:string){
    const rows=s.groups.map(g=>g.bits??mask(s.pcs))
    s.groups.forEach((g,i)=>{
      g.bits=action==="All"?4095:action==="Divide"?mask(s.pcs.filter((_,j)=>j%4===i||j===i%s.pcs.length||j===(i+1)%s.pcs.length)):
        rows[action==="Rotate"?mod(i-1,4):3-i]
    })
  }
  export function changeField(s:Score,pcs:number[]){
    const additions=mask(pcs)&~mask(s.pcs)
    s.groups.forEach(g=>{
      if(g.bits!==undefined&&g.bits!==4095)g.bits=(g.bits&mask(pcs))|additions
    })
    s.pcs=pcs
  }
}
