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
import { applySurface } from '@/lib/surfaces';

/** DOM pins (explore mode) register here; the render loop positions them. */
export const pins: (HTMLElement | null)[] = [];

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const smooth = (u: number) => u * u * (3 - 2 * u);
const TANK_DX = [0, 1.7, 3.4];

/** Camera stop for scene index i (0 hero, 1..7 bays, 8 closing). */
function key(i: number, wide: boolean, portrait: boolean): { pos: THREE.Vector3; tgt: THREE.Vector3 } {
  if (i <= 0) return portrait ? { pos: V(-24, 30, 42), tgt: V(-2, 0, -1) } : { pos: V(-31, 16, 25), tgt: V(-10, 0.5, -1.5) };
  if (i >= 8) return portrait ? { pos: V(24, 30, 42), tgt: V(2, 0, -1) } : { pos: V(30, 15, 24), tgt: V(-3, 0.5, -1.5) };
  const x = BAY_X[i - 1];
  if (portrait) return { pos: V(x + 0.6, 5.2, 13.5), tgt: V(x, 0.3, -1.6) };
  return wide ? { pos: V(x + 1.2, 3.9, 9.3), tgt: V(x - 1.9, 0.75, -1.3) } : { pos: V(x + 0.6, 4.1, 10.5), tgt: V(x, 0.6, -1.4) };
}

/** Where the batch tote stands for scene index i. */
const toteX = (i: number) => (i <= 0 ? BAY_X[0] - 6 : i >= 8 ? BAY_X[6] + 7 : BAY_X[i - 1] + 0.9);

interface Parts {
  jars: THREE.Object3D[]; wheels: THREE.Object3D[]; tumblers: THREE.Object3D[];
  hoist: THREE.Object3D | null; basket: THREE.Object3D | null; hoistX: number; basketY: number;
  sieves: { o: THREE.Object3D; x: number; z: number }[]; tables: { o: THREE.Object3D; x: number }[];
  rotors: { o: THREE.Object3D; w: number }[]; tote: THREE.Object3D | null;
}

function Plant() {
  const gltf = useModel(modelUrl('plant'));
  const { gl, scene, camera } = useThree();
  const parts = useMemo<Parts>(() => {
    const p: Parts = { jars: [], wheels: [], tumblers: [], hoist: null, basket: null, hoistX: 0, basketY: 0, sieves: [], tables: [], rotors: [], tote: null };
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
      else if (n === 'COAT_HOIST') { p.hoist = o; p.hoistX = o.position.x; }
      else if (n === 'COAT_BASKET') { p.basket = o; p.basketY = o.position.y; }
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
    // nickel line: 4 s per tank (travel, lower, soak, raise), three tanks then back
    if (parts.hoist && parts.basket) {
      const c = (t * k) % 13.5;
      const tank = Math.min(2, Math.floor(c / 4));
      const u = c - tank * 4;
      let x: number; let dip = 0;
      if (c >= 12) x = TANK_DX[2] * (1 - smooth((c - 12) / 1.5));
      else {
        const from = tank === 0 ? 0 : TANK_DX[tank - 1];
        x = u < 1 ? from + (TANK_DX[tank] - from) * smooth(u) : TANK_DX[tank];
        dip = u < 1 ? 0 : u < 1.6 ? smooth((u - 1) / 0.6) : u < 3.2 ? 1 : 1 - smooth((u - 3.2) / 0.8);
      }
      parts.hoist.position.x = parts.hoistX + x;
      parts.basket.position.y = parts.basketY - 0.62 * dip;
    }
    if (parts.tote) {
      const p = Math.max(0, Math.min(8, drive.p));
      const i = Math.min(7, Math.floor(p)); const f = smooth(p - i);
      const x = toteX(i) + (toteX(i + 1) - toteX(i)) * f;
      parts.tote.position.set(x, 0, AISLE_Z - 0.9);
    }
  });

  return <primitive object={gltf.scene} />;
}

function Director() {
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
    const c = new OrbitControls(cam, gl.domElement);
    c.enableDamping = true; c.dampingFactor = 0.08; c.enabled = false;
    c.minDistance = 4; c.maxDistance = 48; c.maxPolarAngle = 1.42;
    ctl.current = c;
    return () => c.dispose();
  }, [cam, gl]);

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
    tween.current = { from: { pos: cam.position.clone(), tgt: ctl.current.target.clone() }, to: key(focus + 1, false, portrait), t0: performance.now() / 1000, dur: drive.reduced ? 0.01 : 1.3 };
    ctl.current.enabled = false;
  }, [focus, mode, cam]);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 1 / 8);
    // shadows every other frame: nothing on the floor moves fast enough to show the difference
    gl.shadowMap.autoUpdate = false;
    if (frame.current++ % 2 === 0) gl.shadowMap.needsUpdate = true;
    drive.p = drive.reduced ? drive.pRaw : drive.p + (drive.pRaw - drive.p) * (1 - Math.exp(-dt * 5));
    const portrait = cam.aspect < 0.8;
    const fov = portrait ? 56 : 38;
    if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    const ui = useUI.getState();
    if (ui.mode === 'scroll') {
      const p = Math.max(0, Math.min(8, drive.p));
      const i = Math.min(7, Math.floor(p)); const f = smooth(p - i);
      const a = key(i, drive.wide, portrait), b = key(i + 1, drive.wide, portrait);
      cam.position.lerpVectors(a.pos, b.pos, f);
      tgt.current.lerpVectors(a.tgt, b.tgt, f);
      cam.lookAt(tgt.current);
      const s = Math.round(p);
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
      const ramp = (v: number) => Math.max(0, Math.min(1, v));
      const on = ui.mode === 'explore' ? (ui.focus >= 0 ? 1 : 0) : ramp((p - 0.4) * 2) * ramp((7.6 - p) * 2);
      sp.position.x += (bx - sp.position.x) * Math.min(1, dt * 4);
      sp.target.position.set(sp.position.x, 0, -1.5);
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

function Lights() {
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
        shadow-mapSize={[2048, 2048]}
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

export default function Scene() {
  return (
    <Canvas
      className="!fixed inset-0"
      shadows="soft"
      dpr={[1, DPR_MAX]}
      camera={{ fov: 38, near: 0.5, far: 140, position: [-31, 16, 25] }}
      gl={{ antialias: AA, powerPreference: 'high-performance', stencil: false }}
      onCreated={({ gl }) => { (window as unknown as { __gl: THREE.WebGLRenderer }).__gl = gl; gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05; }}
    >
      <Lights />
      <Suspense fallback={null}>
        <Plant />
      </Suspense>
      <Director />
      <FrameMonitor />
      <BatchRenderer />
      <FloorLogo />
    </Canvas>
  );
}
