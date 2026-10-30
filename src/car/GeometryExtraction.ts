import { Mesh, Matrix4, type BufferGeometry, type Object3D, type Group } from 'three'
import { getInspectionGeometry, retainInspectionGeometry, subsetGeometry } from './SteeringAssembly.ts'

// Runtime subsets retain corner order and every source attribute. Match them back to original IDs
// so lights, wipers, steering and needles can own independent partitions of a shared source.
function cornerSignature(geometry: BufferGeometry, t: number) {
  return [0, 1, 2].map(c => {
    const i = geometry.index?.getX(t * 3 + c) ?? t * 3 + c
    return Object.entries(geometry.attributes).sort(([a], [b]) => a.localeCompare(b)).map(([name, attribute]) => {
      const interleaved = 'isInterleavedBufferAttribute' in attribute
      const array = interleaved ? attribute.data.array : attribute.array
      const stride = interleaved ? attribute.data.stride : attribute.itemSize, offset = interleaved ? attribute.offset : 0
      return `${name}:${Array.from({ length: attribute.itemSize }, (_, k) => array[i * stride + offset + k]).join(',')}`
    }).join(';')
  }).join('|')
}
export function mapRuntimeTriangles(original: BufferGeometry, runtime: BufferGeometry) {
  const count = (runtime.index?.count ?? runtime.getAttribute('position').count) / 3
  if (original === runtime) return Array.from({ length: count }, (_, i) => i)
  const signatures = new Map<string, number[]>()
  const sourceCount = (original.index?.count ?? original.getAttribute('position').count) / 3
  for (let t = 0; t < sourceCount; t++) { const key = cornerSignature(original, t); if (!signatures.has(key)) signatures.set(key, []); signatures.get(key)!.push(t) }
  return Array.from({ length: count }, (_, t) => {
    const matches = signatures.get(cornerSignature(runtime, t)), id = matches?.shift()
    if (id === undefined) throw Error('Cannot match current geometry to original source')
    return id
  })
}

/** Attribute-preserving, composable extraction for multiple rigid assemblies sharing GLB sources. */
export function extractRigidParts(root: Object3D, targets: { id: string; frame: Group }[], selections: { mesh: Mesh; triangles: Record<string, number[]> }[]) {
  root.updateWorldMatrix(true, true)
  const inverse = root.matrixWorld.clone().invert()
  const prepared = selections.map(({ mesh, triangles }) => {
    const original = getInspectionGeometry(mesh), runtime = mesh.geometry
    if ('isSkinnedMesh' in mesh || original.groups.length || Object.keys(original.morphAttributes).length) throw Error(`Unsupported rigid source ${mesh.name}`)
    const ids = mapRuntimeTriangles(original, runtime), available = new Set(ids), removed = new Set<number>()
    for (const list of Object.values(triangles)) for (const t of list) {
      if (!available.has(t) || removed.has(t)) throw Error(`Overlapping or unavailable extraction: ${mesh.name}/${t}`)
      removed.add(t)
    }
    return { mesh, original, runtime, triangles, ids, removed, toRoot: new Matrix4().multiplyMatrices(inverse, mesh.matrixWorld) }
  })
  const partitions: { mesh: Mesh; original: BufferGeometry; runtime: BufferGeometry; remainder: BufferGeometry }[] = []
  const parts = new Map(targets.map(t => [t.id, [] as Mesh[]]))
  for (const source of prepared) {
    const remainder = subsetGeometry(source.runtime, source.ids.flatMap((id, t) => source.removed.has(id) ? [] : [t]))
    for (const target of targets) {
      const triangles = source.triangles[target.id] ?? []
      if (!triangles.length) continue
      const mesh = new Mesh(subsetGeometry(source.original, triangles), source.mesh.material)
      mesh.name = `${target.id}_${source.mesh.name}`; mesh.castShadow = source.mesh.castShadow; mesh.receiveShadow = source.mesh.receiveShadow
      mesh.matrixAutoUpdate = false; mesh.matrix.copy(source.toRoot)
      target.frame.add(mesh); parts.get(target.id)!.push(mesh)
    }
    partitions.push({ mesh: source.mesh, original: source.original, runtime: source.runtime, remainder })
    source.mesh.geometry = remainder; retainInspectionGeometry(source.mesh, source.original)
  }
  return { partitions, parts, dispose() {
    for (const list of parts.values()) for (const mesh of list) { mesh.removeFromParent(); mesh.geometry.dispose() }
    for (const p of partitions) { p.mesh.geometry = p.runtime; p.remainder.dispose(); if (p.runtime === p.original) retainInspectionGeometry(p.mesh) }
  } }
}
