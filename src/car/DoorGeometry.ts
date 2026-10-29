import { Box3, Vector3, type BufferGeometry, type Matrix4 } from 'three'
import { analyzeIslands } from '../debug/GeometryIslands.ts'

/** Exact shared position + UV edges split the exported interior's touching charts. */
export function analyzeUvPatches(geometry: BufferGeometry, triangles: number[]) {
  const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv')
  if (!uv) throw Error('Door trim UVs missing')
  const parents = triangles.map((_, i) => i), edges = new Map<string, number>()
  const find = (i: number): number => { while (parents[i] !== i) { parents[i] = parents[parents[i]!]!; i = parents[i]! } return i }
  triangles.forEach((t, ti) => {
    const vertices = [0, 1, 2].map(c => { const i = geometry.index?.getX(t * 3 + c) ?? t * 3 + c; return [position.getX(i), position.getY(i), position.getZ(i), uv.getX(i), uv.getY(i)].join(',') })
    for (let c = 0; c < 3; c++) {
      const key = [vertices[c]!, vertices[(c + 1) % 3]!].sort().join('|'), previous = edges.get(key)
      if (previous !== undefined) parents[find(ti)] = find(previous)
      else edges.set(key, ti)
    }
  })
  const components = new Map<number, number[]>()
  triangles.forEach((t, i) => { const id = find(i); if (!components.has(id)) components.set(id, []); components.get(id)!.push(t) })
  return [...components.values()].map(triangles => {
    const bounds = new Box3()
    for (const t of triangles) for (let c = 0; c < 3; c++) bounds.expandByPoint(new Vector3().fromBufferAttribute(position, geometry.index?.getX(t * 3 + c) ?? t * 3 + c))
    return { triangles, bounds }
  })
}

/** Fit the longitudinal inner roof seam, excluding its rounded end caps. */
export function fitDoorHinge(geometry: BufferGeometry, triangles: number[], toRoot: Matrix4) {
  const position = geometry.getAttribute('position'), points = new Map<string, Vector3>()
  for (const t of triangles) for (let c = 0; c < 3; c++) {
    const p = new Vector3().fromBufferAttribute(position, geometry.index?.getX(t * 3 + c) ?? t * 3 + c).applyMatrix4(toRoot)
    points.set(p.toArray().join(','), p)
  }
  const values = [...points.values()], minX = Math.min(...values.map(p => Math.abs(p.x))), maxY = Math.max(...values.map(p => p.y))
  const samples = values.filter(p => Math.abs(p.x) < minX + 0.008 && p.y > maxY - 0.015 && p.z > -0.85 && p.z < -0.30)
  if (samples.length < 12 || minX < 0.20 || minX > 0.24) throw Error('Gullwing roof seam changed')
  const pivot = samples.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(samples.length)
  let zz = 0, xz = 0, yz = 0
  for (const p of samples) { const d = p.clone().sub(pivot); zz += d.z * d.z; xz += d.x * d.z; yz += d.y * d.z }
  if (zz < 0.01) throw Error('Degenerate gullwing hinge span')
  const axis = new Vector3(xz / zz, yz / zz, 1).normalize()
  return { pivot, axis, samples: samples.length }
}

export const doorSources = [
  { name: 'Object_78', islands: 14, left: [9, 10], right: [7, 8] },
  { name: 'Object_9', islands: 13, left: [2, 12], right: [1, 10, 11] },
  { name: 'Object_20', islands: 165, left: [2, 3, ...Array.from({ length: 21 }, (_, i) => i + 5)], right: Array.from({ length: 13 }, (_, i) => i + 26) },
  { name: 'Object_23', islands: 7, left: [4, 6], right: [3, 5] },
  { name: 'Object_45', islands: 72, left: [37, 38], right: [35, 36] },
  { name: 'Object_27', islands: 42, left: Array.from({ length: 14 }, (_, i) => i + 28), right: Array.from({ length: 14 }, (_, i) => i + 14) },
  { name: 'Object_41', islands: 3, left: [2], right: [1] },
]
export function identifyDoorTriangles(name: string, geometry: BufferGeometry) {
  const spec = doorSources.find(s => s.name === name)!
  const analysis = analyzeIslands(geometry)
  if (analysis.islands.length !== spec.islands) throw Error(`Door source topology changed: ${name}`)
  const left = spec.left.flatMap(i => analysis.islands[i]!.triangles), right = spec.right.flatMap(i => analysis.islands[i]!.triangles)
  if (name === 'Object_78' && (analysis.islands[7]?.triangles.length !== 3080 || analysis.islands[9]?.triangles.length !== 3080)) throw Error('Painted gullwing signature changed')
  if (name === 'Object_20') {
    const charts = analyzeUvPatches(geometry, analysis.islands[4]!.triangles)
    if (charts.length !== 27) throw Error('Interior trim UV charts changed')
    // These complete charts are the inner panel surfaces, separate from the dashboard and fixed headliner.
    for (const chart of charts) {
      if (chart.bounds.min.z < -0.79 || chart.bounds.max.z > 0.25 || chart.bounds.min.y < 0.37 || chart.bounds.max.y > 0.95) continue
      if (chart.bounds.min.x > 0.74) left.push(...chart.triangles)
      if (chart.bounds.max.x < -0.74) right.push(...chart.triangles)
    }
  }
  return { left, right, analysis }
}

/** Headliner lies in the same touching chart as fixed cabin trim. Classify only its
 * upper surface against the actual painted door-roof footprint, not a world AABB. */
export function identifyDoorHeadliner(interior: BufferGeometry, interiorToRoot: Matrix4, paint: BufferGeometry, paintToRoot: Matrix4) {
  const a = analyzeIslands(paint), p = paint.getAttribute('position'), ip = interior.getAttribute('position')
  const result = { left: [] as number[], right: [] as number[] }
  const roofs = (['left', 'right'] as const).map(side => ({ side, triangles: a.islands[side === 'left' ? 9 : 7]!.triangles.map(t => [0, 1, 2].map(c => new Vector3().fromBufferAttribute(p, paint.index?.getX(t * 3 + c) ?? t * 3 + c).applyMatrix4(paintToRoot))).filter(points => points.every(p => p.y > 1.20) && Math.abs(points[1]!.clone().sub(points[0]!).cross(points[2]!.clone().sub(points[0]!)).normalize().y) > 0.65) }))
  const contains = (p: Vector3, a: Vector3, b: Vector3, c: Vector3) => {
    const det = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z)
    if (Math.abs(det) < 1e-9) return false
    const u = ((b.z - c.z) * (p.x - c.x) + (c.x - b.x) * (p.z - c.z)) / det
    const v = ((c.z - a.z) * (p.x - c.x) + (a.x - c.x) * (p.z - c.z)) / det
    return u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001
  }
  for (const t of analyzeIslands(interior).islands[4]!.triangles) {
    const points = [0, 1, 2].map(c => new Vector3().fromBufferAttribute(ip, interior.index?.getX(t * 3 + c) ?? t * 3 + c).applyMatrix4(interiorToRoot))
    if (points.some(p => p.y < 1.12)) continue
    // Whole-triangle containment avoids pulling fixed pillar/roof-border triangles into the door.
    for (const roof of roofs) if (points.every(p => roof.triangles.some(v => contains(p, v[0]!, v[1]!, v[2]!)))) result[roof.side].push(t)
  }
  return result
}
