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
