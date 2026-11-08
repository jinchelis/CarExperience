import RAPIER from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'
import { chassisBoxes } from './DrivingConfig.ts'
import type { VehiclePhysics } from './VehiclePhysics.ts'

// Membership 2 is the existing solid-obstacle group. Future moving objects
// can opt in through that group. Road, terrain, secondary props and sensors do not.
export const cruiseObstacleGroups = 0xffff0002
export const noseLength = Math.max(...chassisBoxes.map(box => box.center[2]! + box.half[2]!))

export class CruiseObstacle {
  private readonly shape = new RAPIER.Cuboid(.99, .36, .24)
  private readonly rotation = new Quaternion()
  private readonly axis = new Vector3(0, 1, 0)
  private readonly from = new Vector3()
  private readonly to = new Vector3()
  private readonly direction = new Vector3()
  private readonly physics: VehiclePhysics

  constructor(physics: VehiclePhysics) { this.physics = physics }

  distance(position: Vector3, horizon: number, sample: (distance: number, point: Vector3) => void) {
    this.from.copy(position)
    for (let traveled = 0; traveled < horizon;) {
      const next = Math.min(traveled + 1.8, horizon)
      sample(next, this.to)
      this.direction.subVectors(this.to, this.from)
      const length = this.direction.length()
      if (length > .01) {
        this.direction.multiplyScalar(1 / length)
        this.rotation.setFromAxisAngle(this.axis, Math.atan2(this.direction.x, this.direction.z))
        this.from.y += .54
        const hit = this.physics.world.castShape(this.from, this.rotation, this.direction, this.shape,
          0, length, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, cruiseObstacleGroups, undefined, this.physics.body)
        if (hit) return traveled + hit.time_of_impact
      }
      this.from.copy(this.to)
      traveled = next
    }
    return Infinity
  }
}
