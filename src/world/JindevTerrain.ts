import { BufferGeometry, Float32BufferAttribute, MathUtils } from 'three'
import { riverDistance } from './RoadLoop.ts'

// Each crest runs along its own spine. The fourth coordinate is the slope width
// at that station, so the east ridge and the western shoulder have distinct profiles.
type Station = readonly [x: number, z: number, elevation: number, width: number]
const spines: readonly (readonly Station[])[] = [
  [[-7, 102, 7, 19], [6, 94, 13, 22], [23, 88, 22, 24], [32, 94, 18, 23], [44, 105, 11, 19]],
  [[-37, 113, 5, 15], [-26, 111, 15, 23], [-15, 107, 20, 25], [-6, 115, 15, 25], [13, 121, 8, 21]],
  [[38, 116, 7, 16], [49, 113, 14, 21], [61, 117, 25, 26], [73, 124, 21, 22], [87, 128, 10, 16]],
  [[12, 74, 2, 10], [17, 81, 6, 13], [12, 93, 8, 14]],
  [[31, 77, 4, 11], [38, 83, 8, 13], [41, 92, 11, 12]],
  [[74, 93, 2.5, 11], [77, 103, 6, 13], [73, 113, 12, 15]],
  // Narrow bedrock ribs give the south-facing slope broken, exposed ledges.
  [[16, 77, 3, 4], [18, 82, 9, 5], [22, 88, 17, 6]],
  [[32, 78, 3, 4], [34, 84, 8.5, 5], [34, 93, 14, 6]],
]
const shoulder = [[0, 1], [.15, .94], [.35, .70], [.53, .57], [.72, .27], [1, 0]] as const
const minX = -46, minZ = 56, step = 2, cols = 74, rows = 46
const stride = cols + 1
const buried = -2

function section(t: number) {
  for (let i = 1; i < shoulder.length; i++) {
    const [end, low] = shoulder[i]!
    if (t <= end) {
      const [start, high] = shoulder[i - 1]!
      return MathUtils.lerp(high, low, (t - start) / (end - start))
    }
  }
  return 0
}

function sculpt(x: number, z: number) {
  let high = 0, next = 0
  const warpedX = x + Math.sin(z * .25) * 1.6
  const warpedZ = z + Math.sin(x * .22 + z * .1) * 1.25
  for (const spine of spines) {
    let ridge = 0
    for (let i = 1; i < spine.length; i++) {
      const [ax, az, ay, aw] = spine[i - 1]!, [bx, bz, by, bw] = spine[i]!
      const dx = bx - ax, dz = bz - az
      const t = MathUtils.clamp(((warpedX - ax) * dx + (warpedZ - az) * dz) / (dx * dx + dz * dz), 0, 1)
      const dzFromSpine = warpedZ - az - t * dz
      const width = MathUtils.lerp(aw, bw, t) * (dzFromSpine < 0 ? .93 : 1.11)
      const distance = Math.hypot(warpedX - ax - t * dx, dzFromSpine)
      ridge = Math.max(ridge, MathUtils.lerp(ay, by, t) * section(distance / width))
    }
    if (ridge > high) { next = high; high = ridge }
    else next = Math.max(next, ridge)
  }
  const river = riverDistance(x, z)
  const edge = Math.min(x - minX, minX + cols * step - x, z - minZ, minZ + rows * step - z)
  const erosion = Math.sin(x * .62 + z * .23) * .55 + Math.cos(x * .31 - z * .57) * .42
  const mass = high + Math.min(1.1, next * .1) + erosion * MathUtils.smoothstep(high, .6, 8)
  const floor = MathUtils.lerp(buried, -.28, MathUtils.smoothstep(river, 7.8, 10.7))
  return floor + mass * MathUtils.smoothstep(river, 10, 15) * MathUtils.smoothstep(edge, 0, 7)
}

const heights = Float32Array.from({ length: stride * (rows + 1) }, (_, i) =>
  sculpt(minX + (i % stride) * step, minZ + Math.floor(i / stride) * step))

/** Sample the same triangle planes submitted to Rapier and the renderer. */
export function hillHeight(x: number, z: number) {
  const gx = (x - minX) / step, gz = (z - minZ) / step
  if (gx < 0 || gz < 0 || gx >= cols || gz >= rows) return 0
  const ix = Math.floor(gx), iz = Math.floor(gz), u = gx - ix, v = gz - iz
  const i = iz * stride + ix
  const a = heights[i]!, b = heights[i + 1]!, c = heights[i + stride]!, d = heights[i + stride + 1]!
  const y = u + v <= 1 ? a + u * (b - a) + v * (c - a) : d + (1 - u) * (c - d) + (1 - v) * (b - d)
  return Math.max(0, y)
}

export function createJindevGeometry() {
  const positions = Array.from(heights).flatMap((y, i) =>
    [minX + (i % stride) * step, y, minZ + Math.floor(i / stride) * step])
  const indices: number[] = []
  for (let z = 0; z < rows; z++) for (let x = 0; x < cols; x++) {
    const a = z * stride + x, b = a + 1, c = a + stride, d = c + 1
    indices.push(a, c, b, b, c, d)
  }
  // Seal the massif below the canal bed, including its lower boundary.
  const edge = [
    ...Array.from({ length: cols }, (_, x) => x),
    ...Array.from({ length: rows }, (_, z) => z * stride + cols),
    ...Array.from({ length: cols }, (_, x) => rows * stride + cols - x),
    ...Array.from({ length: rows }, (_, z) => (rows - z) * stride),
  ]
  const bottom = heights.length
  for (const i of edge) positions.push(positions[i * 3]!, buried - .5, positions[i * 3 + 2]!)
  const center = positions.length / 3
  positions.push(minX + cols * step / 2, buried - .5, minZ + rows * step / 2)
  edge.forEach((a, i) => {
    const j = (i + 1) % edge.length, b = edge[j]!
    indices.push(a, b, bottom + i, b, bottom + j, bottom + i, center, bottom + i, bottom + j)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
