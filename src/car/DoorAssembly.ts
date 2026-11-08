import { extractRigidParts, mapRuntimeTriangles } from './GeometryExtraction.ts'
export { mapRuntimeTriangles } from './GeometryExtraction.ts'
import { Group, Mesh, Matrix4, type Object3D } from 'three'
import { getInspectionGeometry } from './SteeringAssembly.ts'
import { doorSources, fitDoorHinge, identifyDoorTriangles, identifyDoorHeadliner } from './DoorGeometry.ts'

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
  const glass = sources.find(s => s.mesh.name === 'Object_9')!
  // The repeater cover follows the door, with its own material independent of the window.
  const mirrorTriangles = { left: [12], right: [10, 11] }
  const mirrorLenses = (['left', 'right'] as const).map(side => {
    const islands = mirrorTriangles[side].map(id => glass.selection.analysis.islands[id]!)
    const triangles = islands.flatMap(island => island.triangles)
    if (triangles.length !== (side === 'left' ? 109 : 110) ||
        islands.some(island => Math.abs(island.center.x) < 1 || Math.abs(island.center.z) > .08)) throw Error('Mirror lens topology changed')
    const lens = new Set(triangles)
    glass.selection[side] = glass.selection[side].filter(id => !lens.has(id))
    return triangles
  })
  const headliner = identifyDoorHeadliner(interior.original, interior.toRoot, paint.original, paint.toRoot)
  if ([...headliner.left, ...headliner.right].some(t => !interior.ids.includes(t))) throw Error('Door lining overlaps an existing extraction')
  interior.selection.left.push(...headliner.left); interior.selection.right.push(...headliner.right)
  const doors = (['left', 'right'] as const).map(side => {
    const fit = fitDoorHinge(paint.original, paint.selection.analysis.islands[side === 'left' ? 9 : 7]!.triangles, paint.toRoot)
    const pivot = new Group(); pivot.name = side === 'left' ? 'LeftDoorPivot' : 'RightDoorPivot'; pivot.position.copy(fit.pivot)
    const restFrame = new Group(); restFrame.name = `${side}DoorRestFrame`; restFrame.position.copy(fit.pivot).negate(); pivot.add(restFrame)
    return { side, pivot, restFrame, fit, parts: [] as Mesh[] }
  })
  const targets = doors.flatMap(d => [{ id: `${d.side}Door`, frame: d.restFrame }, { id: `${d.side}MirrorSignal`, frame: d.restFrame }])
  const extraction = extractRigidParts(root, targets, sources.map(s => ({
    mesh: s.mesh,
    triangles: {
      leftDoor: s.selection.left, rightDoor: s.selection.right,
      leftMirrorSignal: s === glass ? mirrorLenses[0]! : [], rightMirrorSignal: s === glass ? mirrorLenses[1]! : [],
    },
  })))
  const withMirrors = doors.map(door => {
    const lens = extraction.parts.get(`${door.side}MirrorSignal`)![0]!
    door.parts.push(...extraction.parts.get(`${door.side}Door`)!, lens)
    root.add(door.pivot)
    return { ...door, mirrorLens: lens }
  })
  return { doors: withMirrors, partitions: extraction.partitions, dispose() {
    extraction.dispose()
    for (const door of doors) door.pivot.removeFromParent()
  } }
}
export type DoorAssembly = ReturnType<typeof createDoorAssembly>
