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
 const surfaces='#dock,.panel,.welcome,.jr-row,button'
 let layers=new WeakMap(),dust=[],floor,dirty=true,measured=0
 const cleared=new Map()
 const invalidate=()=>{dirty=true}
 const observer=new MutationObserver(invalidate)
 const keyFor=el=>el.id || el.dataset.action || ''
 function measure(now){
   dirty=false;measured=now
   const dock=document.querySelector('#dock')?.getBoundingClientRect()
   const bottom=dock?.width?dock.top:h
   banks=[floor]
   for(const el of document.querySelectorAll(surfaces)){
     if(el.closest('dialog') || el.matches('#dock button,.link,.textbtn,.bar,.logo,.profile'))continue
     const r=el.getBoundingClientRect()
     const isDock=el.id==='dock',button=el.tagName==='BUTTON'
     if(r.width<30||r.height<26||r.top<2||r.top>h||r.right<0||r.left>w||(!isDock&&r.top>=bottom-5))continue
     const x=r.left+r.width/2
     if(x<0||x>w||!el.contains(document.elementFromPoint(x,r.top+5)))continue
     const inset=Math.min(r.width*.29,isDock?25:button?13:20)
     const width=r.width-2*inset
     let b=layers.get(el)
     if(!b||Math.abs(width-b.width)>2){
       b=bank(r.left+inset,r.top+1,width,isDock?7:button?4:6)
       b.el=el
       if(cleared.has(keyFor(el)))b.depth.fill(0)
       layers.set(el,b)
     }
     b.x=r.left+inset;b.y=r.top+1
     banks.push(b)
   }
   for(const [key,until] of cleared)if(now>until)cleared.delete(key)
 }
 function scatter(event){
   if(!enabled)return
   const el=event.target.closest?.(surfaces)
   if(!el)return
   const b=layers.get(el.closest('#dock')||el)
   if(!b)return
   const r=b.el.getBoundingClientRect()
   const count=Math.min(80,Math.ceil(b.width/4))
   for(let i=0;i<count;i++){
     const t=(i+Math.random())/count
     const depth=b.depth[Math.round(t*(b.depth.length-1))]
     if(depth<.2)continue
     dust.push({x:r.left+r.width/2+(t-.5)*b.width,y:r.top-depth*.5,
       vx:(t-.5)*65+Math.random()*48-24,vy:-12-Math.random()*48,
       size:Math.min(3,depth*(.4+Math.random())),life:.55+Math.random()*.42})
   }
   if(dust.length>240)dust.splice(0,dust.length-240)
   b.depth.fill(0)
   const key=keyFor(b.el)
   if(key)cleared.set(key,performance.now()+1400)
 }
 document.addEventListener('click',scatter,true)
 addEventListener('scroll',invalidate,{capture:true,passive:true})
 function resize(){
   if(!enabled)return
   w=innerWidth;h=innerHeight
   const scale=Math.min(devicePixelRatio||1,2)
   canvas.width=w*scale;canvas.height=h*scale
   ctx.setTransform(scale,0,0,scale,0,0)
   floor=bank(0,h,w,12)
   dirty=true
   flakes=Array.from({length:Math.min(150,Math.ceil(w*h/6900)+18)},()=>({
     x:Math.random()*w,y:Math.random()*h,r:.7+Math.random()*1.7,phase:Math.random()*6.28
   }))
 }
 function land(b,x,y,previous){
   if(x<b.x||x>b.x+b.width||y<b.y-b.limit)return false
   const d=b.depth,i=Math.round((x-b.x)/b.width*(d.length-1))
   if(y<b.y-d[i] || previous>b.y+1)return false
   for(let j=Math.max(0,i-4);j<=Math.min(d.length-1,i+4);j++)
     d[j]=Math.min(b.limit-1+Math.sin(j*.31),d[j]+1.5*Math.exp(-.16*(i-j)**2))
   return true
 }
 function draw(now){
   frame=requestAnimationFrame(draw)
   if(now-last<32)return
   const dt=Math.min(.06,(now-last)/1000);last=now
   if(dirty||now-measured>450)measure(now)
   ctx.clearRect(0,0,w,h)
   ctx.fillStyle=dark.matches?'#ecf6ff':'#8ab5de'
   for(const f of flakes){
     const previous=f.y+f.r
     f.y+=dt*(22+f.r*21)
     f.x=(f.x+w+dt*(6+14*Math.sin(now*.001+f.phase)))%w
     const hit=banks.find(b=>land(b,f.x,f.y+f.r,previous));if(hit){
       f.y=hit===floor?-4:Math.random()*h;f.x=Math.random()*w
       continue
     }
     ctx.globalAlpha=.16+f.r*.21
     ctx.beginPath();ctx.arc(f.x,f.y,f.r,0,Math.PI*2);ctx.fill()
   }
   dust=dust.filter(p=>p.life>0)
   for(const p of dust){
     p.life-=dt;p.vy+=460*dt;p.x+=p.vx*dt;p.y+=p.vy*dt
     ctx.globalAlpha=Math.max(0,Math.min(.95,p.life*2))
     ctx.beginPath();ctx.arc(p.x,p.y,p.size,0,Math.PI*2);ctx.fill()
   }
   ctx.globalAlpha=1
   for(const {x,y,width,depth,limit} of banks){
     const paint=ctx.createLinearGradient(0,y-limit,0,y)
     paint.addColorStop(0,'#ffffff');paint.addColorStop(1,'#acccecda')
     ctx.fillStyle=paint;ctx.beginPath();ctx.moveTo(x,y)
     depth.forEach((v,i)=>{
       if(limit<12)v=depth[i]=Math.min(limit,v+dt*(.24+.12*Math.sin(i*.72+x)))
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
   if(enabled){observer.observe(document.body,{childList:true,subtree:true});document.body.append(canvas);resize();requestAnimationFrame(resize)}
   else{observer.disconnect();layers=new WeakMap();dust=[];cleared.clear();canvas.remove();flakes=[];banks=[]}
   play()
 }
 window.setSnow=value=>{requested=value;sync()}
 reduced.addEventListener('change',sync)
 document.addEventListener('visibilitychange',play)
 addEventListener('resize',resize)
})()
