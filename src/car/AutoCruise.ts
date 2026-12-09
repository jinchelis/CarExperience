import { MathUtils, Quaternion, Vector3 } from 'three'
import { buildCruiseRoutes, type CruisePath, type CruisePreference, type CruiseTurn } from '../world/CruiseRoutes.ts'
import type { RoadNetwork } from '../world/RoadNetwork.ts'
import type { WildlifeCrossings } from '../world/WildlifeCrossings.ts'
import type { CarState } from './CarState.ts'
import { CruiseObstacle, noseLength } from './CruiseObstacle.ts'
import type { VehiclePhysics } from './VehiclePhysics.ts'

export type CruiseMode = 'off' | 'on' | 'obstacle' | 'lost'
export type CruiseHint = '' | 'engine' | 'recover'
const maxAcquisitionError = 2.25
const obstacleDeceleration = 1.6
const scanInterval = .10
const clearance = noseLength + .95
const signalLeadSeconds = 2.2
const signalSettleDistance = 5

export class AutoCruise {
  mode: CruiseMode = 'off'
  hint: CruiseHint = ''
  targetSpeed = 0
  completedCircuits = 0
  yieldingToWildlife = false
  private paths?: CruisePath[][]
  private path?: CruisePath
  private circuit = 0
  preference: CruisePreference = 'scenic'
  private direction = 0
  private index = 0
  private offset = 0
  private revision = 0
  private nextScan = 0
  private clearTime = 0
  private unsupportedTime = 0
  private stalledTime = 0
  private obstacleDistance = Infinity
  private blockedHorizon = 0
  private effort = 0
  private activeTurn?: CruiseTurn
  private readonly position = new Vector3()
  private readonly forward = new Vector3()
  private readonly target = new Vector3()
  private readonly rotation = new Quaternion()
  private readonly obstacle: CruiseObstacle
  private readonly network: RoadNetwork
  private readonly physics: VehiclePhysics
  private readonly state: CarState
  private readonly crossings?: WildlifeCrossings

  constructor(network: RoadNetwork, physics: VehiclePhysics, state: CarState, crossings?: WildlifeCrossings) {
    this.network = network
    this.physics = physics
    this.state = state
    this.obstacle = new CruiseObstacle(physics)
    this.crossings = crossings
  }

  get circuitId() { return this.path?.id }
  get routeId() { return this.path?.points[this.index]?.route }

  get navigationPath() {
    return this.mode === 'on' || this.mode === 'obstacle' ? this.path : undefined
  }

  get nextManeuver() {
    const path = this.navigationPath
    if (!path) return
    const distance = path.points[this.index]!.distance + this.offset
    const turn = path.turns.find(item => item.end >= distance)
    if (turn) return { junction: turn.junction, side: turn.side, distance: Math.max(0, turn.start - distance) }
    const next = this.paths?.[this.direction]?.[this.nextCircuitIndex()]?.turns[0]
    if (next) return { junction: next.junction, side: next.side, distance: path.length - distance + next.start }
  }
  get pendingRoute() { return this.path && this.preference !== 'scenic' && this.preference !== this.path.id ? this.preference : undefined }

  toggle = () => {
    if (this.mode !== 'off') { this.stop(); return }
    if (!this.state.engineRunning) { this.hint = 'engine'; return }
    this.readPose()
    if (this.rotation.x ** 2 + this.rotation.z ** 2 > .09 || this.state.speed < -.2 ||
        this.state.speed > 7.3 || !this.supportedOnRoad()) {
      this.hint = 'recover'
      return
    }
    this.paths ??= buildCruiseRoutes(this.network)
    const road = this.network.nearest(this.position).route.id
    let best = Infinity
    for (const [direction, circuits] of this.paths.entries()) for (const [circuit, path] of circuits.entries()) {
      const points = path.points
      for (let i = 0; i < points.length; i++) {
        const a = points[i]!, b = points[(i + 1) % points.length]!
        if (a.route !== road) continue
        const dx = b.position.x - a.position.x, dz = b.position.z - a.position.z
        if ((this.forward.x * dx + this.forward.z * dz) / Math.hypot(dx, dz) < .84) continue
        const fraction = this.project(a.position, b.position)
        const error = this.target.distanceTo(this.position)
        // An explicit choice wins when its line is already within acquisition tolerance.
        // Otherwise acquire a compatible line and take the requested circuit at the seam.
        const score = error + (path.id === this.preference ? -maxAcquisitionError : circuit * .12)
        if (error > maxAcquisitionError || score >= best) continue
        best = score
        this.path = path
        this.index = i
        this.offset = fraction * a.position.distanceTo(b.position)
        this.circuit = circuit
        this.direction = direction
      }
    }
    if (!this.path) { this.hint = 'recover'; return }
    this.state.direction = 'FORWARD'
    this.revision = this.physics.poseRevision
    this.completedCircuits = 0
    this.clearTime = this.unsupportedTime = this.stalledTime = this.nextScan = this.effort = this.blockedHorizon = 0
    this.obstacleDistance = Infinity
    this.hint = ''
    this.mode = 'on'
    // A blocked start stays stationary and gives recovery guidance.
    this.scan(Math.max(0, this.state.speed), 0)
    if (this.mode === 'on' || this.yieldingToWildlife) return
    this.hint = 'recover'
  }

  stop = () => {
    if (this.mode !== 'off') this.commands(0, 0, 0)
    this.mode = 'off'
    this.hint = ''
    this.path = undefined
    this.activeTurn = undefined
    this.state.setCruiseIndicator()
    this.targetSpeed = 0
    this.yieldingToWildlife = false
  }

  update = (dt: number) => {
    if (this.mode !== 'off' && (!this.state.engineRunning || this.physics.poseRevision !== this.revision)) this.stop()
    this.crossings?.update(dt, this.physics, this.mode === 'on' || this.mode === 'obstacle',
      this.mode === 'obstacle' && this.yieldingToWildlife, clearance)
    if (this.mode === 'off') return
    if (this.mode === 'lost') { this.commands(0, .28, 0); return }
    const speed = Math.max(0, this.state.speed)
    this.readPose()
    const error = this.advance()
    let contacts = 0
    for (const wheel of this.physics.wheelState) contacts += Number(wheel.contact)
    this.unsupportedTime = contacts >= 3 ? 0 : this.unsupportedTime + dt
    this.stalledTime = this.mode === 'on' && speed < .23 ? this.stalledTime + dt : 0
    if (error > 3.2 || this.unsupportedTime > .55 || this.stalledTime > 5 || this.state.speed < -1) {
      this.mode = 'lost'
      this.hint = 'recover'
      this.targetSpeed = 0
      this.activeTurn = undefined
      this.state.setCruiseIndicator()
      this.yieldingToWildlife = false
      this.commands(0, .28, 0)
      return
    }

    this.nextScan -= dt
    if (this.nextScan <= 0) this.scan(speed, scanInterval)
    const { points, length } = this.path!
    const point = points[this.index]!
    const next = points[(this.index + 1) % points.length]!
    const distance = point.distance + this.offset
    const cruiseSpeed = MathUtils.lerp(point.speed, next.speed, this.offset / ((next.distance || length) - point.distance))
    // Reduce demand while the chassis is regaining its line or wheel support.
    const safeSpeed = contacts < 4 ? Math.min(cruiseSpeed, 3.5)
      : cruiseSpeed * MathUtils.lerp(1, .55, MathUtils.smoothstep(error, 1.15, 2.6))
    const paused = this.mode === 'obstacle'
    this.targetSpeed = paused ? 0 : safeSpeed
    this.updateIndicator(distance, speed)

    this.sampleAhead(2.3 + speed * .56, this.target)
    this.target.sub(this.position)
    const aim = Math.atan2(this.forward.z * this.target.x - this.forward.x * this.target.z,
      this.forward.x * this.target.x + this.forward.z * this.target.z)
    const angle = Math.atan2(2 * 2.81 * Math.sin(aim), Math.max(2.4, Math.hypot(this.target.x, this.target.z)))
    const steeringTarget = MathUtils.clamp(angle / (28 * Math.PI / 180) * (1 + speed / 12), -1, 1)
    const steering = this.state.steeringInput + MathUtils.clamp(steeringTarget - this.state.steeringInput, -4 * dt, 4 * dt)
    const remaining = Math.max(.3, this.obstacleDistance - clearance)
    const speedError = safeSpeed - speed
    // Feed forward the cruise throttle needed against drag, then correct speed
    // error. Leave room to coast before braking and damp the shared command.
    const feedForward = safeSpeed * .031 * MathUtils.smoothstep(speedError, -.23, 0)
    // Ease away from rest and hold back through turns until the car is established in its lane.
    const launchLimit = MathUtils.lerp(.21, .58, MathUtils.smoothstep(speed, .65, 3.6))
    const turning = this.activeTurn && distance >= this.activeTurn.start - 2
    const throttle = MathUtils.clamp(feedForward + speedError * .47, 0, turning ? Math.min(launchLimit, .33) : launchLimit)
    const brake = paused ? speed < .18 ? .16 : MathUtils.clamp(.025 + speed * speed / (2 * remaining) * .10, .045, .78)
      : MathUtils.clamp((-speedError - .27) * .22, 0, .42)
    const effort = paused || brake > 0 ? -brake : throttle
    if (paused) this.effort = Math.min(0, this.effort)
    this.effort = MathUtils.damp(this.effort, effort, paused ? 9 : 6, dt)
    this.commands(Math.max(0, this.effort), this.effort < -.008 ? -this.effort : 0, steering)
  }

  private updateIndicator(distance: number, speed: number) {
    const lead = MathUtils.clamp(speed * signalLeadSeconds, 8, 20)
    // Keep signaling through the connector and the first five meters of the
    // outgoing lane, including when stopped for an obstacle during the turn.
    if (this.activeTurn && distance > this.activeTurn.end + signalSettleDistance) this.activeTurn = undefined
    this.activeTurn ??= this.path!.turns.find(turn =>
      distance >= turn.start - lead && distance <= turn.end + signalSettleDistance)
    this.state.setCruiseIndicator(this.activeTurn?.side)
  }

  private readPose() {
    this.position.copy(this.physics.body.translation())
    this.rotation.copy(this.physics.body.rotation())
    this.forward.set(0, 0, 1).applyQuaternion(this.rotation)
  }

  private supportedOnRoad() {
    return this.physics.wheelState.every((wheel, index) => wheel.contact &&
      (this.physics.controller.wheelGroundObject(index)?.collisionGroups() ?? 0) >>> 16 === 1)
  }

  private project(a: Vector3, b: Vector3) {
    this.target.subVectors(b, a)
    const dx = this.position.x - a.x, dz = this.position.z - a.z
    const t = MathUtils.clamp((dx * this.target.x + dz * this.target.z) / (this.target.x ** 2 + this.target.z ** 2), 0, 1)
    this.target.multiplyScalar(t).add(a)
    return t
  }

  private advance(): number {
    const points = this.path!.points
    const count = points.length
    let best = Infinity, index = this.index, offset = this.offset
    for (let step = 0; step <= 9; step++) {
      const i = (this.index + step) % count, a = points[i]!, b = points[(i + 1) % count]!
      const fraction = this.project(a.position, b.position)
      const error = this.target.distanceToSquared(this.position)
      if (error < best) { best = error; index = i; offset = fraction * a.position.distanceTo(b.position) }
    }
    if (index < this.index) {
      this.completedCircuits++
      this.circuit = this.nextCircuitIndex()
      this.path = this.paths![this.direction]![this.circuit]!
      this.activeTurn = undefined
      // Reproject onto the next itinerary's first section at the shared seam.
      this.index = this.offset = 0
      return this.advance()
    }
    this.index = index
    this.offset = offset
    return Math.sqrt(best)
  }

  private nextCircuitIndex() {
    const circuits = this.paths![this.direction]!
    // The hillside is a dedicated scenic option. The classic rotation keeps its three routes.
    const preferred = circuits.findIndex(path => path.id === this.preference)
    const regularCircuits = circuits.filter(path => path.id !== 'hill-loop').length
    return preferred >= 0 ? preferred : (this.circuit + 1) % regularCircuits
  }

  private sampleAhead = (meters: number, target: Vector3) => {
    const { points, length } = this.path!
    let index = this.index
    const distance = (points[index]!.distance + this.offset + meters) % length
    if (distance < points[index]!.distance) index = 0
    for (;;) {
      const next = (index + 1) % points.length
      const a = points[index]!, b = points[next]!
      const end = b.distance || length
      if (distance <= end) { target.copy(a.position).lerp(b.position, (distance - a.distance) / (end - a.distance)); return }
      index = next
    }
  }

  private scan(speed: number, elapsed: number) {
    this.nextScan = scanInterval
    // Cover worst-case travel between scans and while the brake ramps in.
    const stopping = speed * speed / (2 * obstacleDeceleration) + speed * (scanInterval + .30) + clearance + 1.5
    const horizon = this.mode === 'obstacle' ? Math.max(stopping, this.blockedHorizon) + 1.3 : stopping
    const fixedHit = this.obstacle.distance(this.position, horizon, this.sampleAhead)
    const fixedDistance = fixedHit <= horizon ? fixedHit : Infinity
    const wildlifeDistance = this.crossings?.distance(this.position, Math.max(horizon, stopping + 4),
      stopping - 1.1, this.sampleAhead) ?? Infinity
    this.obstacleDistance = Math.min(fixedDistance, wildlifeDistance)
    if (Number.isFinite(this.obstacleDistance)) {
      this.yieldingToWildlife = Number.isFinite(wildlifeDistance) && wildlifeDistance <= fixedDistance
      this.blockedHorizon = Math.max(this.blockedHorizon, stopping)
      this.mode = 'obstacle'
      this.clearTime = 0
    } else if (this.mode === 'obstacle' && (this.clearTime += elapsed) >= .8) {
      this.mode = 'on'
      this.yieldingToWildlife = false
      this.hint = ''
      this.blockedHorizon = 0
    }
  }

  private commands(throttle: number, brake: number, steering: number) {
    this.state.brake = brake
    this.state.driveDemand = brake > .015 ? 0 : throttle
    this.state.steeringInput = steering
  }
}
