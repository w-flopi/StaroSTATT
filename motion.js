// Measure relative to the strip so scrolling and a synchronous redraw do not move the lens.
(() => {
 const reduced = matchMedia('(prefers-reduced-motion: reduce)')
 const enabled = () => !reduced.matches && !document.documentElement.classList.contains('still')
 const strips = ['.week','.cal-weekstrip','.cal-month-grid','.tabs','.jr-choices','#choices']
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

// Keep the same React lens and observed button nodes when the agenda redraws.
let dayTrack
window.syncDayTrack = () => {
 const fresh=document.querySelector('.agenda .week,.cal-weekstrip')
 if(dayTrack && (!fresh || fresh.classList.contains('week')!==dayTrack.classList.contains('week'))){
   window.releaseTrack?.(dayTrack)
   dayTrack=null
 }
 if(!fresh || !window.updateTrack)return
 if(dayTrack && fresh!==dayTrack){
   const buttons=dayTrack.querySelectorAll('button')
   fresh.querySelectorAll('button').forEach((source,index)=>{
     const target=buttons[index], marker=target.querySelector('[data-glass-highlight]')
     for(const a of [...target.attributes])if(!source.hasAttribute(a.name) && a.name!=='style')target.removeAttribute(a.name)
     for(const a of source.attributes)target.setAttribute(a.name,a.value)
     target.replaceChildren(...source.childNodes)
     if(marker)target.prepend(marker)
   })
   fresh.replaceWith(dayTrack)
 }else dayTrack=fresh
 window.updateTrack(dayTrack,dayTrack.querySelector('[aria-pressed=true]').dataset.action)
}

window.signupMotion = form => {
 const fields=[...form.querySelectorAll('input')]
 form.classList.add('signup')
 form.insertAdjacentHTML('afterbegin',`<div class="signup-meter">
 <svg viewBox="0 0 64 48" width="54" height="41" fill="none" aria-hidden="true">
 <path fill="#527db1" d="M2 9Q18 5 32 12Q46 5 62 9V44Q46 40 32 47Q18 40 2 44Z"/>
 <path fill="#e1edff" d="M5 5Q19 2 32 9V42Q19 35 5 39Z"/>
 <path stroke="#7d9eca" stroke-width="2" stroke-linecap="round" d="M11 14l14 2m-14 5 14 2m-14 5 9 1"/>
 <path fill="#bed5f3" d="M32 9Q45 2 59 5V39Q45 35 32 42Z"/>
 <g stroke="#325681" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path class="seal" /></g>
 <path class="leaf" fill="#fafcff" d="M32 9Q45 2 59 5V39Q45 35 32 42Z"/>
 </svg><div><small></small><div class="signup-bars" aria-hidden="true">${'<i></i>'.repeat(fields.length)}</div></div></div>`)
 const meter=form.firstElementChild, bars=[...meter.querySelectorAll('i')],repeat=form.elements.repeat
 const update=()=>{
   const match=repeat.value===form.elements.password.value
   repeat.setCustomValidity(match?'':'Пароли не совпадают')
   const valid=fields.map(f=>!!f.value.trim() && f.validity.valid && (f.name!=='password'||f.value.length>=8))
   valid.forEach((v,i)=>bars[i].classList.toggle('filled',v))
   const count=valid.filter(Boolean).length
   meter.querySelector('small').textContent=count===fields.length?'Все поля заполнены':'Заполнено '+count+' из '+fields.length
   meter.querySelector('.seal').setAttribute('d', count===fields.length?'M38 23l5 5 10-13':form.querySelector('input[type=password]:focus')?'M40 20h12v10H40z M42 20v-4a4 4 0 0 1 8 0v4':'M39 15l13-2m-13 9 13-2m-13 9 8-1')
 }
 form.addEventListener('focusin',e=>{
   if(!fields.includes(e.target))return
   update()
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&!document.documentElement.classList.contains('still')){
     const leaf=meter.querySelector('.leaf')
     leaf.getAnimations().forEach(a=>a.cancel())
     leaf.animate([{transform:'scaleX(1)',opacity:0},{opacity:1,offset:.24},{transform:'scaleX(-1)',opacity:0}],{duration:480,easing:'ease-in-out'})
   }
 })
 form.addEventListener('input',update)
 form.addEventListener('change',update)
 update()
}

;(() => {
 const rail=document.getElementById('rail')
 function shine(){
   const logo=rail.querySelector('.logo')
   if(!logo || reduced() || !logo.offsetWidth)return
   logo.classList.remove('lit')
   void logo.offsetWidth
   logo.classList.add('lit')
 }
 const reduced=()=>document.documentElement.classList.contains('still')||matchMedia('(prefers-reduced-motion: reduce)').matches
 rail.addEventListener('pointerover',e=>{
   const logo=e.target.closest('.logo')
   if(logo && e.pointerType==='mouse' && !logo.contains(e.relatedTarget))shine()
 })
 rail.addEventListener('pointerdown',e=>{if(e.target.closest('.logo'))shine()})
 rail.addEventListener('focusin',e=>{if(e.target.matches('.logo:focus-visible'))shine()})
 rail.addEventListener('keydown',e=>{if(e.target.matches('.logo')&&!e.repeat&&['Enter',' '].includes(e.key))shine()})
 rail.addEventListener('animationend',e=>{if(e.animationName==='brand-glint'&&e.target.matches('.brand-name'))e.target.closest('.logo').classList.remove('lit')})
 document.addEventListener('click',e=>{if(e.target.closest('[data-action=menu]'))requestAnimationFrame(shine)})
 window.addEventListener('load',()=>{if(innerWidth>860&&!document.querySelector('dialog[open]'))shine()})
 document.addEventListener('close',e=>{if(e.target.id==='modal' && innerWidth>860 && !rail.dataset.revealed){rail.dataset.revealed='yes';shine()}},true)
})()
