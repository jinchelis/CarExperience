import { Group, Mesh, Vector3, type BufferGeometry, type Object3D } from 'three'
import { analyzeIslands } from '../debug/GeometryIslands.ts'
import { fitSteeringRim } from './SteeringRimFit.ts'
import { subsetGeometry, retainInspectionGeometry, getInspectionGeometry } from './SteeringAssembly.ts'

/** Plane from actual triangle areas; gauge-ring circle center projected onto that plane. */
export function fitNeedle(geometry: BufferGeometry, triangles: number[], face: BufferGeometry, faceTriangles: number[]) {
  const position = geometry.getAttribute('position')
  const point = (t: number, c: number) => new Vector3().fromBufferAttribute(position, geometry.index?.getX(t * 3 + c) ?? t * 3 + c)
  const axis = new Vector3(), reference = point(triangles[0]!, 0), samples: Vector3[] = []
  for (const t of triangles) {
    const a = point(t, 0), b = point(t, 1), c = point(t, 2)
    const normal = b.clone().sub(a).cross(c.clone().sub(a))
    if (normal.z > 0) normal.negate()
    axis.add(normal); samples.push(a, b, c)
  }
  if (axis.lengthSq() < 1e-20) throw Error('Degenerate needle plane')
  axis.normalize()
  const ring = fitSteeringRim(face, faceTriangles)
  if (ring.radius < 0.04 || ring.radius > 0.05) throw Error('Gauge rim signature changed')
  const pivot = ring.pivot.clone().addScaledVector(axis, reference.clone().sub(ring.pivot).dot(axis))
  const planeError = Math.max(...samples.map(p => Math.abs(p.clone().sub(pivot).dot(axis))))
  if (planeError > 0.00005) throw Error('Needle is no longer planar')
  // Farthest point is the narrow tip, extending away from the fixed hub end.
  const tip = samples.sort((a, b) => b.distanceToSquared(pivot) - a.distanceToSquared(pivot))[0]!
  const direction = tip.clone().sub(pivot).projectOnPlane(axis).normalize()
  const down = new Vector3(0, -1, 0).projectOnPlane(axis).normalize()
  const zeroAngle = Math.atan2(axis.dot(direction.clone().cross(down)), direction.dot(down)) * 180 / Math.PI
  return { pivot, axis, zeroAngle, planeError, radius: ring.radius }
}

export function createNeedleAssembly(root: Object3D, alreadyExtractedFaceTriangles: number[] = []) {
  const source = root.getObjectByName('Object_25'), face = root.getObjectByName('Object_20')
  if (!(source instanceof Mesh) || !(face instanceof Mesh)) throw Error('Dashboard needle/gauge sources missing')
  const original = source.geometry
  const runtimeFaceGeometry = face.geometry
  const faceGeometry = getInspectionGeometry(face)
  const analysis = analyzeIslands(original), faces = analyzeIslands(faceGeometry)
  if (analysis.islands.length !== 2 || analysis.islands.some(i => i.triangles.length !== 18 || i.vertexCount !== 54) || faces.islands[87]?.triangles.length !== 450 || faces.islands[88]?.triangles.length !== 436 || faces.islands[0]?.triangles.length !== 450 || faces.islands[1]?.triangles.length !== 452) throw Error('Dashboard topology changed')
  if (faceGeometry.groups.length || Object.keys(faceGeometry.morphAttributes).length || 'isSkinnedMesh' in face || original.groups.length || Object.keys(original.morphAttributes).length || 'isSkinnedMesh' in source || source.parent !== face.parent || !source.matrix.equals(face.matrix)) throw Error('Unsupported needle extraction/transform')
  if ((runtimeFaceGeometry.index?.count ?? runtimeFaceGeometry.getAttribute('position').count) / 3 !== faces.triangleIsland.length - new Set(alreadyExtractedFaceTriangles).size) throw Error('Unexpected prior gauge source partition')
  // UV evidence: Object_20 island 87 uses the x1000/min dial patch; 88 uses km/h.
  const needles = analysis.islands.map((island, id) => {
    const fit = fitNeedle(original, island.triangles, faceGeometry, faces.islands[id === 1 ? 87 : 88]!.triangles)
    const geometry = subsetGeometry(original, island.triangles), positions = geometry.getAttribute('position')
    for (let i = 0; i < positions.count; i++) positions.setXYZ(i, positions.getX(i) - fit.pivot.x, positions.getY(i) - fit.pivot.y, positions.getZ(i) - fit.pivot.z)
    geometry.computeBoundingBox(); geometry.computeBoundingSphere()
    const pivot = new Group(); pivot.name = `NeedlePivot_${id}`; pivot.position.copy(fit.pivot)
    const mesh = new Mesh(geometry, source.material); mesh.name = `DashboardNeedle_${id}`
    mesh.castShadow = source.castShadow; mesh.receiveShadow = source.receiveShadow
    // Object_20 islands 0/1 are the black needle housings plus circular hub caps.
    // Their narrow arm reaches exactly behind the red strip; move them together.
    const backingTriangles = faces.islands[id === 1 ? 0 : 1]!.triangles
    const backingGeometry = subsetGeometry(faceGeometry, backingTriangles)
    const backingPositions = backingGeometry.getAttribute('position')
    for (let i = 0; i < backingPositions.count; i++) backingPositions.setXYZ(i, backingPositions.getX(i) - fit.pivot.x, backingPositions.getY(i) - fit.pivot.y, backingPositions.getZ(i) - fit.pivot.z)
    backingGeometry.computeBoundingBox(); backingGeometry.computeBoundingSphere()
    const backing = new Mesh(backingGeometry, face.material); backing.name = `NeedleHousing_${id}`
    backing.castShadow = face.castShadow; backing.receiveShadow = face.receiveShadow
    pivot.add(mesh, backing)
    return { id, pivot, mesh, backing, fit, backingTriangles }
  })
  const remainder = subsetGeometry(original, [])
  const removed = new Set([...alreadyExtractedFaceTriangles, ...needles.flatMap(n => n.backingTriangles)])
  const faceRemainder = subsetGeometry(faceGeometry, Array.from({ length: faces.triangleIsland.length }, (_, i) => i).filter(i => !removed.has(i)))
  face.geometry = faceRemainder
  retainInspectionGeometry(face, faceGeometry)
  source.geometry = remainder
  retainInspectionGeometry(source, original)
  for (const needle of needles) source.add(needle.pivot)
  return { source, original, needles, dispose() {
    for (const needle of needles) { needle.pivot.removeFromParent(); needle.mesh.geometry.dispose(); needle.backing.geometry.dispose() }
    face.geometry = runtimeFaceGeometry; faceRemainder.dispose()
    if (!alreadyExtractedFaceTriangles.length) retainInspectionGeometry(face)
    source.geometry = original; remainder.dispose(); retainInspectionGeometry(source)
  } }
}
export type NeedleAssembly = ReturnType<typeof createNeedleAssembly>
