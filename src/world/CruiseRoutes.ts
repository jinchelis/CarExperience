import { CubicBezierCurve3, MathUtils, type Vector3 } from 'three'
import type { IndicatorSide } from '../car/CarState.ts'
import { rightLanePosition, type RoadRoute } from './RoadLoop.ts'
import type { RoadNetwork } from './RoadNetwork.ts'

// Itineraries refer to graph vertices and the roads connecting them.
// All circuits share the main-road seam, allowing a change of itinerary there.
const seam = 'main-seam'
export const cruiseItineraries = [
  { id: 'main-loop', stops: [seam, seam], roads: ['main'] },
  { id: 'east-loop', stops: [seam, 'canal-east', 'south-gate', seam], roads: ['main', 'east-bypass', 'main'] },
  { id: 'market-loop', stops: [seam, 'canal-east', 'market-north', 'market-south', 'south-gate', seam],
    roads: ['main', 'east-bypass', 'market-lane', 'east-bypass', 'main'] },
  { id: 'hill-loop', stops: [seam, 'canal-east', 'hill-west', 'hill-east', 'south-gate', seam],
    roads: ['main', 'east-bypass', 'hillside', 'east-bypass', 'main'] },
] as const
export type CruiseItinerary = typeof cruiseItineraries[number]['id']
export const cruiseItineraryNames: Record<CruiseItinerary, string> = {
  'main-loop': 'Main Loop', 'east-loop': 'East Bypass', 'market-loop': 'Market Lane', 'hill-loop': 'Canal Hillside',
}
export type CruisePreference = 'scenic' | CruiseItinerary
const trim = 9
const spacing = .55
const plannedDeceleration = .9
const turnThreshold = MathUtils.degToRad(24)
const apronLaneScale = .30

interface Leg { route: RoadRoute; from: number; to: number; direction: number }
interface Vertex { position: Vector3; route: string; speed: number; width: number; junction: boolean }
export interface CruisePoint extends Vertex { distance: number }
export interface CruiseTurn { junction: string; side: IndicatorSide; start: number; end: number }
export interface CruisePath { id: CruiseItinerary; direction: number; points: CruisePoint[]; length: number; turns: CruiseTurn[] }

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

  return [1, -1].map(direction => cruiseItineraries.map(({ id, roads, stops }) => {
    let legs = roads.map((road, i) => leg(road, stops[i]!, stops[i + 1]!))
    const travelStops = direction < 0 ? [...stops].reverse() : stops
    if (direction < 0) legs = legs.reverse().map(({ route, from, to, direction }) =>
      ({ route, from: to, to: from, direction: -direction }))
    const vertices: Vertex[] = []
    const turns: CruiseTurn[] = []
    const sample = (leg: Leg, distance: number) => leg.route.sample(distance / leg.route.length)
    // The inside return into Market Lane needs more turning room.
    const tightReturn = (junction: string) => direction < 0 && junction === 'market-south'
    const trimLeg = (leg: Leg, junction: string) =>
      Math.min(tightReturn(junction) ? 10 : trim, Math.abs(leg.to - leg.from) * .38)
    const entryScale = (junction: string) => tightReturn(junction) ? .12 : apronLaneScale
    for (const [i, current] of legs.entries()) {
      const next = legs[i + 1]
      const junctionId = travelStops[i + 1]!
      const start = current.from + (i ? trimLeg(current, travelStops[i]!) * current.direction : 0)
      const end = current.to - (next ? trimLeg(current, junctionId) * current.direction : 0)
      const steps = Math.ceil(Math.abs(end - start) / spacing)
      for (let j = 0; j <= steps; j++) {
        const distance = MathUtils.lerp(start, end, j / steps)
        const s = sample(current, distance)
        const bridgeApproach = current.route === network.main &&
          Math.abs(s.progress - network.main.bridgeProgress) * network.main.length < 26
        const junction = network.nearJunction(current.route, s.progress, 12)
        const limit = junction ? 4.2 : bridgeApproach ? 5.4 : s.zone === 'residential' ? 6.65 : 9
        const laneScale = Math.min(
          i ? MathUtils.lerp(entryScale(travelStops[i]!), 1, MathUtils.smoothstep(Math.abs(distance - start), 0, 7)) : 1,
          next ? MathUtils.lerp(entryScale(junctionId), 1, MathUtils.smoothstep(Math.abs(end - distance), 0, 7)) : 1)
        vertices.push({ position: rightLanePosition(s, current.direction, laneScale), route: current.route.id, width: s.width, junction,
          speed: Math.min(limit, s.recommendedSpeed) })
      }
      if (!next) continue
      const a = sample(current, end), b = sample(next, next.from + trimLeg(next, junctionId) * next.direction)
      // Travel tangents point along each leg, including reverse traversal.
      // With +Z forward, positive yaw points toward the car's left (+X).
      const incoming = a.tangent.clone().multiplyScalar(current.direction)
      const outgoing = b.tangent.clone().multiplyScalar(next.direction)
      const turnAngle = Math.atan2(incoming.z * outgoing.x - incoming.x * outgoing.z,
        incoming.x * outgoing.x + incoming.z * outgoing.z)
      const entry = vertices.at(-1)!.position
      const exit = rightLanePosition(b, next.direction, entryScale(junctionId))
      const handle = Math.min(5.5, entry.distanceTo(exit) * .47)
      const connector = new CubicBezierCurve3(entry,
        entry.clone().addScaledVector(incoming, handle),
        exit.clone().addScaledVector(outgoing, -handle), exit)
      const startIndex = vertices.length - 1
      const turn = connector.getSpacedPoints(Math.ceil(connector.getLength() / spacing))
      for (let j = 1; j < turn.length - 1; j++) vertices.push({
        position: turn[j]!, route: j < turn.length / 2 ? current.route.id : next.route.id,
        junction: true, speed: tightReturn(junctionId) ? 2.65 : 3.95, width: Math.min(a.width, b.width),
      })
      if (Math.abs(turnAngle) >= turnThreshold) turns.push({ junction: junctionId,
        side: turnAngle > 0 ? 'left' : 'right', start: startIndex, end: vertices.length })
    }
    vertices.pop() // Duplicate seam.
    const count = vertices.length
    const points: CruisePoint[] = vertices.map(vertex => ({ ...vertex, distance: 0 }))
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
