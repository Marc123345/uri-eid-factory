'use client';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { useModel } from '@/lib/loadModel';
import { modelUrl } from '@/lib/models';
import { BAY_X, AISLE_Z } from '@/lib/content';
import { drive, useUI } from '@/lib/state';
import { BatchRenderer } from './Batch';
import { FloorLogo } from './FloorLogo';
import { LabDisplays } from './LabDisplays';
import { applySurface } from '@/lib/surfaces';

/** DOM pins (explore mode) register here; the render loop positions them. */
export const pins: (HTMLElement | null)[] = [];

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const smooth = (u: number) => u * u * (3 - 2 * u);

/** Camera stop for scene index i (0 hero, 1..7 bays, 8 closing). */
function key(i: number, wide: boolean, portrait: boolean): { pos: THREE.Vector3; tgt: THREE.Vector3 } {
  if (i <= 0) return portrait ? { pos: V(-24, 30, 42), tgt: V(-2, 0, -1) } : { pos: V(-31, 16, 25), tgt: V(-10, 0.5, -1.5) };
  if (i >= 8) return portrait ? { pos: V(24, 30, 42), tgt: V(2, 0, -1) } : { pos: V(30, 15, 24), tgt: V(-3, 0.5, -1.5) };
  const x = BAY_X[i - 1];
  if (i === 5) return { pos: V(x, 6, portrait ? 20 : 15), tgt: V(x - (wide ? 2.8 : 0), 0.6, -1.5) };
  // The microscope is at the rear bench. The SEM is 2.6 m closer to the aisle.
  // Keep both above the mobile panel, and to the right of the desktop card.
  if (i === 6) return wide
    ? { pos: V(18.55, 2.34, 0.05), tgt: V(18.4, 1.03, -3.8) }
    : { pos: V(19.25, 2.55, portrait ? 1 : 2), tgt: V(19.25, portrait ? -0.55 : 0, -3.75) };
  if (i === 7) return wide
    ? { pos: V(21.35, 2.88, 3.47), tgt: V(21.48, 1.02, -1.65) }
    : { pos: V(21.6, 2.85, portrait ? 3.8 : 4.3), tgt: V(22.6, portrait ? -0.95 : -0.12, -1.5) };
  if (portrait) return { pos: V(x + 0.6, 5.2, 13.5), tgt: V(x, 0.3, -1.6) };
  return wide ? { pos: V(x + 1.2, 3.9, 9.3), tgt: V(x - 1.9, 0.75, -1.3) } : { pos: V(x + 0.6, 4.1, 10.5), tgt: V(x, 0.6, -1.4) };
}

// Share a reversible camera path with manual scrolling, route buttons and autoplay.
function frameBench(pos: THREE.Vector3, target: THREE.Vector3, i: number, f: number,
  a: ReturnType<typeof key>, b: ReturnType<typeof key>) {
  pos.lerpVectors(a.pos, b.pos, f);
  target.lerpVectors(a.tgt, b.tgt, f);
  if (i === 5) {
    // Move across the aisle first. A straight diagonal points into the support
    // at (17.5, 2.9). Close the remaining distance more slowly near the bench.
    const u = 1 - f;
    const corner = 20;
    pos.x = u ** 3 * a.pos.x + 3 * u * f * corner + f ** 3 * b.pos.x;
    const start = a.pos.z - a.tgt.z, end = b.pos.z - b.tgt.z;
    pos.z = target.z + start * Math.pow(end / start, f);
    target.x = pos.x + THREE.MathUtils.lerp(a.tgt.x - a.pos.x, b.tgt.x - b.pos.x, f);
    pos.y += 0.42 * 4 * f * u;
  } else if (i === 6) {
    // Lift over the sample cabinet while moving out to the SEM console.
    pos.y += 0.48 * 4 * f * (1 - f);
  }
}

/** Where the batch tote stands for scene index i. */
const toteX = (i: number) => (i <= 0 ? BAY_X[0] - 2.6 : i >= 8 ? BAY_X[6] + 2.6 : BAY_X[i - 1] + 0.9); // ends stay inside the hall (walls at ±25)

interface Parts {
  jars: THREE.Object3D[]; wheels: THREE.Object3D[]; tumblers: THREE.Object3D[];
  sieves: { o: THREE.Object3D; x: number; z: number }[]; tables: { o: THREE.Object3D; x: number }[];
  rotors: { o: THREE.Object3D; w: number }[]; tote: THREE.Object3D | null;
}

function Plant() {
  const gltf = useModel(modelUrl('plant'));
  const { gl, scene, camera } = useThree();
  const parts = useMemo<Parts>(() => {
    const p: Parts = { jars: [], wheels: [], tumblers: [], sieves: [], tables: [], rotors: [], tote: null };
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        const clear = mats.some((x) => x.transparent);
        m.castShadow = !clear; m.receiveShadow = !clear;
        for (const x of mats) {
          // solids are closed meshes: drawing their inside faces only adds overdraw and depth fights
          if (x.transparent) { x.depthWrite = false; (x as THREE.MeshStandardMaterial).envMapIntensity = 1.2; }
          else if (!m.name.startsWith('HALL') || x.name !== 'EID_Glass') x.side = THREE.FrontSide;
          applySurface(x);
        }
      }
      const n = o.name;
      // the hall and the bays never move: skip their per-frame matrix updates
      if (n === 'HALL' || n.startsWith('BAY_')) { o.updateMatrix(); o.matrixAutoUpdate = false; }
      if (n.startsWith('MILL_JAR')) p.jars.push(o);
      else if (n.startsWith('MILL_WHEEL')) p.wheels.push(o);
      else if (n.startsWith('TUMBLER')) p.tumblers.push(o);
      else if (n.startsWith('STIRRER')) p.rotors.push({ o, w: 5 });
      else if (n.startsWith('SIEVE')) p.sieves.push({ o, x: o.position.x, z: o.position.z });
      else if (n.startsWith('TABLE')) p.tables.push({ o, x: o.position.x });
      else if (n === 'ROTOR_A') p.rotors.push({ o, w: 9 });
      else if (n.startsWith('ROTOR_B')) p.rotors.push({ o, w: 14 });
      else if (n === 'TOTE') p.tote = o;
    });
    return p;
  }, [gltf]);

  // compile every shader before the first visible frame, then reveal
  useEffect(() => {
    let live = true;
    gl.compileAsync(scene, camera).catch(() => {}).finally(() => {
      requestAnimationFrame(() => { if (live) useUI.getState().set({ ready: true }); });
    });
    return () => { live = false; };
  }, [gl, scene, camera]);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 1 / 8);
    const t = performance.now() / 1000;
    const k = drive.reduced ? 0.25 : 1;
    for (const j of parts.jars) j.rotation.x += dt * 2.4 * k;
    for (const w of parts.wheels) w.rotation.x += dt * 6 * k;
    for (const b of parts.tumblers) b.rotation.x += dt * 0.9 * k;
    for (const r of parts.rotors) r.o.rotation.y += dt * r.w * k;
    parts.sieves.forEach((s, i) => {
      const a = t * 9 + i;
      s.o.position.x = s.x + Math.cos(a) * 0.006 * k; s.o.position.z = s.z + Math.sin(a) * 0.006 * k;
    });
    parts.tables.forEach((s, i) => { s.o.position.x = s.x + Math.sin(t * 28 + i) * 0.006 * k; });
    if (parts.tote) {
      const p = Math.max(0, Math.min(8, drive.p));
      const i = Math.min(7, Math.floor(p)); const f = smooth(p - i);
      const x = toteX(i) + (toteX(i + 1) - toteX(i)) * f;
      parts.tote.position.set(x, 0, AISLE_Z - 0.9);
    }
  });

  return <primitive object={gltf.scene} />;
}

// The mobile camera is centred on the visible canvas, independent of drawer height.
function labKey(i: number, aspect: number) {
  const x = BAY_X[i - 1];
  const narrow = Math.max(0, Math.min(1, (1.2 - aspect) / 0.55));
  if (i === 6) return { pos: V(18.92, 2.15, -0.3 + narrow * 1.05), tgt: V(19.28, 1.04, -3.75) };
  if (i === 7) return { pos: V(21.4, 2.6, 2.55 + narrow * 1.4), tgt: V(22.48, 1.05, -1.48) };
  if (i === 5) return { pos: V(7.55, 5.65, 7.3 + narrow * 1.4), tgt: V(7.15, 1.28, -1.9) };
  const offsets = [0, 0.95, -0.85, 0.9, -0.7];
  const heights = [0, 3.75, 4.25, 4.1, 3.85];
  return { pos: V(x + offsets[i], heights[i], 6.7 + narrow * 1.6), tgt: V(x, 1.2, -1.75) };
}

function Director({ step = 0 }: { step?: number }) {
  const mobile = Boolean(step);
  const travel = useRef({ from: step, to: step, elapsed: 2, duration: 1 });
  const { camera, gl } = useThree();
  const cam = camera as THREE.PerspectiveCamera;
  const ctl = useRef<OrbitControls | null>(null);
  const tween = useRef<null | { from: { pos: THREE.Vector3; tgt: THREE.Vector3 }; to: { pos: THREE.Vector3; tgt: THREE.Vector3 }; t0: number; dur: number }>(null);
  const tgt = useRef(V(-4, 0.5, -1.5));
  const mode = useUI((s) => s.mode);
  const focus = useUI((s) => s.focus);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const spot = useRef<THREE.SpotLight>(null);
  const frame = useRef(0);

  useEffect(() => {
    if (mobile) return;
    const c = new OrbitControls(cam, gl.domElement);
    c.enableDamping = true; c.dampingFactor = 0.08; c.enabled = false;
    c.minDistance = 4; c.maxDistance = 48; c.maxPolarAngle = 1.42;
    ctl.current = c;
    return () => c.dispose();
  }, [cam, gl, mobile]);

  // entering explore: orbit around what the camera is looking at
  useEffect(() => {
    const c = ctl.current; if (!c) return;
    if (mode === 'explore') { c.target.copy(tgt.current); c.enabled = true; c.update(); }
    else { c.enabled = false; tween.current = null; }
  }, [mode]);

  // explore: fly to the chosen department
  useEffect(() => {
    if (mode !== 'explore' || focus < 0 || !ctl.current) return;
    const portrait = cam.aspect < 0.8;
    tween.current = { from: { pos: cam.position.clone(), tgt: ctl.current.target.clone() }, to: key(focus + 1, focus >= 5 && drive.wide, portrait), t0: performance.now() / 1000, dur: drive.reduced ? 0.01 : 1.3 };
    ctl.current.enabled = false;
  }, [focus, mode, cam]);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 1 / 8);
    // shadows every other frame: nothing on the floor moves fast enough to show the difference
    gl.shadowMap.autoUpdate = false;
    // At either stationary QC bench only the inset is animated in view.
    const atBench = mode === 'scroll' && drive.p >= 5.99 && drive.p <= 7.01 &&
      Math.abs(drive.p - drive.pRaw) < 0.001;
    if (frame.current++ % (step ? (atBench ? 30 : 8) : atBench ? 12 : 2) === 0) gl.shadowMap.needsUpdate = true;
    // Programmatic scroll is already animated. Damping it again makes the camera
    // arrive after the new card. Keep damping for wheel and touch input.
    const follow = drive.guided || useUI.getState().touring;
    const rate = drive.pRaw >= 5 ? 9 : 5;
    if (step) {
      const move = travel.current;
      if (move.to !== step) {
        move.from = drive.p;
        move.to = step;
        move.elapsed = 0;
        move.duration = Math.abs(step - move.from) > 2 ? 0 : (Math.max(step, move.from) > 5 ? 1.45 : 1.18);
      }
      move.elapsed += Math.min(dt, 0.065);
      const u = drive.reduced || !move.duration ? 1 : Math.min(1, move.elapsed / move.duration);
      drive.p = drive.pRaw = THREE.MathUtils.lerp(move.from, move.to, u);
    } else drive.p = drive.reduced || follow ? drive.pRaw :
      THREE.MathUtils.damp(drive.p, drive.pRaw, rate, dt);
    const portrait = cam.aspect < 0.8;
    const fov = step ? THREE.MathUtils.clamp(2 * Math.atan(0.38 / cam.aspect) * 180 / Math.PI, 40, 72) : portrait ? 56 : 38;
    if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    const ui = useUI.getState();
    if (ui.mode === 'scroll') {
      const p = Math.max(0, Math.min(8, drive.p));
      const i = Math.min(step ? 6 : 7, Math.floor(p)); const f = smooth(p - i);
      const a = step ? labKey(i, cam.aspect) : key(i, drive.wide, portrait);
      const b = step ? labKey(i + 1, cam.aspect) : key(i + 1, drive.wide, portrait);
      frameBench(cam.position, tgt.current, i, f, a, b);
      cam.lookAt(tgt.current);
      const s = Math.round(drive.pRaw);
      if (s !== ui.scene) ui.set({ scene: s });
    } else {
      const c = ctl.current!;
      const tw = tween.current;
      if (tw) {
        const u = Math.min(1, (performance.now() / 1000 - tw.t0) / tw.dur); const e = 1 - Math.pow(1 - u, 4);
        cam.position.lerpVectors(tw.from.pos, tw.to.pos, e);
        c.target.lerpVectors(tw.from.tgt, tw.to.tgt, e);
        cam.lookAt(c.target);
        if (u >= 1) { tween.current = null; c.enabled = true; }
      } else c.update();
      tgt.current.copy(c.target);
      // pins above each bay
      const w = gl.domElement.clientWidth, h = gl.domElement.clientHeight;
      BAY_X.forEach((x, i) => {
        const el = pins[i]; if (!el) return;
        tmp.set(x, 2.9, -1.6).project(cam);
        const vis = tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1;
        el.style.transform = `translate3d(${((tmp.x + 1) / 2) * w}px, ${((1 - tmp.y) / 2) * h}px, 0) translate(-50%, -100%)`;
        el.style.opacity = vis ? '1' : '0';
      });
    }
    // a soft pool of light over the bay being looked at
    const sp = spot.current;
    if (sp) {
      let bx = BAY_X[0], best = Infinity;
      for (const x of BAY_X) { const d = Math.abs(x - tgt.current.x - (ui.mode === 'scroll' && drive.wide ? 1.9 : 0)); if (d < best) { best = d; bx = x; } }
      const p = Math.max(0, Math.min(8, drive.p));
      // Follow the selected bench continuously rather than snapping to the nearest aisle.
      if (ui.mode === 'scroll' && p >= (step ? 1 : 5) && p <= 7) {
        const i = Math.min(6, Math.floor(p));
        bx = THREE.MathUtils.lerp(BAY_X[i - 1], BAY_X[i], smooth(p - i));
      }
      const ramp = (v: number) => Math.max(0, Math.min(1, v));
      const on = ui.mode === 'explore' ? (ui.focus >= 0 ? 1 : 0) : ramp((p - 0.4) * 2) * ramp((7.6 - p) * 2);
      sp.position.x += (bx - sp.position.x) * Math.min(1, dt * 4);
      const lab = ui.mode === 'scroll' ? Math.max(0, 1 - Math.abs(6 - p)) : Number(ui.focus === 5);
      sp.target.position.set(sp.position.x, 0.8 * lab, -1.5 - 2.3 * lab);
      sp.target.updateMatrixWorld();
      sp.intensity += (on * 60 - sp.intensity) * Math.min(1, dt * 3);
    }
  });
  return (
    <spotLight ref={spot} position={[BAY_X[0], 6.2, 0.5]} angle={0.62} penumbra={1} decay={1.6} distance={16} intensity={0} color="#fff6ea">
      <object3D attach="target" />
    </spotLight>
  );
}

/** Lowers the pixel ratio when frames are genuinely slow. A steady ~30 fps is a battery-saver cap, not slowness. */
function FrameMonitor() {
  const setDpr = useThree((s) => s.setDpr);
  const dpr = useThree((s) => s.viewport.dpr);
  const iv = useRef<number[]>([]);
  const last = useRef(0);
  useFrame(() => {
    const now = performance.now();
    if (last.current) iv.current.push(now - last.current);
    last.current = now;
    if (iv.current.length < 120) return;
    const s = [...iv.current].sort((a, b) => a - b); iv.current = [];
    const med = s[60], p90 = s[108];
    const capped30 = med > 31 && med < 34.5 && p90 < med * 1.15;
    if (med > 26 && !capped30 && dpr > 1) setDpr(Math.max(1, dpr - 0.5));
  });
  return null;
}

function Lights({ mobile }: { mobile: boolean }) {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env; scene.environmentIntensity = 0.45;
    scene.background = new THREE.Color('#eef0f2');
    scene.fog = new THREE.Fog('#eef0f2', 45, 95);
    return () => { env.dispose(); pm.dispose(); };
  }, [gl, scene]);
  return (
    <>
      <hemisphereLight args={['#ffffff', '#8d939a', 0.75]} />
      <directionalLight
        position={[-14, 24, 16]}
        intensity={2.9}
        castShadow
        shadow-mapSize={mobile ? [1024, 1024] : [2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-34}
        shadow-camera-right={34}
        shadow-camera-top={17}
        shadow-camera-bottom={-17}
        shadow-camera-near={1}
        shadow-camera-far={70}
      />
    </>
  );
}

// High-density screens get enough smoothing from the extra pixels, so they skip multisampling;
// touch devices (phones, tablets) cap the pixel ratio lower.
const isBrowser = typeof window !== 'undefined';
const DPR = isBrowser ? window.devicePixelRatio : 1;
const TOUCH = isBrowser && window.matchMedia('(pointer: coarse)').matches;
const AA = DPR < 1.5;
const DPR_MAX = TOUCH ? 1.5 : 1.75;

interface SceneProps { mobileStep?: number; sample?: number; samplesLoaded?: boolean; onFailure?: () => void }
export default function Scene({ mobileStep, sample, samplesLoaded, onFailure }: SceneProps) {
  const mobile = Boolean(mobileStep);
  return (
    <Canvas
      className={mobile ? '!absolute inset-0' : '!fixed inset-0'}
      shadows
      dpr={[1, mobile ? 1.25 : DPR_MAX]}
      camera={{ fov: 38, near: 0.5, far: 140, position: [-31, 16, 25] }}
      gl={{ antialias: !mobile && AA, powerPreference: 'high-performance', stencil: false }}
      onCreated={({ gl }) => {
        if (onFailure) gl.domElement.addEventListener('webglcontextlost', onFailure, { once: true });
        (window as unknown as { __gl: THREE.WebGLRenderer }).__gl = gl;
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
    >
      <Lights mobile={mobile} />
      <Suspense fallback={null}>
        <Plant />
        <LabDisplays />
      </Suspense>
      <Director step={mobileStep} />
      <FrameMonitor />
      {(!mobile || samplesLoaded) && <BatchRenderer sample={sample} />}
      <FloorLogo />
    </Canvas>
  );
}
