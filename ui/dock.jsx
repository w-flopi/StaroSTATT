import {createRoot} from 'react-dom/client'
import {useEffect, useState} from 'react'
import {GlassLens} from './lens/glass-lens'

const host = document.getElementById('dock')
const root = createRoot(host)
const mobile = matchMedia('(max-width: 600px)')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

function Dock({items, index, motion}) {
  const [capable, setCapable] = useState(mobile.matches && !reduced.matches)
  useEffect(() => {
    const update = () => setCapable(mobile.matches && !reduced.matches)
    for (const q of [mobile,reduced]) q.addEventListener('change', update)
    return () => {for (const q of [mobile,reduced]) q.removeEventListener('change', update)}
  }, [])
  return <>
    <GlassLens orientation="horizontal" value={index} disabled={!motion || !capable}/>
    <i className="slider" aria-hidden="true" style={{'--slot':index}}/>
    {items.map(({action,label,svg},i) =>
      <button key={action} type="button" className={'navitem'+(index===i?' active':'')}
        data-action={action} aria-label={label} aria-current={index===i && i!==4?'page':undefined}>
        {index===i && <i data-glass-highlight="" aria-hidden="true"/>}
        <span className="symbol" dangerouslySetInnerHTML={{__html:svg}}/>
        <span className="caption">{label}</span>
      </button>)}
  </>
}
window.renderDock = (items,index,motion) => root.render(<Dock {...{items,index,motion}}/>)

// Keep existing button semantics and event handlers in both control groups.
const tracks = new WeakMap()
const desktop = matchMedia('(min-width: 861px)')
function Track({value, vertical, motion}) {
  const available = () => !reduced.matches && (!vertical || desktop.matches)
  const [capable,setCapable] = useState(available)
  useEffect(()=>{
    const update = () => setCapable(available())
    for(const q of [desktop,reduced]) q.addEventListener('change',update)
    return ()=>{for(const q of [desktop,reduced]) q.removeEventListener('change',update)}
  },[])
  return <GlassLens value={value} orientation={vertical?'vertical':'horizontal'} disabled={!motion || !capable}/>
}
window.releaseTrack = host => {
  const entry=tracks.get(host)
  if(!entry)return
  entry.root.unmount()
  entry.mount.remove()
  tracks.delete(host)
}
window.updateTrack = (host, value, vertical=false) => {
  if(!host)return
  let entry=tracks.get(host)
  if(!entry){
    const mount=document.createElement('span')
    mount.style.display='contents'
    mount.dataset.lensMount=''
    host.prepend(mount)
    entry={root:createRoot(mount),mount}
    tracks.set(host,entry)
    host.classList.add('glass-track')
  }
  const motion=!document.documentElement.classList.contains('still')
  const button=host.querySelector('button.active,button[aria-pressed=true]')
  if(!button)return
  const last=host.querySelector('[data-glass-highlight]')
  if(last?.parentElement!==button){
    const from=last?.getBoundingClientRect()
    last?.remove()
    const lens=document.createElement('i')
    lens.dataset.glassHighlight=''
    lens.setAttribute('aria-hidden','true')
    button.prepend(lens)
    if(from && !host.dataset.optics && motion && !reduced.matches){
      const to=lens.getBoundingClientRect()
      lens.animate([{transform:'translate('+(from.x-to.x)+'px,'+(from.y-to.y)+'px)'},{transform:'none'}],
        {duration:420,easing:'cubic-bezier(.2,.82,.22,1)'})
    }
  }
  entry.root.render(<Track value={value} vertical={vertical} motion={motion}/>)
}

// A short specular pulse survives pointer-up on touch screens. No new hit areas.
const pulses = new WeakMap()
document.addEventListener('pointerdown', event => {
  if (event.button !== 0 || reduced.matches || document.documentElement.classList.contains('still')) return
  const el=event.target.closest?.('button:enabled')
  if(!el || el.closest('#dock,.glass-track'))return
  const bounds=el.getBoundingClientRect()
  const x=Math.max(0,Math.min(bounds.width,event.clientX-bounds.left))
  const y=Math.max(0,Math.min(bounds.height,event.clientY-bounds.top))
  const radius=Math.hypot(bounds.width,bounds.height)
  const spot=document.createElement('span')
  spot.className='control-glow'
  spot.setAttribute('aria-hidden','true')
  spot.style.background='radial-gradient(circle at '+x+'px '+y+'px, #ffffff88, #a4ece745 28%, transparent 65%)'
  spot.style.transformOrigin=x+'px '+y+'px'
  pulses.get(el)?.remove()
  el.append(spot)
  pulses.set(el,spot)
  spot.animate([{opacity:0.85,transform:'scale(0.35)'},{opacity:0,transform:'scale(1)'}],
    {duration:Math.min(510,330+radius),easing:'cubic-bezier(.15,.65,.3,1)'}).onfinish=()=>spot.remove()
},{passive:true})
