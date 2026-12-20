import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {runInNewContext} from "node:vm"

const bundle=readFileSync(new URL("../conductor.js",import.meta.url),"utf8")
const timers=new Map()
let id=0
const start=fn=>{timers.set(++id,fn);return id}
const SC=runInNewContext(bundle.slice(0,bundle.lastIndexOf("(function (SC)"))+";SC",{
  structuredClone,window:{setInterval:start,setTimeout:start},clearInterval:n=>timers.delete(n)
})
const mix=[1,1,1,1]
const advance=c=>c.advance(true,1,120,mix)
const json=JSON.stringify

test("phrases answer in alternating registers, weave and recall across the bar grid",()=>{
  const s=SC.initial()
  for(const g of s.groups)g.activity=100
  const bars=SC.previewBars(Array(8).fill(s),777,0,90,mix,{})
  for(const p of SC.musicians(s).filter(p=>["Melody","Arpeggio"].includes(p.role))){
    const base=12*(p.octave+1)
    const lines=bars.map(b=>SC.renderWindow(b).memory[p.id].map(e=>e.pitch))
    const [a,answer,weave,recall]=lines
    assert.deepEqual(recall.slice(0,-1),a.slice(0,-1))
    assert.equal(recall.at(-1)%12,a[0]%12)
    assert.notDeepEqual(weave,a)
    for(const [i,x] of answer.entries()){
      if(i)assert.notEqual(x>=base+6,answer[i-1]>=base+6)
      assert.equal(x%12,s.pcs[(s.pcs.indexOf(a[i]%12)+1)%s.pcs.length])
    }
    for(const line of lines)assert.ok(line.every((x,i)=>x!==line[i-1]&&x>=base-6&&x<=base+17))
  }
})

test("single pitch allocations alternate octaves and planner 2 tapes retain their old notes",()=>{
  const s=SC.initial()
  s.pcs=[11]
  s.groups[3].activity=100
  const b=SC.previewBars([s],777,0,90,mix,{})[0]
  const line=SC.renderWindow(b).memory[7]
  assert.ok(line.every((e,i)=>e.pitch%12===11&&(!i||Math.abs(e.pitch-line[i-1].pitch)===12)))
  const d=SC.migrate({...SC.versions,planner:2,settings:{...SC.defaults},tape:[structuredClone(b)]})
  assert.ok(SC.renderWindow(d.tape[0]).memory[7].every(e=>e.pitch===83))
})

test("all models require a positive shared set independently of destination and target",()=>{
  const a=SC.initial(),b=structuredClone(a)
  SC.changeField(b,SC.parseForte("7-35.11"))
  const shared=SC.mask(a.pcs)&SC.mask(b.pcs)
  assert.equal(SC.fullName(SC.pitchesOf(shared)),"4-20.04")
  assert.ok(SC.sentiment(b.pcs)<0)
  assert.equal(SC.transition(a.pcs,b.pcs).reason,"")
  assert.ok(SC.transition(a.pcs,SC.pitchesOf(4095^SC.mask(a.pcs))).reason)
  const scores=Array(4096).fill(1/3)
  scores[SC.mask(b.pcs)]=1
  const settings={...SC.defaults,preset:{name:"Neutral",scores},target:100}
  const m={score:b,title:"Manual",cost:0,weight:1,family:0,detail:""}
  for(const model of Object.keys(SC.models)){
    const c=new SC.Conductor(a,777,[],0,model,42,settings)
    assert.ok(c.snapshot.result.rejected["Intersection sentiment is not positive"])
    assert.ok(c.snapshot.result.pool.length)
    assert.ok(c.snapshot.result.pool.every(x=>SC.mask(x.score.pcs)===SC.mask(a.pcs)))
    assert.equal(c.choose(m,false),false)
    assert.equal(c.choose(m,true),false)
    assert.throws(()=>c.follow([m],false))
    const form=SC.emptyForm()
    form.enabled=true
    form.scenes.push({name:"Blocked",bars:1,forte:"7-35.11",bpm:60,density:100})
    c.setForm(form)
    const bar=advance(c)
    assert.match(bar.move,/Scene held/)
    assert.equal(SC.mask(bar.score.pcs),SC.mask(a.pcs))
  }
  scores[shared]=1/3+1e-6
  assert.equal(SC.transition(a.pcs,b.pcs,settings).reason,"")
  scores[shared]=-1
  assert.ok(SC.transition(a.pcs,b.pcs,settings).reason)
})

test("each search edge checks the actual predecessor, including index and mutation shortcuts",()=>{
  const score=SC.initial(),settings={...SC.defaults,preset:{name:"Blocked",scores:Array(4096).fill(-1)}}
  for(const method of SC.methods){
    const paths=SC.continuations({score,past:[],model:"Uniform",seed:21,revision:0,depth:5,explore:42,settings,method})
    for(const path of paths){
      assert.equal(path.length,5)
      for(const m of path)assert.equal(SC.mask(m.score.pcs),SC.mask(score.pcs))
    }
  }
})

test("fifth scores match the exported rotations and steer identical proposal pools",()=>{
  assert.equal(SC.fifth.length,4096)
  assert.ok(SC.fifth.every(x=>Number.isFinite(x)&&Math.abs(x)<=1))
  assert.equal(SC.sentiment(SC.parseForte("6-20")),1)
  assert.equal(SC.sentiment(SC.parseForte("7-35.11")),-0.8619318604469299)
  const score=SC.initial()
  SC.changeField(score,SC.parseForte("7-35.11"))
  const get=target=>SC.propose(score,777,[],"Sentiment",42,{...SC.defaults,target}).pool
  const low=get(-100),high=get(100)
  assert.equal(json(low.map(m=>m.score)),json(high.map(m=>m.score)))
  assert.ok(low.some((m,i)=>m.weight>high[i].weight))
  assert.ok(low.some((m,i)=>m.weight<high[i].weight))
  const table=Object.fromEntries([...SC.sets.values()].map(({pcs})=>[SC.fullName(pcs),SC.sentiment(pcs)]))
  const data={schemaVersion:1,preset:{schemaVersion:1,name:"Test",snapshot:{predictedSentimentScores:table}}}
  assert.equal(json(SC.importSentiment(data).scores),json(SC.fifth))
  table["6-20.00"]=1.1
  assert.throws(()=>SC.importSentiment(data))
  delete table["6-20.00"]
  assert.throws(()=>SC.importSentiment(data))
  assert.ok(!SC.settingsOK({...SC.defaults,target:101}))
})

test("unequal disjoint row sizes enumerate without mutating on invalid input",()=>{
  const s=SC.initial(),seen=new Set()
  for(let i=0;i<120;i++){
    SC.partition(s,i,[3,1,1,1])
    assert.ok(SC.valid(s))
    assert.equal(s.groups.map(g=>SC.pitchesOf(g.bits).length).join(),"3,1,1,1")
    seen.add(s.groups.map(g=>g.bits).join())
  }
  assert.equal(seen.size,120)
  const before=json(s)
  assert.throws(()=>SC.partition(s,120,[3,1,1,1]))
  assert.throws(()=>SC.partition(s,0,[3,1,1,0]))
  assert.equal(json(s),before)
})

test("scene targets, tempo and density follow the form, hold and release",()=>{
  const c=new SC.Conductor()
  c.resample("Sentiment",42,{...SC.defaults,target:30})
  const form=SC.emptyForm()
  form.enabled=true
  form.loop=false
  form.scenes.push({name:"Fade",bars:3,forte:"",bpm:0,endBpm:60,density:100,endDensity:50,target:-90})
  c.setForm(form)
  const next=()=>c.advance(false,1,120,mix)
  const a=next(),b=next()
  assert.equal(c.effectiveSettings.target,-90)
  c.toggleHold()
  assert.equal(next().bpm,90)
  c.toggleHold()
  const d=next()
  assert.deepEqual([a.bpm,b.bpm,d.bpm],[120,90,60])
  assert.equal(d.score.groups[0].activity,Math.max(20,Math.round(a.score.groups[0].activity/2)))
  assert.equal(next().bpm,120)
  assert.equal(c.effectiveSettings.target,30)
  form.scenes[0].endBpm=141
  assert.throws(()=>c.setForm(form))
})

test("every concrete PCS12 set round trips, inversions preserve T/I and interval vectors",()=>{
  assert.equal(SC.sets.size,4096)
  for(let bits=0;bits<4096;bits++){
    const pcs=SC.pitchesOf(bits)
    assert.equal(SC.mask(SC.parseForte(SC.fullName(pcs))),bits)
    const a=SC.forte(pcs),b=SC.forte(pcs.map(x=>SC.mod(-x)))
    assert.equal(a.iv,b.iv)
    assert.equal(a.id.replace(/[AB]$/,""),b.id.replace(/[AB]$/,""))
    assert.equal(SC.vector(pcs).reduce((a,b)=>a+b),Math.abs(pcs.length*(pcs.length-1)/2))
  }
  assert.equal(SC.parseForte("7-35.11").join(),"0,2,4,5,7,9,11")
  assert.equal(SC.parseForte("3-11A").join(),"0,3,7")
  assert.equal(SC.parseForte("6-20.12"),undefined)
  const z=SC.parseForte("4-Z15A")
  assert.ok(SC.related(z,"Z-related").every(x=>SC.fullName(x).startsWith("4-z29")))
  assert.equal(SC.related(z,"Z-related").length,24)
  assert.equal(SC.related(z,"Subset").length,14)
  assert.equal(SC.related(z,"Superset").length,255)
  assert.equal(SC.mask(SC.related(z,"Complement")[0])^SC.mask(z),4095)
})

test("version 1 fixture replays exactly through a mock renderer and stale timers cannot restart it",()=>{
  const d=SC.migrate(JSON.parse(readFileSync(new URL("./v1.json",import.meta.url),"utf8")))
  assert.equal(d.version,2)
  assert.ok(SC.valid(d.score))
  const r=new SC.MockRenderer(),clock=new SC.Transport(r,()=>d.tape[0],()=>{})
  clock.run()
  const stale=timers.get(clock.timer)
  clock.stop()
  assert.equal(r.voices,0)
  r.events=[]
  clock.run()
  for(;r.ctx.currentTime<3.2;r.ctx.currentTime+=.02)clock.tick()
  assert.equal(json(r.events),json(d.expected))
  clock.stop()
  r.ctx.currentTime=8;stale()
  assert.equal(r.voices,0)
  assert.throws(()=>SC.migrate({...d,planner:99}))
})

test("manual priority, cancellation, stale proposals, hold, conflicting limits and history",()=>{
  const c=new SC.Conductor()
  advance(c)
  const m=c.snapshot.result.choices[2]
  c.choose(m,true);c.choose(m,true)
  assert.equal(c.snapshot.pending,undefined)
  c.choose(m,true)
  assert.equal(advance(c).score,m.score)
  assert.equal(c.choose(m,true),false)
  c.choose(c.snapshot.result.choices[1],true);c.toggleHold()
  assert.equal(advance(c).score,m.score)
  c.toggleHold()
  c.resample("Continuity",42,{...SC.defaults,limit:0})
  assert.equal(c.snapshot.result.choices.length,0)
  assert.ok(c.snapshot.result.rejected["Change limit"])
  assert.equal(advance(c).score,m.score)
  const origin=c.snapshot.forks[0]
  c.choose({...m,revision:c.snapshot.revision,score:origin.score},false)
  assert.equal(c.snapshot.forks.at(-1).parent,origin.id)
})

test("model scores explain the same valid pool",()=>{
  const pools=Object.keys(SC.models).map(m=>SC.propose(SC.initial(),123,[],m,42).pool)
  for(const pool of pools){
    assert.equal(json(pool.map(m=>m.score)),json(pools[0].map(m=>m.score)))
    for(const m of pool)assert.equal(Object.values(m.terms).reduce((a,b)=>a+b),m.cost)
  }
})

test("allocation, inherited constraints, immediate cycles and delayed canon",()=>{
  const s=SC.initial()
  for(const action of ["Divide","Rotate","Reflect"]){
    SC.redistribute(s,action)
    assert.ok(SC.valid(s))
    assert.equal(s.groups.reduce((a,g)=>a|g.bits,0),SC.mask(s.pcs))
  }
  s.groups[0].parent=1;s.groups[1].parent=0
  assert.equal(SC.valid(s),false)
  delete s.groups[0].parent;delete s.groups[1].parent
  const [a,b]=SC.musicians(s)
  Object.assign(a,{source:b.id,relation:"Imitation",delayed:false})
  Object.assign(b,{source:a.id,relation:"Canon",delayed:false})
  assert.equal(SC.valid(s),false)
  b.delayed=true
  assert.ok(SC.valid(s))
  delete a.source
  const c=new SC.Conductor(s)
  const bars=[c.advance(false,1,72,mix),c.advance(false,1,72,mix)]
  const first=SC.renderWindow(bars[0]),second=SC.renderWindow(bars[1])
  assert.equal(first.memory[b.id].length,0)
  assert.equal(second.memory[b.id].length,first.memory[a.id].length)
  assert.equal(json(second.events),json(SC.plan(JSON.parse(json(bars[1])))))
  for(const e of second.events)assert.ok(SC.allocation(s,e.group)&(1<<(e.pitch%12)))
})

test("bounded windows, continuous polymeter, isolated previews and seeded research methods",()=>{
  const c=new SC.Conductor(),s=SC.initial(),p=SC.musicians(s)[0]
  p.rhythm={kind:"Euclidean",period:5,amount:1}
  assert.equal(SC.onsets(p,1,SC.random(4)).join(),"4,9,14")
  for(const kind of SC.rhythms){
    p.rhythm.kind=kind
    const steps=SC.onsets(p,3,SC.random(7))
    assert.ok(steps.length<=16&&steps.every(x=>x>=0&&x<16))
  }
  const before=json(c.snapshot)
  for(const method of SC.methods){
    const q={score:s,past:[],model:"Continuity",seed:33,revision:0,depth:3,explore:50,settings:SC.defaults,method}
    const paths=SC.continuations(q)
    assert.equal(json(paths),json(SC.continuations(q)))
    for(const path of paths){
      assert.equal(path.length,3)
      assert.ok(path.every(m=>SC.valid(m.score)))
      assert.equal(SC.previewBars(path.map(m=>m.score),777,0,72,mix,{}).length,3)
    }
  }
  assert.equal(json(c.snapshot),before)
})

test("free-time onsets in the final lookahead interval survive the next boundary",()=>{
  const s=SC.initial()
  for(const p of SC.musicians(s))p.rhythm={kind:"Free",period:16,amount:16}
  const bar={score:s,seed:33,bpm:140,mix,move:"Free"}
  const r=new SC.MockRenderer(),t=new SC.Transport(r,()=>bar,()=>{})
  t.run()
  const end=t.next
  r.ctx.currentTime=end-.18
  t.tick()
  r.ctx.currentTime=end-.092
  const expected=SC.plan(bar).filter(e=>.045+e.beat*60/140>end-.075)
  assert.ok(expected.length)
  t.tick()
  for(const e of expected)assert.ok(r.events.some(x=>x.beat===e.beat))
  t.stop()
})

test("snapshots stay immutable and failed scoring leaves manual control available",()=>{
  const c=new SC.Conductor()
  const first=c.snapshot
  assert.throws(()=>first.score.pcs.push(7))
  c.resample("missing")
  assert.equal(c.snapshot.result.rejected["Model failed"],1)
  assert.ok(c.choose({score:SC.initial(),title:"Manual"},false))
  assert.equal(first.forks.length,1)
  assert.equal(advance(c).move,"Manual")
})

test("learning is opt-in, ignores cancelled and automatic choices and can be erased",()=>{
  const c=new SC.Conductor()
  c.resample("Continuity")
  c.choose(c.snapshot.result.choices[0],false)
  assert.equal(c.snapshot.preferences.counts.join(),"0,0,0,0")
  c.configureLearning({...SC.neutral(),enabled:true})
  const m=c.snapshot.result.choices[1]
  c.choose(m,true);c.choose(m,true);advance(c);advance(c)
  assert.equal(c.snapshot.preferences.counts.join(),"0,0,0,0")
  c.choose(c.snapshot.result.choices[1],true);advance(c)
  assert.equal(c.snapshot.preferences.counts.join(),"0,1,0,0")
  assert.ok(c.snapshot.result.pool.some(m=>m.terms.preference>0))
  c.configureLearning(SC.neutral())
  assert.equal(c.snapshot.preferences.counts.join(),"0,0,0,0")
})
test("polynomial maps are bijective over every supported cycle, including composite moduli",()=>{
  const rng=SC.random(987)
  for(let n=1;n<=64;n++){
    const a=SC.randomPolynomial(n,rng)
    const p=SC.polynomial(n,a)
    assert.equal(new Set(p).size,n)
    p.forEach((y,x)=>assert.equal(y,Number(a.reduceRight((s,c)=>s*BigInt(x)+BigInt(c),0n)%BigInt(n))))
  }
  assert.equal(SC.polynomial(16,[0,0,1]),undefined)
  assert.equal(SC.polynomial(16,[0,1,2]).join(),"0,3,10,5,4,7,14,9,8,11,2,13,12,15,6,1")
  assert.equal(SC.polynomial(5,[-1,-1]).join(),"4,3,2,1,0")
  const s=SC.initial(),p=SC.musicians(s)[0]
  p.rhythm={kind:"Polynomial",period:7,amount:3,coefficients:[0,0,0,0,0,1]}
  assert.ok(SC.valid(s))
  assert.equal(SC.onsets(p,0,rng).join(),"0,1,4,7,8,11,14,15")
  assert.equal(SC.onsets(p,1,rng).join(),"2,5,6,9,12,13")
  p.rhythm.coefficients=[0,0,1]
  assert.equal(SC.valid(s),false)
})

test("all balanced hexachord allocations and extreme Lehmer ranks round-trip",()=>{
  const counts=SC.balanced(6),s=SC.initial()
  assert.equal(SC.wordCount(counts),180)
  const seen=new Set()
  for(let i=0;i<180;i++){
    SC.partition(s,i)
    assert.ok(SC.valid(s))
    seen.add(s.groups.map(g=>g.bits).join())
    assert.equal(SC.wordRank(SC.wordAt(counts,i),counts),i)
  }
  assert.equal(seen.size,180)
  const symbols=Array(16).fill(1)
  for(const n of [0,897196,SC.factorial(16)-1])
    assert.equal(SC.wordRank(SC.wordAt(symbols,n),symbols),n)
  assert.throws(()=>SC.wordAt(counts,180))
})

test("looping form, per-section rules, Hold, manual priority and replay",()=>{
  const f=SC.emptyForm()
  f.enabled=true
  f.scenes=[{name:"A",bars:2,forte:"6-20",bpm:50,density:50},{name:"B",bars:1,forte:"7-35.11",bpm:90,density:100}]
  f.rules[0]={kind:"Polynomial",every:2,chance:100}
  const c=new SC.Conductor()
  c.setForm(f)
  const play=()=>c.advance(false,1,72,mix)
  const b=play()
  assert.equal(b.bpm,50)
  assert.equal(b.score.groups[0].activity,40)
  assert.equal(c.snapshot.score.groups[0].activity,80)
  c.toggleHold()
  assert.equal(json(play().score),json(b.score))
  assert.equal(c.snapshot.position,1)
  c.toggleHold()
  assert.equal(json(play().score),json(b.score))
  const next=play()
  assert.equal(SC.fullName(next.score.pcs),"7-35.11")
  assert.equal(next.bpm,90)
  assert.equal(json(SC.plan(next)),json(SC.plan(JSON.parse(json(next)))))
  const move=c.snapshot.result.choices[1]
  c.choose(move,true)
  assert.equal(play().move,move.title)
  assert.equal(SC.fullName(play().score.pcs),"6-20.00")
  f.scenes[0].forte="invalid"
  assert.throws(()=>c.setForm(f))
})

test("standard MIDI tempo, channel, retrigger, silent mix and end of track",()=>{
  const score=SC.initial(),b={score,bpm:120,seed:777,mix}
  const e={channel:16,pitch:60,gain:.8,beat:0,length:2,group:0}
  const notes=SC.midiNotes(b,[e,e,{...e,beat:1},{...e,channel:0},{...e,beat:3}])
  assert.equal(notes.map(x=>x.end).join(),"1,3,4")
  assert.equal(notes[0].ch,15)
  assert.equal(SC.midiNotes({...b,mix:[0,0,0,0]}).length,0)
  const data=Buffer.from(SC.midiFile([b,{...b,bpm:60}]))
  assert.equal(data.toString("ascii",0,4),"MThd")
  assert.equal(data.readUInt16BE(12),480)
  assert.equal(data.readUInt32BE(18),data.length-22)
  assert.ok(data.includes(Buffer.from([255,81,3,7,161,32])))
  assert.ok(data.includes(Buffer.from([255,81,3,15,66,64])))
  assert.equal(data.subarray(-3).toString("hex"),"ff2f00")
})

test("pairwise preference learning is bounded, inspectable and resettable",()=>{
  const c=new SC.Conductor()
  c.resample("Continuity")
  c.configureLearning({...SC.neutral(),enabled:true})
  c.choose(c.snapshot.result.choices[0],false)
  assert.ok(c.snapshot.preferences.weights.some(x=>x!==0))
  assert.ok(c.snapshot.result.pool.some(m=>m.terms.learned!==0))
  assert.ok(!SC.preferencesOK({...c.snapshot.preferences,weights:[Infinity]}))
  c.configureLearning(SC.neutral())
  assert.equal(c.snapshot.preferences.weights,undefined)
})
