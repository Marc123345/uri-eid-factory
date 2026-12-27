'use client';
import { useEffect, useRef } from 'react';
import { DEPARTMENTS } from '@/lib/content';
import { drive, useUI } from '@/lib/state';
import { BatchSlot } from './Batch';

const two = (n: number) => String(n).padStart(2, '0');

/** Hands-free tour: scrolls the page itself, stopping at each department long enough to read it. */
const HOLD = [4500, ...DEPARTMENTS.map(() => 9000)];
const MOVE = 3200; // ms between stops

function useTour() {
  const touring = useUI((s) => s.touring);
  const set = useUI((s) => s.set);
  useEffect(() => {
    if (!touring) return;
    const stops = () => [...document.querySelectorAll<HTMLElement>('[data-scene]')].map((el) =>
      Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight, el.offsetTop + el.offsetHeight / 2 - innerHeight / 2)));
    const ease = (t: number) => t * t * (3 - 2 * t);
    const to = (y: number) => window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
    let raf = 0, timer = 0, alive = true;
    const stop = () => { if (alive) set({ touring: false }); };
    const move = (i: number) => {
      const ys = stops();
      if (i >= ys.length) { stop(); return; }
      const from = window.scrollY, dest = ys[i];
      const hold = () => { timer = window.setTimeout(() => move(i + 1), HOLD[i] ?? 8000); };
      if (drive.reduced || Math.abs(dest - from) < 2) { to(dest); hold(); return; }
      const t0 = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / MOVE);
        to(from + (dest - from) * ease(t));
        if (t < 1) raf = requestAnimationFrame(step); else hold();
      };
      raf = requestAnimationFrame(step);
    };
    // start from the stop nearest to where the visitor is now
    const ys = stops();
    let start = 0;
    ys.forEach((y, i) => { if (Math.abs(y - scrollY) < Math.abs(ys[start] - scrollY)) start = i; });
    if (start >= ys.length - 1) start = 0;
    move(start);
    // any input of the visitor's own ends the tour
    const opts = { passive: true } as AddEventListenerOptions;
    const keys = (e: KeyboardEvent) => { if (!['Shift', 'Alt', 'Control', 'Meta', 'Tab'].includes(e.key)) stop(); };
    addEventListener('wheel', stop, opts);
    addEventListener('touchstart', stop, opts);
    addEventListener('keydown', keys);
    return () => {
      alive = false; cancelAnimationFrame(raf); clearTimeout(timer);
      removeEventListener('wheel', stop); removeEventListener('touchstart', stop); removeEventListener('keydown', keys);
    };
  }, [touring, set]);
}

/** Start the tour by itself once the hall has loaded, unless the visitor has already started moving around. */
function useAutoplay() {
  const ready = useUI((s) => s.ready);
  const set = useUI((s) => s.set);
  useEffect(() => {
    if (!ready || drive.reduced || location.hash || scrollY > 40) return;
    let moved = false;
    const mark = () => { moved = true; };
    const opts = { passive: true } as AddEventListenerOptions;
    addEventListener('wheel', mark, opts); addEventListener('touchstart', mark, opts); addEventListener('keydown', mark); addEventListener('pointerdown', mark);
    const t = window.setTimeout(() => {
      if (!moved && scrollY <= 40 && useUI.getState().mode === 'scroll') set({ touring: true });
    }, 1800);
    return () => { clearTimeout(t); removeEventListener('wheel', mark); removeEventListener('touchstart', mark); removeEventListener('keydown', mark); removeEventListener('pointerdown', mark); };
  }, [ready, set]);
}

/** Seven departments in production order. Click one to travel there; the active one tracks the scroll. */
function RouteBar() {
  const scene = useUI((s) => s.scene);
  const set = useUI((s) => s.set);
  const animation = useRef(0);
  const cancel = () => {
    cancelAnimationFrame(animation.current);
    drive.guided = false;
  };
  useEffect(() => {
    const events = ['wheel', 'touchstart', 'keydown', 'resize'];
    events.forEach((name) => window.addEventListener(name, cancel, { passive: true }));
    return () => {
      cancel();
      events.forEach((name) => window.removeEventListener(name, cancel));
    };
  }, []);
  const go = (i: number) => {
    set({ touring: false });
    cancel();
    const el = document.getElementById(DEPARTMENTS[i].id);
    if (!el) return;
    if (drive.reduced || i < 4 || drive.pRaw < 4.9) {
      el.scrollIntoView({ block: 'center', behavior: drive.reduced ? 'instant' : 'smooth' });
      return;
    }
    const from = window.scrollY;
    const distance = el.offsetTop + el.offsetHeight / 2 - innerHeight / 2 - from;
    const duration = Math.min(2300, 1450 * Math.abs(i + 1 - drive.pRaw));
    if (duration < 60) { el.scrollIntoView({ block: 'center', behavior: 'instant' }); return; }
    const start = performance.now();
    drive.guided = true;
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      window.scrollTo({ top: from + distance * t * t * (3 - 2 * t), behavior: 'instant' });
      if (t < 1) animation.current = requestAnimationFrame(step);
      else drive.guided = false;
    };
    animation.current = requestAnimationFrame(step);
  };
  return (
    <nav aria-label="Departments" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white">
      <ol className="grid grid-cols-7">
        {DEPARTMENTS.map((d, i) => {
          const on = scene === i + 1;
          const done = scene > i + 1;
          return (
            <li key={d.id} className="border-line [&:not(:first-child)]:border-l">
              <button
                type="button"
                aria-label={d.name} onClick={() => go(i)}
                aria-current={on ? 'step' : undefined}
                className={`route-step group relative flex w-full flex-col items-start gap-1 px-2 pt-3 pb-3 text-left md:px-4 ${on ? 'is-on' : ''}`}
              >
                <span aria-hidden className={`absolute inset-x-0 top-0 h-[3px] transition-colors duration-300 ${on ? 'bg-navy' : done ? 'bg-navy/35' : 'bg-transparent'}`} />
                <span className={`font-heading text-[12px] font-semibold tabular-nums ${on ? 'text-navy' : 'text-mute'}`}>{two(i + 1)}</span>
                <span className={`hidden text-[13px] leading-tight lg:block ${on ? 'text-ink' : 'text-mute group-hover:text-ink'}`}>{d.name}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export default function Story() {
  const ready = useUI((s) => s.ready);
  const root = useRef<HTMLDivElement>(null);
  useTour();
  useAutoplay();

  // scroll -> scene index: interpolate the viewport centre between section centres
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    drive.reduced = mq.matches;
    let centres: number[] = [];
    const measure = () => {
      drive.wide = window.innerWidth >= 1024;
      centres = [...(root.current?.querySelectorAll<HTMLElement>('[data-scene]') ?? [])].map((el) => el.offsetTop + el.offsetHeight / 2);
      onScroll();
    };
    const onScroll = () => {
      if (!centres.length) return;
      const c = window.scrollY + window.innerHeight / 2;
      let p = 0;
      if (c <= centres[0]) p = 0;
      else if (c >= centres[centres.length - 1]) p = centres.length - 1;
      else for (let i = 0; i < centres.length - 1; i++) if (c < centres[i + 1]) { p = i + (c - centres[i]) / (centres[i + 1] - centres[i]); break; }
      drive.pRaw = p;
    };
    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure);
    const ro = new ResizeObserver(measure); if (root.current) ro.observe(root.current);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', measure); ro.disconnect(); };
  }, []);

  return (
    <>
      <div className={`loader ${ready ? 'is-done' : ''}`} aria-hidden={ready}>
        <p className="text-[13px] text-mute">Loading the process floor</p>
      </div>
      <main id="top" ref={root} className="story relative z-10">
        <section data-scene className="tour-stop">
          <article className="tour-card">
            <div className="card-label">Manufacturing process</div>
            <BatchSlot stage={0} />
            <div className="panel">
              <h1>From raw diamond to graded powder</h1>
              <p>Follow one batch through the seven departments of the E.I.D process floor, from the mills to final inspection.</p>
              <p className="equipment">Scroll or select a department below to move through the tour.</p>
            </div>
          </article>
        </section>

        {DEPARTMENTS.map((d, i) => (
          <section key={d.id} id={d.id} data-scene className="tour-stop">
            <article className="tour-card">
              <div className="card-label">Department {two(i + 1)} / {two(DEPARTMENTS.length)}</div>
              <BatchSlot stage={i + 1} />
              <div className="panel">
                <h2>{d.name}</h2>
                <p>{d.body}</p>
                <p className="equipment">{d.bay}</p>
              </div>
            </article>
          </section>
        ))}
      </main>
      <RouteBar />
    </>
  );
}
