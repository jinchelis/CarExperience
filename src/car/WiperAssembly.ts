import { Group, Mesh, Vector3, type Object3D } from 'three'
import { analyzeIslands } from '../debug/GeometryIslands.ts'
import { subsetGeometry, retainInspectionGeometry } from './SteeringAssembly.ts'
import { fitPlane } from './SteeringRimFit.ts'

export const wiperGroups = [
  { blade: 12, shaft: 31, ids: [7, 8, 12, 13, 15, 16, 17, 18, 25, 26, 27, 29] },
  { blade: 11, shaft: 32, ids: [9, 10, 11, 14, 19, 20, 21, 22, 23, 24, 28, 30] },
]
export function createWiperAssembly(root: Object3D) {
  const source = root.getObjectByName('Object_45')
  if (!(source instanceof Mesh) || source.geometry.groups.length || Object.keys(source.geometry.morphAttributes).length || 'isSkinnedMesh' in source) throw Error('Unsupported wiper source')
  const original = source.geometry, analysis = analyzeIslands(original), position = original.getAttribute('position')
  if (analysis.islands.length !== 72 || analysis.islands[11]?.triangles.length !== 64 || analysis.islands[12]?.triangles.length !== 64 || analysis.islands[31]?.triangles.length !== 38 || analysis.islands[32]?.triangles.length !== 38) throw Error('Wiper topology changed')
  const wipers = wiperGroups.map((spec, id) => {
    const vertices = new Map<string, Vector3>()
    for (const t of analysis.islands[spec.shaft]!.triangles) for (let c = 0; c < 3; c++) {
      const p = new Vector3().fromBufferAttribute(position, original.index?.getX(t * 3 + c) ?? t * 3 + c)
      vertices.set(p.toArray().join(','), p)
    }
    // The bottom eight vertices form the shaft's regular octagonal end ring.
    const ring = [...vertices.values()].sort((a, b) => a.y - b.y).slice(0, 8)
    const fit = fitPlane(ring), pivot = fit.center, axis = fit.axis
    if (axis.y < 0) axis.negate()
    const error = Math.max(...ring.map(p => Math.abs(p.clone().sub(pivot).dot(axis))))
    if (error > 0.00015 || axis.y < 0.8) throw Error('Wiper shaft ring changed')
    const triangles = spec.ids.flatMap(i => analysis.islands[i]!.triangles), geometry = subsetGeometry(original, triangles)
    const positions = geometry.getAttribute('position')
    for (let i = 0; i < positions.count; i++) positions.setXYZ(i, positions.getX(i) - pivot.x, positions.getY(i) - pivot.y, positions.getZ(i) - pivot.z)
    geometry.computeBoundingBox(); geometry.computeBoundingSphere()
    const group = new Group(); group.name = `WiperPivot_${id}`; group.position.copy(pivot)
    const mesh = new Mesh(geometry, source.material); mesh.name = `WiperBladeArm_${id}`; mesh.castShadow = source.castShadow; mesh.receiveShadow = source.receiveShadow
    group.add(mesh)
    const bladeVertices = analysis.islands[spec.blade]!.triangles.flatMap(t => [0, 1, 2].map(c =>
      new Vector3().fromBufferAttribute(position, original.index?.getX(t * 3 + c) ?? t * 3 + c).sub(pivot)))
    let blade: [Vector3, Vector3] = [bladeVertices[0]!, bladeVertices[0]!], span = 0
    for (const [i, a] of bladeVertices.entries()) for (const b of bladeVertices.slice(i + 1)) {
      const distance = a.distanceToSquared(b)
      if (distance > span) { span = distance; blade = [a, b] }
    }
    return { id, group, mesh, pivot, axis, blade, triangles, ringError: error }
  })
  const moved = new Set(wipers.flatMap(w => w.triangles)), remainder = subsetGeometry(original, Array.from({ length: analysis.triangleIsland.length }, (_, i) => i).filter(i => !moved.has(i)))
  source.geometry = remainder; retainInspectionGeometry(source, original)
  for (const wiper of wipers) source.add(wiper.group)
  return { source, original, wipers, dispose() {
    for (const wiper of wipers) { wiper.group.removeFromParent(); wiper.mesh.geometry.dispose() }
    source.geometry = original; remainder.dispose(); retainInspectionGeometry(source)
  } }
}
export type WiperAssembly = ReturnType<typeof createWiperAssembly>
