import { Group, Mesh, Matrix4, Vector3, type Object3D, type BufferGeometry } from 'three'
import { analyzeIslands } from '../debug/GeometryIslands.ts'
import { getInspectionGeometry } from './SteeringAssembly.ts'
import { extractRigidParts } from './GeometryExtraction.ts'

export const bodyPanelSources = [
  { name: 'Object_78', count: 14, hood: [0], trunk: [4, 11, 12, 13] },
  { name: 'Object_45', count: 72, hood: [46, 47, 48], trunk: [49, 50, 51, 52, 53, 54, 55, 56, 57, 71] },
  { name: 'Object_16', count: 7, hood: [0, 1], trunk: [] },
  { name: 'Object_18', count: 33, hood: [25, 26, 27, 28], trunk: [10, 11, 12, 13, 14, 15, 16, 17, 18] },
  { name: 'Object_62', count: 1, hood: [], trunk: [0] },
  { name: 'Object_63', count: 10, hood: [], trunk: Array.from({ length: 10 }, (_, i) => i) },
  { name: 'Object_64', count: 34, hood: [], trunk: Array.from({ length: 34 }, (_, i) => i) },
]
/** Regress the transverse rear hood / forward trunk seam using paired outer edge samples. */
export function fitBodyHinge(geometry: BufferGeometry, triangles: number[], toRoot: Matrix4, side: 'hood' | 'trunk') {
  const p = geometry.getAttribute('position'), unique = new Map<string, Vector3>()
  for (const t of triangles) for (let c = 0; c < 3; c++) { const v = new Vector3().fromBufferAttribute(p, geometry.index?.getX(t * 3 + c) ?? t * 3 + c).applyMatrix4(toRoot); unique.set(v.toArray().join(','), v) }
  const points = [...unique.values()], edge = side === 'hood' ? Math.min(...points.map(v => v.z)) : Math.max(...points.map(v => v.z))
  const samples = points.filter(v => Math.abs(v.z - edge) < 0.02)
  if (samples.length < 8 || Math.min(...samples.map(v => v.x)) > -0.65 || Math.max(...samples.map(v => v.x)) < 0.65) throw Error(`Panel hinge edge changed: ${side}`)
  const pivot = samples.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(samples.length)
  let xx = 0, xy = 0, xz = 0
  for (const p of samples) { const d = p.clone().sub(pivot); xx += d.x * d.x; xy += d.x * d.y; xz += d.x * d.z }
  return { pivot, axis: new Vector3(1, xy / xx, xz / xx).normalize(), samples: samples.length }
}
export function createBodyPanelAssembly(root: Object3D) {
  root.updateWorldMatrix(true, true)
  const inverse = root.matrixWorld.clone().invert()
  const sources = bodyPanelSources.map(spec => {
    const mesh = root.getObjectByName(spec.name)
    if (!(mesh instanceof Mesh)) throw Error(`Body panel source missing: ${spec.name}`)
    const original = getInspectionGeometry(mesh), a = analyzeIslands(original)
    if (a.islands.length !== spec.count) throw Error(`Body panel topology changed: ${spec.name}`)
    if (spec.name === 'Object_78' && (a.islands[0]?.triangles.length !== 2010 || a.islands[4]?.triangles.length !== 2966)) throw Error('Hood/trunk shell changed')
    return { mesh, original, a, triangles: { hood: spec.hood.flatMap(i => a.islands[i]!.triangles), trunk: spec.trunk.flatMap(i => a.islands[i]!.triangles) } }
  })
  const paint = sources[0]!, toRoot = new Matrix4().multiplyMatrices(inverse, paint.mesh.matrixWorld)
  const panels = (['hood', 'trunk'] as const).map(id => {
    const fit = fitBodyHinge(paint.original, paint.a.islands[id === 'hood' ? 0 : 4]!.triangles, toRoot, id)
    const pivot = new Group(); pivot.name = id === 'hood' ? 'HoodPivot' : 'TrunkPivot'; pivot.position.copy(fit.pivot)
    const restFrame = new Group(); restFrame.name = `${id}RestFrame`; restFrame.position.copy(fit.pivot).negate(); pivot.add(restFrame)
    return { id, pivot, restFrame, fit, parts: [] as Mesh[] }
  })
  const extraction = extractRigidParts(root, panels.map(p => ({ id: p.id, frame: p.restFrame })), sources.map(s => ({ mesh: s.mesh, triangles: s.triangles })))
  for (const panel of panels) { panel.parts.push(...extraction.parts.get(panel.id)!); root.add(panel.pivot) }
  return { panels, partitions: extraction.partitions, dispose() { extraction.dispose(); for (const panel of panels) panel.pivot.removeFromParent() } }
}
export type BodyPanelAssembly = ReturnType<typeof createBodyPanelAssembly>
