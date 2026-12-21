'use client';
// E.I.D's mark and wordmark painted on the concrete aisle, slightly worn, catching the hall's shadows.
import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three';

const NAVY = '#2c3c6c';
/** where the paint goes: aisle centre lines, readable from the opening and closing views */
const SPOTS: [number, number][] = [[-14.2, 5.68], [13.6, 5.68]];
const W = 7.8;

function hash(x: number, y: number) { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

async function paint(): Promise<HTMLCanvasElement> {
  const img = new Image(); img.src = '/brand/eid-logo-solid.svg';
  await img.decode();
  await document.fonts.ready;
  const probe = document.querySelector('.font-heading');
  const family = probe ? getComputedStyle(probe).fontFamily : 'system-ui, sans-serif';
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 640;
  const c = cv.getContext('2d')!;
  // the mark is drawn navy whatever colour the file uses
  c.drawImage(img, 40, 40, 560, 560);
  c.globalCompositeOperation = 'source-in'; c.fillStyle = NAVY; c.fillRect(0, 0, 640, 640);
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = NAVY; c.textBaseline = 'middle';
  c.font = `700 440px ${family}`;
  c.letterSpacing = '-8px';
  c.fillText('E.I.D', 690, 340);
  // wear: scuffed where traffic runs, fine pitting everywhere
  const im = c.getImageData(0, 0, cv.width, cv.height); const d = im.data;
  for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) {
    const k = (y * cv.width + x) * 4; if (!d[k + 3]) continue;
    const scuff = vnoise(x / 90, y / 60) * 0.6 + vnoise(x / 22, y / 22) * 0.4;
    const pit = hash(x, y);
    let a = 0.9 - Math.max(0, scuff - 0.55) * 1.6;
    if (pit > 0.985) a *= 0.2;
    d[k + 3] = Math.round(d[k + 3] * Math.max(0.15, Math.min(1, a)));
  }
  c.putImageData(im, 0, 0);
  return cv;
}

export function FloorLogo() {
  const { scene, gl } = useThree();
  useEffect(() => {
    let alive = true; const made: THREE.Object3D[] = [];
    paint().then((cv) => {
      if (!alive) return;
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = gl.capabilities.getMaxAnisotropy();
      const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.55, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const geo = new THREE.PlaneGeometry(W, (W * cv.height) / cv.width);
      for (const [x, z] of SPOTS) {
        const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.004, z); m.receiveShadow = true; m.renderOrder = 1;
        m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m); made.push(m);
      }
    });
    return () => { alive = false; for (const m of made) scene.remove(m); };
  }, [scene, gl]);
  return null;
}
