// Measure relative to the strip so scrolling and a synchronous redraw do not move the lens.
(() => {
 const reduced = matchMedia('(prefers-reduced-motion: reduce)')
 const enabled = () => !reduced.matches && !document.documentElement.classList.contains('still')
 const strips = ['.week','.cal-weekstrip','.cal-month-grid','.tabs','.jr-choices','.slots','#choices']
 const selected = ':scope > button:is([aria-pressed=true],.selected,.chosen,.is-selected)'
 const box = (el, host) => {
   const r=el.getBoundingClientRect(), h=host.getBoundingClientRect()
   return {x:r.left-h.left+host.scrollLeft-host.clientLeft,y:r.top-h.top+host.scrollTop-host.clientTop,w:r.width,h:r.height}
 }
 const runs=new WeakMap()
 function slide(host,button,from){
   const to=box(button,host)
   runs.get(host)?.()
   if(!to.w || !to.h)return
   const lens=document.createElement('div')
   lens.className='moving-glass'
   lens.setAttribute('aria-hidden','true')
   Object.assign(lens.style,{left:to.x+'px',top:to.y+'px',width:to.w+'px',height:to.h+'px',borderRadius:getComputedStyle(button).borderRadius})
   host.append(lens)
   button.classList.add('receiving-glass')
   const dx=from.x-to.x,dy=from.y-to.y
   const anim=lens.animate([
     {transform:'translate('+dx+'px,'+dy+'px) scale('+from.w/to.w+','+from.h/to.h+')',backgroundPosition:'0% 50%',opacity:.95},
     {opacity:1,offset:.55},
     {transform:'none',backgroundPosition:'100% 50%',opacity:0}
   ],{duration:420,easing:'cubic-bezier(.22,.74,.24,1)'})
   const cleanup=()=>{
     lens.remove()
     button.classList.remove('receiving-glass')
     runs.delete(host)
   }
   runs.set(host,cleanup)
   anim.onfinish=()=>{if(runs.get(host)===cleanup)cleanup()}
   anim.oncancel=anim.onfinish
 }
 document.addEventListener('click',e=>{
   if(!enabled())return
   const btn=e.target.closest('button:enabled')
   if(!btn || btn.closest('.glass-track,#dock'))return
   const host=btn.parentElement
   const selector=strips.find(s=>host.matches(s))
   if(!selector || btn.closest('.jr-roll')){
     if(btn.matches('.cal-week-date'))requestAnimationFrame(()=>flash(document.querySelector('.cal-week-date.is-selected')||btn))
     return
   }
   const old=host.querySelector('.moving-glass') || host.querySelector(selected)
   const start=box(old||btn,host), width=host.clientWidth
   requestAnimationFrame(()=>{
     const next=host.isConnected?host:selector==='.jr-choices'?null:document.querySelector(selector)
     const active=next?.querySelector(selected)
     if(!active || !enabled())return
     if(!old || next.clientWidth!==width || selector==='.slots' && (start.x<next.scrollLeft || start.x+start.w>next.scrollLeft+next.clientWidth)){
       const r=box(active,next)
       Object.assign(start,{x:r.x+r.w*.1,y:r.y+r.h*.1,w:r.w*.8,h:r.h*.8})
     }
     slide(next,active,start)
   })
 },true)
 function flash(el){
   if(enabled() && el.isConnected) el.animate([{filter:'brightness(1.24)',scale:'.975'},{filter:'brightness(1)',scale:'1'}],{duration:270,easing:'ease-out'})
 }
 document.addEventListener('change',e=>{if(e.target.matches('select,input:is([type=checkbox],[type=radio],[type=date],[type=time])'))flash(e.target)})
 document.addEventListener('keydown',e=>{if(!e.repeat && ['Enter',' '].includes(e.key) && e.target.matches('button,a[href],summary'))flash(e.target)})
})()
