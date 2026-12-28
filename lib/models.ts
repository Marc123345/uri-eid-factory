// Model URLs carry a content hash (written by `npm run models`), so /models/* can be cached immutably
// and still update the moment a model changes.
import versions from './model-versions.json';

export type ModelName = keyof typeof versions;
/** Versioned URL of the raw GLB; the loader fetches the `.gz` sibling where DecompressionStream exists. */
export const modelUrl = (name: ModelName) => `/models/${name}.glb?v=${versions[name]}`;
/** The URL actually requested for a model (gzip copy when the browser can inflate it). */
export const gzUrl = (url: string) => {
  const [path, q] = url.split('?');
  return `${path}.gz${q ? `?${q}` : ''}`;
};
export const fetchUrl = (url: string) => (typeof DecompressionStream === 'undefined' ? url : gzUrl(url));
