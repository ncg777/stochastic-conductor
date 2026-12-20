namespace SC {
  export const notes = "C C♯ D E♭ E F F♯ G A♭ A B♭ B".split(" ")
  export const roles = ["Drone","Chords","Arpeggio","Melody","Pulse","Texture"] as const
  export const patches = ["Velvet","Reed","Glass","Mallet","Sub","Dust","Air","Pluck","Prism","Orbit"] as const
  export type Patch = typeof patches[number]
  export interface Player {
    id?:number
    channel?:number
    rhythm?:Rhythm
    source?:number
    relation?:Relation
    delayed?:boolean
    name:string
    role: typeof roles[number]
    patch:Patch
    octave:number
    enabled:boolean
    pattern:number[]
  }
  export interface Group {parent?:number; bits?:number; name:string; level:number; activity:number; players:Player[]}
  export interface Score {pcs:number[]; groups:Group[]}
  export interface Bar {legacy?:boolean;classic?:boolean;window?:number; memory?:Memory; score:Score; seed:number; bpm:number; move:string; mix:number[]}
  export interface Event {channel?:number; beat:number; length:number; pitch:number; patch:Patch; gain:number; group:number; pan:number}
  export const mod = (x:number,n=12) => ((x%n)+n)%n
  export const clamp = (x:number,min:number,max:number) => Math.max(min,Math.min(max,x))
  export function random(seed:number) {
    return () => {
      seed = (Math.imul(seed,1664525)+1013904223)>>>0
      return seed/4294967296
    }
  }
  function player(name:string,role:Player["role"],patch:Patch,octave:number,...pattern:number[]):Player {
    return {name,role,patch,octave,pattern,enabled:true}
  }
  function group(name:string, ...players:Player[]):Group {
    return {name,level:80,activity:80,players}
  }
  export function initial():Score {
    const score:Score={pcs:[0,1,4,5,8,9],groups:[
      group("Strings",player("Viola","Chords","Velvet",4,0,10),player("Cello","Drone","Reed",3,0)),
      group("Woodwinds",player("Flute","Melody","Air",5,3,6,12,14),player("Clarinet","Texture","Reed",4,1,9)),
      group("Percussion",player("Low drum","Pulse","Sub",2,0,7,10),player("Shaker","Pulse","Dust",5,2,5,6,11,14)),
      group("Electronics",player("Crystals","Arpeggio","Glass",5,0,3,6,8,11,14),player("Harp","Arpeggio","Pluck",3,0,4,7,10,13))
    ]}
    identify(score)
    return score
  }
  export const int = (x:number,a:number,b:number)=>Number.isInteger(x)&&x>=a&&x<=b
  const nameOK = (s:string)=>typeof s==="string"&&s.trim().length>0&&s.length<=30
  export function valid(s:Score):boolean {
    return !!s && Array.isArray(s.pcs)&&int(s.pcs.length,1,12)&&
      s.pcs.every((x,i)=>int(x,0,11)&&(!i||x>s.pcs[i-1]))&&
      Array.isArray(s.groups)&&s.groups.length===4&&s.groups.every(g=>g&&nameOK(g.name)&&
        int(g.level,0,100)&&int(g.activity,20,100)&&Array.isArray(g.players)&&int(g.players.length,1,4)&&
        g.players.every(p=>p&&int(p.channel??0,0,16)&&nameOK(p.name)&&roles.includes(p.role)&&patches.includes(p.patch)&&
          int(p.octave,2,6)&&typeof p.enabled==="boolean"&&Array.isArray(p.pattern)&&
          int(p.pattern.length,1,16)&&new Set(p.pattern).size===p.pattern.length&&p.pattern.every(x=>int(x,0,15))))&&
      s.groups.flatMap(g=>g.players).filter(p=>p.enabled).length>=2 && validArrangement(s)
  }
}

