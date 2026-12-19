import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {runInNewContext} from "node:vm"

// Load only headless code, before the DOM entry point.
const bundle=readFileSync(new URL("../conductor.js",import.meta.url),"utf8")
const core=bundle.slice(0,bundle.lastIndexOf("(function (SC)"))
const {initial,valid,plan,propose,sample,random,harmonic,Transport}=runInNewContext(core+"\nSC",{structuredClone})
const bar=(score,seed=45,bpm=72)=>({score,seed,bpm,move:"Test",mix:[1,1,1,1]})
const json=JSON.stringify

test("eight musicians, T/I class and well-formed score",()=>{
  const s=initial()
  assert.equal(s.groups.flatMap(g=>g.players).length,8)
  assert.ok(valid(s))
  for(let t=0;t<12;t++)assert.equal(harmonic(s.pcs.map(x=>(t-x+12)%12))[0],"6-20")
  assert.equal(valid({...s,pcs:[0,1,1]}),false)
  s.groups[2].players[0].pattern=[16]
  assert.equal(valid(s),false)
})

test("repeatable proposals, no score mutation and normalized relative preference",()=>{
  const s=initial(),before=json(s)
  const get=(m,e)=>propose(s,100,[],m,e)
  assert.equal(json(get("Uniform",42)),json(get("Uniform",42)))
  assert.ok(get("Uniform",42).pool.every(m=>m.weight===1))
  const low=get("Boltzmann",0).pool,high=get("Boltzmann",100).pool
  assert.ok(low.every((m,i)=>m.weight>0&&m.weight<high[i].weight))
  assert.equal(json(s),before)
})

for(const model of ["Uniform","Boltzmann","Continuity","Novelty","Sentiment"])test(model+" · 1800 bars at 120 BPM, one hour of symbolic playback",()=>{
  let s=initial()
  const past=[],rng=random(718),titles=new Set()
  for(let i=0;i<1800;i++){
    const {choices,pool}=propose(s,i*777,past,model,60)
    pool.forEach(m=>titles.add(m.title))
    assert.equal(new Set(choices.map(m=>json(m.score))).size,4)
    assert.ok(choices.every(m=>valid(m.score)))
    past.push(s)
    if(past.length>128)past.shift()
    s=sample(choices,rng).score
    const b=bar(s,i,120),events=plan(b)
    assert.ok(events.length>0)
    assert.equal(json(events),json(plan(JSON.parse(json(b)))))
    for(const e of events){
      assert.ok(s.pcs.includes(e.pitch%12))
      assert.ok(e.beat>=0&&e.beat<4&&e.length>0&&e.pitch<128)
    }
  }
  assert.ok(titles.has("Partition"))
  assert.ok(titles.has("Polynomial"))
  assert.ok(titles.size>=15)
})

test("lookahead schedules each onset once across tempo changes and skips missed events",()=>{
  const bars=[bar(initial(),1,140),bar(initial(),2,60),bar(initial(),3,35)]
  const actual=[],ctx={currentTime:0}
  const synth={ctx,mix(){},play(e,t){actual.push([e.pitch,t])}}
  let index=0
  const clock=new Transport(synth,()=>bars[index++],()=>{})
  clock.next=.04
  // Finish inside bar two, before the lookahead reaches bar three.
  for(;ctx.currentTime<5.6;ctx.currentTime+=.021)clock.tick()
  const expected=bars.slice(0,2).flatMap((b,i)=>plan(b).map(e=>[e.pitch,.04+(i?240/140:0)+e.beat*60/b.bpm]))
  assert.equal(actual.length,expected.length)
  actual.forEach(([pitch,time],i)=>{
    assert.equal(pitch,expected[i][0])
    assert.ok(Math.abs(time-expected[i][1])<1e-9)
  })
  ctx.currentTime=30
  clock.tick()
  assert.equal(index,3)
  assert.ok(actual.at(-1)[1]>=30)
})


