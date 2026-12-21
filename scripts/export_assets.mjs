// Compresses the Blender export for the web.   npm run models
// plant.glb: hall + seven department bays + moving parts. Writes a gzip copy (the site inflates it with
// DecompressionStream) and lib/model-versions.json (cache-busting hash).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, dedup, prune, quantize, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { statSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const root = new URL('..', import.meta.url).pathname;
const versions = {};
for (const name of ['plant']) {
  const doc = await io.read(`${root}scripts/blender/out/${name}.glb`);
  await doc.transform(dedup(), weld(), prune({ keepLeaves: true, keepAttributes: false }), quantize({ quantizePosition: 16 }), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  const dst = `${root}public/models/${name}.glb`;
  await io.write(dst, doc);
  const bytes = readFileSync(dst);
  const gz = gzipSync(bytes, { level: 9 });
  writeFileSync(dst + '.gz', gz);
  versions[name] = createHash('sha256').update(bytes).digest('hex').slice(0, 10);
  console.log(`${name}.glb ${(statSync(dst).size / 1024).toFixed(0)} KB  (gz ${(gz.length / 1024).toFixed(0)} KB)`);
}
writeFileSync(`${root}lib/model-versions.json`, JSON.stringify(versions, null, 2) + '\n');
