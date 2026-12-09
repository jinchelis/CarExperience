import RAPIER from '@dimforge/rapier3d-compat'
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import { rightLanePosition, type RoadRoute } from '../world/RoadLoop.ts'
import type { RoadNetwork } from '../world/RoadNetwork.ts'
import type { WildlifeCrossings } from '../world/WildlifeCrossings.ts'
import { chassisBoxes, drivingConfig, roadWheels } from './DrivingConfig.ts'
import type { VehiclePhysics } from './VehiclePhysics.ts'

const recoveryRange = 65
const roadGroup = 0x0001
const supportGroups = 0xffff000d // Same surfaces as the driving suspension.
const obstacleGroup = 0xffff0002
const wheelMargin = .04
const clearance = .025
const chassis = chassisBoxes.map(({ center, half }) => ({
  center: new Vector3(...center),
  shape: new RAPIER.Cuboid(half[0]! + .12, half[1]!, half[2]! + .12),
}))
const lateralRoom = Math.max(...chassis.map(box => box.shape.halfExtents.x)) + .5

export function findRecoveryPose(road: RoadRoute | RoadNetwork, physics: VehiclePhysics, wildlife?: WildlifeCrossings) {
  const origin = new Vector3().copy(physics.body.translation())
  if (!origin.toArray().every(Number.isFinite) || origin.y < -8) return
  const previous = new Quaternion().copy(physics.body.rotation())
  const heading = new Vector3(0, 0, 1).applyQuaternion(previous).setY(0)
  if (heading.lengthSq() < .01) heading.set(1, 0, 0).applyQuaternion(previous).cross(new Vector3(0, 1, 0))

  // Cover connected routes so a blocked bend can fall through to a nearby parallel section.
  // Project onto each cross-section, then also try lanes and center when that spot is blocked.
  const candidates = []
  const network = 'routes' in road
  for (const route of network ? road.routes : [road]) {
    const count = Math.ceil(route.length / .75)
    for (let i = 0; i < count + Number(!route.closed); i++) {
      const sample = route.sample(i / count)
      const side = new Vector3(sample.tangent.z, 0, -sample.tangent.x).normalize()
      const limit = sample.width / 2 - lateralRoom
      const offset = origin.clone().sub(sample.position).dot(side)
      if (network) {
        const sign = heading.dot(sample.tangent) >= 0 ? 1 : -1
        const position = rightLanePosition(sample, sign)
        const score = position.distanceTo(origin)
        if (score <= recoveryRange) candidates.push({ position, score, side, tangent: sample.tangent, sign })
      }
      for (const lane of new Set([MathUtils.clamp(offset, -limit, limit), -limit * .65, 0, limit * .65])) {
        const position = sample.position.clone().addScaledVector(side, lane)
        const distance = position.distanceTo(origin)
        if (distance <= recoveryRange) candidates.push({ position, score: distance + (network ? 3.5 : 0),
          side, tangent: sample.tangent, sign: undefined })
      }
    }
  }
  candidates.sort((a, b) => a.score - b.score)

  const matrix = new Matrix4(), up = new Vector3(), forward = new Vector3(), point = new Vector3()
  const ray = new RAPIER.Ray(new Vector3(), new Vector3())
  const fixed = RAPIER.QueryFilterFlags.ONLY_FIXED
  for (const { position, side, tangent, sign } of candidates) {
    const preferred = heading.dot(tangent) >= 0 ? 1 : -1
    up.crossVectors(tangent, side).normalize()
    for (const direction of sign === undefined ? [preferred, -preferred] : [sign]) {
      forward.copy(tangent).multiplyScalar(direction)
      const rotation = new Quaternion().setFromRotationMatrix(matrix.makeBasis(point.copy(side).multiplyScalar(direction), up, forward))
      const wheelHeights: number[] = []
      ray.dir = point.copy(up).negate()
      for (const wheel of roadWheels) {
        ray.origin = new Vector3(wheel.x, wheel.y + drivingConfig.rest, wheel.z)
          .applyQuaternion(rotation).add(position).addScaledVector(up, .75)
        const hit = physics.world.castRay(ray, 1.65, true, fixed, supportGroups)
        if (!hit || hit.collider.collisionGroups() >>> 16 !== roadGroup) break
        // Required displacement along the suspension axis to sit at unloaded wheel height.
        wheelHeights.push(.75 + wheel.radius + drivingConfig.rest - hit.timeOfImpact)
      }
      if (wheelHeights.length !== roadWheels.length) continue
      const height = Math.max(...wheelHeights) + clearance
      if (height - Math.min(...wheelHeights) > drivingConfig.travel - wheelMargin) continue
      const landing = position.clone().addScaledVector(up, height)
      const fits = chassis.every(({ center, shape }) => {
        point.copy(center).applyQuaternion(rotation).add(landing)
        return !wildlife?.overlapsOccupiedCrossing(point, rotation, shape) &&
          !physics.world.intersectionWithShape(point, rotation, shape, fixed) &&
          !physics.world.castShape(point, rotation, forward, shape, .03, 1.2, true, fixed, obstacleGroup)
      })
      if (fits) return { position: landing, rotation }
    }
  }
}
