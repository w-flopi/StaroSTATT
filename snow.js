// Canvas snowfall inspired by github.com/cahilfoley/react-snowfall and github.com/scottschiller/Snowstorm.
(() => {
 const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d')
 if(!ctx)return
 canvas.id='winter'
 canvas.setAttribute('aria-hidden','true')
 const reduced=matchMedia('(prefers-reduced-motion: reduce)'), dark=matchMedia('(prefers-color-scheme: dark)')
 let enabled=false,w,h,flakes=[],banks=[],frame,last=0
 function bank(x,y,width,limit){
   const count=Math.ceil(width/5)
   return {x,y,width,limit,depth:Array.from({length:count+1},(_,i)=>1.4+.6*Math.sin(i*.4))}
 }
 function resize(){
   if(!enabled)return
   w=innerWidth;h=innerHeight
   const scale=Math.min(devicePixelRatio||1,2)
   canvas.width=w*scale;canvas.height=h*scale
   ctx.setTransform(scale,0,0,scale,0,0)
   banks=[bank(0,h,w,12)]
   const dock=document.querySelector('#dock')?.getBoundingClientRect()
   if(dock?.width>80 && dock.top>0 && dock.top<h)banks.unshift(bank(dock.left+24,dock.top+1,dock.width-48,7))
   flakes=Array.from({length:Math.min(150,Math.ceil(w*h/6900)+18)},()=>({
     x:Math.random()*w,y:Math.random()*h,r:.7+Math.random()*1.7,phase:Math.random()*6.28
   }))
 }
 function land(b,x,y){
   if(x<b.x||x>b.x+b.width||y<b.y-b.limit)return false
   const d=b.depth,i=Math.round((x-b.x)/b.width*(d.length-1))
   if(y<b.y-d[i])return false
   for(let j=Math.max(0,i-4);j<=Math.min(d.length-1,i+4);j++)
     d[j]=Math.min(b.limit-1+Math.sin(j*.31),d[j]+1.5*Math.exp(-.16*(i-j)**2))
   return true
 }
 function draw(now){
   frame=requestAnimationFrame(draw)
   if(now-last<32)return
   const dt=Math.min(.06,(now-last)/1000);last=now
   ctx.clearRect(0,0,w,h)
   ctx.fillStyle=dark.matches?'#ecf6ff':'#8ab5de'
   for(const f of flakes){
     f.y+=dt*(22+f.r*21)
     f.x=(f.x+w+dt*(6+14*Math.sin(now*.001+f.phase)))%w
     if(banks.some(b=>land(b,f.x,f.y+f.r))){
       f.y=-4;f.x=Math.random()*w
       continue
     }
     ctx.globalAlpha=.16+f.r*.21
     ctx.beginPath();ctx.arc(f.x,f.y,f.r,0,Math.PI*2);ctx.fill()
   }
   ctx.globalAlpha=1
   for(const {x,y,width,depth,limit} of banks){
     const paint=ctx.createLinearGradient(0,y-limit,0,y)
     paint.addColorStop(0,'#ffffff');paint.addColorStop(1,'#acccecda')
     ctx.fillStyle=paint;ctx.beginPath();ctx.moveTo(x,y)
     depth.forEach((v,i)=>{
       const dx=width*i/(depth.length-1)
       ctx.lineTo(x+dx,y-v*Math.min(1,dx/14,(width-dx)/14))
     })
     ctx.lineTo(x+width,y);ctx.fill()
   }
 }
 function play(){
   cancelAnimationFrame(frame)
   if(enabled&&!document.hidden)frame=requestAnimationFrame(draw)
 }
 let requested=false
 function sync(){
   const next=requested&&!reduced.matches
   if(next===enabled)return
   enabled=next
   if(enabled){document.body.append(canvas);resize();requestAnimationFrame(resize)}
   else{canvas.remove();flakes=[];banks=[]}
   play()
 }
 window.setSnow=value=>{requested=value;sync()}
 reduced.addEventListener('change',sync)
 document.addEventListener('visibilitychange',play)
 addEventListener('resize',resize)
})()
