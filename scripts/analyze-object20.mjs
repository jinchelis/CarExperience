import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { BufferGeometry, BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three'
import assert from 'node:assert/strict'
import { IslandInspector } from '../src/debug/IslandInspector.ts'
import { analyzeIslands } from '../src/debug/GeometryIslands.ts'
const path = 'public/models/cars/2010_mercedes-benz_sls_amg.glb'
const bytes = readFileSync(path)
const jsonLength = bytes.readUInt32LE(12)
const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString())
const bin = bytes.subarray(28 + jsonLength)
function accessor(id) {
  const a = gltf.accessors[id], view = gltf.bufferViews[a.bufferView]
  if (a.sparse) throw Error('Sparse accessors not supported by this analysis script')
  const sizes = { SCALAR: 1, VEC3: 3 }, types = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }
  const Type = types[a.componentType], size = sizes[a.type]
  if (!Type || !size) throw Error('Unsupported accessor')
  const result = new Type(a.count * size)
  for (let i = 0; i < a.count; i++) {
    const offset = (view.byteOffset ?? 0) + (a.byteOffset ?? 0) + i * (view.byteStride ?? size * Type.BYTES_PER_ELEMENT)
    new Uint8Array(result.buffer, i * size * Type.BYTES_PER_ELEMENT, size * Type.BYTES_PER_ELEMENT).set(bin.subarray(offset, offset + size * Type.BYTES_PER_ELEMENT))
  }
  return new BufferAttribute(result, size)
}
const node = gltf.nodes.find(n => n.name === 'Object_20')
if (!node) throw Error('Object_20 missing')
const mesh = gltf.meshes[node.mesh]
const report = { source: path, sha256: createHash('sha256').update(bytes).digest('hex'), node: node.name, primitives: [] }
for (const primitive of mesh.primitives) {
  if (primitive.mode !== undefined && primitive.mode !== 4) throw Error('Not triangles')
  const geometry = new BufferGeometry().setAttribute('position', accessor(primitive.attributes.POSITION))
  if (primitive.indices !== undefined) geometry.setIndex(accessor(primitive.indices))
  const runs = [0, 1e-6, 1e-5].map(epsilon => {
    const result = analyzeIslands(geometry, epsilon)
    return { epsilon, weldedVertices: result.weldedVertexCount, count: result.islands.length, components: result.islands.map(i => ({ id: i.id, triangles: i.triangles.length, vertices: i.vertexCount, min: i.bounds.min.toArray(), max: i.bounds.max.toArray(), center: i.center.toArray(), size: i.size.toArray() })) }
  })
  const result = analyzeIslands(geometry)
  assert.equal(result.islands.reduce((n, island) => n + island.triangles.length, 0), runs[0].components.reduce((n, island) => n + island.triangles, 0))
  assert.equal(new Set(result.islands.flatMap(i => i.triangles)).size, (geometry.index?.count ?? geometry.getAttribute('position').count) / 3)
  const root = new Group(), target = new Mesh(geometry, new MeshStandardMaterial()), other = new Mesh()
  target.name = 'Object_20'
  root.add(target, other)
  const sourceMaterial = target.material, sourceGeometry = target.geometry
  const debug = new IslandInspector(root)
  debug.enable(root)
  assert.equal(other.visible, false)
  assert.equal(target.visible, true)
  assert.match(debug.hit(result.islands[100].triangles[0]), /island ID \(zero-based\): 100 /)
  debug.step(1)
  debug.disable()
  assert.equal(other.visible, true)
  assert.equal(target.material, sourceMaterial)
  assert.equal(target.geometry, sourceGeometry)
  assert.equal(target.children.length, 0)
  debug.dispose()
  console.log('PASS: triangle coverage, island hit mapping, cycling, solo visibility restoration, source geometry/material preservation')
  report.primitives.push({ material: gltf.materials[primitive.material]?.name, vertices: geometry.getAttribute('position').count, triangles: (geometry.index?.count ?? geometry.getAttribute('position').count) / 3, runs })
}
writeFileSync('scripts/object20-islands.json', JSON.stringify(report, null, 2))
for (const p of report.primitives) {
 console.log({ material: p.material, vertices: p.vertices, triangles: p.triangles, runs: p.runs.map(r => ({ epsilon: r.epsilon, count: r.count })) })
 console.table(p.runs[0].components.map(i => ({ id: i.id, triangles: i.triangles, size: i.size.map(n=>n.toFixed(3)).join(' / '), center: i.center.map(n=>n.toFixed(3)).join(' / ') })))
}
assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), report.sha256)
console.log('Source SHA-256 unchanged:', report.sha256)
console.log('Component counts by triangle threshold:', [1, 10, 50, 100].map(min => ({ minimumTriangles: min, count: report.primitives[0].runs[0].components.filter(c => c.triangles >= min).length })))
