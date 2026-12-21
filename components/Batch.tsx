'use client';
// The batch itself: the diamond material at each stage, drawn into the panel the reader is looking at.
// One extra pass in the main canvas (scissored to the panel's rectangle), so there is no second WebGL context
// and no cost when no panel is on screen. Stage = scene index: 0 rough, 1..7 the departments.
//
// Look references (Dec 2026 research): natural rough is frosted, colourless to yellow/brown/grey; crushed grit is
// angular and glassy; cleaned grit is clear with strong facet glints; electroless nickel coats grit in a dark grey,
// spiky ("barbed") layer; micron powder is light grey and settles out of a cloudy suspension; sub-micron powder is
// separated by centrifuge into a pellet; QC checks shape under SEM, which renders greyscale with bright edges.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const BATCH_CAPTIONS = [
  'Rough diamond before crushing',
  'Crushed grit, shaped in the tumblers',
  'Grit after chemical cleaning',
  'Nickel-coated grit',
  'Grit retained on a test sieve',
  'Micron powder settling in columns',
  'Sub-micron powder after the centrifuge',
  'SEM check of the finished grade',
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

// ------------------------------------------------------------------ helpers
function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const randDir = (r: () => number) => { const y = 2 * r() - 1, a = r() * 6.2832, s = Math.sqrt(1 - y * y); return v(Math.cos(a) * s, y, Math.sin(a) * s); };
/** point on the unit L^p sphere in direction d (p=1 octahedron, 2 sphere, large = cube) */
const lp = (d: THREE.Vector3, p: number) => d.clone().divideScalar(Math.pow(Math.abs(d.x) ** p + Math.abs(d.y) ** p + Math.abs(d.z) ** p, 1 / p));

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// ------------------------------------------------------------------ crystal shapes
/** Natural rough: octahedra with uneven truncations, some rounded by resorption, the odd irregular lump. */
function rough(r: () => number) {
  const kind = r();
  const pts: THREE.Vector3[] = [];
  if (kind < 0.5) {
    const axes = [v(1, 0, 0), v(-1, 0, 0), v(0, 1, 0), v(0, -1, 0), v(0, 0, 1), v(0, 0, -1)];
    for (const a of axes) { const k = 0.8 + r() * 0.14; for (const b of axes) if (Math.abs(a.dot(b)) < 0.5) pts.push(a.clone().multiplyScalar(k).addScaledVector(b, 1 - k + r() * 0.04)); }
  } else {
    const p = kind < 0.82 ? 1.25 + r() * 0.2 : 1.8; // rounded octahedron, or a lumpier irregular stone
    for (let i = 0; i < 70; i++) pts.push(lp(randDir(r), p).multiplyScalar(0.94 + r() * (kind < 0.82 ? 0.06 : 0.22)));
  }
  const g = new ConvexGeometry(pts); g.scale(1 + r() * 0.3, 0.85 + r() * 0.25, 1 + r() * 0.3); g.computeVertexNormals(); return g;
}
/** Crushed: angular, sharp-edged shards. */
function shard(r: () => number) {
  const pts: THREE.Vector3[] = []; const n = 8 + Math.floor(r() * 5);
  const ax = v(1.1 + r() * 0.6, 0.55 + r() * 0.3, 0.7 + r() * 0.3);
  for (let i = 0; i < n; i++) pts.push(randDir(r).multiply(ax).multiplyScalar(0.7 + r() * 0.3));
  return new ConvexGeometry(pts);
}
/** Tumbled / blocky grain: equant, corners knocked off. */
function blocky(r: () => number) {
  const pts: THREE.Vector3[] = [];
  const p = 2.6 + r() * 1.4;
  for (let i = 0; i < 26; i++) pts.push(lp(randDir(r), p).multiplyScalar(0.95 + r() * 0.08));
  const g = new ConvexGeometry(pts); g.scale(0.9 + r() * 0.2, 0.85 + r() * 0.2, 0.9 + r() * 0.2); return g;
}
/** Electroless nickel coat: a blocky core grown over with a spiky, nodular layer. */
function coated(r: () => number) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 4).deleteAttribute('normal').deleteAttribute('uv'));
  const spikes = Array.from({ length: 46 }, () => ({ d: randDir(r), k: 0.25 + r() * 0.35, w: 26 + r() * 30 }));
  const sx = 0.9 + r() * 0.2, sy = 0.85 + r() * 0.2, sz = 0.9 + r() * 0.2;
  const pos = g.attributes.position as THREE.BufferAttribute, d = v(0, 0, 0);
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    let rad = lp(d, 3.2).length();
    let s = 0; for (const sp of spikes) { const c = d.dot(sp.d); if (c > 0.9) s = Math.max(s, sp.k * Math.exp((c - 1) * sp.w)); }
    rad *= 1 + s + (Math.sin(d.x * 41 + d.y * 17) * Math.sin(d.z * 37 - d.x * 11)) * 0.025;
    pos.setXYZ(i, d.x * rad * sx, d.y * rad * sy, d.z * rad * sz);
  }
  const out = g.toNonIndexed(); out.computeVertexNormals(); return out;
}

// ------------------------------------------------------------------ materials
function diamondMat(o: Partial<THREE.MeshPhysicalMaterialParameters> = {}) {
  return new THREE.MeshPhysicalMaterial({
    color: '#ffffff', metalness: 0, roughness: 0.02, transmission: 1, thickness: 0.5, ior: 2.42, dispersion: 0.35,
    specularIntensity: 1, envMapIntensity: 1.6, flatShading: true, ...o,
  });
}

const NOISE3 = `
float dHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float dNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dHash(i), dHash(i + vec3(1,0,0)), f.x), mix(dHash(i + vec3(0,1,0)), dHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(dHash(i + vec3(0,0,1)), dHash(i + vec3(1,0,1)), f.x), mix(dHash(i + vec3(0,1,1)), dHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float dFbm(vec3 p) { return 0.55 * dNoise(p) + 0.3 * dNoise(p * 2.13) + 0.15 * dNoise(p * 4.37); }`;

/** Micro surface relief in the grain's own space: etch pits, fracture texture, nickel nodules.
 *  freq = features per grain radius, amp = relief height, rough = roughness spread. */
function detail<M extends THREE.MeshStandardMaterial>(m: M, freq: number, amp: number, rough: number, ridged = false) {
  m.customProgramCacheKey = () => `det:${freq}:${amp}:${rough}:${ridged}`;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDet;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDet = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vDet;${NOISE3}
vec3 detPerturb(vec3 pos, vec3 n, vec2 dH) { vec3 sx = dFdx(pos), sy = dFdy(pos); vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1); vec3 g = sign(det) * (dH.x * r1 + dH.y * r2); return normalize(abs(det) * n - g); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor + (dFbm(vDet * ${(freq * 0.5).toFixed(2)}) - 0.5) * ${rough.toFixed(3)}, 0.02, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ float h = dFbm(vDet * ${freq.toFixed(2)}); ${ridged ? 'h = 1.0 - abs(2.0 * h - 1.0); h = h * h;' : ''}
  h *= ${amp.toFixed(4)}; normal = detPerturb(-vViewPosition, normal, vec2(dFdx(h), dFdy(h))); }`);
  };
  return m;
}

/** Dark mineral inclusions inside a share of the grains (opaque, so the transmission pass refracts them). */
function inclusions(meshes: THREE.InstancedMesh[], share: number, r: () => number) {
  const out: THREE.Matrix4[] = []; const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  for (const im of meshes) for (let k = 0; k < im.count; k++) {
    if (r() > share) continue;
    im.getMatrixAt(k, m); m.decompose(p, q, sc);
    const n = 1 + Math.floor(r() * 3);
    for (let j = 0; j < n; j++) {
      const off = randDir(r).multiplyScalar(sc.x * 0.35 * r());
      const s = sc.x * (0.05 + r() * 0.09);
      out.push(new THREE.Matrix4().compose(p.clone().add(off), new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6)), new THREE.Vector3(s, s * (0.3 + r() * 0.5), s)));
    }
  }
  const im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.6, metalness: 0.2, flatShading: true }), Math.max(1, out.length));
  out.forEach((mm, i) => im.setMatrixAt(i, mm)); im.count = out.length; im.frustumCulled = false;
  return im;
}

/** Fine particles drifting down inside a settling column (child of the liquid, so y runs 0..1). */
function settlingSpecks(n: number, radius: number, speeds: number[], period: number, phase: number, r: () => number, color: string) {
  const pos = new Float32Array(n * 3), y0 = new Float32Array(n), sp = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = r() * 6.2832, d = Math.sqrt(r()) * radius; pos[i * 3] = Math.cos(a) * d; pos[i * 3 + 2] = Math.sin(a) * d; y0[i] = r(); sp[i] = speeds[Math.floor(r() * speeds.length)] * (0.85 + r() * 0.3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aY0', new THREE.BufferAttribute(y0, 1)); g.setAttribute('aS', new THREE.BufferAttribute(sp, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uT: { value: 0 }, uPhase: { value: phase }, uPeriod: { value: period }, uCol: { value: new THREE.Color(color) }, uPx: { value: 1 } },
    vertexShader: `attribute float aY0; attribute float aS; uniform float uT, uPhase, uPeriod, uPx; varying float vA;
      void main(){ float t = mod(uT + uPhase, uPeriod); float sed = 0.02 + 0.10 * clamp(t / uPeriod * 1.6, 0.0, 1.0);
        float y = aY0 - aS * t; vA = step(sed, y);
        vec4 mv = modelViewMatrix * vec4(position.x, y, position.z, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = vA * uPx * (0.8 + fract(aY0 * 91.7) * 0.8); }`,
    fragmentShader: `uniform vec3 uCol; varying float vA; void main(){ if (vA < 0.5) discard; vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard; gl_FragColor = vec4(uCol, 0.42);
      #include <colorspace_fragment>
    }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 2.5;
  return { pts, mat };
}

/** Suspension in a column: opacity below settling fronts that sink, plus sediment building at the base.
 *  The liquid geometry runs y = 0 (bottom) .. 1 (top). */
function suspensionMat(color: string, speeds: number[], period: number, settled: string, amp = 0.24) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uT: { value: 0 }, uPhase: { value: 0 }, uCol: { value: new THREE.Color(color) }, uSet: { value: new THREE.Color(settled) }, uSpeeds: { value: new THREE.Vector4(...[...speeds, 0, 0, 0, 0].slice(0, 4)) }, uPeriod: { value: period }, uAmp: { value: amp } },
    vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV;
      void main(){ vP = position; vec4 w = modelMatrix*vec4(position,1.); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float uT, uPhase, uPeriod, uAmp; uniform vec3 uCol, uSet; uniform vec4 uSpeeds; varying vec3 vP; varying vec3 vN; varying vec3 vV;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
      void main(){
        float t = mod(uT + uPhase, uPeriod);
        float y = vP.y;
        float a = 0.0;
        for (int i = 0; i < 4; i++) { float s = uSpeeds[i]; if (s <= 0.0) continue; float front = 1.0 - t * s; a += uAmp * smoothstep(front + 0.035, front - 0.035, y); }
        float sed = 0.02 + 0.10 * clamp(t / uPeriod * 1.6, 0.0, 1.0);
        float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);
        vec3 col = uCol * (0.82 + 0.18 * h(floor(vP.xz * 220.0) + floor(y * 220.0)));
        if (y < sed) { gl_FragColor = vec4(uSet, 0.97); return; }
        gl_FragColor = vec4(col, clamp(a * (0.75 + rim * 0.6) + 0.035, 0.0, 0.92));
        #include <colorspace_fragment>
      }`,
  });
}

/** SEM look: greyscale, brightness from the surface's tilt to the beam plus strong edge brightening. */
function semMat() {
  return new THREE.ShaderMaterial({
    uniforms: { uScan: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec3 vO;
      void main(){
        vec4 p = vec4(position,1.); vO = position;
        #ifdef USE_INSTANCING
        p = instanceMatrix * p; vec3 n = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        #else
        vec3 n = normalize(mat3(modelMatrix) * normal);
        #endif
        vec4 w = modelMatrix * p; vW = w.xyz; vN = n; vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uScan; varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec3 vO;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }${NOISE3}
      void main(){
        vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));         // faceted, like the real grains
        float c = clamp(abs(dot(n, normalize(vV))), 0.0, 1.0);
        float edge = pow(1.0 - c, 2.0);                          // secondary-electron edge effect
        float g = 0.03 + 0.07 * c + 0.75 * edge + 0.1 * max(dot(n, normalize(vec3(-0.4,0.8,0.3))), 0.0);
        g += (h(gl_FragCoord.xy + floor(uScan * 60.0)) - 0.5) * 0.07;
        g *= 0.86 + 0.28 * dFbm(vO * 5.0);                      // surface texture and growth steps on the faces
        g += smoothstep(0.03, 0.0, abs(vW.z - uScan)) * 0.25;
        gl_FragColor = vec4(vec3(g), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

// ------------------------------------------------------------------ stages
interface Stage { group: THREE.Group; cam: [number, number, number]; tgt?: [number, number, number]; fov?: number; spin?: boolean; backdrop?: boolean; tick?: (t: number, dt: number) => void }

function scatter(geos: THREE.BufferGeometry[], mat: THREE.Material, count: number, place: (i: number, m: THREE.Matrix4) => void, colors?: (i: number) => THREE.Color) {
  const out: THREE.InstancedMesh[] = []; const per = Math.ceil(count / geos.length); let idx = 0;
  for (const g of geos) {
    const n = Math.min(per, count - idx); if (n <= 0) break;
    const im = new THREE.InstancedMesh(g, mat, n); const m = new THREE.Matrix4();
    for (let k = 0; k < n; k++) { place(idx, m); im.setMatrixAt(k, m); if (colors) im.setColorAt(k, colors(idx)); idx++; }
    im.instanceMatrix.needsUpdate = true; im.frustumCulled = false; out.push(im);
  }
  return out;
}

/** Liquid body for a column or tube: a closed lathe whose y runs 0..1 (the shader's coordinate), scaled to height. */
function liquid(profile: [number, number][], height: number, mat: THREE.Material) {
  const pts = profile.map(([x, y]) => new THREE.Vector2(x, y / height));
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 40), mat); m.scale.y = height; m.renderOrder = 2; return m;
}

function buildStages(): Stage[] {
  const r = rng(11);
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  const rot = () => q.setFromEuler(e.set(r() * 6.28, r() * 6.28, r() * 6.28)).clone();
  const ball = (R: number, flat = 0.75) => { const u = Math.cbrt(r()) * R, d = randDir(r); return v(d.x * u, d.y * u * flat, d.z * u); };
  const S = (k: number) => v(k, k, k);
  const grp = (...o: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...o); return g; };
  const stages: Stage[] = [];

  const roughs = Array.from({ length: 6 }, () => rough(r));
  const shards = Array.from({ length: 5 }, () => shard(r));
  const blocks = Array.from({ length: 5 }, () => blocky(r));
  const coats = Array.from({ length: 3 }, () => coated(r));
  const tint = (...hex: string[]) => () => new THREE.Color(hex[Math.floor(r() * hex.length)]);

  // 0 rough: natural stones, frosted skins, colourless to yellow, brown and grey
  const roughMat = detail(diamondMat({ roughness: 0.26, transmission: 0.92, thickness: 0.8, dispersion: 0.15, attenuationColor: new THREE.Color('#e6dcc0'), attenuationDistance: 3 }), 7, 0.0035, 0.35);
  const roughGrains = scatter(roughs, roughMat, 18, (_, m) => m.compose(ball(1.1), rot(), S(0.2 + r() * 0.16)), tint('#ffffff', '#f6f0dc', '#efe1b4', '#e4d3a8', '#cbbfa8', '#b9b6ae', '#d9c79a'));
  stages.push({ group: grp(...roughGrains, inclusions(roughGrains, 0.55, r)), cam: [0, 0.5, 5.0], spin: true, backdrop: true });

  // 1 crushed and tumbled: sharp shards plus blockier tumbled grains, still dull with fines and residue
  const crushMat = detail(diamondMat({ roughness: 0.16, transmission: 0.88, thickness: 0.7, dispersion: 0.2, attenuationColor: new THREE.Color('#cfccc2'), attenuationDistance: 1.6 }), 5, 0.0025, 0.25, true);
  const crushed = [
    ...scatter(shards, crushMat, 80, (_, m) => m.compose(ball(1.2), rot(), S(0.07 + r() * 0.05)), tint('#f2f0ea', '#e3e0d6', '#cfccc4', '#b6b3ac', '#8f8c86')),
    ...scatter(blocks, crushMat, 80, (_, m) => m.compose(ball(1.2), rot(), S(0.065 + r() * 0.035)), tint('#f2f0ea', '#e3e0d6', '#cfccc4', '#a9a69f')),
  ];
  // fines and chips from the mill travel with the grit until cleaning
  const fines = scatter(shards, new THREE.MeshStandardMaterial({ color: '#c9c7c0', roughness: 0.55, flatShading: true }), 320, (_, m) => m.compose(ball(1.3), rot(), S(0.012 + r() * 0.016)));
  stages.push({ group: grp(...crushed, ...fines, inclusions(crushed, 0.18, r)), cam: [0, 0.45, 5.0], spin: true, backdrop: true });

  // 2 cleaned: water-clear grit, strong glints
  const cleanMat = detail(diamondMat(), 4, 0.0012, 0.04);
  const cleanGrains = scatter(blocks, cleanMat, 120, (_, m) => m.compose(ball(1.15), rot(), S(0.075 + r() * 0.035)), tint('#ffffff', '#ffffff', '#fbf8ee', '#f6f1df'));
  stages.push({ group: grp(...cleanGrains, inclusions(cleanGrains, 0.12, r)), cam: [0, 0.45, 5.0], spin: true, backdrop: true });

  // 3 nickel coated: dark grey metal, spiky
  const niMat = detail(new THREE.MeshStandardMaterial({ color: '#868a8e', metalness: 1, roughness: 0.46, flatShading: true, envMapIntensity: 1.2 }), 16, 0.004, 0.3);
  stages.push({
    group: grp(...scatter(coats, niMat, 60, (_, m) => m.compose(ball(1.1), rot(), S(0.095 + r() * 0.03)))),
    cam: [0, 0.45, 5.0], spin: true, backdrop: true,
  });

  // 4 test sieve: stainless frame, woven wire cloth, the retained grit sitting on it
  const stain = new THREE.MeshStandardMaterial({ color: '#d3d7db', metalness: 1, roughness: 0.34, side: THREE.DoubleSide });
  const frame = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.32, 96, 1, true), stain); frame.position.y = 0.12;
  const lip = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.025, 10, 96), stain); lip.rotation.x = Math.PI / 2; lip.position.y = 0.28;
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.97, 0.97, 0.12, 96, 1, true), stain); foot.position.y = -0.1;
  const wire = canvasTex(256, 256, (c) => {
    c.clearRect(0, 0, 256, 256);
    // plain weave: each wire alternates over/under, so it reads as woven cloth rather than a printed grid
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      const x = i * 32, y = j * 32, over = (i + j) % 2 === 0;
      const gH = c.createLinearGradient(0, y, 0, y + 10); gH.addColorStop(0, '#6d7277'); gH.addColorStop(0.5, over ? '#f1f3f5' : '#a7acb1'); gH.addColorStop(1, '#6d7277');
      c.fillStyle = gH; c.fillRect(x, y, 32, 10);
      const gV = c.createLinearGradient(x, 0, x + 10, 0); gV.addColorStop(0, '#6d7277'); gV.addColorStop(0.5, over ? '#a7acb1' : '#f1f3f5'); gV.addColorStop(1, '#6d7277');
      c.fillStyle = gV; c.fillRect(x, y, 10, 32);
    }
  });
  wire.wrapS = wire.wrapT = THREE.RepeatWrapping; wire.repeat.set(9, 9);
  const cloth = new THREE.Mesh(new THREE.CircleGeometry(0.995, 96), new THREE.MeshStandardMaterial({ map: wire, alphaMap: wire, alphaTest: 0.25, metalness: 0.85, roughness: 0.35, side: THREE.DoubleSide }));
  cloth.rotation.x = -Math.PI / 2;
  const sieveGrit = scatter(blocks, cleanMat, 110, (_, m) => { const a = r() * 6.28, d = Math.sqrt(r()) * 0.88; const k = 0.075 * (0.92 + r() * 0.16); m.compose(v(Math.cos(a) * d, k * 0.72, Math.sin(a) * d), rot(), S(k)); }, tint('#ffffff', '#fbf8ee'));
  const seam = new THREE.Mesh(new THREE.TorusGeometry(0.995, 0.008, 6, 96), stain); seam.rotation.x = Math.PI / 2; seam.position.y = 0.0;
  const tag = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.11, 0.01), new THREE.MeshStandardMaterial({ color: '#e6e8ea', metalness: 0.9, roughness: 0.22 }));
  tag.position.set(0, 0.14, 1.004);
  const rivets = scatter([new THREE.SphereGeometry(1, 8, 6)], stain, 2, (i, m) => m.compose(v(i ? 0.11 : -0.11, 0.14, 1.01), new THREE.Quaternion(), S(0.008)));
  const sieveFines = scatter(shards, cleanMat, 160, (_, m) => { const a = r() * 6.28, d = 0.6 + Math.sqrt(r()) * 0.38; const k = 0.012 + r() * 0.012; m.compose(v(Math.cos(a) * Math.min(d, 0.97), k * 0.5, Math.sin(a) * Math.min(d, 0.97)), rot(), S(k)); });
  const shaker = grp(frame, lip, foot, cloth, seam, tag, ...rivets, ...sieveGrit, ...sieveFines);
  stages.push({ group: grp(shaker), cam: [0, 2.3, 2.6], tgt: [0, -0.05, 0], fov: 34, backdrop: true, tick: (t) => { shaker.position.x = Math.sin(t * 9) * 0.006; shaker.position.z = Math.cos(t * 9) * 0.006; shaker.rotation.y = t * 0.08; } });

  // 5 sedimentation: three graduated glass columns at different points in the settle
  const glass = new THREE.MeshPhysicalMaterial({ color: '#ffffff', metalness: 0, roughness: 0.04, transparent: true, opacity: 0.16, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false });
  const gradMat = new THREE.MeshBasicMaterial({ color: '#e9eef5', transparent: true, opacity: 0.55, depthWrite: false });
  const baseMat = new THREE.MeshStandardMaterial({ color: '#dfe5ec', roughness: 0.15, metalness: 0 });
  const cols = new THREE.Group(); const susp: THREE.ShaderMaterial[] = []; const specks: THREE.ShaderMaterial[] = [];
  const glassRim = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.05, transparent: true, opacity: 0.45, envMapIntensity: 2, depthWrite: false });
  [-0.95, 0, 0.95].forEach((x, i) => {
    const H = 2.1, R = 0.26, L = H * 0.86;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 48, 1, true), glass); tube.position.set(x, 0, 0); tube.renderOrder = 3;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.12, R + 0.14, 0.05, 48), baseMat); base.position.set(x, -H / 2 - 0.025, 0);
    const m = suspensionMat('#c3c8ce', [0.05, 0.11, 0.2], 14, '#8d9298', 0.3); m.uniforms.uPhase.value = i * 4.2; susp.push(m);
    const liq = liquid([[0.001, 0], [R - 0.012, 0], [R - 0.012, L], [0.001, L]], L, m); liq.position.set(x, -H / 2, 0);
    const sp = settlingSpecks(130, R - 0.03, [0.05, 0.11, 0.2], 14, i * 4.2, r, '#eef1f5'); liq.add(sp.pts); specks.push(sp.mat);
    const rimTop = new THREE.Mesh(new THREE.TorusGeometry(R, 0.012, 8, 48), glassRim); rimTop.rotation.x = Math.PI / 2; rimTop.position.set(x, H / 2, 0);
    const menisc = new THREE.Mesh(new THREE.TorusGeometry(R - 0.016, 0.009, 6, 48, Math.PI * 2), glassRim); menisc.rotation.x = Math.PI / 2; menisc.position.set(x, -H / 2 + L + 0.004, 0);
    cols.add(tube, base, liq, rimTop, menisc);
    for (let g = 1; g < 10; g++) { const tk = new THREE.Mesh(new THREE.PlaneGeometry(g % 5 === 0 ? 0.14 : 0.08, 0.008), gradMat); tk.position.set(x - R * 0.35, -H / 2 + (g / 10) * L, R + 0.002); tk.renderOrder = 4; cols.add(tk); }
  });
  stages.push({ group: cols, cam: [0, 0.0, 4.9], tgt: [0, -0.18, 0], fov: 32, backdrop: true, tick: (t) => { for (const m of susp) m.uniforms.uT.value = t; for (const m of specks) { m.uniforms.uT.value = t; m.uniforms.uPx.value = Math.min(window.devicePixelRatio, 2); } } });

  // 6 centrifuge tubes: dark grey sub-micron suspension separating into clear liquid and a pellet
  const tubes = new THREE.Group(); const susp6: THREE.ShaderMaterial[] = [];
  const pp = new THREE.MeshPhysicalMaterial({ color: '#f3f5f7', roughness: 0.32, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.3 });
  const capMat = new THREE.MeshStandardMaterial({ color: '#2c3c6c', roughness: 0.45 });
  const prof = [[0.001, 0], [0.05, 0.02], [0.2, 0.32], [0.2, 1.75]].map(([x, y]) => new THREE.Vector2(x, y));
  // printed scale (5..45 mL style ticks) and a frosted write-on patch, as on real conical tubes
  const printMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, map: canvasTex(256, 512, (c) => {
    c.clearRect(0, 0, 256, 512); c.fillStyle = 'rgba(255,255,255,0.92)'; c.font = '600 22px ui-sans-serif, system-ui, sans-serif'; c.textAlign = 'right';
    for (let k = 0; k <= 45; k++) { const yy = 500 - k * 10.6; const long = k % 5 === 0; c.fillRect(40, yy, long ? 46 : 24, long ? 3 : 2); if (long && k) c.fillText(String(k), 36, yy + 8); }
  }) });
  [-0.75, -0.25, 0.25, 0.75].forEach((x, i) => {
    const tb = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), pp); tb.position.set(x, -0.95, 0); tb.renderOrder = 3;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.22, 40), capMat); cap.position.set(x, -0.95 + 1.86, 0);
    const m = suspensionMat('#4a4f55', [0.16], 9, '#25282c', 0.82); m.uniforms.uPhase.value = i * 2.1; susp6.push(m);
    const liq = liquid([[0.001, 0], [0.04, 0.02], [0.185, 0.31], [0.185, 1.35], [0.001, 1.35]], 1.35, m); liq.position.set(x, -0.95 + 0.012, 0);
    const print = new THREE.Mesh(new THREE.CylinderGeometry(0.203, 0.203, 1.3, 32, 1, true, -0.75, 1.5), printMat); print.position.set(x, -0.95 + 0.32 + 0.65 + 0.06, 0); print.renderOrder = 4;
    for (let th = 0; th < 3; th++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.006, 6, 40), pp); ring.rotation.x = Math.PI / 2; ring.position.set(x, -0.95 + 1.66 + th * 0.025, 0); tubes.add(ring); }
    const men = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.007, 6, 40), pp); men.rotation.x = Math.PI / 2; men.position.set(x, -0.95 + 1.36, 0);
    tubes.add(tb, cap, liq, print, men);
  });
  stages.push({ group: tubes, cam: [0, 0.05, 4.7], tgt: [0, -0.15, 0], fov: 32, backdrop: true, tick: (t) => { for (const m of susp6) m.uniforms.uT.value = t; } });

  // 7 SEM: greyscale micrograph of blocky monocrystalline grains on a stub, scan line, scale bar
  const semM = semMat();
  const stub = new THREE.Mesh(new THREE.PlaneGeometry(6, 4), new THREE.MeshBasicMaterial({
    map: canvasTex(512, 512, (c) => { const im = c.createImageData(512, 512); for (let i = 0; i < im.data.length; i += 4) { const g = 34 + r() * 22; im.data[i] = im.data[i + 1] = im.data[i + 2] = g; im.data[i + 3] = 255; } c.putImageData(im, 0, 0); }),
  }));
  stub.rotation.x = -Math.PI / 2;
  const semGrains: THREE.Vector3[] = [];
  for (let i = 0; i < 400 && semGrains.length < 24; i++) { const p = v((r() - 0.5) * 3.2, 0, (r() - 0.5) * 1.75); if (semGrains.every((o) => o.distanceTo(p) > 0.42) && !(p.x > 0.1 && p.z > 0.62)) semGrains.push(p); }
  const bar = canvasTex(512, 64, (c) => {
    c.clearRect(0, 0, 512, 64);
    c.fillStyle = '#f2f2f2'; c.fillRect(300, 40, 180, 7);
    c.font = '500 26px ui-sans-serif, system-ui, sans-serif'; c.textAlign = 'center'; c.fillText('50 µm', 390, 30);
  });
  const barM = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.3), new THREE.MeshBasicMaterial({ map: bar, transparent: true, depthWrite: false }));
  barM.rotation.x = -Math.PI / 2; barM.position.set(0.55, 0.01, 0.95);
  const semSizes = semGrains.map(() => 0.15 + r() * 0.05);
  const halo = canvasTex(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 10, 64, 64, 64); g.addColorStop(0, 'rgba(0,0,0,0.75)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
  const haloMat = new THREE.MeshBasicMaterial({ map: halo, transparent: true, depthWrite: false });
  const halos = semGrains.map((p, i) => { const h = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), haloMat); h.rotation.x = -Math.PI / 2; h.position.set(p.x, 0.003, p.z); h.scale.setScalar(semSizes[i] * 3.2); return h; });
  const semFines: THREE.Vector3[] = [];
  for (let i = 0; i < 600 && semFines.length < 70; i++) { const p = v((r() - 0.5) * 3.4, 0, (r() - 0.5) * 1.9); if (semGrains.every((o, j) => o.distanceTo(p) > semSizes[j] * 1.5) && !(p.x > 0.1 && p.z > 0.75)) semFines.push(p); }
  const sem = grp(stub, ...halos, barM,
    ...scatter(blocks, semM, semGrains.length, (i, m) => { const k = semSizes[i]; m.compose(semGrains[i].clone().setY(k * 0.6), rot(), S(k)); }),
    ...scatter(shards, semM, semFines.length, (i, m) => { const k = 0.02 + r() * 0.035; m.compose(semFines[i].clone().setY(k * 0.4), rot(), S(k)); }));
  stages.push({ group: sem, cam: [0, 4.0, 0.1201], tgt: [0, 0, 0.12], fov: 30, tick: (t) => { semM.uniforms.uScan.value = -1.1 + ((t * 0.35) % 1) * 2.2; } });

  return stages;
}

/** Studio lighting for the crystals: softboxes and small hot lights, so facets catch real glints. */
function studioEnv(gl: THREE.WebGLRenderer) {
  const s = new THREE.Scene(); s.background = new THREE.Color('#1b202b');
  const panel = (w: number, h: number, p: [number, number, number], k: number, col = '#ffffff') => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...p); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(5, 2.5, [0, 6, 2], 5);                   // top softbox
  panel(1.4, 5, [6, 1, 2], 3.2);                 // right strip
  panel(1.4, 5, [-6, 0.5, -1], 2.4, '#cfdcff');  // cool left strip
  panel(4, 0.6, [0, -5, 3], 0.9);                // floor bounce
  panel(12, 12, [0, -6, 0], 0.7);                // pale bench under the work, for the steel to reflect
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; panel(2.2, 0.9, [Math.cos(a) * 6, 0.3, Math.sin(a) * 6], 1.6); } // horizon strips for the steel
  const r = rng(3);
  for (let i = 0; i < 14; i++) { const d = randDir(r).multiplyScalar(7); panel(0.35, 0.35, [d.x, Math.abs(d.y), d.z], 14); }
  const pm = new THREE.PMREMGenerator(gl); const tex = pm.fromScene(s, 0.01).texture; pm.dispose();
  s.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); });
  return tex;
}

// ------------------------------------------------------------------ renderer
/** Takes over rendering: draws the main scene, then the batch into the active panel's rectangle. */
export function BatchRenderer() {
  const { gl, scene, camera, size } = useThree();
  // stages and their scene are built together: React may run a memo twice (StrictMode) and keep one result,
  // and a group added to a second scene leaves the first, so they must never be built separately
  const { stages, bscene, backdrop } = useMemo(() => {
    const stages = buildStages();
    const s = new THREE.Scene();
    s.environment = studioEnv(gl);
    const key = new THREE.DirectionalLight('#ffffff', 1.4); key.position.set(2.5, 4, 3);
    const rim = new THREE.DirectionalLight('#b7c8f0', 1.1); rim.position.set(-3, 1.5, -2.5);
    s.add(key, rim);
    // a soft-lit backdrop for the clear crystals to refract (clear diamond over flat black just reads as black)
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      depthWrite: false,
      map: canvasTex(256, 256, (c) => { const g = c.createRadialGradient(128, 110, 6, 128, 128, 170); g.addColorStop(0, '#b9c3d8'); g.addColorStop(0.35, '#6a7898'); g.addColorStop(0.75, '#26304c'); g.addColorStop(1, '#141b31'); c.fillStyle = g; c.fillRect(0, 0, 256, 256); }),
    }));
    backdrop.renderOrder = -1; s.add(backdrop);
    for (const st of stages) { st.group.visible = false; s.add(st.group); }
    return { stages, bscene: s, backdrop };
  }, [gl]);
  const bcam = useMemo(() => new THREE.PerspectiveCamera(30, 16 / 9, 0.05, 40), []);
  const st = useRef({ cur: -1, prev: -1, mix: 1, spin: 0 });
  const clear = useMemo(() => new THREE.Color('#10162a'), []);
  const keep = useMemo(() => new THREE.Color(), []);
  const tgt = useMemo(() => new THREE.Vector3(), []);
  const dir = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    // the transmission buffer covers the whole canvas; half resolution is plenty for a panel-sized view
    (gl as unknown as { transmissionResolutionScale?: number }).transmissionResolutionScale = 0.5;
    return () => { bscene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); }); bscene.environment?.dispose(); };
  }, [bscene, gl]);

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
    S.mix = Math.min(1, S.mix + dt / 0.45);
    S.spin += dt * 0.2;
    const e = S.mix * S.mix * (3 - 2 * S.mix);
    const t = state.clock.elapsedTime;
    const cur = stages[S.cur];
    stages.forEach((g, i) => {
      // the outgoing stage only lingers when both stages share the turntable camera; otherwise cut cleanly
      const on = i === S.cur, off = i === S.prev && S.mix < 1 && !!g.spin && !!cur.spin;
      g.group.visible = on || off;
      if (!g.group.visible) return;
      const k = on ? e : 1 - e;
      g.group.scale.setScalar(g.spin ? 0.001 + k * 0.999 : 1);
      g.group.rotation.y = g.spin ? S.spin : 0;
      if (on) g.tick?.(t, dt);
    });
    bcam.fov = cur.fov ?? 30;
    bcam.position.set(...cur.cam); tgt.set(...(cur.tgt ?? [0, 0, 0])); bcam.lookAt(tgt);
    const w = box.width, h = box.height;
    bcam.aspect = w / h;
    // the phone strip is much wider than tall: move in so the batch fills its height
    if (bcam.aspect > 2.2) bcam.position.sub(tgt).multiplyScalar(0.7).add(tgt);
    bcam.updateProjectionMatrix();
    backdrop.visible = !!cur.backdrop;
    if (backdrop.visible) {
      const far = bcam.position.distanceTo(tgt) + 6;
      dir.copy(tgt).sub(bcam.position).normalize();
      backdrop.position.copy(bcam.position).addScaledVector(dir, far);
      backdrop.quaternion.copy(bcam.quaternion);
      const hgt = 2 * Math.tan(THREE.MathUtils.degToRad(bcam.fov) / 2) * far * 1.1;
      backdrop.scale.set(hgt * bcam.aspect * 1.1, hgt, 1);
    }

    // draw into the slot (CSS px; three applies the pixel ratio)
    gl.getClearColor(keep); const alpha = gl.getClearAlpha();
    gl.setViewport(box.left, H - box.bottom, w, h); gl.setScissor(box.left, H - box.bottom, w, h); gl.setScissorTest(true);
    gl.setClearColor(clear, 1); gl.clear(true, true, false);
    gl.render(bscene, bcam);
    gl.setScissorTest(false); gl.setViewport(0, 0, size.width, size.height); gl.setClearColor(keep, alpha);
  }, 1);
  return null;
}
