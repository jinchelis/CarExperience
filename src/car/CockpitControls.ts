import { Mesh, Matrix4, Vector2, Vector3, type BufferGeometry, type Object3D } from 'three'
import { analyzeIslands } from '../debug/GeometryIslands.ts'
import { getInspectionGeometry } from './SteeringAssembly.ts'
import type { VehicleActions } from './VehicleActions.ts'
import type { CarState } from './CarState.ts'

export interface CockpitHotspot {
  id: string; label: string; position: Vector3; radius: number; enabled: boolean
  action: () => void; state: () => string; canActivate: () => boolean; evidence: string
  kind: 'invisible hotspot'
}
/** Locate the actual printed atlas symbol in source geometry, using UV barycentrics. */
export function locateUvPoint(geometry: BufferGeometry, target: Vector2, islandId?: number) {
  const uv = geometry.getAttribute('uv'), position = geometry.getAttribute('position'), analysis = analyzeIslands(geometry)
  const hits: { point: Vector3; triangle: number; island: number }[] = []
  for (let t = 0; t < analysis.triangleIsland.length; t++) {
    if (islandId !== undefined && analysis.triangleIsland[t] !== islandId) continue
    const ids = [0, 1, 2].map(c => geometry.index?.getX(t * 3 + c) ?? t * 3 + c), v = ids.map(i => new Vector2(uv.getX(i), uv.getY(i)))
    const [a, b, c] = v as [Vector2, Vector2, Vector2]
    const det = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y)
    if (Math.abs(det) < 1e-10) continue
    const u = ((b.y - c.y) * (target.x - c.x) + (c.x - b.x) * (target.y - c.y)) / det
    const w = ((c.y - a.y) * (target.x - c.x) + (a.x - c.x) * (target.y - c.y)) / det
    if (u < 0 || w < 0 || u + w > 1) continue
    const point = new Vector3(), weights = [u, w, 1 - u - w]
    ids.forEach((id, i) => point.addScaledVector(new Vector3().fromBufferAttribute(position, id), weights[i]!))
    hits.push({ point, triangle: t, island: analysis.triangleIsland[t]! })
  }
  if (hits.length !== 1) throw Error(`Cockpit atlas point is ambiguous or missing: ${target.toArray()}`)
  return hits[0]!
}
export function createCockpitControls(root: Object3D, actions: VehicleActions, state: CarState): CockpitHotspot[] {
  root.updateWorldMatrix(true, true)
  const inverse = root.matrixWorld.clone().invert()
  const controls = [
    { id: 'engine', label: 'Start / Stop engine', node: 'Object_20', uv: [0.658, 0.393], island: 59, radius: 0.022, action: actions.toggleEngine, state: () => state.ignition, canActivate: () => !['STARTING', 'STOPPING'].includes(state.ignition) },
    { id: 'hazards', label: 'Hazard lights', node: 'Object_21', uv: [0.952, 0.105], island: 236, radius: 0.019, action: actions.toggleHazards, state: () => state.hazardLights ? 'ON' : 'OFF' },
    { id: 'headlights', label: 'Headlights', node: 'Object_21', uv: [0.78, 0.705], island: 203, radius: 0.033, action: actions.toggleHeadlights, state: () => state.headlights ? 'ON' : 'OFF' },
    { id: 'wipers', label: 'Wipers (cycle)', node: 'Object_21', uv: [0.735, 0.655], island: 263, radius: 0.0115, action: actions.cycleWipers, state: () => state.wiperMode },
    { id: 'indicators', label: 'Indicator stalk candidate (calibration required)', node: 'Object_21', uv: [0.92, 0.70], island: 281, radius: 0.012, action: actions.cycleIndicators, state: () => state.hazardLights ? 'HAZARDS' : state.leftIndicator ? 'LEFT' : state.rightIndicator ? 'RIGHT' : 'OFF' },
  ]
  return controls.map(control => {
    const source = root.getObjectByName(control.node)
    if (!(source instanceof Mesh)) throw Error(`Cockpit source missing ${control.node}`)
    const geometry = getInspectionGeometry(source), hit = locateUvPoint(geometry, new Vector2(control.uv[0], control.uv[1]), control.island)
    // Printed selector legends identify the switch; center the collider on the actual rotary knob.
    if (control.id === 'headlights') hit.point.copy(analyzeIslands(geometry).islands[28]!.center)
    if (control.id === 'wipers') {
      const body = analyzeIslands(geometry).islands[93]!, p = geometry.getAttribute('position'), points = new Map<string, Vector3>()
      if (body.triangles.length !== 272 || !body.bounds.containsPoint(hit.point)) throw Error('Multifunction stalk geometry changed')
      for (const t of body.triangles) for (let c = 0; c < 3; c++) { const v = new Vector3().fromBufferAttribute(p, geometry.index?.getX(t * 3 + c) ?? t * 3 + c); if (v.x > body.bounds.max.x - 0.006) points.set(v.toArray().join(','), v) }
      hit.point.copy([...points.values()].reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.size))
    }
    const position = hit.point.applyMatrix4(new Matrix4().multiplyMatrices(inverse, source.matrixWorld))
    return { id: control.id, label: control.label, position, radius: control.id === 'wipers' ? 0.014 : control.radius, enabled: control.id !== 'indicators', action: control.action, state: control.state, canActivate: control.canActivate ?? (() => true), kind: 'invisible hotspot', evidence: `${control.node} / material_11 / island ${control.island} / triangle ${hit.triangle} / atlas UV ${control.uv.join(',')}${control.id === 'wipers' ? '; fitted outer endcap of stalk island 93' : control.id === 'indicators' ? '; interaction region unverified/occluded, disabled by default' : ''}` }
  })
}
