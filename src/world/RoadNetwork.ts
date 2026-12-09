import { CatmullRomCurve3, MathUtils, Quaternion, Vector3 } from 'three'
import { RoadLoop, rightLanePosition, roadRibbon, type RoadRoute, type RoadSample, type RoadZone } from './RoadLoop.ts'

class SideStreet implements RoadRoute {
  readonly id: string
  readonly width: number
  readonly length: number
  readonly closed = false
  private curve: CatmullRomCurve3
  private points: Vector3[]
  private zone: RoadZone

  constructor(id: string, zone: RoadZone, width: number, points: Vector3[]) {
    this.id = id
    this.zone = zone
    this.width = width
    this.curve = new CatmullRomCurve3(points)
    this.curve.arcLengthDivisions = 512
    this.length = this.curve.getLength()
    this.points = this.curve.getSpacedPoints(Math.ceil(this.length / .6))
  }

  sample(progress: number): RoadSample {
    const u = MathUtils.clamp(progress, 0, 1)
    const half = .5 / this.length
    const position = this.curve.getPointAt(u)
    const before = this.curve.getTangentAt(Math.max(0, u - half))
    const after = this.curve.getTangentAt(Math.min(1, u + half))
    const curvature = Math.atan2(before.z * after.x - before.x * after.z, before.dot(after)) /
      ((Math.min(1, u + half) - Math.max(0, u - half)) * this.length)
    return { progress: u, position, tangent: this.curve.getTangentAt(u), curvature, elevation: position.y,
      width: this.width, recommendedSpeed: Math.min(this.zone === 'hillside' ? 5.8 : this.id === 'market-lane' ? 6.65 : 9.3,
        Math.sqrt(2.1 / Math.max(.02, Math.abs(curvature)))),
      bridge: false, zone: this.zone }
  }

  nearest(position: Vector3) {
    let best = Infinity, progress = 0
    for (let i = 1; i < this.points.length; i++) {
      const a = this.points[i - 1]!, b = this.points[i]!
      const dx = b.x - a.x, dz = b.z - a.z, x = position.x - a.x, z = position.z - a.z
      const t = MathUtils.clamp((x * dx + z * dz) / (dx * dx + dz * dz), 0, 1)
      const distance = (x - t * dx) ** 2 + (z - t * dz) ** 2
      if (distance < best) { best = distance; progress = (i - 1 + t) / (this.points.length - 1) }
    }
    return this.sample(progress)
  }

  ribbon(width = this.width, offset = 0, lift = 0, steps = this.points.length - 1, start = 0, end = 1) {
    return roadRibbon(this, width, offset, lift, steps, start, end)
  }
}

const groundPoint = (x: number, z: number) => new Vector3(x, .12, z)
interface RoadLocation { route: RoadRoute; progress: number }
interface Junction { id: string; parent: RoadLocation; branch: RoadLocation }

/** Bidirectional roads with explicit connections, measured along each route's arc length. */
export class RoadNetwork {
  readonly main: RoadLoop
  readonly hillside: RoadRoute
  readonly hillsideLookout = { start: .37, end: .50, offset: 4.8, width: 3.2 }
  readonly routes: readonly RoadRoute[]
  readonly junctions: readonly Junction[]
  readonly turnout = { start: .17, end: .228, offset: 5.75, width: 4.4 }

  constructor(main = new RoadLoop()) {
    this.main = main
    const north = .435, south = .635
    const east = new SideStreet('east-bypass', 'east-residential', 7.2, [
      main.sample(north).position, groundPoint(100, 40), groundPoint(123, 42),
      groundPoint(143, 33), groundPoint(153, 14), groundPoint(151, -7), groundPoint(139, -23),
      groundPoint(118, -27), groundPoint(98, -17), groundPoint(85, -3), groundPoint(75, -8),
      groundPoint(65, -13), groundPoint(59, -12), main.sample(south).position,
    ])
    const marketNorth = east.nearest(groundPoint(111, 41))
    const marketSouth = east.nearest(groundPoint(111, -26))
    const market = new SideStreet('market-lane', 'market-lane', 6.8, [
      marketNorth.position, groundPoint(109, 26), groundPoint(111, 13),
      groundPoint(114, 0), groundPoint(113, -12), marketSouth.position,
    ])
    const hillWest = east.nearest(groundPoint(95, 40))
    const hillEast = east.nearest(groundPoint(150, 23))
    this.hillside = new SideStreet('hillside', 'hillside', 7.4, [
      hillWest.position, groundPoint(94, 49), new Vector3(90, .9, 63),
      new Vector3(93, 2.3, 77), new Vector3(110, 3.1, 88),
      new Vector3(133, 2.9, 85), new Vector3(149, 2.2, 75),
      new Vector3(157, 1.2, 60), new Vector3(157, .32, 43),
      groundPoint(160.8, 34), groundPoint(159.4, 27.6), hillEast.position,
    ])
    this.routes = [main, east, market, this.hillside]
    this.junctions = [
      { id: 'canal-east', parent: { route: main, progress: north }, branch: { route: east, progress: 0 } },
      { id: 'south-gate', parent: { route: main, progress: south }, branch: { route: east, progress: 1 } },
      { id: 'market-north', parent: { route: east, progress: marketNorth.progress }, branch: { route: market, progress: 0 } },
      { id: 'market-south', parent: { route: east, progress: marketSouth.progress }, branch: { route: market, progress: 1 } },
      { id: 'hill-west', parent: { route: east, progress: hillWest.progress }, branch: { route: this.hillside, progress: 0 } },
      { id: 'hill-east', parent: { route: east, progress: hillEast.progress }, branch: { route: this.hillside, progress: 1 } },
    ]
  }

  nearest(position: Vector3) {
    let closest = Infinity
    let result: RoadSample & { route: RoadRoute } | undefined
    for (const route of this.routes) {
      const sample = route.nearest(position)
      const distance = Math.hypot(position.x - sample.position.x, position.z - sample.position.z)
      if (distance < closest) { closest = distance; result = { ...sample, route } }
    }
    return result!
  }

  junctionAhead(sample: RoadSample & { route: RoadRoute }, heading: Vector3) {
    const { route, progress, tangent } = sample
    const alignment = heading.x * tangent.x + heading.z * tangent.z
    if (Math.abs(alignment) < .25) return
    const direction = Math.sign(alignment)
    let nearest: { junction: string; distance: number } | undefined
    for (const { id, parent, branch } of this.junctions) {
      const location = parent.route === route ? parent : branch.route === route ? branch : undefined
      if (!location) continue
      let distance = (location.progress - progress) * direction * route.length
      if (distance < -.65 && route.closed) distance += route.length
      if (distance < -.65 || (nearest && distance >= nearest.distance)) continue
      nearest = { junction: id, distance: Math.max(0, distance) }
    }
    return nearest
  }

  nearJunction(route: RoadRoute, progress: number, meters = 6) {
    return this.junctions.some(({ parent, branch }) => [parent, branch].some(location =>
      location.route === route && Math.abs(location.progress - progress) * route.length < meters))
  }

  /** Build only the stretches that do not put a curb or edge line across an entrance. */
  roadsideSections(route: RoadRoute, offset: number) {
    const count = Math.ceil(route.length / .35)
    const sections: [number, number][] = []
    let start: number | undefined
    const relevant = this.junctions.flatMap(({ parent, branch }) => route === parent.route ?
      [{ here: parent.progress, other: branch.route }] : route === branch.route ?
      [{ here: branch.progress, other: parent.route }] : [])
    for (let i = 0; i <= count; i++) {
      const u = i / count
      const close = relevant.filter(j => Math.abs(j.here - u) * route.length < 18)
      const s = close.length ? route.sample(u) : undefined
      const atLookout = route === this.hillside && offset > 0 && u > this.hillsideLookout.start && u < this.hillsideLookout.end
      const open = !atLookout && (!s || close.every(({ other }) => {
        const edge = s.position.clone().addScaledVector(new Vector3(s.tangent.z, 0, -s.tangent.x).normalize(), offset)
        const near = other.nearest(edge).position
        return Math.hypot(near.x - edge.x, near.z - edge.z) > other.width / 2 + 1.15
      }))
      if (open) start ??= u
      if ((!open || i === count) && start !== undefined) {
        const end = open ? u : (i - 1) / count
        if (end > start) sections.push([start, end])
        start = undefined
      }
    }
    return sections
  }

  spawn(route: RoadRoute, progress: number) {
    if (route === this.main) return this.main.spawn(progress)
    const s = route.sample(progress)
    return { position: rightLanePosition(s).add(new Vector3(0, .08, 0)),
      rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(s.tangent.x, s.tangent.z)) }
  }
}
