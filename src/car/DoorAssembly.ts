import { Group, Mesh, Matrix4, type BufferGeometry, type Object3D } from 'three'
import { getInspectionGeometry, retainInspectionGeometry, subsetGeometry } from './SteeringAssembly.ts'
import { doorSources, fitDoorHinge, identifyDoorTriangles, identifyDoorHeadliner } from './DoorGeometry.ts'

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
export function createDoorAssembly(root: Object3D) {
  root.updateWorldMatrix(true, true)
  const inverse = root.matrixWorld.clone().invert()
  // Resolve and validate before mutating source geometry.
  const sources = doorSources.map(spec => {
    const mesh = root.getObjectByName(spec.name)
    if (!(mesh instanceof Mesh) || 'isSkinnedMesh' in mesh) throw Error(`Door source missing: ${spec.name}`)
    const original = getInspectionGeometry(mesh), runtime = mesh.geometry
    if (original.groups.length || Object.keys(original.morphAttributes).length) throw Error('Unsupported animated/multi-material door source')
    const selection = identifyDoorTriangles(spec.name, original), ids = mapRuntimeTriangles(original, runtime)
    const available = new Set(ids)
    if ([...selection.left, ...selection.right].some(t => !available.has(t))) throw Error(`Door triangles already extracted: ${spec.name}`)
    return { mesh, original, runtime, selection, ids, toRoot: new Matrix4().multiplyMatrices(inverse, mesh.matrixWorld) }
  })
  const paint = sources.find(s => s.mesh.name === 'Object_78')!
  const interior = sources.find(s => s.mesh.name === 'Object_20')!
  const headliner = identifyDoorHeadliner(interior.original, interior.toRoot, paint.original, paint.toRoot)
  if ([...headliner.left, ...headliner.right].some(t => !interior.ids.includes(t))) throw Error('Door lining overlaps an existing extraction')
  interior.selection.left.push(...headliner.left); interior.selection.right.push(...headliner.right)
  const doors = (['left', 'right'] as const).map(side => {
    const fit = fitDoorHinge(paint.original, paint.selection.analysis.islands[side === 'left' ? 9 : 7]!.triangles, paint.toRoot)
    const pivot = new Group(); pivot.name = side === 'left' ? 'LeftDoorPivot' : 'RightDoorPivot'; pivot.position.copy(fit.pivot)
    const restFrame = new Group(); restFrame.name = `${side}DoorRestFrame`; restFrame.position.copy(fit.pivot).negate(); pivot.add(restFrame)
    return { side, pivot, restFrame, fit, parts: [] as Mesh[] }
  })
  const partitions: { mesh: Mesh; original: BufferGeometry; runtime: BufferGeometry; remainder: BufferGeometry }[] = []
  for (const source of sources) {
    const removed = new Set([...source.selection.left, ...source.selection.right])
    const remainder = subsetGeometry(source.runtime, source.ids.flatMap((id, t) => removed.has(id) ? [] : [t]))
    for (const door of doors) {
      const geometry = subsetGeometry(source.original, source.selection[door.side]), mesh = new Mesh(geometry, source.mesh.material)
      mesh.name = `${door.side}Door_${source.mesh.name}`; mesh.castShadow = source.mesh.castShadow; mesh.receiveShadow = source.mesh.receiveShadow
      mesh.matrixAutoUpdate = false; mesh.matrix.copy(source.toRoot)
      door.restFrame.add(mesh); door.parts.push(mesh)
    }
    partitions.push({ mesh: source.mesh, original: source.original, runtime: source.runtime, remainder })
    source.mesh.geometry = remainder; retainInspectionGeometry(source.mesh, source.original)
  }
  for (const door of doors) root.add(door.pivot)
  return { doors, partitions, dispose() {
    for (const door of doors) { door.pivot.removeFromParent(); for (const part of door.parts) part.geometry.dispose() }
    for (const source of partitions) { source.mesh.geometry = source.runtime; source.remainder.dispose(); if (source.runtime === source.original) retainInspectionGeometry(source.mesh) }
  } }
}
export type DoorAssembly = ReturnType<typeof createDoorAssembly>
