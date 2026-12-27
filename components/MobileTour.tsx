'use client';
import { useEffect, useRef, useState } from 'react';
import { DEPARTMENTS } from '@/lib/content';
import { drive, useUI } from '@/lib/state';
import { BATCH_CAPTIONS } from './Batch';
import Scene from './Scene';

const summaries = [
  'Mills and tumblers shape the raw diamond grit.',
  'Washing removes dust and surface impurities.',
  'A nickel layer helps hold grit in the bond.',
  'Sieves separate sizes. Tables sort crystal shapes.',
  'Columns and centrifuges separate fine powders.',
  'Sieves and microscopes check grain size and shape.',
  'Particle analysis and SEM verify the final grade.',
];
const last = DEPARTMENTS.length - 1;
const number = (n: number) => String(n).padStart(2, '0');

function Arrow({ back = false }: { back?: boolean }) {
  return <svg aria-hidden="true" width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" style={{ transform: back ? 'rotate(180deg)' : undefined }}>
    <path d="M3 10h14m-6-6 6 6-6 6" />
  </svg>;
}

export default function MobileTour({ onFailure }: { onFailure: () => void }) {
  const ready = useUI(s => s.ready);
  const reduced = useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [index, setIndex] = useState(() => Math.max(0, DEPARTMENTS.findIndex(d => '#' + d.id === location.hash)));
  const [playing, setPlaying] = useState(!reduced.current && !location.hash);
  const [expanded, setExpanded] = useState(false);
  const [visited, setVisited] = useState(false);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const d = DEPARTMENTS[index];

  function go(next: number) {
    setPlaying(false);
    setExpanded(false);
    setIndex(Math.max(0, Math.min(last, next)));
  }

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      drive.reduced = reduced.current = query.matches;
      if (query.matches) setPlaying(false);
    };
    const hide = () => { if (document.hidden) setPlaying(false); };
    update();
    query.addEventListener('change', update);
    document.addEventListener('visibilitychange', hide);
    return () => {
      query.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);

  useEffect(() => {
    if (!ready || !playing || expanded) return;
    const timer = window.setTimeout(() => {
      if (index === last) setPlaying(false);
      else setIndex(index + 1);
    }, 9000);
    return () => window.clearTimeout(timer);
  }, [playing, ready, index, expanded]);

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(index + 1);
      if (e.key === 'ArrowLeft') go(index - 1);
      if (e.key === 'Escape' && expanded) setExpanded(false);
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [index, expanded]);

  return <main className="mobile-tour" aria-label="Factory tour"
    onPointerDown={e => {
      if (!e.isPrimary || (e.target as Element).closest('button')) return;
      start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
      e.currentTarget.setPointerCapture(e.pointerId);
    }}
    onPointerCancel={() => { start.current = null; }}
    onPointerUp={e => {
      const touch = start.current;
      start.current = null;
      if (!touch || touch.id !== e.pointerId) return;
      const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
      if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.4) go(index + (dx < 0 ? 1 : -1));
    }}>
    <div className="lab-window">
      <div className="lab-stage"><Scene mobileStep={index + 1} sample={expanded ? index + 1 : 0} samplesLoaded={visited} onFailure={onFailure} /></div>
      {ready && !expanded && index === 0 && <span className="swipe-note">Swipe to explore <Arrow /></span>}
      {!ready && <div className="loader" role="status">Loading the factory…</div>}
      {expanded ? <span className="sample-label">{BATCH_CAPTIONS[index + 1]}</span> :
        <button className="tour-playback" disabled={!ready} onClick={() => {
          if (!playing && index === last) setIndex(0);
          setPlaying(!playing);
        }}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d={playing ? 'M3 2h3.5v12H3zM9.5 2H13v12H9.5z' : 'M3 1l11 7-11 7z'} />
          </svg>
          {playing ? 'Pause' : index === last ? 'Replay' : 'Play'}
        </button>}
    </div>
    <section className={'lab-drawer' + (expanded ? ' open' : '')} aria-label="Department information">
      <div className="lab-progress" aria-hidden="true">{DEPARTMENTS.map((item, i) =>
        <span key={item.id} className={i === index ? 'current' : i < index ? 'past' : ''} />)}</div>
      <div className="lab-copy" key={d.id + expanded} id="lab-copy" tabIndex={expanded ? 0 : undefined}>
        <div aria-live="polite" aria-atomic="true">
          <div className="lab-counter">Department {number(index + 1)} / {number(last + 1)}</div>
          <h1>{d.name}</h1>
        </div>
        <p>{expanded ? d.body : summaries[index]}</p>
        {expanded && <p className="lab-equipment"><strong>Equipment</strong>{d.bay}</p>}
      </div>
      <nav aria-label="Tour controls">
        <button aria-label="Previous department" disabled={!index} onClick={() => go(index - 1)}><Arrow back /></button>
        <button aria-controls="lab-copy" aria-expanded={expanded} onClick={() => {
          setPlaying(false); setVisited(true); setExpanded(!expanded);
        }}>{expanded ? 'Back to lab' : 'View details'}</button>
        <button onClick={() => go(index === last ? 0 : index + 1)}>{index === last ? 'Restart' : 'Next'}<Arrow /></button>
      </nav>
    </section>
  </main>;
}
