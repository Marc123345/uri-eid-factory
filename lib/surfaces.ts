// Surface detail for the plant without UVs: one tileable noise texture, sampled tri-planar in world space.
//   R  low-frequency blotches (concrete mottling, grime, scuffs)
//   G  fine speckle (micro roughness)
//   B  brushed streaks along one axis (stainless)
import * as THREE from 'three';

function hash(x: number, y: number, s: number) { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
/** tileable value noise: lattice wraps at `period` */
function vnoise(x: number, y: number, period: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const w = (a: number) => ((a % period) + period) % period;
  const a = hash(w(xi), w(yi), seed), b = hash(w(xi + 1), w(yi), seed), c = hash(w(xi), w(yi + 1), seed), d = hash(w(xi + 1), w(yi + 1), seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm(x: number, y: number, base: number, oct: number, seed: number) {
  let s = 0, amp = 0.5, f = base, norm = 0;
  for (let i = 0; i < oct; i++) { s += amp * vnoise(x * f, y * f, f, seed + i); norm += amp; amp *= 0.5; f *= 2; }
  return s / norm;
}

let tex: THREE.DataTexture | null = null;
export function surfaceTexture() {
  if (tex) return tex;
  const N = 256, d = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = i / N, v = j / N, k = (j * N + i) * 4;
    d[k] = Math.round(fbm(u, v, 4, 5, 1) * 255);
    d[k + 1] = Math.round(fbm(u, v, 32, 3, 7) * 255);
    d[k + 2] = Math.round((0.6 * vnoise(u * 4, v * 128, 128, 13) + 0.4 * vnoise(u * 8, v * 256, 256, 17)) * 255);
    d[k + 3] = 255;
  }
  tex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true;
  return tex;
}

interface Surf { scale: number; col: string; rough: string; roughness?: number }
/** GLSL per material: `n` is the sampled noise (rgba, 0..1), `c` the colour, `r` the roughness, `wp` world position. */
const SURFACES: Record<string, Surf> = {
  EID_Floor: { scale: 0.32, col: 'c *= (0.82 + 0.32 * n.r) * (0.92 + 0.16 * n.g);', rough: 'r = clamp(r + (n.g - 0.5) * 0.3 - n.r * 0.12, 0.0, 1.0);' },
  EID_Epoxy: { scale: 0.22, roughness: 0.2, col: 'c *= 0.96 + 0.07 * n.r;', rough: 'r = clamp(0.12 + 0.3 * smoothstep(0.45, 0.85, n.r) + (n.g - 0.5) * 0.06, 0.0, 1.0);' },
  EID_Wall: { scale: 0.5, col: 'c *= mix(0.84, 1.0, smoothstep(0.0, 1.6, wp.y)) * (0.95 + 0.08 * n.r);', rough: 'r = clamp(r + (n.g - 0.5) * 0.12, 0.0, 1.0);' },
  EID_Stainless: { scale: 3.0, col: 'c *= 0.975 + 0.04 * n.b;', rough: 'r = clamp(r * (0.86 + 0.28 * n.b) + (n.r - 0.5) * 0.05, 0.04, 1.0);' },
  EID_Steel: { scale: 3.0, col: 'c *= 0.97 + 0.05 * n.b;', rough: 'r = clamp(r * (0.85 + 0.3 * n.b), 0.05, 1.0);' },
  EID_Steel_Structure: { scale: 0.9, col: 'c *= 0.9 + 0.16 * n.r;', rough: 'r = clamp(r + (n.g - 0.5) * 0.15, 0.0, 1.0);' },
  EID_Machine_White: { scale: 1.6, col: 'c *= 0.965 + 0.05 * n.r;', rough: 'r = clamp(r + (n.g - 0.5) * 0.14, 0.0, 1.0);' },
  EID_Machine_Navy: { scale: 1.6, col: 'c *= 0.94 + 0.09 * n.r;', rough: 'r = clamp(r + (n.g - 0.5) * 0.14, 0.0, 1.0);' },
  EID_Machine_Grey: { scale: 1.6, col: 'c *= 0.97 + 0.05 * n.r;', rough: 'r = clamp(r + (n.g - 0.5) * 0.16, 0.0, 1.0);' },
  EID_Bench_Top: { scale: 1.2, col: 'c *= (0.95 + 0.07 * n.r) * (0.97 + 0.05 * n.g);', rough: 'r = clamp(r + (n.g - 0.5) * 0.2, 0.0, 1.0);' },
  EID_Galv: { scale: 1.4, col: 'c *= 0.88 + 0.2 * n.r * n.g + 0.06 * n.g;', rough: 'r = clamp(r + (n.r - 0.5) * 0.3, 0.1, 1.0);' },
  EID_Safety_Yellow: { scale: 1.6, col: 'c *= 0.94 + 0.08 * n.r;', rough: 'r = clamp(r + (n.g - 0.5) * 0.2, 0.0, 1.0);' },
  EID_Safety_Red: { scale: 1.6, col: 'c *= 0.96 + 0.06 * n.r;', rough: 'r = clamp(r + (n.g - 0.5) * 0.15, 0.0, 1.0);' },
  EID_Graphite: { scale: 1.6, col: 'c *= 0.95 + 0.08 * n.r;', rough: 'r = clamp(r + (n.g - 0.5) * 0.2, 0.0, 1.0);' },
};

const done = new WeakSet<THREE.Material>();
export function applySurface(mat: THREE.Material) {
  const s = SURFACES[mat.name]; const m = mat as THREE.MeshStandardMaterial;
  if (!s || done.has(mat) || !m.isMeshStandardMaterial) return;
  done.add(mat);
  if (s.roughness !== undefined) m.roughness = s.roughness;
  const t = surfaceTexture();
  m.customProgramCacheKey = () => 'surf:' + mat.name;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSurf = { value: t };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSurfW; varying vec3 vSurfN;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSurfW = (modelMatrix * vec4(transformed, 1.0)).xyz; vSurfN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uSurf; varying vec3 vSurfW; varying vec3 vSurfN;
vec4 surfTP(vec3 p, vec3 nrm) { vec3 w = pow(abs(nrm), vec3(4.0)); w /= (w.x + w.y + w.z);
  return texture2D(uSurf, p.zy) * w.x + texture2D(uSurf, p.xz) * w.y + texture2D(uSurf, p.xy) * w.z; }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
vec3 wp = vSurfW; vec4 n = surfTP(wp * ${s.scale.toFixed(3)}, normalize(vSurfN));
{ vec3 c = diffuseColor.rgb; ${s.col} diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
{ float r = roughnessFactor; ${s.rough} roughnessFactor = r; }`);
  };
  m.needsUpdate = true;
}
