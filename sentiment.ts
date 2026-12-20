namespace SC {
  export interface SentimentPreset {name:string;scores:number[]}
  export function sentiment(pcs:number[],settings:Settings=defaults){
    return (settings.preset?.scores??fifth)[mask(pcs)]
  }
  export function validPreset(p:SentimentPreset){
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

  // The KComplexExplorer classifier assigns +1 only above the neutral band.
  // A gesture within the current field is not a harmonic transition.
  export function transition(from:number[],to:number[],settings:Settings=defaults){
    const a=mask(from),b=mask(to),shared=a&b
    const score=(settings.preset?.scores??fifth)[shared]
    const reason=a===b?"":!shared?"No shared pitches":score>1/3?"":"Intersection sentiment is not positive"
    return {shared,score,reason}
  }
}
