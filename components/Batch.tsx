'use client';
// The batch itself: procedural diamond crystals drawn into the panel the reader is looking at.
// One extra pass in the main canvas (scissored to the panel's rectangle), so there is no second WebGL context
// and no cost when no panel is on screen. Stage = scene index: 0 raw, 1..7 the departments.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const BATCH_CAPTIONS = [
  'Raw diamond',
  'Crushed and shaped grit',
  'Clean grit',
  'Nickel-coated grit',
  'Grit sized by mesh',
  'Micron powder, settling',
  'Sub-micron powder',
  'Inspected before release',
];

/** DOM slot inside a panel: the renderer draws the batch for `stage` into this element's rectangle. */
export function BatchSlot({ stage }: { stage: number }) {
  // transparent window: the canvas behind the page shows through it
  return (
    <div data-batch={stage} className="batch-view" role="img" aria-label={`Illustration of the batch: ${BATCH_CAPTIONS[stage]}`}>
      <span className="batch-cap">{BATCH_CAPTIONS[stage]}</span>
    </div>
  );
}

// ------------------------------------------------------------------ geometry
function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Natural octahedral crystal with uneven, slightly truncated corners. */
function octa(r: () => number) {
  const pts: THREE.Vector3[] = [];
  const axes = [v(1, 0, 0), v(-1, 0, 0), v(0, 1, 0), v(0, -1, 0), v(0, 0, 1), v(0, 0, -1)];
  for (const a of axes) {
    const k = 0.78 + r() * 0.12; // truncation
    for (const b of axes) if (Math.abs(a.dot(b)) < 0.5) pts.push(a.clone().multiplyScalar(k).addScaledVector(b, 1 - k + r() * 0.05));
  }
  const g = new ConvexGeometry(pts); g.scale(1 + r() * 0.25, 1 + r() * 0.2, 1 + r() * 0.25); return g;
}
/** Angular crushed shard. */
function shard(r: () => number) {
  const pts: THREE.Vector3[] = [];
  const n = 7 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) pts.push(v(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiply(v(1.25, 0.75, 0.9)));
  return new ConvexGeometry(pts);
}
/** Blocky, shaped grain (what tumbling aims for). */
function blocky(r: () => number) {
  const pts: THREE.Vector3[] = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) pts.push(v(x * (0.55 + r() * 0.15), y * (0.55 + r() * 0.15), z * (0.55 + r() * 0.15)));
  for (const a of [v(1, 0, 0), v(-1, 0, 0), v(0, 1, 0), v(0, -1, 0), v(0, 0, 1), v(0, 0, -1)]) pts.push(a.multiplyScalar(0.8 + r() * 0.1));
  return new ConvexGeometry(pts);
}
/** Blocky grain under a spiky electroless nickel coat (cf. the coated-grit micrograph). */
function coated(r: () => number) {
  const parts: THREE.BufferGeometry[] = [blocky(r)];
  parts[0].scale(1.08, 1.08, 1.08);
  const n = 22;
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, rad = Math.sqrt(1 - y * y), th = i * 2.39996;
    const dir = v(Math.cos(th) * rad, y, Math.sin(th) * rad);
    const c = new THREE.ConeGeometry(0.085, 0.42 + r() * 0.16, 5).toNonIndexed();
    c.deleteAttribute('uv');
    c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), dir));
    c.translate(dir.x * 0.82, dir.y * 0.82, dir.z * 0.82);
    parts.push(c);
  }
  const g = mergeGeometries(parts.map((p) => { const q = p.index ? p.toNonIndexed() : p; if (q.hasAttribute('uv')) q.deleteAttribute('uv'); return q; }))!;
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ stages
interface Stage { group: THREE.Group; tick?: (t: number, dt: number) => void }

function instanced(geos: THREE.BufferGeometry[], mat: THREE.Material, place: (i: number, m: THREE.Matrix4) => void, count: number) {
  // spread `count` instances across the geometry variants
  const out: THREE.InstancedMesh[] = [];
  const per = Math.ceil(count / geos.length);
  let idx = 0;
  for (const g of geos) {
    const n = Math.min(per, count - idx); if (n <= 0) break;
    const im = new THREE.InstancedMesh(g, mat, n);
    const m = new THREE.Matrix4();
    for (let k = 0; k < n; k++) { place(idx++, m); im.setMatrixAt(k, m); }
    im.instanceMatrix.needsUpdate = true; im.frustumCulled = false;
    out.push(im);
  }
  return out;
}

function buildStages(): Stage[] {
  const r = rng(7);
  const q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const randRot = () => q.setFromEuler(e.set(r() * 6.28, r() * 6.28, r() * 6.28));
  /** point inside a soft ball */
  const ball = (R: number) => { const u = Math.cbrt(r()) * R, th = r() * 6.28, ph = Math.acos(2 * r() - 1); return p.set(u * Math.sin(ph) * Math.cos(th), u * Math.cos(ph) * 0.8, u * Math.sin(ph) * Math.sin(th)); };

  const raw = new THREE.MeshPhysicalMaterial({ color: '#7f8589', roughness: 0.5, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.5, flatShading: true });
  const crushed = new THREE.MeshPhysicalMaterial({ color: '#8a9198', roughness: 0.32, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.3, flatShading: true });
  const clean = new THREE.MeshPhysicalMaterial({ color: '#5d6a7c', roughness: 0.03, metalness: 0, ior: 2.4, specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0.02, flatShading: true, envMapIntensity: 2.2 });
  const nickel = new THREE.MeshStandardMaterial({ color: '#7c838a', roughness: 0.36, metalness: 0.9, flatShading: true });
  const steel = new THREE.MeshStandardMaterial({ color: '#b3b8bc', roughness: 0.3, metalness: 1 });

  const octs = [0, 1, 2, 3].map(() => octa(r));
  const shards = [0, 1, 2, 3].map(() => shard(r));
  const blocks = [0, 1, 2, 3].map(() => blocky(r));
  const coats = [0, 1].map(() => coated(r));
  const stages: Stage[] = [];
  const grp = (...o: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...o); return g; };

  // 0 raw: a few large octahedral crystals
  stages.push({ group: grp(...instanced(octs, raw, (_, m) => { m.compose(ball(1.05).clone(), randRot().clone(), s.setScalar(0.2 + r() * 0.17).clone()); }, 22)) });
  // 1 crushed + shaped: shards and blocky grains together
  const g1 = grp(
    ...instanced(shards, crushed, (_, m) => m.compose(ball(1.15).clone(), randRot().clone(), s.setScalar(0.07 + r() * 0.05).clone()), 70),
    ...instanced(blocks, crushed, (_, m) => m.compose(ball(1.15).clone(), randRot().clone(), s.setScalar(0.07 + r() * 0.04).clone()), 70),
  );
  stages.push({ group: g1 });
  // 2 clean: the same kind of grit, bright and clear
  stages.push({ group: grp(...instanced(blocks, clean, (_, m) => m.compose(ball(1.15).clone(), randRot().clone(), s.setScalar(0.075 + r() * 0.04).clone()), 140)) });
  // 3 nickel-coated
  stages.push({ group: grp(...instanced(coats, nickel, (_, m) => m.compose(ball(1.1).clone(), randRot().clone(), s.setScalar(0.1 + r() * 0.03).clone()), 70)) });
  // 4 sized by mesh: three sieve decks, one grain size each
  const g4 = new THREE.Group();
  [[0.62, 0.13, 26], [0, 0.09, 55], [-0.62, 0.06, 110]].forEach(([y, size, n]) => {
    const deck = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.025, 8, 64), steel); deck.rotation.x = Math.PI / 2; deck.position.y = y - size * 0.6;
    g4.add(deck);
    g4.add(...instanced(blocks, clean, (_, m) => { const a = r() * 6.28, d = Math.sqrt(r()) * 0.82; m.compose(p.set(Math.cos(a) * d, y, Math.sin(a) * d).clone(), randRot().clone(), s.setScalar(size * (0.92 + r() * 0.16)).clone()); }, n));
  });
  g4.rotation.x = 0.35;
  stages.push({ group: g4 });
  // 5 micron powder settling: fine grains drifting down through a column of suspension
  const N5 = 900, pos5: THREE.Vector3[] = [], sp5: number[] = [];
  const g5meshes = instanced(blocks, clean, (i, m) => { const a = r() * 6.28, d = Math.sqrt(r()) * 0.75; const P = v(Math.cos(a) * d, r() * 2.2 - 1.1, Math.sin(a) * d); pos5[i] = P; sp5[i] = 0.05 + r() * 0.12; m.compose(P, randRot().clone(), s.setScalar(0.018 + r() * 0.01).clone()); }, N5);
  const g5 = grp(...g5meshes);
  const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), ts = new THREE.Vector3();
  stages.push({
    group: g5,
    tick: (_, dt) => {
      let i = 0;
      for (const im of g5meshes) for (let k = 0; k < im.count; k++, i++) {
        const P = pos5[i]; P.y -= sp5[i] * dt; if (P.y < -1.1) P.y += 2.2;
        im.getMatrixAt(k, tm); tm.decompose(ts.set(0, 0, 0), tq, ts); tm.compose(P, tq, ts); im.setMatrixAt(k, tm);
        im.instanceMatrix.needsUpdate = true;
      }
    },
  });
  // 6 sub-micron: a fine haze of particles
  const N6 = 5000, arr = new Float32Array(N6 * 3);
  for (let i = 0; i < N6; i++) { const P = ball(1.15); arr.set([P.x, P.y, P.z], i * 3); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({ color: '#e8eef6', size: 0.012, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false }));
  stages.push({ group: grp(pts) });
  // 7 inspected: uniform grains on a slide, an inspection line passing over them
  const cols = 11, rows = 6, gap = 0.19;
  const g7 = new THREE.Group();
  const slide = new THREE.Mesh(new THREE.BoxGeometry(cols * gap + 0.2, 0.02, rows * gap + 0.2), new THREE.MeshStandardMaterial({ color: '#232c44', roughness: 0.7 }));
  slide.position.y = -0.07; g7.add(slide);
  const grains7 = instanced([blocks[0]], clean, (i, m) => { const c = i % cols, rr = Math.floor(i / cols); m.compose(v((c - (cols - 1) / 2) * gap, 0, (rr - (rows - 1) / 2) * gap), randRot().clone(), s.setScalar(0.065).clone()); }, cols * rows)[0];
  const white = new THREE.Color('#ffffff'), lit = new THREE.Color('#7f9be0');
  for (let i = 0; i < cols * rows; i++) grains7.setColorAt(i, white);
  g7.add(grains7);
  const line = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, rows * gap + 0.2), new THREE.MeshBasicMaterial({ color: '#9fb6ee' }));
  line.position.y = 0.02; g7.add(line);
  g7.rotation.x = 0.55;
  stages.push({
    group: g7,
    tick: (t) => {
      const span = cols * gap + 0.2, u = ((t * 0.32) % 1.25) - 0.1;
      const x = -span / 2 + u * span; line.position.x = x;
      for (let i = 0; i < cols * rows; i++) { const gx = ((i % cols) - (cols - 1) / 2) * gap; grains7.setColorAt(i, gx < x ? lit : white); }
      grains7.instanceColor!.needsUpdate = true;
    },
  });
  return stages;
}

// ------------------------------------------------------------------ renderer
/** Takes over rendering: draws the main scene, then the batch into the active panel's rectangle. */
export function BatchRenderer() {
  const { gl, scene, camera, size } = useThree();
  // stages and their scene are built together: React may run a memo twice (StrictMode) and keep one result,
  // and a group added to a second scene leaves the first, so they must never be built separately
  const { stages, bscene } = useMemo(() => {
    const stages = buildStages();
    const s = new THREE.Scene();
    const key = new THREE.DirectionalLight('#ffffff', 1.7); key.position.set(2.5, 3, 3);
    const rim = new THREE.DirectionalLight('#9fb6ee', 1.4); rim.position.set(-3, 1.5, -2.5);
    s.add(key, rim, new THREE.AmbientLight('#ffffff', 0.08));
    for (const st of stages) { st.group.visible = false; s.add(st.group); }
    return { stages, bscene: s };
  }, []);
  const bcam = useMemo(() => { const c = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 30); c.position.set(0, 0.25, 5.2); c.lookAt(0, 0, 0); return c; }, []);
  const st = useRef({ cur: -1, prev: -1, mix: 1, spin: 0 });
  const clear = useMemo(() => new THREE.Color('#151c30'), []);
  const keep = useMemo(() => new THREE.Color(), []);

  useEffect(() => () => { bscene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); }); }, [bscene]);

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 1 / 8);
    gl.setScissorTest(false);
    gl.render(scene, camera);

    // the batch slot nearest the middle of the screen that is actually visible
    const slots = document.querySelectorAll<HTMLElement>('[data-batch]');
    let el: HTMLElement | null = null, best = Infinity;
    const H = size.height, mid = H / 2;
    slots.forEach((s) => {
      const b = s.getBoundingClientRect();
      if (b.width < 8 || b.bottom < 0 || b.top > H || getComputedStyle(s).visibility === 'hidden') return;
      if (s.closest('.is-hidden')) return;
      const d = Math.abs((b.top + b.bottom) / 2 - mid);
      if (d < best) { best = d; el = s; }
    });
    if (!el) return;
    const box = (el as HTMLElement).getBoundingClientRect();
    const stage = Number((el as HTMLElement).dataset.batch);
    const S = st.current;
    if (stage !== S.cur) { S.prev = S.cur; S.cur = stage; S.mix = 0; }
    S.mix = Math.min(1, S.mix + dt / 0.5);
    S.spin += dt * 0.22;
    const e = S.mix * S.mix * (3 - 2 * S.mix);
    stages.forEach((g, i) => {
      const on = i === S.cur, off = i === S.prev && S.mix < 1;
      g.group.visible = on || off;
      if (!g.group.visible) return;
      const k = on ? e : 1 - e;
      g.group.scale.setScalar(0.001 + k * 0.999);
      g.group.rotation.y = S.spin + (i === 4 || i === 7 ? -S.spin + Math.sin(state.clock.elapsedTime * 0.3) * 0.25 : 0);
      if (on) g.tick?.(state.clock.elapsedTime, dt);
    });

    // draw into the slot (CSS px; three applies the pixel ratio)
    const x = box.left, y = H - box.bottom, w = box.width, h = box.height;
    bcam.aspect = w / h; bcam.updateProjectionMatrix();
    bscene.environment = scene.environment; bscene.environmentIntensity = 1;
    gl.getClearColor(keep); const alpha = gl.getClearAlpha();
    gl.setViewport(x, y, w, h); gl.setScissor(x, y, w, h); gl.setScissorTest(true);
    gl.setClearColor(clear, 1); gl.clear(true, true, false);
    const fog = bscene.fog; bscene.fog = null;
    gl.render(bscene, bcam);
    bscene.fog = fog;
    gl.setScissorTest(false); gl.setViewport(0, 0, size.width, size.height); gl.setClearColor(keep, alpha);
  }, 1);
  return null;
}
