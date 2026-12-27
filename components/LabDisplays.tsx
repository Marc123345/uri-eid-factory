import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

// Small illustrative instrument readouts, painted once. The three faces share one draw call.
export function LabDisplays() {
  const { geometry, map } = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 768; canvas.height = 144;
    const c = canvas.getContext('2d')!;
    const xyz: number[] = [], uv: number[] = [];
    const faces = [[19.3, 1.25, -3.928, 0.58], [21.47, 1.08, -1.177, 0.56], [22.13, 1.08, -1.177, 0.56]];
    faces.forEach(([x, y, z, w], i) => {
      for (const [u, v] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]) {
        xyz.push(x + (u - 0.5) * w, y + (v - 0.5) * 0.34, z);
        uv.push((i + u) / 3, v);
      }
      c.setTransform(1, 0, 0, 1, 256 * i, 0);
      c.fillStyle = '#0c1b2c'; c.fillRect(0, 0, 256, 144);
      c.fillStyle = '#244669'; c.fillRect(0, 0, 256, 28);
      c.fillStyle = '#f0f6ff'; c.font = 'bold 16px sans-serif';
      c.fillText(['MESH   /   IMAGE ANALYSIS', 'PARTICLE SIZE', 'SEM   /   MICRON'][i], 10, 20);
      if (i === 1) {
        for (let j = 0; j < 34; j++) {
          const h = 3 + 88 * Math.exp(-(((j - 17) / 7) ** 2));
          c.fillStyle = '#76c7dd'; c.fillRect(10 + j * 7, 134 - h, 5, h);
        }
      } else {
        for (let j = 0; j < 24; j++) {
          const x = 23 + (j % 6) * 41 + Math.sin(j * 7) * 6, y = 43 + Math.floor(j / 6) * 27 + Math.cos(j * 4) * 3;
          c.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = k * Math.PI / 3 + j, radius = 6 + ((j + k) % 6);
            c.lineTo(x + radius * Math.cos(a), y + radius * Math.sin(a));
          }
          c.closePath(); c.fillStyle = i ? '#768695' : '#bb9660'; c.fill();
          c.strokeStyle = i ? '#f6f7fa' : '#ffe6af'; c.lineWidth = 2; c.stroke();
        }
      }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return { geometry, map };
  }, []);
  useEffect(() => () => { map.dispose(); geometry.dispose(); }, [map, geometry]);
  return <mesh geometry={geometry}><meshBasicMaterial map={map} toneMapped={false} /></mesh>;
}
