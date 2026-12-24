'use client';
import { useEffect, useRef } from 'react';
import { DEPARTMENTS, CONTACT_URL } from '@/lib/content';
import { drive, useUI } from '@/lib/state';
import { pins } from './Scene';
import { BatchSlot } from './Batch';

const two = (n: number) => String(n).padStart(2, '0');

/** Hands-free tour: scrolls the page itself, stopping at each department long enough to read it. */
const HOLD = [4500, 9000, 9000, 9000, 9000, 9000, 9000, 9000, 6000]; // ms on hero, 01..07, closing
const MOVE = 3200; // ms between stops

function useTour() {
  const touring = useUI((s) => s.touring);
  const set = useUI((s) => s.set);
  useEffect(() => {
    if (!touring) return;
    const stops = () => [...document.querySelectorAll<HTMLElement>('[data-scene]')].map((el) =>
      Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight, el.offsetTop + el.offsetHeight / 2 - innerHeight / 2)));
    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const to = (y: number) => window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
    let raf = 0, timer = 0, alive = true;
    // trackpad momentum from before the tour started keeps sending wheel events for a moment: ignore those
    const started = performance.now();
    const stop = () => { if (alive && performance.now() - started > 1500) set({ touring: false }); };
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

function TourButton({ className = 'btn btn-line' }: { className?: string }) {
  const touring = useUI((s) => s.touring);
  const ready = useUI((s) => s.ready);
  const set = useUI((s) => s.set);
  return (
    <button type="button" className={className} disabled={!ready} aria-pressed={touring}
      onClick={() => set({ touring: !touring })}>
      {touring ? 'Stop the tour' : 'Play the tour'}
    </button>
  );
}

function Header() {
  const mode = useUI((s) => s.mode);
  return (
    <header className="site-header fixed inset-x-0 top-0 z-30 flex items-center justify-between border-b border-line bg-white px-5 py-3 md:px-8">
      <a href="#top" className="flex items-center gap-3" aria-label="E.I.D process floor, back to the start">
        <img src="/brand/eid-logo-solid.svg" alt="" width={28} height={28} className="brand-mark" />
        <span className="font-heading text-[17px] font-bold tracking-[-0.02em] text-ink">E.I.D</span>
        <span className="hidden text-[13px] text-mute sm:inline">Process floor</span>
      </a>
      <div className="flex items-center gap-2">
        {mode === 'scroll' && <TourButton />}
        <a href={CONTACT_URL} target="_top" className="btn btn-solid">Contact E.I.D</a>
      </div>
    </header>
  );
}

/** Seven departments in production order. Click one to travel there; the active one tracks the scroll. */
function RouteBar() {
  const scene = useUI((s) => s.scene);
  const mode = useUI((s) => s.mode);
  const set = useUI((s) => s.set);
  if (mode !== 'scroll') return null;
  const go = (i: number) => {
    set({ touring: false });
    document.getElementById(DEPARTMENTS[i].id)?.scrollIntoView({ behavior: drive.reduced ? 'auto' : 'smooth' });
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

function Explore() {
  const mode = useUI((s) => s.mode);
  const focus = useUI((s) => s.focus);
  const set = useUI((s) => s.set);
  if (mode !== 'explore') return null;
  const d = focus >= 0 ? DEPARTMENTS[focus] : null;
  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      <div className="explore-bar pointer-events-auto absolute top-[72px] left-5 flex items-center gap-4 md:left-8">
        <button type="button" className="btn btn-solid" onClick={() => set({ mode: 'scroll', focus: -1 })}>Back to the tour</button>
        <p className="hidden text-[13px] text-ink md:block">Drag to look around, scroll to zoom, or choose a department.</p>
      </div>
      {DEPARTMENTS.map((dep, i) => (
        <button
          key={dep.id}
          ref={(el) => { pins[i] = el; }}
          type="button"
          onClick={() => set({ focus: i })}
          className={`pin pointer-events-auto absolute top-0 left-0 ${focus === i ? 'is-on' : ''}`}
          style={{ opacity: 0 }}
        >
          <span className="tabular-nums">{two(i + 1)}</span>
          <span className="hidden md:inline">{dep.name}</span>
        </button>
      ))}
      {d && (
        <section aria-live="polite" className="pointer-events-auto absolute right-5 bottom-5 left-5 md:right-auto md:bottom-8 md:left-8 md:w-[400px]">
          <BatchSlot stage={focus === 5 ? 4 : focus + 1} />
          <div className="panel panel-under">
          <p className="font-heading text-[13px] font-semibold text-navy tabular-nums">{two(focus + 1)} / 07</p>
          <h2 className="font-heading mt-1 text-[24px] font-bold tracking-[-0.02em] text-ink">{d.name}</h2>
          <p className="mt-3 text-[15px] leading-relaxed text-body">{d.body}</p>
          <p className="mt-4 border-t border-line pt-3 text-[13px] text-mute">In this bay: {d.bay}</p>
          </div>
        </section>
      )}
    </div>
  );
}

export default function Story() {
  const ready = useUI((s) => s.ready);
  const mode = useUI((s) => s.mode);
  const set = useUI((s) => s.set);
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

  useEffect(() => {
    document.documentElement.classList.toggle('exploring', mode === 'explore');
  }, [mode]);

  return (
    <>
      <Header />
      <div className={`loader ${ready ? 'is-done' : ''}`} aria-hidden={ready}>
        <p className="text-[13px] text-mute">Loading the process floor</p>
      </div>
      <main id="top" ref={root} className={`story relative z-10 ${mode === 'explore' ? 'is-hidden' : ''}`}>
        <section data-scene className="flex min-h-[100svh] items-end px-5 pt-24 pb-32 md:px-8 lg:items-center lg:pb-24">
          <div className="max-w-[520px]">
            <BatchSlot stage={0} />
            <div className="panel panel-under">
            <h1 className="font-heading text-[clamp(2.1rem,1.4rem+2.6vw,3.4rem)] leading-[1.04] font-bold tracking-[-0.035em] text-ink">From raw diamond to graded powder</h1>
            <p className="mt-4 text-[16px] leading-relaxed text-body">Follow one batch through the seven departments of the E.I.D process floor, from the mills to final inspection.</p>
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
              <TourButton className="btn btn-solid" />
              <p className="text-[13px] text-mute">The tour plays through all seven departments on its own. Scroll or pick a department below to take over.</p>
            </div>
            </div>
          </div>
        </section>

        {DEPARTMENTS.map((d, i) => (
          <section key={d.id} id={d.id} data-scene className="flex min-h-[100svh] items-end px-5 pb-[84px] md:px-8 lg:min-h-[135svh] lg:items-center lg:pb-0">
            <article className="w-full max-w-[440px]">
              <BatchSlot stage={i === 5 ? 4 : i + 1} />
              <div className="panel panel-under">
              <p className="font-heading text-[13px] font-semibold text-navy tabular-nums">{two(i + 1)} / 07</p>
              <h2 className="font-heading mt-1 text-[clamp(1.6rem,1.2rem+1.4vw,2.25rem)] leading-[1.08] font-bold tracking-[-0.03em] text-ink">{d.name}</h2>
              <p className="mt-3 text-[15.5px] leading-relaxed text-body">{d.body}</p>
              <p className="mt-4 border-t border-line pt-3 text-[13px] text-mute">In this bay: {d.bay}</p>
              </div>
            </article>
          </section>
        ))}

        <section data-scene className="flex min-h-[100svh] items-end px-5 pb-32 md:px-8 lg:items-center lg:pb-24">
          <div className="panel max-w-[520px]">
            <h2 className="font-heading text-[clamp(1.8rem,1.3rem+2vw,2.8rem)] leading-[1.06] font-bold tracking-[-0.03em] text-ink">Walk the floor yourself</h2>
            <p className="mt-4 text-[15.5px] leading-relaxed text-body">Look around the hall and open any department. When you know the grade you need, E.I.D’s team will match it to your application.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" className="btn btn-solid" disabled={!ready} onClick={() => set({ mode: 'explore', focus: -1, touring: false })}>Explore the floor</button>
              <a href={CONTACT_URL} target="_top" className="btn btn-line">Ask E.I.D about a grade</a>
            </div>
            <p className="mt-6 border-t border-line pt-3 text-[12px] leading-relaxed text-mute">A 3D concept by Marc Friedman for E.I.D Ltd. The equipment is illustrative, not a plan of the real factory.</p>
          </div>
        </section>
      </main>
      <RouteBar />
      <Explore />
    </>
  );
}
