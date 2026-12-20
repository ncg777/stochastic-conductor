declare function createEngine():typeof SC
namespace SC {
  const html=(id:string,s:string)=>{$(id).innerHTML=s}
  const label=(id:string,s:string)=>{$(id).textContent=s}
  const click=(id:string,fn:()=>void)=>{$(id).onclick=fn}
  const esc=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;")
  const dialog=document.querySelector("dialog")!
  const model=()=>input("model").value as Model
  const value=(id:string)=>Number(input(id).value)
  const auto=()=>$("auto").getAttribute("aria-checked")==="true"
  const rate=()=>value("rate")
  let settings:Settings={...defaults}
  let engine=new Conductor()
  let {score,past,pending,seed,round,bar,age,move,hold,result}=engine.snapshot
  function sync(){
    ;({score,past,pending,seed,round,bar,age,move,hold,result}=engine.snapshot)
  }
  let previewToken=0,playToken=0
  let synth:Synth,clock:Transport,preview:Transport|undefined,previewSynth:Synth
  let playing=false,recording=false,replaying=false,tape:Bar[]=[],replayIndex=0
  let current:Bar|undefined,muted=false
  let message=0
  const mutes=new Set<number>(),solos=new Set<number>(),opened=new Set<number>()
  const mix=()=>score.groups.map((_,i)=>Number(!mutes.has(i)&&(!solos.size||solos.has(i))))
  function notify(msg:string){
    label("toast",msg)
    clearTimeout(message)
    message=window.setTimeout(()=>label("toast",""),3000)
  }
  function modal(title:string,body:string){
    label("heading",title)
    html("content",body)
    if(!dialog.open){dialog.showModal();dialog.scrollTop=0}
  }
  function intersectionText(from:number[],to:number[]){
    if(mask(from)===mask(to))return "Same field"
    const {shared,score:prediction,reason}=transition(from,to,settings)
    if(!shared)return "Blocked - "+reason
    return "Intersection "+fullName(pitchesOf(shared))+" / "+prediction.toFixed(4)+(reason?" (blocked)":" (positive)")
  }
  function choose(m:Move){
    if(replaying)return notify("Stop replay before conducting")
    endPreview()
    if(transition(score.pcs,m.score.pcs,settings).reason)return notify(intersectionText(score.pcs,m.score.pcs))
    if(!engine.choose(m,playing))return notify("Score changed. Select again.")
    sync();cards();groups();state()
    dirty=true
  }
  function state(){
    const s=replaying&&current?current.score:score
    const {form,position}=engine.snapshot
    const active=sceneAt(form,Math.max(0,position-1))
    label("sceneInfo",replaying?"Replay":active?active.scene.name+" · "+(active.offset+1)+"/"+active.scene.bars+" · "+sceneValues(active.scene,active.offset,tempoValue()).bpm+" BPM":form.enabled?"Section rules on":"")
    const [,title]=harmonic(s.pcs)
    label("forte",fullName(s.pcs))
    label("set",title)
    html("pitches",s.pcs.map(x=>"<span>"+notes[x]+"</span>").join(""))
    label("voices",s.groups.flatMap(g=>g.players).filter(p=>p.enabled).length+" musicians")
    label("transition",pending?"Queued · "+pending.title:replaying?current!.move:move)
    const remaining=Math.max(1,rate()-age+(playing?1:0))
    label("counter",replaying?replayIndex+" / "+tape.length:pending?"Next bar":hold?"Holding":auto()?"Auto in "+remaining+(remaining===1?" bar":" bars"):"Manual")
    label("foot",recording?"Recording · "+tape.length+" bars":tape.length?"Session · "+tape.length+" recorded bars":"Seed "+seed+"  /  Web Audio")
    html("play",icon(playing?"pause":"play",22))
    $("play").setAttribute("aria-label",playing?"Pause":"Play")
    $("status").classList.toggle("on",playing)
    $("status").lastElementChild!.textContent=replaying?"Replay":playing?"Playing":bar?"Paused":"Ready"
    $("record").classList.toggle("on",recording)
    input("back").disabled=!past.length||replaying
    $("hold").classList.toggle("on",hold)
    $("hold").setAttribute("aria-pressed",String(hold))
  }
  function cards(){
    html("cards",!result.choices.length?"<p>No qualifying moves. Open Lab to adjust constraints.</p>":result.choices.map((m,i)=>`<div style="background:var(--c${i})" class="card ${pending===m?"chosen":""}">
      <button id="choice${i}" class="choice" ${replaying?"disabled":""}><kbd>${pending===m?icon("check",16):i+1}</kbd>${art(m.family)}<strong>${m.title}</strong><span class="detail">${model()==="Sentiment"?fullName(m.score.pcs)+" / "+sentiment(m.score.pcs,settings).toFixed(2)+" &middot; ":""}${esc(m.detail)}</span></button>
      <button class="listen" id="listen${i}" title="Preview one bar" aria-label="Preview ${m.title}">${icon("listen")}</button></div>`).join(""))
    result.choices.forEach((m,i)=>{
      click("choice"+i,()=>choose(m))
      click("listen"+i,()=>audition(m,i))
    })
  }
  function groups(){
    const s=replaying&&current?current.score:score
    html("groups",s.groups.map((g,i)=>`<div class="row"><div class="group">
      <button class="expand" id="expand${i}" aria-expanded="${opened.has(i)}"><span class="badge" style="background:var(--c${i})">${icon("g"+i,23)}</span>
      <span class="track">${esc(g.name)}<span id="bars${i}" class="bars">${repeat(16,()=>"<i></i>")}</span></span></button>
      ${["M","S"].map((k,j)=>`<button id="${k+i}" class="${(j?solos:mutes).has(i)?"active":""}" title="${j?"Solo":"Mute"} ${esc(g.name)}">${k}</button>`).join("")}</div>
      ${opened.has(i)?g.players.map((p,j)=>`<div class="player">${esc(p.name)} · ${p.patch}<button id="p${i}${j}" class="${p.enabled?"active":""}">${p.enabled?"On":"Off"}</button></div>`).join(""):""}</div>`).join(""))
    s.groups.forEach((g,i)=>{
      click("expand"+i,()=>{opened.has(i)?opened.delete(i):opened.add(i);groups()})
      for(const [k,set] of [["M",mutes],["S",solos]] as const) click(k+i,()=>{
        if(replaying) return notify("Recorded mix is playing")
        set.has(i)?set.delete(i):set.add(i)
        midi.panic();synth?.mix(mix())
        groups()
      })
      if(opened.has(i)) g.players.forEach((p,j)=>click("p"+i+j,()=>{
        if(replaying)return notify("Stop replay before editing")
        const next=structuredClone(score)
        next.groups[i].players[j].enabled=!p.enabled
        if(!valid(next)) return notify("Keep at least two musicians active")
        choose({score:next,title:"Voice change",detail:p.name,family:2,cost:0,weight:1})
      }))
    })
  }

  function nextBar():Bar|undefined {
    if(replaying){
      if(replayIndex>=tape.length)return
      current=tape[replayIndex++]
      bar=replayIndex
      groups()
    }else{
      current=engine.advance(auto(),rate(),tempoValue(),mix(),editing)
      const old=result
      sync()
      if(old!==result){cards();groups()}
      if(recording){
        tape.push(current)
        if(tape.length>=8192){recording=false;notify("Recording complete · 8192 bars")}
      }
    }
    state()
    return current
  }
  function volume(){
    const v=value("volume")
    if(synth) synth.master.gain.setTargetAtTime(muted?0:v/100,synth.ctx.currentTime,.012)
    if(previewSynth) previewSynth.master.gain.value=muted?0:v/100*(playing?.52:1)
    label("vol",(muted?0:v)+"%")
    input("volume").style.setProperty("--fill",v+"%")
    $("mute").style.opacity=muted?".4":"1"
  }
  function endPreview(){
    previewToken++
    if(preview)preview.stop()
    else previewSynth?.reset()
    preview=undefined
    document.querySelectorAll(".listen").forEach(el=>el.innerHTML=icon("listen"))
  }
  async function audition(m:Move,i:number){
    const toggle=!!preview&&$("listen"+i).dataset.preview==="yes"
    endPreview()
    if(toggle) return
    const expected=previewToken+1
    await previewScores([m.score])
    if(expected!==previewToken)return
    if(!preview||!$("listen"+i))return
    result.choices.forEach((_,k)=>$("listen"+k).dataset.preview=i===k?"yes":"no")
    html("listen"+i,icon("stop"))
  }
  async function previewScores(scores:Score[]){
    await previewBarsOnly(previewBars(scores,seed,bar,tempoValue(),mix(),engine.snapshot.memory))
  }
  async function previewBarsOnly(bars:Bar[]){
    endPreview()
    const token=previewToken
    previewSynth??=new Synth()
    await previewSynth.ctx.resume()
    if(token!==previewToken)return
    volume()
    preview=new Transport(previewSynth,()=>bars.shift(),endPreview)
    preview.run()
  }
  async function start(){
    const token=++playToken
    endPreview()
    synth??=new Synth()
    await synth.ctx.resume()
    if(playing||token!==playToken)return
    volume()
    playing=true
    clock=new Transport(synth,nextBar,()=>stop(true),synth.ctx,midi)
    clock.run()
    state()
  }
  function stop(reset:boolean){
    endPreview()
    playToken++
    clock?.stop()
    if(!clock)midi.panic()
    playing=false
    if(reset||replaying){
      engine.rewind();sync()
      recording=replaying=false
      bar=age=replayIndex=0
      current=undefined
      groups()
      cards()
    }
    state()
  }
  function resample(){
    if(replaying)return
    engine.resample(model(),value("explore"),settings)
    endPreview();sync();cards()
    state()
  }
  let editing=false
  dialog.addEventListener("close",()=>{editing=false;cancelSearch();endPreview()})
  function configure(){
    if(replaying)return notify("Stop replay to edit the orchestra")
    editing=true
    const draft=structuredClone(pending?.score??score)
    let nextId=Math.max(...musicians(draft).map(p=>p.id!))+1
    const options=(a:readonly string[],v:string)=>a.map(x=>`<option ${x===v?"selected":""}>${x}</option>`).join("")
    function draw(){
      modal("Configure orchestra",`<p>Each musician inherits the harmonic field and section activity. Automatic decisions wait while you edit.</p>
      <fieldset><legend>Harmonic field · select a Forte number</legend>
        <output id="intersection"></output>
        <div id="picker"></div><div class="config">${notes.map((name,i)=>`<button id="pc${i}" class="pitch" aria-pressed="${draft.pcs.includes(i)}">${name}</button>`).join("")}</div>
        <div class="config"><strong id="collection"></strong>
        <button id="hex" class="plain">6-20</button><button id="diatonic" class="plain">7-35</button>
        <button id="lower" class="plain">−1</button><button id="raise" class="plain">+1</button></div>
      </fieldset>
      <div id="permutations"></div><div id="matrix"></div>
      ${draft.groups.map((g,i)=>`<fieldset><div class="config">
        <input aria-label="Section name" type="text" maxlength="30" id="name${i}" value="${esc(g.name)}">
        <label>Level <input type="number" id="level${i}" value="${g.level}" min="0" max="100"></label>
        <label>Activity <input type="number" id="activity${i}" value="${g.activity}" min="20" max="100"></label>
        <button id="add${i}" class="plain" ${g.players.length>=4?"disabled":""}>+ Musician</button></div>
        ${g.players.map((p,j)=>`<div class="config">
        <input id="on${i}${j}" type="checkbox" aria-label="Enabled" ${p.enabled?"checked":""}>
        <input type="text" aria-label="Musician name" maxlength="30" id="n${i}${j}" value="${esc(p.name)}">
        <select aria-label="Instrument" id="patch${i}${j}">${options(patches,p.patch)}</select>
        <select aria-label="Behaviour" id="role${i}${j}">${options(roles,p.role)}</select>
        <label>MIDI <input type="number" title="Channel 1–16, 0 disables MIDI" min="0" max="16" id="ch${i}${j}" value="${p.channel??(i*4+j+1)}"></label>
        <label>Oct <input id="oct${i}${j}" type="number" min="2" max="6" value="${p.octave}"></label>
        <button id="remove${i}${j}" aria-label="Remove" ${g.players.length===1?"disabled":""}>${icon("close")}</button></div><div id="parts${i}${j}"></div>`).join("")}</fieldset>`).join("")}
        <div class="applyBar"><div id="error" role="alert"></div><button class="plain" id="hearDraft">Preview 2 bars</button><button class="primary" id="apply">Apply orchestra</button></div>`)
      const updateOrder=permutationPanel(draft,pitches)
      function pitches(pcs:number[]){
        if(!pcs.length)return label("error","Keep at least one pitch.")
        label("error","")
        changeField(draft,pcs.sort((a,b)=>a-b))
        notes.forEach((_,i)=>$("pc"+i).setAttribute("aria-pressed",String(pcs.includes(i))))
        label("collection",fullName(pcs)+" · "+harmonic(pcs)[1]+" / Sentiment "+sentiment(pcs,settings).toFixed(3))
        label("intersection",intersectionText(score.pcs,pcs))
        picker(draft,pitches)
        matrix(draft);updateOrder()
      }
      pitches(draft.pcs)
      notes.forEach((_,i)=>click("pc"+i,()=>pitches(draft.pcs.includes(i)?draft.pcs.filter(x=>x!==i):[...draft.pcs,i])))
      click("hex",()=>pitches(initial().pcs))
      click("diatonic",()=>pitches([0,2,4,5,7,9,11]))
      click("lower",()=>pitches(draft.pcs.map(x=>mod(x-1))))
      click("raise",()=>pitches(draft.pcs.map(x=>mod(x+1))))
      draft.groups.forEach((g,i)=>{
        g.players.forEach((p,j)=>parts(draft,p,"parts"+i+j))
        click("add"+i,()=>{
          if(!readField())return
          read()
          g.players.push({...structuredClone(g.players[0]),id:nextId++,channel:undefined,name:"Voice "+(g.players.length+1)})
          draw()
        })
        g.players.forEach((p,j)=>click("remove"+i+j,()=>{
          if(!readField())return
          read()
          g.players.splice(j,1)
          for(const other of musicians(draft))if(other.source===p.id)delete other.source
          draw()
        }))
      })
      click("hearDraft",()=>{if(!readField())return;read();if(valid(draft))previewScores([draft,draft]);else label("error","Check allocation, rhythms and dependencies.")})
      function readField(){
        const pcs=parseForte(input("number").value)
        if(!pcs?.length){label("error","Select a valid nonempty Forte number.");return false}
        if(mask(pcs)!==mask(draft.pcs))pitches(pcs)
        return true
      }
      click("apply",()=>{
        if(!readField())return
        read()
        if(!valid(draft))return label("error","Check polynomial permutations, coverage, parent cycles, rhythm amounts, immediate dependencies and ranges. Keep two musicians enabled.")
        if(transition(score.pcs,draft.pcs,settings).reason)return label("error",intersectionText(score.pcs,draft.pcs))
        choose({title:"Orchestra edit",score:draft,family:2,weight:1,cost:0,detail:""})
        dialog.close()
      })
    }
    function read(){
      draft.groups.forEach((g,i)=>{
        g.name=input("name"+i).value
        g.level=value("level"+i)
        g.activity=value("activity"+i)
        g.players.forEach((p,j)=>{
          p.name=input("n"+i+j).value
          p.enabled=input("on"+i+j).checked
          p.channel=value("ch"+i+j)
          p.octave=value("oct"+i+j)
          p.role=input("role"+i+j).value as Player["role"]
          p.patch=input("patch"+i+j).value as Patch
        })
      })
    }
    draw()
  }
  let worker:Worker|undefined,deadline=0
  function cancelSearch(){worker?.terminate();worker=undefined;clearTimeout(deadline)}
  function search(){
    cancelSearch()
    const revision=engine.snapshot.revision
    const q:Search={score,past:past.slice(-16),model:model(),explore:value("explore"),seed:(seed+round*7919)>>>0,
      revision,settings:engine.effectiveSettings,preferences:engine.snapshot.preferences,method:input("method").value as Search["method"],depth:value("depth")}
    const fail=()=>{cancelSearch();label("paths","Search unavailable or timed out. Live choices remain available.")}
    label("paths","Comparing two paths…")
    try{
      const url=URL.createObjectURL(new Blob([createEngine.toString(),"\nconst engine=createEngine();onmessage=e=>postMessage(engine.continuations(e.data))"],{type:"text/javascript"}))
      try{worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
      worker.onerror=fail
      deadline=window.setTimeout(fail,2500)
      worker.onmessage=({data}:{data:Move[][]})=>{
        cancelSearch()
        if(revision!==engine.snapshot.revision)return label("paths","Score changed. Compare again.")
        html("paths",data.map((path,i)=>path.length?`<p>${path.map(m=>esc(m.title)+" ("+fullName(m.score.pcs)+")").join(" → ")}</p>
          <div class="actions"><button id="try${i}" class="plain">Hear ${i?"B":"A"}</button>
          <button id="take${i}" class="primary">Conduct ${i?"B":"A"}</button></div>`:"<p>No matching path</p>").join(""))
        data.forEach((path,i)=>{
          if(!path.length)return
          click("try"+i,()=>previewScores(path.map(m=>m.score)))
          click("take"+i,()=>{
            if(engine.snapshot.revision!==revision||replaying)return label("paths","Score changed or replay active.")
            choose(path[0]);engine.follow(path.slice(1),!playing);dialog.close()
          })
        })
      }
      worker.postMessage(q)
    }catch{fail()}
  }
  function download(blob:Blob,name:string){
    const a=document.createElement("a")
    a.href=URL.createObjectURL(blob);a.download=name;a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),5000)
  }
  function lab(){
    if(replaying)return notify("Stop replay to use the Lab")
    cancelSearch()
    const total=result.choices.reduce((a,m)=>a+m.weight,0)
    const fields={limit:"Maximum change %",common:"Minimum common tones",novelty:"Avoid last N scores",diversity:"Diversity %",budget:"Evaluation budget"}
    const keys=Object.keys(fields) as (keyof typeof fields)[]
    const forks=engine.snapshot.forks.slice().reverse()
    const displayed=result,preferences=engine.snapshot.preferences
    modal("Branching lab",`<p>${model()} · Seed ${seed} · Round ${round} · ${result.pool.length} valid proposals</p>
      <fieldset><legend>Harmonic transitions &middot; all models</legend>
      <p>Changing the field requires shared pitches. Their intersection must score above 1/3 in the active preset.</p>
      <div class="config">
      <button class="plain" id="loadMood">Import KComplexExplorer preset</button>
      <input type="file" accept=".json" id="moodFile" hidden>
      <button class="plain" id="useFifth">Use fifth</button></div>
      <p id="moodInfo">${esc(settings.preset?.name??"fifth")} &middot; ${fullName(score.pcs)} scores ${sentiment(score.pcs,settings).toFixed(3)}.
      </p></fieldset>
      <fieldset><legend>Personality</legend>
      <p>Only the Sentiment model ranks destinations by target (-100 to +100). Scene targets override this value.</p>
      <div class="config"><label>Sentiment target <input id="targetMood" type="number" min="-100" max="100" required value="${settings.target??100}"></label>
      ${keys.map(k=>`<label>${fields[k]} <input type="number" id="opt${k}" min="${bounds[k][0]}" max="${bounds[k][1]}" value="${settings[k]}"></label>`).join("")}</div>
      <div class="actions"><button class="primary" id="update">Apply &amp; resample</button><button class="plain" id="resetOptions">Defaults</button>
      <button class="plain" id="preset">Save personality</button><button class="plain" id="restore">Load</button><input type="file" id="presetFile" accept=".json" hidden></div>
      <label><input type="checkbox" id="learn" ${preferences.enabled?"checked":""}> Learn from committed card choices for Continuity</label>
      <div class="actions">${["Harmony","Rhythm","Texture","Register"].map((name,i)=>name+" "+preferences.counts[i]).join(" · ")} <button class="plain" id="forget">Forget choices</button></div>
      <p>Learned weights · positive values favor larger features. ${traits.map((k,i)=>k+" "+(preferences.weights?.[i]??0).toFixed(3)).join(" · ")}</p>
      <div id="problem" role="alert"></div>
      <p>${Object.entries(result.rejected).map(([k,v])=>k+" × "+v).join(" · ")||"No rejections"}</p></fieldset>
      <fieldset><legend>Forks &amp; lookahead</legend>
      <div class="config"><select aria-label="History" id="fork">${forks.map((f,i)=>`<option value="${i}">#${f.id} ${f.parent>=0?"← "+f.parent:""} · ${esc(f.title)} · ${fullName(f.score.pcs)}</option>`).join("")}</select>
      <button class="plain" id="reopen">Reopen fork</button></div>
      <div class="config"><select id="method" aria-label="Search method">${methods.map(m=>"<option>"+m+"</option>").join("")}</select>
      <label>Bars <input id="depth" type="number" min="1" max="8" value="4"></label>
      <button class="primary" id="compare">Compare paths</button><button class="plain" id="cancelSearch">Cancel</button></div><div id="paths"></div></fieldset>
      <p>Late events or boundaries ${clock?.late??0} · Peak sources ${clock?.peak??0} · Outstanding ${synth?.voices??0}</p>
      <div class="actions"><button class="plain" id="simulate">Simulate 1,000 Auto draws</button><button class="plain" id="worklet">Audition wavetable</button></div>
      <p id="simulation"></p>
      <p>Auto samples the displayed finalists. ${model()==="Uniform"?"Equal weights.":"Weight = exp(−cost / "+(.07+value("explore")*.0093).toFixed(3)+")."} Expand a proposal for features and cost contributions.</p>
      <div class="scroll"><table><thead><tr><th>Proposal</th><th>Change</th><th>Cost</th><th>Auto</th></tr></thead><tbody>
      ${[...result.choices,...result.pool.filter(m=>!result.choices.includes(m))].map(m=>`<tr><td><details><summary>${m.title}</summary>
      ${fullName(m.score.pcs)} sentiment ${sentiment(m.score.pcs,settings).toFixed(4)}<br>${intersectionText(score.pcs,m.score.pcs)}<br>${Object.entries(m.features!).map(([k,v])=>k+" "+v).join(", ")}<br>Cost · ${Object.entries(m.terms!).map(([k,v])=>k+" "+v.toFixed(3)).join(" + ")}</details></td>
      <td>${esc(m.detail)}</td><td>${m.cost.toFixed(2)}</td><td>${result.choices.includes(m)?(100*m.weight/total).toFixed(1)+"%":"–"}</td></tr>`).join("")}</tbody></table></div>`)
    const read=()=>({...Object.fromEntries(keys.map(k=>[k,value("opt"+k)])),
      target:input("targetMood").valueAsNumber,preset:settings.preset}) as Settings
    const update=(x:Settings)=>{
      if(!settingsOK(x))return label("problem","Check parameter ranges.")
      settings=x;resample();lab()
    }
    function preferencesChanged(p:Preferences){
      engine.configureLearning(p);sync();cards();state();lab()
    }
    input("learn").onchange=()=>preferencesChanged({...preferences,enabled:input("learn").checked})
    click("forget",()=>preferencesChanged(neutral()))
    click("update",()=>update(read()))
    click("useFifth",()=>update({...read(),preset:undefined}))
    click("loadMood",()=>input("moodFile").click())
    input("moodFile").onchange=async e=>{
      const picker=e.target as HTMLInputElement,file=picker.files?.[0]
      if(!file)return
      picker.value=""
      try{
        if(file.size>16*1024*1024)throw Error()
        const preset=importSentiment(JSON.parse(await file.text()))
        if(picker.isConnected&&dialog.open)update({...read(),preset})
      }catch{
        if(picker.isConnected)label("problem","Choose a trained KComplexExplorer v1 preset under 16 MB with all 4096 scores.")
      }
    }
    click("resetOptions",()=>update({...defaults}))
    click("preset",()=>{
      if(!settingsOK(read()))return label("problem","Check parameter ranges.")
      download(new Blob([JSON.stringify({version:1,model:model(),explore:value("explore"),settings:read()})]),"personality.json")
    })
    click("restore",()=>input("presetFile").click())
    input("presetFile").onchange=async()=>{
      try{
        const p=JSON.parse(await input("presetFile").files![0].text())
        if(p.version!==1||!Object.hasOwn(models,p.model)||!int(p.explore,0,100)||!settingsOK(p.settings))throw Error()
        input("model").value=p.model;input("explore").value=p.explore;exploration();update(p.settings)
      }catch{label("problem","Invalid personality.")}
    }
    click("simulate",()=>{
      const rng=random(seed^round),counts=displayed.choices.map(()=>0)
      if(counts.length)for(let i=0;i<1000;i++)counts[displayed.choices.indexOf(sample(displayed.choices,rng))]++
      label("simulation",counts.map((x,i)=>displayed.choices[i].title+" "+x).join(" · ")||"No qualifying moves")
    })
    click("reopen",()=>{
      const f=forks[value("fork")]
      choose({score:f.score,title:"Fork "+f.id,family:3,weight:1,cost:0,detail:""})
      dialog.close()
    })
    click("compare",search)
    click("cancelSearch",()=>{cancelSearch();endPreview();label("paths","")})
    click("worklet",async()=>{
      try{
        previewSynth??=new Synth()
        await previewSynth.ctx.resume()
        volume()
        await wavetable(previewSynth.ctx,previewSynth.buses[0],60+score.pcs[0])
      }catch{label("simulation","AudioWorklet unavailable. Try a secure browser origin.")}
    })
  }

  let bookmarks:Score[]=[]
  function openForm(){
    if(replaying)return notify("Stop replay to edit form")
    editing=true
    const f=structuredClone(engine.snapshot.form)
    const scene=():Scene=>({name:"Scene "+(f.scenes.length+1),bars:8,forte:fullName(score.pcs),bpm:0,density:100})
    function read(){
      f.enabled=input("enableForm").checked
      f.loop=input("loopForm").checked
      f.scenes.forEach((x,i)=>{
        x.name=input("scene"+i).value.trim()
        x.bars=value("length"+i)
        x.forte=input("target"+i).value.trim()
        x.bpm=value("tempo"+i)
        x.density=value("density"+i)
        for(const k of ["endBpm","endDensity","target"] as const){
          const field=input("scene"+k+i)
          x[k]=field.value===""&&!field.validity.badInput?undefined:field.valueAsNumber
        }
      })
      f.rules.forEach((x,i)=>{
        x.kind=input("motion"+i).value as SectionRule["kind"]
        x.every=value("every"+i)
        x.chance=value("chance"+i)
      })
    }
    function timeline(){
      const length=f.scenes.reduce((n,x)=>n+x.bars,0)
      label("formLength",length+" bars"+(f.loop?" · looping":""))
      html("timeline",f.scenes.map((x,i)=>`<span style="flex:${clamp(x.bars,1,1024)};background:var(--c${i%4})" title="${esc(x.name)}">${esc(x.name)}</span>`).join(""))
    }
    function draw(){
      modal("Musical form",`<div class="config"><label><input type="checkbox" id="enableForm" ${f.enabled?"checked":""}> Enable form</label>
        <label><input type="checkbox" id="loopForm" ${f.loop?"checked":""}> Loop</label><b id="formLength"></b></div>
        <div id="timeline"></div>
        <p>Leave Forte blank to continue the field. BPM 0 follows the transport. End values ramp by bar from first to last. Blank ends stay constant. Mood sets the Sentiment target (-100 to 100) for Auto within a scene. Blank inherits Lab. If the intersection fails, the previous field continues.</p>
        <div id="scenes">${f.scenes.map((x,i)=>`<div class="config sceneRow" style="border-left-color:var(--c${i%4})">
          <label>Name <input type="text" id="scene${i}" maxlength="24" value="${esc(x.name)}"></label>
          <label>Bars <input type="number" id="length${i}" min="1" max="1024" value="${x.bars}"></label>
          <label>Forte <input type="text" id="target${i}" value="${esc(x.forte)}"></label>
          <label>BPM <input type="number" min="0" max="140" id="tempo${i}" value="${x.bpm}"></label>
          <label>Density % <input type="number" min="1" max="150" id="density${i}" value="${x.density}"></label>
          <label>End BPM <input type="number" min="20" max="140" id="sceneendBpm${i}" value="${x.endBpm??""}"></label>
          <label>End density % <input type="number" min="1" max="150" id="sceneendDensity${i}" value="${x.endDensity??""}"></label>
          <label>Mood <input type="number" min="-100" max="100" id="scenetarget${i}" value="${x.target??""}"></label>
          <button id="up${i}" ${i?"":"disabled"} aria-label="Move scene up">↑</button>
          <button id="delete${i}" aria-label="Remove scene">×</button></div>`).join("")}</div>
        <div class="actions"><button class="plain" id="addScene" ${f.scenes.length>=32?"disabled":""}>+ Scene</button>
        <button class="plain" id="example">Load 6-20 excursion</button></div>
        <fieldset><legend>Independent section decisions</legend>
        ${f.rules.map((r,i)=>`<div class="config"><b>${esc(score.groups[i].name)}</b>
          <select aria-label="Section motion" id="motion${i}">${motions.map(m=>`<option ${m===r.kind?"selected":""}>${m}</option>`).join("")}</select>
          <label>Every <input type="number" min="1" max="128" id="every${i}" value="${r.every}"> bars</label>
          <label>Chance % <input type="number" min="0" max="100" id="chance${i}" value="${r.chance}"></label></div>`).join("")}
        <p>Phase, Polynomial and Lehmer transform stored patterns. Walsh and Euclidean replace them. Followers keep their source timing.</p></fieldset>
        <div class="applyBar"><span id="formError" role="alert"></span><button id="previewForm" class="plain">Hear opening</button><button class="primary" id="applyForm">Apply &amp; restart form</button></div>`)
      timeline()
      $("scenes").oninput=()=>{read();timeline()}
      input("loopForm").onchange=()=>{read();timeline()}
      click("addScene",()=>{read();f.scenes.push(scene());f.enabled=true;draw()})
      f.scenes.forEach((_,i)=>{
        click("delete"+i,()=>{read();f.scenes.splice(i,1);draw()})
        click("up"+i,()=>{read();f.scenes.splice(i-1,0,...f.scenes.splice(i,1));draw()})
      })
      click("example",()=>{
        f.enabled=f.loop=true
        f.scenes=[
          {name:"Origin",bars:8,forte:"6-20",bpm:48,density:95},
          {name:"Thin air",bars:4,forte:"4-z15A",bpm:36,density:45},
          {name:"Reflection",bars:4,forte:"4-z29B.02",bpm:36,density:70},
          {name:"Return",bars:8,forte:"6-20",bpm:48,density:110}]
        f.rules=emptyForm().rules
        f.rules[1].kind="Register";f.rules[2].kind="Euclidean";f.rules[3].kind="Lehmer"
        draw()
      })
      function check(){
        read()
        if(formOK(f))return true
        label("formError","Check names, Forte numbers, ranges and BPM (0 or 20–140).")
        return false
      }
      click("previewForm",()=>{
        if(!check())return
        const test=new Conductor(score,seed,[],0,model(),value("explore"),settings)
        test.setForm(f)
        previewBarsOnly(Array.from({length:4},()=>test.advance(false,rate(),tempoValue(),mix())))
      })
      click("applyForm",()=>{
        if(!check())return
        engine.setForm(f);sync();cards();state();dialog.close()
      })
    }
    draw()
  }

  function tree(){
    if(replaying)return notify("Stop replay to explore forks")
    const {forks,cursor,revision,preferences}=engine.snapshot
    const choices=result.choices
    const paths=choices.map(m=>[m])
    const children=choices.map((m,i)=>propose(m.score,seed+round+i,[...past.slice(-15),score],model(),value("explore"),engine.effectiveSettings,revision,preferences).choices)
    const node=(path:Move[])=>{
      const index=paths.push(path)-1,m=path.at(-1)!
      return `<button class="branchNode" id="node${index}"><b>${fullName(m.score.pcs)}</b>${esc(m.title)}</button>`
    }
    modal("Decision tree",`<div class="actions"><button class="plain" id="pin">Bookmark current score</button><span id="pinCount"></span></div>
      <div id="bookmarks"></div><div class="treeRoot">#${cursor} · ${fullName(score.pcs)}</div>
      <div class="treeGrid">${choices.map((m,i)=>`<div style="--branch:var(--c${i})"><button id="node${i}" class="branchNode"><b>${fullName(m.score.pcs)}</b>${esc(m.title)}</button>
        <div class="twigs">${children[i].map(n=>node([m,n])).join("")}</div></div>`).join("")}</div>
      <div class="applyBar"><span id="pathLabel">Select a branch to hear its path</span><button id="hearPath" class="plain" disabled>Hear</button><button id="takePath" class="primary" disabled>Conduct</button></div>
      <details><summary>Committed forks · ${forks.length}</summary><div id="history"></div></details>`)
    function recall(s:Score,title:string){
      choose({score:s,title,detail:"",weight:1,cost:0,family:3});dialog.close()
    }
    function pins(){
      label("pinCount",bookmarks.length+" / 32")
      input("pin").disabled=bookmarks.length>=32
      html("bookmarks",bookmarks.map((s,i)=>`<div class="actions"><button class="plain" id="mark${i}">${i+1} · ${fullName(s.pcs)}</button><button id="unmark${i}" aria-label="Delete bookmark">×</button></div>`).join(""))
      bookmarks.forEach((s,i)=>{
        click("mark"+i,()=>recall(s,"Bookmark "+(i+1)))
        click("unmark"+i,()=>{bookmarks.splice(i,1);pins()})
      })
    }
    pins()
    const root=score
    click("pin",()=>{bookmarks.push(root);pins()})
    const history=forks.slice().reverse()
    html("history",history.map(f=>`<button id="fork${f.id}">#${f.id} ← ${f.parent<0?"root":f.parent} · ${fullName(f.score.pcs)} · ${esc(f.title)}</button>`).join(""))
    history.forEach(f=>click("fork"+f.id,()=>recall(f.score,"Fork "+f.id)))
    paths.forEach((path,i)=>click("node"+i,()=>{
      document.querySelectorAll(".branchNode").forEach(el=>el.classList.toggle("selected",el.id==="node"+i||el.id==="node"+choices.indexOf(path[0])))
      label("pathLabel",path.map(m=>m.title).join(" → "))
      input("hearPath").disabled=input("takePath").disabled=false
      click("hearPath",()=>previewScores(path.map(m=>m.score)))
      click("takePath",()=>{
        if(engine.snapshot.revision!==revision)return label("pathLabel","Score changed. Reopen Tree.")
        choose(path[0]);engine.follow(path.slice(1),!playing);dialog.close()
      })
    }))
  }
  click("form",openForm)
  click("tree",tree)


  let midiMessage="MIDI off"
  function midiStatus(text:string){
    midiMessage=text
    label("midiInfo",text)
    if($("portState"))label("portState",text)
  }
  const midi=new MidiRouter(midiStatus,id=>{
    if(!dialog.open)$(id)?.click()
  },ports)
  function ports(){
    if(!$("ports"))return
    const access=midi.access
    if(!access)return
    html("ports",`<div class="config"><label>Input <select id="inPort"><option value="*">All inputs</option><option value="">Off</option></select></label>
      <label>Output <select id="outPort"><option value="">Off</option></select></label>
      <label><input type="checkbox" id="sendClock" ${midi.clock?"checked":""}> Send clock</label>
      <button class="plain" id="silence">Panic</button></div>
      <p>Set channels per musician in Configure. Mute master audio for external playback. Reopen Session to change devices.</p>
      <details ${midi.learning>=0?"open":""}><summary>MIDI Learn · click a command, then play a note</summary>
      <div class="config">${midi.map.map((n,i)=>`<button class="plain" id="learn${i}">${i<4?"Move "+(i+1):commands[i]} · ${midi.learning===i?"Listening…":n<0?"–":n}</button>`).join("")}
      <button class="plain" id="factory">Reset mapping</button></div></details>`)
    access.inputs.forEach(p=>($("inPort") as HTMLSelectElement).add(new Option(p.name||p.id,p.id)))
    access.outputs.forEach(p=>($("outPort") as HTMLSelectElement).add(new Option(p.name||p.id,p.id)))
    input("inPort").value=midi.source
    input("outPort").value=midi.output?.id??""
    input("inPort").onchange=()=>{midi.source=input("inPort").value;midi.refresh()}
    input("outPort").onchange=()=>{midi.select(access.outputs.get(input("outPort").value));midi.refresh()}
    input("sendClock").onchange=()=>{midi.panic();midi.clock=input("sendClock").checked}
    click("silence",()=>{stop(true);midiStatus("Panic · playback stopped")})
    click("factory",()=>{midi.learning=-1;midi.map=factoryMap();ports()})
    midi.map.forEach((_,i)=>click("learn"+i,()=>{midi.learning=midi.learning===i?-1:i;ports()}))
  }
  window.addEventListener("pagehide",()=>midi.panic())
  click("panic",()=>stop(true))
  dialog.addEventListener("close",()=>{midi.learning=-1})


  function session(){
    modal("Session",`<h3>Orchestra</h3><p>Save the current score, settings and any recorded bars as a local JSON file.</p>
      <div class="actions"><button class="plain" id="save">Save session</button><button class="plain" id="load">Load session</button><input hidden id="file" type="file" accept=".json"></div>
      <h3>Symbolic recording</h3><p>${tape.length} bars recorded. Use the red circle to capture complete bars. Record again to append.</p>
      <div class="actions"><button class="primary" id="replay" ${!tape.length?"disabled":""}>Replay</button><button class="plain" id="clear" ${!tape.length?"disabled":""}>Clear recording</button></div>
      <div class="actions"><button class="plain" id="bounce" ${!tape.length?"disabled":""}>Export WAV</button>
      <button class="plain" id="smf" ${!tape.length?"disabled":""}>Export MIDI</button><button class="plain" id="midi">Connect MIDI</button></div><p id="portState" role="status"></p><div id="ports"></div><p id="exportInfo">Close Session to conduct. MIDI notes 60–63 choose moves, 64 holds, 65 resamples. WAV includes a four-second tail.</p>
      <h3>New performance</h3><div class="config"><label>Seed <input id="seed" style="width:130px" type="number" value="${seed}" min="0" max="4294967295"></label><button class="plain" id="fresh">Reset orchestra</button></div>`)
    click("bounce",async()=>{
      input("bounce").disabled=true
      label("exportInfo","Rendering stereo WAV…")
      try{
        download(await bounce(tape.slice(),value("volume")/100),"conductor-"+seed+".wav")
        label("exportInfo","WAV rendered.")
      }catch(e){label("exportInfo",e instanceof Error?e.message:"Offline audio unavailable.")}
      finally{if($("bounce"))input("bounce").disabled=false}
    })
    label("portState",midiMessage)
    ports()
    click("midi",()=>midi.connect())
    click("smf",()=>download(new Blob([midiFile(tape)],{type:"audio/midi"}),"conductor-"+seed+".mid"))
    click("save",()=>{
      const data={...versions,form:engine.snapshot.form,bookmarks,mapping:midi.map,settings,preferences:engine.snapshot.preferences,forks:engine.snapshot.forks,cursor:engine.snapshot.cursor,score,seed,round,past,model:model(),explore:value("explore"),rate:rate(),auto:auto(),bpm:tempoValue(),tape,mix:mix()}
      download(new Blob([JSON.stringify(data)],{type:"application/json"}),"conductor-"+seed+".json")
    })
    click("load",()=>input("file").click())
    input("file").onchange=async()=>{
      const file=input("file").files?.[0]
      if(!file)return
      try{
        if(file.size>320000000)throw Error()
        const d=migrate(JSON.parse(await file.text()))
        const levels=(a:number[])=>Array.isArray(a)&&a.length===4&&a.every(x=>int(x,0,1))
        if(!valid(d.score)||!int(d.seed,0,4294967295)||!int(d.round,0,Number.MAX_SAFE_INTEGER)||
          !Object.keys(models).includes(d.model)||!int(d.explore,0,100)||![1,2,4,8,16].includes(d.rate)||
          typeof d.auto!=="boolean"||!int(d.bpm,20,140)||!levels(d.mix)||!Array.isArray(d.past)||d.past.length>128||!d.past.every(valid)||
          !Array.isArray(d.tape)||d.tape.length>8192||!d.tape.every((b:Bar)=>valid(b.score)&&memoryOK(b.memory)&&int(b.window??0,0,Number.MAX_SAFE_INTEGER)&&int(b.bpm,20,140)&&
          int(b.seed,0,4294967295)&&typeof b.move==="string"&&b.move.length<=64&&levels(b.mix)))throw Error()
        stop(true)
        score=d.score;seed=d.seed;round=d.round;past=d.past;tape=d.tape
        for(const id of ["model","explore","rate","bpm"]) input(id).value=d[id]
        $("auto").setAttribute("aria-checked",String(d.auto))
        bookmarks=d.bookmarks??[]
        midi.map=d.mapping??factoryMap()
        settings=d.settings
        resetView("Loaded session",d.mix,d.forks,d.cursor,d.preferences,d.form)
      }catch{alert("Invalid or unsupported session file.")}
    }
    click("clear",()=>{if(confirm("Clear all recorded bars?")){recording=false;tape=[];state();session()}})
    click("replay",()=>{
      stop(true);replaying=true;dialog.close();cards();start()
    })
    click("fresh",()=>{
      if(!int(value("seed"),0,4294967295))return alert("Choose an integer seed from 0 to 4294967295.")
      stop(true);seed=value("seed");round=0;score=initial();past=[]
      resetView("Initial state",[1,1,1,1])
    })
  }
  function resetView(title:string,levels:number[],forks?:Fork[],cursor=0,preferences=neutral(),form=emptyForm()){
    dialog.close()
    hold=false
    solos.clear();mutes.clear()
    levels.forEach((x,i)=>{if(!x)mutes.add(i)})
    engine=new Conductor(score,seed,past,round,model(),value("explore"),settings,forks,cursor,preferences)
    engine.setForm(form)
    sync();move=title;dirty=true
    groups();cards();state();exploration()
  }
  function exploration(){
    label("percent",value("explore")+"%")
    input("explore").style.setProperty("--fill",value("explore")+"%")
    input("explore").disabled=model()==="Uniform"
    input("explore").style.opacity=model()==="Uniform"?".35":"1"
  }
  document.querySelectorAll<HTMLElement>("[data-icon]").forEach(el=>el.insertAdjacentHTML("afterbegin",icon(el.dataset.icon!,el.id==="help"?22:18)))
  click("close",()=>dialog.close())
  click("configure",configure)
  click("selectForte",configure)
  click("perform",()=>dialog.close())
  click("lab",lab)
  click("session",session)
  click("edit",configure)
  click("play",()=>playing?stop(false):start())
  click("stop",()=>stop(true))
  click("record",()=>{
    if(replaying)return
    recording=!recording
    if(recording&&tape.length>=8192){recording=false;return notify("Save and clear the full recording first")}
    if(recording&&!playing)start()
    else notify(recording?"Recording from next bar":"Recording ended")
    state()
  })
  click("hold",()=>{engine.toggleHold();sync();cards();state()})
  click("back",()=>{if(past.length)choose({title:"Back",score:past.at(-1)!,detail:"",cost:0,weight:1,family:3})})
  click("shuffle",resample)
  click("auto",()=>{$("auto").setAttribute("aria-checked",String(!auto()));engine.resetAge();sync();state()})
  click("mute",()=>{muted=!muted;volume()})
  input("volume").oninput=()=>{muted=false;volume()}
  input("model").onchange=()=>{exploration();resample()}
  input("explore").oninput=exploration
  input("explore").onchange=resample
  input("rate").onchange=()=>{engine.resetAge();sync();state()}
  function tempoValue(){return int(value("bpm"),20,140)?value("bpm"):current?.bpm??72}
  function tempo(x:number){input("bpm").value=String(clamp(Math.round(x),20,140))}
  input("bpm").onchange=()=>tempo(value("bpm"))
  click("minus",()=>tempo(value("bpm")-1))
  click("plus",()=>tempo(value("bpm")+1))
  const shortcuts:Record<string,string>={" ":"play","1":"choice0","2":"choice1","3":"choice2","4":"choice3",h:"hold",r:"shuffle",a:"auto",b:"back",Escape:"stop"}
  for(const id of ["help","keys"])click(id,()=>modal("Conducting guide",`<p><b>Space</b> starts playback or pauses at the current harmonic state. Resume begins a new bar. <b>Esc</b> stops and rewinds the counter.</p>
  <p><b>1–4</b> choose a move. During playback, choose again to cancel before the next bar. Headphones audition one bar over the live mix.</p>
  <p><b>H</b> holds the state and clears the queue. You can still make manual choices. <b>B</b> goes back. <b>R</b> resamples. <b>A</b> toggles automatic moves.</p>
  <p>Click a section name to see musicians. <b>M</b> mutes a section and <b>S</b> solos it. The bars show scheduled activity. Boltzmann exploration controls the preference for smaller changes.</p>
  <p>Use Session to save or replay. Recording captures the score and mix at each bar boundary. Keep the tab in the foreground for reliable scheduling.</p>`))
  document.addEventListener("keydown",e=>{
    if(dialog.open||e.repeat||e.ctrlKey||e.altKey||e.metaKey)return
    const key=e.key.length===1?e.key.toLowerCase():e.key
    if(key!=="Escape"&&e.target instanceof HTMLElement&&e.target.matches("input[type=number],select"))return
    if(shortcuts[key]){e.preventDefault();$(shortcuts[key])?.click()}
  })
  const drawField=field()
  html("steps",repeat(16,()=>"<i></i>"))
  let last=-100,dirty=true
  new ResizeObserver(()=>dirty=true).observe($("field"))
  function frame(time:number){
    requestAnimationFrame(frame)
    if(time-last<45)return
    last=time
    const beat=playing?clamp((synth.ctx.currentTime-clock.start)*4/clock.period,0,3.999):0
    if(playing||dirty){
      drawField(time,playing&&current?current.score.pcs:score.pcs,playing?synth.meter:undefined)
      dirty=false
    }
    label("pos",String(Math.max(1,bar)).padStart(3,"0")+" : 0"+(1+Math.floor(beat)))
    Array.from($("steps").children).forEach((el,i)=>el.classList.toggle("lit",i<=beat*4))
    const levels=replaying?current?.mix:mix()
    for(let i=0;i<4;i++){
      let activity=0
      if(playing&&levels?.[i]) for(const e of clock.events){
        if(e.group===i&&beat>=e.beat)activity+=e.gain*Math.exp(-2*(beat-e.beat)/e.length)
      }
      Array.from($("bars"+i).children).forEach((el,j)=>el.classList.toggle("active",j<activity*19))
    }
  }
  volume();groups();cards();state();exploration()
  requestAnimationFrame(frame)
}
