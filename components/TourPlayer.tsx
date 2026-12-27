'use client'
import { useState, useEffect, Component, type ReactNode } from 'react'
import { DEPARTMENTS } from '@/lib/content'
import Scene from './Scene'
import MobileTour from './MobileTour'
import { useUI, drive } from '@/lib/state'
import Story from './Story'

function Steps() {
  const [index, select] = useState(0)
  const stop = DEPARTMENTS[index]
  return <main className="mx-auto flex min-h-svh max-w-4xl flex-col justify-center gap-5 bg-white p-6 sm:p-10">
    <nav aria-label="Departments" className="grid grid-cols-7 gap-1">
      {DEPARTMENTS.map((d, i) => <button type="button" key={d.id} title={d.name} aria-label={d.name}
        aria-current={index === i ? 'step' : undefined} onClick={() => select(i)}
        className={`min-h-11 text-sm font-semibold ${index === i ? 'bg-navy text-white' : 'bg-[#eef0f2] text-ink'}`}>0{i + 1}</button>)}
    </nav>
    <article aria-live="polite" className="tour-card fallback-card">
      <div className="card-label">Department 0{index + 1} / 0{DEPARTMENTS.length}</div>
      <div className="panel"><h1>{stop.name}</h1>
      <p>{stop.body}</p>
      <p className="equipment">{stop.bay}</p></div>
    </article>
    <div className="flex justify-between gap-4">
      <button className="btn btn-line disabled:opacity-40" disabled={!index} onClick={() => select(index - 1)}>Previous</button>
      <button className="btn btn-solid" onClick={() => select((index + 1) % DEPARTMENTS.length)}>{index === DEPARTMENTS.length - 1 ? 'Start again' : 'Next'}</button>
    </div>
    <p className="text-xs text-mute">Text tour · The 3D view requires WebGL 2 and hardware acceleration.</p>
  </main>
}

class Guard extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? <Steps /> : this.props.children }
}

export default function TourPlayer() {
  const [mobile, setMobile] = useState(false)
  const [supported, setSupported] = useState<boolean | null>(null)
  useEffect(() => {
    const query = window.matchMedia('(max-width: 1023px), (pointer: coarse) and (max-height: 600px)')
    const sync = () => {
      useUI.getState().set({ ready: false, touring: false })
      drive.guided = false
      setMobile(query.matches)
    }
    sync()
    query.addEventListener('change', sync)
    try {
      const context = document.createElement('canvas').getContext('webgl2')
      setSupported(Boolean(context))
      context?.getExtension('WEBGL_lose_context')?.loseContext()
    } catch { setSupported(false) }
    return () => query.removeEventListener('change', sync)
  }, [])
  if (supported === null) return <p role="status" className="p-8">Loading the E.I.D process floor…</p>
  if (!supported) return <Steps />
  return <Guard>{mobile ? <MobileTour onFailure={() => setSupported(false)} /> : <><Scene /><Story /></>}</Guard>
}
