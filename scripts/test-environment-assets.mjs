import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const base='public/models/world/japan/',manifest=JSON.parse(readFileSync(base+'provenance.json','utf8'));
const hash=b=>createHash('sha256').update(b).digest('hex');
assert.equal(manifest.assets.length,6);
let bytes=0;
for(const a of manifest.assets){const b=readFileSync(base+a.id+'.glb');bytes+=b.length;assert.equal(hash(b),a.sha256);assert.equal(a.license.slug,'cc0-1.0');assert.equal(a.author.username,'3dassets');assert.equal(b.toString('ascii',0,4),'glTF');const g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));assert.ok(g.buffers.every(b=>!b.uri),'self-contained GLB');assert.ok(g.images?.every(i=>i.bufferView!==undefined)??true);for(const size of a.embeddedImageSizes)assert.ok(Math.max(...size)<=512);assert.ok(a.stats.sizeMeters.every(n=>n>0&&Number.isFinite(n)))}
assert.equal(hash(readFileSync(base+manifest.foliage.derived)),manifest.foliage.sha256);assert.equal(manifest.foliage.rawRedistribution,true);
console.log('PASS imported source hashes, self-contained GLBs, license records, bounds and texture budget',{bytes});
