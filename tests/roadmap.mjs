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
