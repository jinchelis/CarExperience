import RAPIER from '@dimforge/rapier3d-compat'
import { Group, MathUtils, Quaternion, Vector3 } from 'three'
import type { VehiclePhysics } from '../car/VehiclePhysics.ts'
import { canalLevel } from './CanalWater.ts'
import type { RoadNetwork } from './RoadNetwork.ts'
import type { RoadSample } from './RoadLoop.ts'
import { createFlock, type BirdKind } from './Waterfowl.ts'

type Bird = ReturnType<ReturnType<typeof createFlock>['create']>
export type CrossingPhase = 'idle' | 'walking' | 'waiting' | 'reserved' | 'crossing' | 'returning'
type XYZ = { x: number; y: number; z: number }
type PathSample = (meters: number, target: Vector3) => void
const walkSpeed = .93
const followerDelay = .75
const waitOffset = 1.1
const restOffset = 2.1
const groundStep = .25
const reservationTimeout = 20

class CrossingZone {
  readonly id: string
  readonly birds: Bird[]
  readonly center: Vector3
  readonly tangent: Vector3
  readonly side: Vector3
  readonly halfWidth: number
  readonly halfLength = .95
  phase: CrossingPhase = 'idle'
  private elapsed = 0
  private sideOfRoad = -1
  private entrySide = 0
  private cooldown: number
  private ground: number[][] = []
  private readonly probe = new Vector3()
  private readonly footprintRotation = new Quaternion()
  private readonly wait: number
  private readonly rest: number
  private readonly yaw: number
  private readonly duration: number

  constructor(id: string, sample: RoadSample, birds: Bird[], initialDelay: number) {
    this.id = id
    this.birds = birds
    this.center = sample.position
    this.tangent = sample.tangent.clone().setY(0).normalize()
    this.side = new Vector3(-this.tangent.z, 0, this.tangent.x)
    this.halfWidth = sample.width / 2
    this.footprintRotation.setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(this.tangent.x, this.tangent.z))
    this.wait = this.halfWidth + waitOffset
    this.rest = this.halfWidth + restOffset
    this.cooldown = initialDelay
    this.yaw = Math.atan2(this.side.x, this.side.z)
    this.duration = this.wait * 2 / walkSpeed + (birds.length - 1) * followerDelay + .25
    for (const [i, bird] of birds.entries()) {
      this.place(i, -this.rest)
      bird.root.rotation.y = this.yaw
    }
  }

  private shift(i: number) { return (i - (this.birds.length - 1) / 2) * .72 }

  private place(i: number, across: number) {
    const bird = this.birds[i]!
    bird.root.position.copy(this.center).addScaledVector(this.side, across).addScaledVector(this.tangent, this.shift(i))
    const elevations = this.ground[i]
    if (elevations) {
      const index = (across + this.rest) / (2 * this.rest) * (elevations.length - 1)
      const start = Math.min(elevations.length - 2, Math.max(0, Math.floor(index)))
      bird.root.position.y = MathUtils.lerp(elevations[start]!, elevations[start + 1]!, index - start)
    }
  }

  prepareGround(physics: VehiclePhysics) {
    const ray = new RAPIER.Ray(new Vector3(), new Vector3(0, -1, 0))
    const count = Math.ceil(2 * this.rest / groundStep)
    this.ground = this.birds.map((_, i) => Array.from({ length: count + 1 }, (_, j) => {
      this.probe.copy(this.center).addScaledVector(this.side, MathUtils.lerp(-this.rest, this.rest, j / count))
        .addScaledVector(this.tangent, this.shift(i)).y += 1.5
      ray.origin = this.probe
      const hit = physics.world.castRay(ray, 4, true, RAPIER.QueryFilterFlags.ONLY_FIXED, 0xffff000d)
      return hit ? this.probe.y - hit.timeOfImpact : this.center.y
    }))
  }

  request() {
    if (this.phase !== 'idle') return false
    this.setPhase('walking')
    return true
  }

  reserve(position: XYZ) {
    this.entrySide = Math.sign(this.longitudinal(position))
    this.setPhase('reserved')
  }

  private setPhase(phase: CrossingPhase) {
    this.phase = phase
    this.elapsed = 0
  }

  private longitudinal(position: XYZ) {
    return (position.x - this.center.x) * this.tangent.x + (position.z - this.center.z) * this.tangent.z
  }

  get occupying() {
    return this.birds.filter(({ root }) =>
      Math.abs((root.position.x - this.center.x) * this.side.x + (root.position.z - this.center.z) * this.side.z) <
        this.halfWidth + .36).length
  }

  tick(dt: number, time: number, position: XYZ, velocity: XYZ, cruiseActive: boolean, stoppedForCrossing: boolean,
    stopClearance: number, automatic: boolean) {
    const dx = position.x - this.center.x, dz = position.z - this.center.z
    const range = Math.hypot(dx, dz)
    const closing = -(dx * velocity.x + dz * velocity.z) / Math.max(1, range)
    const arrival = (range - 8) /
      Math.max(cruiseActive ? 9.3 : 12, closing + 2.5, Math.hypot(velocity.x, velocity.z) + 1.5)
    const gap = this.longitudinal(position)
    if (this.phase === 'idle' && automatic && this.elapsed >= this.cooldown) this.request()
    if (this.phase === 'reserved') {
      if (!cruiseActive || this.elapsed >= reservationTimeout || gap * this.entrySide < 0) this.setPhase('waiting')
      else if (stoppedForCrossing && Math.hypot(velocity.x, velocity.z) < .1 &&
          gap * this.entrySide >= this.halfLength + stopClearance - .25 && range < 42)
        this.setPhase('crossing')
    } else if (this.phase === 'waiting' && range > 55 && arrival > this.duration + 3) {
      this.setPhase('crossing')
    }

    const scurry = this.phase === 'crossing' && !cruiseActive && range < 17 && closing > 1
    this.elapsed += dt * (scurry ? 1.55 : 1)
    let done = true
    for (const [i, bird] of this.birds.entries()) {
      const delay = i * followerDelay
      const travel = Math.max(0, this.elapsed - delay)
      // Ease the start of the footfall cycle, then use a constant ground speed.
      const stride = walkSpeed * (travel - .2 * (1 - Math.exp(-travel / .2)))
      let across = this.sideOfRoad * this.rest, speed = 0
      if (this.phase === 'walking') {
        across = this.sideOfRoad * Math.max(this.wait, this.rest - stride)
        speed = travel > 0 && stride < this.rest - this.wait ? walkSpeed : 0
        done &&= stride >= this.rest - this.wait
      } else if (this.phase === 'waiting' || this.phase === 'reserved') {
        across = this.sideOfRoad * this.wait
      } else if (this.phase === 'crossing') {
        // The leading animal can leave the pavement while the follower is
        // still committed. Keep both moving to their shelter until the handoff.
        across = this.sideOfRoad * Math.max(-this.rest, this.wait - stride)
        speed = travel > 0 && stride < this.wait + this.rest ? walkSpeed * (scurry ? 1.55 : 1) : 0
        done &&= stride >= this.wait * 2
      } else if (this.phase === 'returning') {
        const crossed = Math.max(0, this.elapsed + (this.birds.length - 1 - i) * followerDelay)
        across = this.sideOfRoad * -Math.min(this.rest, this.wait + crossed * walkSpeed)
        speed = Math.abs(across) < this.rest ? walkSpeed : 0
        done &&= Math.abs(across) >= this.rest
      }
      this.place(i, across)
      bird.pose(dt, time + i * .43, speed, this.yaw + (this.sideOfRoad > 0 ? Math.PI : 0))
    }
    if (done && this.phase === 'walking') this.setPhase('waiting')
    else if (done && this.phase === 'crossing') this.setPhase('returning')
    else if (done && this.phase === 'returning') {
      this.sideOfRoad *= -1
      this.cooldown = this.birds.length === 1 ? 53 : 41
      this.setPhase('idle')
    }
  }

  overlapsFootprint(position: Vector3, rotation: Quaternion, shape: RAPIER.Cuboid) {
    if (this.phase !== 'crossing' || this.occupying === 0) return false
    // Extend the crossing through the whole chassis height to test its ground projection,
    // including candidates whose landing rotation is pitched.
    const { x, y, z } = shape.halfExtents
    const footprint = new RAPIER.Cuboid(this.halfWidth, Math.hypot(x, y, z), this.halfLength)
    const center = { x: this.center.x, y: position.y, z: this.center.z }
    return footprint.intersectsShape(center, this.footprintRotation, shape, position, rotation)
  }

  pathDistance(horizon: number, sample: PathSample) {
    let previous = 0, previousAlong = 0
    for (let distance = 0; ; distance = Math.min(horizon, distance + 1.8)) {
      sample(distance, this.probe)
      const along = this.longitudinal(this.probe)
      const enters = Math.abs(along) <= this.halfLength || distance > 0 && along * previousAlong < 0
      if (enters && Math.abs(this.probe.y - this.center.y) < .6 &&
          Math.abs((this.probe.x - this.center.x) * this.side.x + (this.probe.z - this.center.z) * this.side.z) <= this.halfWidth + .4) {
        const fraction = distance && Math.abs(previousAlong) > this.halfLength
          ? MathUtils.clamp((Math.abs(previousAlong) - this.halfLength) / Math.abs(previousAlong - along), 0, 1)
          : 0
        return MathUtils.lerp(previous, distance, fraction)
      }
      if (distance >= horizon) return Infinity
      previous = distance
      previousAlong = along
    }
  }
}

export class WildlifeCrossings {
  readonly root = new Group()
  readonly zones: readonly CrossingZone[]
  private readonly swimmers: Bird[]
  private elapsed = 0
  private grounded = false
  private automatic: boolean

  constructor(network: RoadNetwork, automatic = true) {
    this.automatic = automatic
    this.root.name = 'Sakura waterfowl'
    const flock = createFlock()
    const birds = (...kinds: BirdKind[]) => kinds.map(kind => flock.create(kind))
    this.zones = [
      new CrossingZone('sakura-canal', network.main.sample(.515), birds('mallard', 'goose'), 17),
      new CrossingZone('east-garden', network.routes[1]!.sample(.565), birds('hen'), 34),
    ]
    this.swimmers = [flock.create('mallard', true), flock.create('goose', true)]
    for (const zone of this.zones) for (const bird of zone.birds) this.root.add(bird.root)
    for (const bird of this.swimmers) this.root.add(bird.root)
    this.swim(0)
  }

  request(id: string) { return this.zones.find(zone => zone.id === id)?.request() ?? false }

  update(dt: number, physics: VehiclePhysics, cruiseActive: boolean, stoppedForCrossing: boolean, stopClearance: number) {
    if (!this.grounded && physics.wheelState.some(wheel => wheel.contact)) {
      for (const zone of this.zones) zone.prepareGround(physics)
      this.grounded = true
    }
    this.elapsed += dt
    const position = physics.body.translation(), velocity = physics.body.linvel()
    for (const zone of this.zones) zone.tick(dt, this.elapsed, position, velocity, cruiseActive, stoppedForCrossing, stopClearance, this.automatic)
    this.swim(dt)
  }

  private swim(dt: number) {
    for (const [i, bird] of this.swimmers.entries()) {
      const phase = this.elapsed * (.092 + i * .006) + i * 1.8
      bird.root.position.set(56 + i * .7 + Math.sin(phase) * 1.18, canalLevel, 70 + i * 4.1 + Math.cos(phase) * 3.75)
      const yaw = Math.atan2(1.18 * Math.cos(phase), -3.75 * Math.sin(phase))
      bird.pose(dt, this.elapsed + i, 0, yaw, true)
    }
  }

  overlapsOccupiedCrossing(position: Vector3, rotation: Quaternion, shape: RAPIER.Cuboid) {
    return this.zones.some(zone => zone.overlapsFootprint(position, rotation, shape))
  }

  distance(position: XYZ, horizon: number, minimumSafe: number, sample: PathSample) {
    let hit: CrossingZone | undefined, nearest = Infinity
    for (const zone of this.zones) {
      if (zone.phase !== 'waiting' && zone.phase !== 'reserved' && zone.phase !== 'crossing') continue
      if (Math.hypot(position.x - zone.center.x, position.z - zone.center.z) > horizon + 8) continue
      const distance = zone.pathDistance(horizon, sample)
      if (distance < nearest && (zone.phase !== 'waiting' || distance >= minimumSafe)) {
        hit = zone
        nearest = distance
      }
    }
    if (hit?.phase === 'waiting') hit.reserve(position)
    return nearest
  }
}
