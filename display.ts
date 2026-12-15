namespace SC {
  export const $ = (id:string)=>document.getElementById(id)!
  export const input = (id:string)=>$(id) as HTMLInputElement
  const paths:Record<string,string>={
    wave:"M2 10v4m4-8v12M10 3v18m4-14v10m4-12v14m4-9v4",
    sliders:"M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
    flask:"M8 3h8m-6 0v7l-6 9q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8",
    folder:"M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2z",
    down:"m6 9 6 6 6-6",help:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3h.01",
    play:"M6 4v16l14-8z",stop:"M6 6h12v12H6z",pause:"M6 5h4v14H6zm8 0h4v14h-4z",
    speaker:"M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q7 7 0 14",
    back:"M9 4 3 10l6 6m-6-6h11q7 0 7 9",hold:"M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4",
    shuffle:"M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3",
    listen:"M3 16v-4a9 9 0 0 1 18 0v4M3 14h4v6H5q-2 0-2-2zm18 0h-4v6h2q2 0 2-2z",
    keys:"M2 5h20v14H2zM6 9h.1m4 0h.1m4 0h.1m4 0h.1M6 12h.1m4 0h.1m4 0h.1m4 0h.1M8 15h8",
    close:"m6 6 12 12M6 18 18 6",check:"m4 12 5 5L20 6",
    g0:"m3 16 9-13M5 20 16 4M9 21 20 5m-7 16 9-13",
    g1:"M2 8q5-6 10 0t10 0M2 13q5-6 10 0t10 0M2 18q5-6 10 0t10 0",
    g2:"M4 6h3v3H4zm7 0h3v3h-3zm7 0h3v3h-3zM4 15h3v3H4zm7 0h3v3h-3zm7 0h3v3h-3z",g3:"M2 12h4l3-9 5 18 3-9h5"
  }
  export const icon=(id:string,size=18)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${["play","stop","pause","g2"].includes(id)?"currentColor":"none"}" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[id]}"/></svg>`
  export const repeat=(n:number,f:(i:number)=>string)=>Array.from({length:n},(_,i)=>f(i)).join("")
  export function art(index:number){
    const lines=[
      ()=>repeat(20,i=>`<ellipse rx="48" ry="17" transform="rotate(${9*i})"/>`),
      ()=>repeat(18,i=>`<path d="M-53 ${i*2-5} C-20 ${-95+i*3} 8 ${91-i*3} 53 ${-i*2+5}"/>`),
      ()=>repeat(17,i=>`<ellipse rx="${32-i*.5}" ry="30" transform="translate(${i*2.4-20} ${15*Math.cos(i*.22)})"/>`),
      ()=>repeat(16,i=>`<rect x="-32" y="-32" width="64" height="64" rx="3" transform="rotate(${i*5}) scale(${1.08-i*.048})"/>`)
    ]
    return `<svg class="art" viewBox="-55 -55 110 110" fill="none" stroke="#20211f" stroke-width="1" aria-hidden="true">${lines[index]()}</svg>`
  }
  // A projected family of curves. Energy opens the mesh, pitch classes set its contour.
  export function field(){
    const canvas=$("field") as HTMLCanvasElement,c=canvas.getContext("2d")!
    let phase=0,last=-100,energy=0
    const data=new Float32Array(512)
    return (time:number,pcs:number[],meter?:AnalyserNode)=>{
      const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(devicePixelRatio,2)
      if(time-last<42) return
      last=time
      if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
        canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)
      }
      c.setTransform(d,0,0,d,0,0)
      if(meter){
        meter.getFloatTimeDomainData(data)
        energy=.82*energy+.18*Math.min(1,Math.sqrt(data.reduce((a,x)=>a+x*x,0)/512)*7)
        phase+=.021+energy*.024
      } else energy=0
      c.fillStyle="#191a19";c.fillRect(0,0,w,h)
      c.strokeStyle="#ffffff0c"; c.lineWidth=1;c.beginPath()
      for(let i=0;i<w;i+=48){c.moveTo(i,0);c.lineTo(i,h)}
      for(let i=0;i<h;i+=48){c.moveTo(0,i);c.lineTo(w,i)}
      c.stroke()
      const glow=c.createRadialGradient(.74*w,.55*h,0,.74*w,.55*h,w*.41)
      glow.addColorStop(0,"#ff652022");glow.addColorStop(1,"#ff610000")
      c.fillStyle=glow;c.fillRect(0,0,w,h)
      const {sin,cos,exp}=Math
      const contour=pcs.reduce((a,x)=>a+x,0)*.04
      c.globalCompositeOperation="lighter"
      for(let j=0;j<84;j++){
        const z=j/83
        c.beginPath()
        for(let px=0;px<=w+5;px+=4){
          const x=px/w
          const peak=.73+.088*sin(phase*.7+z*3.6)
          const hill=exp(-((x-peak)**2)*46)
          const ripples=sin(12*x+z*5+phase)*.066+sin(19*x-z*4+phase*.75+contour)*.048
          const y=.64+.15*(z-.5)+ripples*(.68+x*.55)-hill*(.34+.13*cos(4*z+phase)+energy*.14)+.026*sin(x*30+z*6+phase)
          c.lineTo(px,y*h)
        }
        c.lineWidth=j%7===0?1.15:.68
        c.strokeStyle=`rgba(255,${85+Math.round(52*z)},${38+Math.round(z*25)},${.19+.36*z+.14*cos(z*18)})`
        c.stroke()
      }
      c.globalCompositeOperation="source-over"
      const shade=c.createLinearGradient(0,0,0,h)
      shade.addColorStop(0,"#191a1977");shade.addColorStop(.5,"#191a1900");shade.addColorStop(.76,"#191a1900");shade.addColorStop(1,"#191a19ee")
      c.fillStyle=shade;c.fillRect(0,0,w,h)
    }
  }
}
