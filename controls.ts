namespace SC {
  const safe=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;")
  function option(value:string|number,text:string,selected=false){
    return '<option value="'+safe(String(value))+'" '+(selected?"selected":"")+'>'+safe(text)+'</option>'
  }
  export function picker(draft:Score,apply:(pcs:number[])=>void){
    const {id,t,iv}=forte(draft.pcs)
    $("picker").innerHTML=`<div class="config">
      <label>Forte number <input id="number" type="text" autocomplete="off" list="numbers" value="${fullName(draft.pcs)}"></label>
      <datalist id="numbers">${catalogue.slice(1).map(([k,name])=>option(k,name)).join("")}</datalist>
      <button class="plain" id="go">Set</button>
      <label>Catalogue <select id="classes">${catalogue.slice(1).map(([k,name])=>option(k,k+"  "+name,id===k)).join("")}</select></label>
      <label>Rotation <select id="rotation">${notes.map((_,i)=>option(i,"."+String(i).padStart(2,"0"),i===t)).join("")}</select></label>
      <button class="plain" id="invert">Invert</button></div>
      <div class="config"><code>IV ⟨${iv}⟩</code>
      <select aria-label="Relationship" id="relation"><option value="">Explore relations…</option>${["Subset","Superset","Complement","Z-related","Same vector"].map(x=>option(x,x)).join("")}</select>
      <select id="targets" aria-label="Related sets" hidden></select></div><div id="lookupError" role="alert"></div>`
    const lookup=()=>{
      const pcs=parseForte(input("number").value)
      if(pcs?.length)apply(pcs)
      else $("lookupError").textContent="Choose a nonempty class, including A or B where needed. Rotation runs from .00 to .11."
    }
    $("go").onclick=lookup
    input("number").onfocus=()=>input("number").select()
    input("number").onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();lookup()}}
    input("classes").onchange=()=>apply(parseForte(input("classes").value)!)
    input("rotation").onchange=()=>apply(parseForte(id+"."+input("rotation").value)!)
    $("invert").onclick=()=>apply(draft.pcs.map(x=>mod(-x)))
    input("relation").onchange=()=>{
      const rows=related(draft.pcs,input("relation").value)
      $("targets").hidden=false
      $("targets").innerHTML=option("",rows.length?rows.length+" realizations":"No playable matches")+
        rows.map(p=>option(mask(p),fullName(p)+" · "+p.map(x=>notes[x]).join(" "))).join("")
    }
    input("targets").onchange=()=>{if(input("targets").value)apply(pitchesOf(+input("targets").value))}
  }
  export function matrix(s:Score){
    const sizes=s.groups.map((_,i)=>s.pcs.filter(x=>allocation(s,i)&(1<<x)).length)
    const counts=sizes.every(Boolean)&&sizes.reduce((a,b)=>a+b,0)===s.pcs.length?sizes:balanced(s.pcs.length)
    const actions=["All","Divide","Rotate","Reflect"]
    $("matrix").innerHTML=`<fieldset><legend>Pitch allocation</legend>
      <div class="actions">${actions.map(a=>'<button class="plain" id="row'+a+'">'+a+'</button>').join("")}</div>
      ${s.pcs.length>=4?'<div class="config"><label>Row sizes <input id="rowSizes" type="text" value="'+counts.join(" ")+'" ></label><label>Rank <input id="partitionRank" required type="number" min="0" value="0"></label><output id="rankRange"></output><button id="partition" class="plain">Distribute</button></div>':""}
      <div class="scroll"><table><thead><tr><th>Ensemble</th><th>Parent</th>${s.pcs.map(x=>"<th>"+notes[x]+"</th>").join("")}</tr></thead>
      <tbody>${s.groups.map((g,i)=>`<tr><td>${safe(g.name)}</td><td>
      <select id="parent${i}" aria-label="Parent of ${safe(g.name)}">${option(-1,"Orchestra")}${s.groups.map((h,j)=>i===j?"":option(j,h.name,g.parent===j)).join("")}</select></td>
      ${s.pcs.map(x=>`<td><input aria-label="${safe(g.name)} ${notes[x]}" id="cell${i}-${x}" type="checkbox" ${(g.bits??4095)&(1<<x)?"checked":""} style="opacity:${allocation(s,i)&(1<<x)?1:.45}"></td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <small>Dimmed pitches are inactive. Each row needs a pitch and every column needs an assignment.</small></fieldset>`
    if($("partition")){
      const rank=input("partitionRank"),rows=input("rowSizes")
      function check(){
        const sizes=coefficients(rows.value)
        const ok=sizes.length===4&&sizes.every(x=>int(x,1,12))&&sizes.reduce((a,b)=>a+b,0)===s.pcs.length
        rank.max=String(ok?wordCount(sizes)-1:0)
        const nested=s.groups.some(g=>(g.parent??-1)>=0)
        $("rankRange").textContent=nested?"Set all parents to Orchestra for disjoint rows.":ok?"Ranks 0 to "+rank.max:
          "Enter four positive sizes totaling "+s.pcs.length+"."
        input("partition").disabled=nested||!ok||!rank.validity.valid
        return sizes
      }
      rows.oninput=rank.oninput=check
      $("partition").onclick=()=>{
        const sizes=check()
        if(input("partition").disabled)return
        partition(s,rank.valueAsNumber,sizes)
        matrix(s)
        input("partitionRank").value=rank.value
      }
      check()
    }
    actions.forEach(a=>$("row"+a).onclick=()=>{redistribute(s,a);matrix(s)})
    s.groups.forEach((g,i)=>{
      input("parent"+i).onchange=()=>{g.parent=+input("parent"+i).value;matrix(s)}
      s.pcs.forEach(x=>input("cell"+i+"-"+x).onchange=()=>{g.bits=((g.bits??mask(s.pcs))&mask(s.pcs))^(1<<x);matrix(s)})
    })
  }
  export function parts(s:Score,p:Player,key:string){
    const r=p.rhythm??{kind:"Pattern",period:16,amount:4}
    $(key).innerHTML=`<details><summary>Timing &amp; relationships · ${r.kind}</summary><div class="config">
    <label>Rhythm <select id="${key}r">${rhythms.map(x=>option(x,x,x===r.kind)).join("")}</select></label>
    <label>Cycle <input id="${key}p" type="number" min="1" max="64" value="${r.period}"></label>
    <label>Amount <input id="${key}a" type="number" min="1" max="64" value="${r.amount}"></label>
    <label id="${key}poly" ${r.kind==="Polynomial"?"":"hidden"}>Coefficients <input type="text" id="${key}c" value="${r.kind==="Polynomial"?(r.coefficients??[0,1]).join(" "):"0 1 2"}"></label>
    <output id="${key}check"></output>
    <label>Follow <select id="${key}s">${option(0,"Independent")}${musicians(s).map(q=>option(q.id!,q.name,q.id===p.source)).join("")}</select></label>
    <select aria-label="Relationship type" id="${key}t">${relations.map(x=>option(x,x,x===p.relation)).join("")}</select>
    <label><input type="checkbox" id="${key}d" ${p.delayed?"checked":""}> Previous bar</label>
    </div><p>Cycle counts sixteenths. Amount sets pulses, expected hits or Walsh row + 1. Polynomial takes the first Amount images modulo Cycle. Following a musician replaces this rhythm.</p></details>`
    $(key).oninput=()=>{
      const get=(x:string)=>input(key+x)
      p.rhythm={kind:get("r").value as Rhythm["kind"],period:+get("p").value,amount:+get("a").value}
      $(key+"poly").hidden=p.rhythm.kind!=="Polynomial"
      $(key+"check").textContent=""
      if(p.rhythm.kind==="Polynomial"){
        p.rhythm.coefficients=coefficients(get("c").value)
        const order=polynomial(p.rhythm.period,p.rhythm.coefficients)
        $(key+"check").textContent=order?order.slice(0,p.rhythm.amount).join(" "):"Invalid permutation"
      }
      p.source=+get("s").value||undefined
      p.relation=get("t").value as Relation
      p.delayed=get("d").checked
    }
  }
}
