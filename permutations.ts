namespace SC {
  // Coefficients are constant first. Reduce before multiplying to keep arithmetic exact.
  export function polynomial(n:number,coefficients:number[]){
    if(!int(n,1,4096)||!Array.isArray(coefficients)||!int(coefficients.length,1,64)||
       !coefficients.every(Number.isSafeInteger))return
    const a=coefficients.map(x=>mod(x,n))
    const order=Array.from({length:n},(_,x)=>a.reduceRight((v,c)=>(v*x+c)%n,0))
    if(new Set(order).size===n)return order
  }
  export function coefficients(text:string){
    if(!/^[+-]?\d+(?:(?:\s*,\s*|\s+)[+-]?\d+)*$/.test(text.trim()))return []
    return text.trim().split(/[\s,]+/).map(Number)
  }
  export function randomPolynomial(n:number,rng:()=>number){
    // Prefer genuinely non-affine functions when the modulus admits them.
    // An odd linear coefficient and even higher coefficients give an odd
    // divided difference, hence injectivity modulo every power of two.
    if(n===16)return [Math.floor(16*rng()),1+2*Math.floor(8*rng()),2+4*Math.floor(4*rng())]
    let fallback=[1,1]
    for(let i=0;i<96;i++){
      const a=Array.from({length:4},()=>Math.floor(rng()*n))
      const p=polynomial(n,a)
      if(!p||p.every((y,x)=>x===y))continue
      if(p.some((y,x)=>y!==mod(p[0]+x*(p[1]-p[0]),n)))return a
      fallback=a
    }
    return fallback
  }
  export function mapPattern(g:Group,order:number[]){
    for(const p of g.players)if(!p.source&&(!p.rhythm||p.rhythm.kind==="Pattern"))
      p.pattern=p.pattern.map(x=>order[x]).sort((a,b)=>a-b)
  }
  export function permutationPanel(s:Score,refresh:(pcs:number[])=>void){
    $("permutations").innerHTML=`<details><summary>Permutations · polynomial, Lehmer and partition rank</summary>
      <div class="config">
      <select aria-label="Permutation target" id="domain"><option>Rhythm</option><option>Pitch classes</option><option>Allocation columns</option><option>Allocation rows</option></select>
      <select aria-label="Section" id="section"><option value="-1">All sections</option></select>
      <select aria-label="Permutation method" id="algorithm"><option>Polynomial</option><option>Lehmer</option></select>
      <label id="coeffLabel">Coefficients <input type="text" id="poly" value="0 1 2"></label>
      <label id="rankLabel" hidden>Rank <input type="number" id="rank" min="0" value="0"></label>
      <button class="plain" id="randomPoly">Draw</button></div>
      <p id="formula"></p><output id="order"></output>
      <div class="actions"><button class="primary" id="transform">Apply to draft</button></div>
      <p>Enter integer coefficients, constant first. Position x moves to P(x) mod n. Rhythm affects independent stored patterns. For other lengths use Polynomial in a musician’s timing controls.</p>
      </details>`
    const section=$("section") as HTMLSelectElement
    s.groups.forEach((g,i)=>section.add(new Option(g.name,String(i))))
    const domain=()=>input("domain").value
    const n=()=>domain()==="Rhythm"?16:domain()==="Pitch classes"?12:domain()==="Allocation rows"?4:s.pcs.length
    const isPoly=()=>input("algorithm").value==="Polynomial"
    function show(){
      const size=n(),a=coefficients(input("poly").value),rank=+input("rank").value
      section.hidden=domain()!=="Rhythm"
      $("coeffLabel").hidden=!isPoly()
      $("rankLabel").hidden=isPoly()
      input("rank").max=String(factorial(size)-1)
      const p=isPoly()?polynomial(size,a):int(rank,0,factorial(size)-1)?wordAt(Array(size).fill(1),rank):undefined
      $("formula").textContent=isPoly()?"P(x) = "+(a.map((k,i)=>k?String(k)+(i===0?"":i===1?"x":"x^"+i):"").filter(Boolean).join(" + ").replaceAll("+ -","− ")||"0")+" mod "+size:
        "Rank 0 to "+(factorial(size)-1)
      $("order").textContent=p?p.join("  ·  "):isPoly()?"Invalid coefficients or repeated residues. Choose another polynomial.":"Rank out of range."
      input("transform").disabled=!p
      return p
    }
    for(const id of ["domain","algorithm","poly","rank"])input(id).oninput=show
    $("randomPoly").onclick=()=>{
      if(isPoly())input("poly").value=randomPolynomial(n(),Math.random).join(" ")
      else input("rank").value=String(Math.floor(Math.random()*factorial(n())))
      show()
    }
    $("transform").onclick=()=>{
      const p=show()
      if(!p)return
      const rows=s.groups.map(g=>g.bits??4095)
      if(domain()==="Rhythm"){
        s.groups.forEach((g,i)=>{if(+section.value===-1||+section.value===i)mapPattern(g,p)})
      }else if(domain()==="Allocation rows"){
        rows.forEach((bits,i)=>s.groups[p[i]].bits=bits)
      }else{
        const target=s.pcs.map((x,i)=>domain()==="Pitch classes"?p[x]:s.pcs[p[i]])
        s.groups.forEach((g,i)=>g.bits=mask(target.filter((_,j)=>rows[i]&(1<<s.pcs[j]))))
        if(domain()==="Pitch classes")s.pcs=target.sort((a,b)=>a-b)
      }
      refresh(s.pcs)
      $("order").textContent="Applied · "+p.join(" ")
    }
    show()
    return show
  }
}
