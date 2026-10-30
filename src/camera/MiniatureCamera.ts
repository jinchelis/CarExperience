import { MathUtils, Object3D, OrthographicCamera, PerspectiveCamera, Quaternion, Vector3 } from 'three'

export type HeadingStrategy = 'fixed' | 'slow' | 'direct'
export class MiniatureCamera {
  readonly perspective = new PerspectiveCamera(36, 1, .1, 1500)
  readonly orthographic = new OrthographicCamera(-15, 15, 15, -15, .1, 1500)
  private axes = ['x', 'y', 'z'] as const
  private cameras = [this.perspective, this.orthographic]
  projection: 'perspective' | 'orthographic' = 'perspective'
  readonly settings = { distance: 27, angle: 43, azimuth: 135, lookAhead: 2.5, positionDamping: 8, verticalDamping: 2, headingDamping: .45, maxHeadingRate: 12, speedAdaptation: .12, fov: 36, scale: 19, heading: 'fixed' as HeadingStrategy }
  // Future obstruction resolver may adjust this desired position in place. No world dependency.
  resolveObstruction?: (target: Readonly<Vector3>, desired: Vector3, delta: number) => void
  readonly target = new Vector3()
  readonly desiredPosition = new Vector3()
  private position = new Vector3()
  private previous = new Vector3()
  private sample = new Vector3()
  private forward = new Vector3()
  private rotation = new Quaternion()
  private offset = new Vector3()
  private lookOffset = new Vector3()
  private heading = 0
  private speed = 0
  private travel = 0
  private seeded = false
  private aspect = 1
  get camera() { return this.projection === 'perspective' ? this.perspective : this.orthographic }
  resize(aspect: number) { this.aspect = Math.max(.01, aspect); this.updateProjection() }
  private updateProjection() {
    this.perspective.aspect = this.aspect; this.perspective.fov = this.settings.fov; this.perspective.updateProjectionMatrix()
    const half = this.settings.scale * (1 + this.speed / 35 * this.settings.speedAdaptation) / 2
    // Maintain the short dimension on narrow screens so the car remains in frame.
    this.orthographic.left = -half * Math.max(1, this.aspect); this.orthographic.right = -this.orthographic.left
    this.orthographic.top = half / Math.min(1, this.aspect); this.orthographic.bottom = -this.orthographic.top
    this.orthographic.updateProjectionMatrix()
  }
  reseed(pose: Object3D) {
    pose.getWorldPosition(this.sample); pose.getWorldQuaternion(this.rotation)
    this.forward.set(0, 0, 1).applyQuaternion(this.rotation)
    this.position.copy(this.sample); this.previous.copy(this.sample)
    this.heading = this.settings.heading === 'fixed' ? 0 : Math.atan2(this.forward.x, this.forward.z)
    this.speed = this.travel = 0; this.lookOffset.set(0, 0, 0); this.seeded = true
    this.compose(0)
  }
  update(delta: number, pose: Object3D) {
    if (!this.seeded) this.reseed(pose)
    const dt = Math.min(Math.max(delta, 0), .1), s = this.settings
    pose.getWorldPosition(this.sample); pose.getWorldQuaternion(this.rotation)
    this.forward.set(0, 0, 1).applyQuaternion(this.rotation)
    if (dt > 0) {
      this.offset.copy(this.sample).sub(this.previous)
      const speed = Math.min(35, this.offset.length() / dt)
      const signed = MathUtils.clamp(this.offset.dot(this.forward) / dt / 12, -1, 1)
      this.speed = MathUtils.damp(this.speed, speed, 2, dt)
      this.travel = MathUtils.damp(this.travel, signed, 2, dt)
    }
    // Exact first-order filter for linearly moving samples; avoids render-rate-dependent lag.
    for (const axis of this.axes) {
      const damping = axis === 'y' ? s.verticalDamping : s.positionDamping
      if (dt > 0) {
        const ramp = (this.sample[axis] - this.previous[axis]) / (dt * damping)
        this.position[axis] = this.sample[axis] - ramp + (this.position[axis] - this.previous[axis] + ramp) * Math.exp(-damping * dt)
      }
    }
    this.previous.copy(this.sample)
    const desiredHeading = s.heading === 'fixed' ? 0 : Math.atan2(this.forward.x, this.forward.z)
    const error = Math.atan2(Math.sin(desiredHeading - this.heading), Math.cos(desiredHeading - this.heading))
    if (s.heading === 'direct') this.heading += error
    else this.heading += MathUtils.clamp(error * (1 - Math.exp(-s.headingDamping * dt)), -MathUtils.degToRad(s.maxHeadingRate) * dt, MathUtils.degToRad(s.maxHeadingRate) * dt)
    this.compose(dt)
  }
  private compose(dt: number) {
    const s = this.settings, azimuth = MathUtils.degToRad(s.azimuth) + this.heading, angle = MathUtils.degToRad(s.angle)
    // Heading follows the body, never travel direction: reverse cannot cause a 180-degree flip.
    this.offset.copy(this.forward).multiplyScalar(s.lookAhead * this.travel)
    this.lookOffset.lerp(this.offset, 1 - Math.exp(-2 * dt))
    this.target.copy(this.position).add(this.lookOffset); this.target.y += .6
    const distance = s.distance * (1 + this.speed / 35 * s.speedAdaptation) / Math.min(1, this.aspect)
    this.desiredPosition.set(Math.sin(azimuth) * Math.cos(angle), Math.sin(angle), Math.cos(azimuth) * Math.cos(angle)).multiplyScalar(distance).add(this.target)
    this.resolveObstruction?.(this.target, this.desiredPosition, dt)
    for (const camera of this.cameras) { camera.position.copy(this.desiredPosition); camera.lookAt(this.target) }
    this.updateProjection()
  }
}
