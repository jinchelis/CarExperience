import { Box3, Vector3, type BufferGeometry } from 'three'

/** Position-welded connectivity: UV/normal splits must not become false islands.
 * epsilon=0 compares exact positions; positive epsilon uses quantized model-local units.
 * Connectivity means shared positions, not semantic or movable components.
 */
export function analyzeIslands(geometry: BufferGeometry, epsilon = 0) {
  const position = geometry.getAttribute('position')
  const count = geometry.index?.count ?? position.count
  const parents = Array.from({ length: position.count }, (_, i) => i)
  const find = (i: number): number => {
    while (parents[i] !== i) { parents[i] = parents[parents[i]!]!; i = parents[i]! }
    return i
  }
  const union = (a: number, b: number) => { parents[find(a)] = find(b) }
  const vertex = (i: number) => geometry.index ? geometry.index.getX(i) : i
  const positions = new Map<string, number>()
  for (let i = 0; i < position.count; i++) {
    const values = [position.getX(i), position.getY(i), position.getZ(i)]
    const key = values.map(n => epsilon ? Math.round(n / epsilon) : n).join(',')
    const previous = positions.get(key)
    if (previous !== undefined) union(i, previous)
    else positions.set(key, i)
  }
  for (let i = 0; i < count; i += 3) { union(vertex(i), vertex(i + 1)); union(vertex(i), vertex(i + 2)) }
  const components = new Map<number, number[]>()
  for (let i = 0; i < count / 3; i++) {
    const key = find(vertex(i * 3))
    if (!components.has(key)) components.set(key, [])
    components.get(key)!.push(i)
  }
  const triangleIsland = new Int32Array(count / 3)
  const islands = [...components.values()].map((triangles, id) => {
    const vertices = new Set<number>()
    const bounds = new Box3()
    for (const triangle of triangles) {
      triangleIsland[triangle] = id
      for (let c = 0; c < 3; c++) vertices.add(vertex(triangle * 3 + c))
    }
    for (const i of vertices) bounds.expandByPoint(new Vector3().fromBufferAttribute(position, i))
    return { id, triangles, vertexCount: vertices.size, bounds, center: bounds.getCenter(new Vector3()), size: bounds.getSize(new Vector3()) }
  })
  return { islands, triangleIsland, weldedVertexCount: positions.size }
}
