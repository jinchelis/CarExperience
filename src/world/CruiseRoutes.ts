import { CubicBezierCurve3, MathUtils, type Vector3 } from 'three'
import type { IndicatorSide } from '../car/CarState.ts'
import type { RoadRoute } from './RoadLoop.ts'
import type { RoadNetwork } from './RoadNetwork.ts'

// Itineraries refer to graph vertices and the roads connecting them.
// All circuits share the main-road seam, allowing a change of itinerary there.
const seam = 'main-seam'
const circuits = [
  { id: 'main-loop', stops: [seam, seam], roads: ['main'] },
  { id: 'east-loop', stops: [seam, 'canal-east', 'south-gate', seam], roads: ['main', 'east-bypass', 'main'] },
  { id: 'market-loop', stops: [seam, 'canal-east', 'market-north', 'market-south', 'south-gate', seam],
    roads: ['main', 'east-bypass', 'market-lane', 'east-bypass', 'main'] },
]
const trim = 8
const spacing = .55
const plannedDeceleration = .9
const turnThreshold = MathUtils.degToRad(24)

interface Leg { route: RoadRoute; from: number; to: number; direction: number }
interface Vertex { position: Vector3; route: string; speed: number; width: number; junction: boolean }
export interface CruisePoint extends Vertex { distance: number }
export interface CruiseTurn { junction: string; side: IndicatorSide; start: number; end: number }
export interface CruisePath { id: string; direction: number; points: CruisePoint[]; length: number; turns: CruiseTurn[] }

export function buildCruiseRoutes(network: RoadNetwork) {
  const locations = new Map(network.junctions.map(junction => [junction.id, [junction.parent, junction.branch]]))
  locations.set(seam, [{ route: network.main, progress: 0 }])

  function leg(id: string, start: string, end: string): Leg {
    const a = locations.get(start)?.find(point => point.route.id === id)
    const b = locations.get(end)?.find(point => point.route.id === id)
    if (!a || !b) throw new Error(`Invalid cruise connection ${start} → ${end} on ${id}`)
    const to = a.route.closed && b.progress <= a.progress ? b.progress + 1 : b.progress
    return { route: a.route, from: a.progress * a.route.length, to: to * a.route.length,
      direction: Math.sign(to - a.progress) }
  }

  return [1, -1].map(direction => circuits.map(({ id, roads, stops }) => {
    let legs = roads.map((road, i) => leg(road, stops[i]!, stops[i + 1]!))
    const travelStops = direction < 0 ? [...stops].reverse() : stops
    if (direction < 0) legs = legs.reverse().map(({ route, from, to, direction }) =>
      ({ route, from: to, to: from, direction: -direction }))
    const vertices: Vertex[] = []
    const turns: CruiseTurn[] = []
    const sample = (leg: Leg, distance: number) => leg.route.sample(distance / leg.route.length)
    const trimLeg = (leg: Leg) => Math.min(trim, Math.abs(leg.to - leg.from) * .38)
    for (const [i, current] of legs.entries()) {
      const next = legs[i + 1]
      const inset = trimLeg(current) * current.direction
      const start = current.from + (i ? inset : 0)
      const end = current.to - (next ? inset : 0)
      const steps = Math.ceil(Math.abs(end - start) / spacing)
      for (let j = 0; j <= steps; j++) {
        const s = sample(current, MathUtils.lerp(start, end, j / steps))
        const bridgeApproach = current.route === network.main &&
          Math.abs(s.progress - network.main.bridgeProgress) * network.main.length < 26
        const junction = network.nearJunction(current.route, s.progress, 12)
        const limit = junction ? 4.2 : bridgeApproach ? 5.4 : s.zone === 'residential' ? 6.65 : 9
        vertices.push({ position: s.position, route: current.route.id, width: s.width, junction,
          speed: Math.min(limit, s.recommendedSpeed) })
      }
      if (!next) continue
      const a = sample(current, end), b = sample(next, next.from + trimLeg(next) * next.direction)
      // Travel tangents point along each leg, including reverse traversal.
      // With +Z forward, positive yaw points toward the car's left (+X).
      const incoming = a.tangent.clone().multiplyScalar(current.direction)
      const outgoing = b.tangent.clone().multiplyScalar(next.direction)
      const turnAngle = Math.atan2(incoming.z * outgoing.x - incoming.x * outgoing.z,
        incoming.x * outgoing.x + incoming.z * outgoing.z)
      const handle = Math.min(5.5, a.position.distanceTo(b.position) * .47)
      const connector = new CubicBezierCurve3(a.position,
        a.position.clone().addScaledVector(incoming, handle),
        b.position.clone().addScaledVector(outgoing, -handle), b.position)
      const startIndex = vertices.length - 1
      const turn = connector.getSpacedPoints(Math.ceil(connector.getLength() / spacing))
      for (let j = 1; j < turn.length - 1; j++) vertices.push({
        position: turn[j]!, route: j < turn.length / 2 ? current.route.id : next.route.id,
        junction: true, speed: 3.95, width: Math.min(a.width, b.width),
      })
      if (Math.abs(turnAngle) >= turnThreshold) turns.push({ junction: travelStops[i + 1]!,
        side: turnAngle > 0 ? 'left' : 'right', start: startIndex, end: vertices.length })
    }
    // Offset from the directed centerline toward the left lane. Junctions use
    // a smaller offset to keep the complete swept chassis on the shared apron.
    vertices.pop() // Duplicate seam.
    const count = vertices.length
    const points: CruisePoint[] = vertices.map((vertex, i) => {
      const before = vertices[(i + count - 1) % count]!, after = vertices[(i + 1) % count]!
      const dx = after.position.x - before.position.x, dz = after.position.z - before.position.z
      let nearTurn = 0
      while (nearTurn < 11 && !vertices[(i - nearTurn + count) % count]!.junction &&
        !vertices[(i + nearTurn) % count]!.junction) nearTurn++
      const offset = MathUtils.lerp(.40, 1.15, MathUtils.smoothstep(nearTurn, 0, 11)) / Math.hypot(dx, dz)
      const position = vertex.position.clone()
      position.x += dz * offset
      position.z -= dx * offset
      return { ...vertex, position, distance: 0 }
    })
    for (let i = 0; i < count; i++) {
      const point = points[i]!, before = points[(i + count - 1) % count]!, after = points[(i + 1) % count]!
      const dx = point.position.x - before.position.x, dz = point.position.z - before.position.z
      const ex = after.position.x - point.position.x, ez = after.position.z - point.position.z
      const step = point.position.distanceTo(before.position)
      if (i) point.distance = before.distance + step
      const curvature = Math.abs(Math.atan2(dz * ex - dx * ez, dx * ex + dz * ez)) /
        Math.max(.1, (step + after.position.distanceTo(point.position)) / 2)
      const lateralAcceleration = 2 * Math.min(1, point.width / 8)
      point.speed = Math.min(point.speed, Math.max(2.15, Math.sqrt(lateralAcceleration / Math.max(.02, curvature))))
    }
    // Backward braking envelope, wrapping once to carry limits across the seam.
    for (let i = count * 2 - 1; i >= 0; i--) {
      const a = points[i % count]!, b = points[(i + 1) % count]!
      a.speed = Math.min(a.speed, Math.sqrt(b.speed ** 2 + 2 * plannedDeceleration * a.position.distanceTo(b.position)))
    }
    const last = points[count - 1]!
    return { id, direction, points, length: last.distance + last.position.distanceTo(points[0]!.position),
      turns: turns.map(turn => ({ ...turn, start: points[turn.start]!.distance, end: points[turn.end]!.distance })) }
  }))
}
