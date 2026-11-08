import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'

type RoofForm = 'gable' | 'hip' | 'shed'
const families = [
  { roof: 'hip', rise: 1.16, transverse: false, front: 'entry' },
  { roof: 'gable', rise: 1.6, transverse: true, front: 'window' },
  { roof: 'gable', rise: .91, transverse: false, front: 'veranda' },
  { roof: 'shed', rise: 1.32, transverse: false, front: 'garage' },
  { roof: 'hip', rise: 1.42, transverse: false, front: 'garage' },
] as const

export const residentialFamily = (index: number) => families[index % families.length]!

// Shared visual and collision dimensions for wings, piers and carport uprights.
export function residentialAdditions(index: number, width: number, depth: number) {
  const front = residentialFamily(index).front
  if (front === 'entry') return [
    { name: 'entry wing', x: -width * .365, z: depth / 2 + .29, y: 1.17, width: width * .20, depth: .64, height: 2.34 },
    { name: 'entry pier', x: -width * .065, z: depth / 2 + .29, y: 1.17, width: .22, depth: .64, height: 2.34 },
  ]
  if (front === 'garage') {
    const posts = [-.12, width / 2 + .12].map(x =>
      ({ name: 'carport post', x, z: depth / 2 + 2.16, y: 1.14, width: .11, depth: .11, height: 2.28 }))
    if ([3, 8, 13, 18, 23].includes(index)) posts.push({ name: 'service wing', x: width * .18,
      z: -depth / 2 - .66, y: 1.12, width: width * .45, depth: 1.42, height: 2.24 })
    return posts
  }
  return []
}

/** Three unit roofs with closed end walls and a single batch of ceramic seams per form. */
export function createResidentialRoofs() {
  return Object.fromEntries((['gable', 'hip', 'shed'] as const).map(form => [form, buildRoof(form)])) as
    Record<RoofForm, ReturnType<typeof buildRoof>>
}

function buildRoof(form: RoofForm) {
  const shell: number[] = [], trim: number[] = [], walls: number[] = []
  const hip = form === 'hip', shed = form === 'shed'
  const corner = (x: number, y: number, z: number) => new Vector3(x, y, z)
  const nw = corner(-.5, shed ? 1 : 0, -.5), ne = corner(.5, shed ? 1 : 0, -.5)
  const sw = corner(-.5, shed ? .16 : 0, .5), se = corner(.5, shed ? .16 : 0, .5)
  const ridgeW = corner(hip ? -.245 : -.5, 1, 0), ridgeE = corner(hip ? .245 : .5, 1, 0)

  const face = (target: number[], vertices: Vector3[], outward: Vector3) => {
    const a = vertices[0]!
    const normal = vertices[1]!.clone().sub(a).cross(vertices[2]!.clone().sub(a))
    const order = normal.dot(outward) >= 0 ? vertices : [...vertices].reverse()
    for (let i = 1; i < order.length - 1; i++) target.push(...order[0]!.toArray(), ...order[i]!.toArray(), ...order[i + 1]!.toArray())
  }
  const up = corner(0, 1, 0)
  const cover = (vertices: Vector3[]) => {
    face(shell, vertices, up)
    const lower = vertices.map(p => p.clone().add(corner(0, -.047, 0)))
    face(shell, lower, corner(0, -1, 0))
    vertices.forEach((a, i) => {
      const j = (i + 1) % vertices.length, b = vertices[j]!
      const center = a.clone().add(b).multiplyScalar(.5).setY(0)
      if (Math.abs(center.x) > .22 || Math.abs(center.z) > .2) face(shell, [a, b, lower[j]!, lower[i]!], center)
    })
  }
  const panel = (a: Vector3, b: Vector3, c: Vector3, d: Vector3) => {
    cover([a, b, c, d])
    const point = (u: number, v: number) => {
      const p = a.clone().lerp(b, u).lerp(d.clone().lerp(c, u), v)
      p.y += .017
      return p
    }
    for (let i = 1; i < 24; i++) {
      const u = i / 24
      face(trim, [point(u - .003, 0), point(u + .003, 0), point(u + .003, 1), point(u - .003, 1)], up)
    }
    for (let i = 1; i < 8; i++) {
      const v = i / 8
      face(trim, [point(0, v - .004), point(1, v - .004), point(1, v + .004), point(0, v + .004)], up)
    }
  }
  const sideWall = (a: Vector3, b: Vector3, normal: Vector3) => {
    const foot = (p: Vector3) => corner(p.x, 0, p.z)
    face(walls, [foot(a), foot(b), b, a].filter((p, i, all) =>
      all.findIndex(q => q.equals(p)) === i), normal)
  }

  if (shed) {
    panel(sw, se, ne, nw)
    sideWall(sw, nw, corner(-1, 0, 0)); sideWall(se, ne, corner(1, 0, 0))
    sideWall(sw, se, corner(0, 0, 1)); sideWall(nw, ne, corner(0, 0, -1))
  } else {
    panel(sw, se, ridgeE, ridgeW)
    panel(ne, nw, ridgeW, ridgeE)
    if (hip) {
      cover([sw, nw, ridgeW])
      cover([ne, se, ridgeE])
    } else {
      face(walls, [sw, nw, ridgeW], corner(-1, 0, 0))
      face(walls, [ne, se, ridgeE], corner(1, 0, 0))
    }
    face(trim, [ridgeW.clone().add(corner(0, .016, -.014)), ridgeE.clone().add(corner(0, .016, -.014)),
      ridgeE.clone().add(corner(0, .016, .014)), ridgeW.clone().add(corner(0, .016, .014))], up)
  }
  const geometry = (vertices: number[]) => {
    const result = new BufferGeometry()
    result.setAttribute('position', new Float32BufferAttribute(vertices, 3))
    result.computeVertexNormals()
    return result
  }
  return { shell: geometry(shell), trim: geometry(trim), walls: walls.length ? geometry(walls) : undefined }
}
