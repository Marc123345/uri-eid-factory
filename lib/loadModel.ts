'use client';
import { useLoader } from '@react-three/fiber';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { fetchUrl } from '@/lib/models';

/** Bytes of a model: the `.gz` copy inflated with DecompressionStream, or the raw GLB where that API is missing. */
export async function fetchModel(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const src = fetchUrl(url);
  const res = await fetch(src, { signal });
  if (!res.ok) throw new Error(`${src}: HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  const head = new Uint8Array(buf, 0, 4);
  const isGlb = head[0] === 0x67 && head[1] === 0x6c && head[2] === 0x54 && head[3] === 0x46; // "glTF": host already inflated it
  if (isGlb) return buf;
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** GLTFLoader that reads the gzip-precompressed model; reports to the loading manager so useProgress still works. */
class GzGLTFLoader extends GLTFLoader {
  load(url: string, onLoad: (g: GLTF) => void, _onProgress?: (e: ProgressEvent) => void, onError?: (e: unknown) => void) {
    this.manager.itemStart(url);
    const fail = (e: unknown) => { onError?.(e); this.manager.itemError(url); this.manager.itemEnd(url); };
    fetchModel(url)
      .then((buf) => this.parse(buf, url.slice(0, url.split('?')[0].lastIndexOf('/') + 1), (g) => { onLoad(g); this.manager.itemEnd(url); }, fail))
      .catch(fail);
  }
}

const ext = (l: GLTFLoader) => { l.setMeshoptDecoder(MeshoptDecoder); };

/** Suspense hook: load (and cache per url) a gzip-precompressed, meshopt-compressed GLB. */
export const useModel = (url: string) => useLoader(GzGLTFLoader, url, ext) as GLTF;
useModel.preload = (url: string) => useLoader.preload(GzGLTFLoader, url, ext);
