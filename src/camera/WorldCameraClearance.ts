import RAPIER from '@dimforge/rapier3d-compat'
import { MathUtils, Quaternion, Vector3 } from 'three'
import type { VehiclePhysics } from '../car/VehiclePhysics.ts'

export class WorldCameraClearance {
  private sphere = new RAPIER.Ball(.45)
  private rotation = new Quaternion()
  private direction = new Vector3()
  private overhead = new Vector3()
  private clearance = Infinity
  private physics: VehiclePhysics
  private carRadius: number

  constructor(physics: VehiclePhysics, carRadius: number) {
    this.physics = physics
    this.carRadius = carRadius
  }

  resolve = (anchor: Vector3, desired: Vector3, delta: number) => {
    const direction = this.direction.subVectors(desired, anchor)
    const distance = direction.length()
    direction.divideScalar(distance)
    let clear = this.cast(anchor, direction, distance)
    const comfort = this.carRadius + .7
    if (clear < comfort + 2) {
      // A close wall or railing can cut off the view at the requested elevation.
      const lift = 1 - MathUtils.smoothstep(clear, comfort - .8, comfort + 2)
      const overhead = this.overhead.set(direction.x * .15, 1, direction.z * .15)
        .lerp(direction, 1 - lift).normalize()
      const above = this.cast(anchor, overhead, distance)
      if (above > clear) { direction.copy(overhead); clear = above }
    }
    // Retract before clipping, then ease back out once the obstruction clears.
    if (delta === 0) this.clearance = Infinity
    const available = Math.min(distance, this.clearance)
    const resolved = clear <= available ? clear : MathUtils.damp(available, clear, 8, delta)
    this.clearance = distance - resolved < .02 ? Infinity : resolved
    desired.copy(anchor).addScaledVector(direction, resolved)
  }

  private cast(origin: Vector3, direction: Vector3, distance: number) {
    const hit = this.physics.world.castShape(origin, this.rotation, direction, this.sphere, .04, distance,
      false, RAPIER.QueryFilterFlags.ONLY_FIXED)
    return hit ? Math.max(0, hit.time_of_impact - .03) : distance
  }
}
