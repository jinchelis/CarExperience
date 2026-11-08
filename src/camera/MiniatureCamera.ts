import { MathUtils, Object3D, OrthographicCamera, PerspectiveCamera, Quaternion, Vector3, type Box3 } from 'three'

export type HeadingStrategy = 'fixed' | 'slow' | 'direct'
export class MiniatureCamera {
  readonly perspective = new PerspectiveCamera(36, 1, .1, 1500)
  readonly orthographic = new OrthographicCamera(-15, 15, 15, -15, .1, 1500)
  private axes = ['x', 'y', 'z'] as const
  private cameras = [this.perspective, this.orthographic]
  projection: 'perspective' | 'orthographic' = 'perspective'
  readonly settings = { distance: 27, angle: 43, azimuth: 135, lookAhead: 2.5, positionDamping: 8, verticalDamping: 2, headingDamping: .45, maxHeadingRate: 12, speedAdaptation: .12, fov: 36, scale: 19, heading: 'fixed' as HeadingStrategy }
  minimumDistance = 7
  maximumDistance = 320
  resolveObstruction?: (anchor: Vector3, desired: Vector3, delta: number) => void
  readonly target = new Vector3()
  readonly desiredPosition = new Vector3()
  private position = new Vector3()
  private previous = new Vector3()
  private sample = new Vector3()
  private forward = new Vector3()
  private rotation = new Quaternion()
  private offset = new Vector3()
  private lookOffset = new Vector3()
  private anchor = new Vector3()
  private framingRadius = 0
  private carFramingDistance = 7
  private distance = this.settings.distance
  private angle = this.settings.angle
  private azimuth = this.settings.azimuth
  private heading = 0
  private speed = 0
  private travel = 0
  private seeded = false
  private aspect = 1
  get camera() { return this.projection === 'perspective' ? this.perspective : this.orthographic }
  frameWorld(bounds: Box3, roadBounds: Box3, carRadius: number) {
    const center = bounds.getCenter(new Vector3())
    // Bound the entire diorama even when the car is off-center on the road loop.
    const roadOffset = new Vector3(
      Math.max(Math.abs(roadBounds.min.x - center.x), Math.abs(roadBounds.max.x - center.x)),
      Math.max(Math.abs(roadBounds.min.y - center.y), Math.abs(roadBounds.max.y - center.y)),
      Math.max(Math.abs(roadBounds.min.z - center.z), Math.abs(roadBounds.max.z - center.z)),
    )
    this.framingRadius = bounds.getSize(new Vector3()).length() / 2 + roadOffset.length()
    this.carFramingDistance = Math.max(6, carRadius * 2.8)
    this.resize(this.aspect)
  }
  resize(aspect: number) {
    this.aspect = Math.max(.01, aspect)
    this.minimumDistance = this.carFramingDistance / Math.min(1, this.aspect)
    if (this.framingRadius) {
      const halfVertical = MathUtils.degToRad(this.settings.fov / 2)
      const halfView = Math.atan(Math.tan(halfVertical) * Math.min(1, this.aspect))
      const previousMax = this.maximumDistance
      this.maximumDistance = Math.ceil(this.framingRadius / Math.sin(halfView))
      if (this.settings.distance === previousMax) this.settings.distance = this.maximumDistance
      this.perspective.far = this.maximumDistance + this.framingRadius + 50
    }
    this.updateProjection()
  }
  zoom(pixels: number) {
    this.settings.distance = MathUtils.clamp(this.settings.distance * Math.exp(pixels * .002), this.minimumDistance, this.maximumDistance)
  }
  orbit(dx: number, dy: number) {
    this.settings.azimuth -= dx * .32
    this.settings.angle = MathUtils.clamp(this.settings.angle + dy * .24, 15, 82)
  }
  private updateProjection() {
    this.perspective.aspect = this.aspect; this.perspective.fov = this.settings.fov; this.perspective.updateProjectionMatrix()
    const half = this.settings.scale * (1 + this.speed / 35 * this.settings.speedAdaptation) / 2
    // Maintain the short dimension on narrow screens so the car remains in frame.
    this.orthographic.left = -half * Math.max(1, this.aspect); this.orthographic.right = -this.orthographic.left
    this.orthographic.top = half / Math.min(1, this.aspect); this.orthographic.bottom = -this.orthographic.top
    this.orthographic.updateProjectionMatrix()
  }
  reseed(pose: Object3D, snapControls = false) {
    pose.getWorldPosition(this.sample); pose.getWorldQuaternion(this.rotation)
    this.forward.set(0, 0, 1).applyQuaternion(this.rotation)
    this.position.copy(this.sample); this.previous.copy(this.sample)
    this.heading = this.settings.heading === 'fixed' ? 0 : Math.atan2(this.forward.x, this.forward.z)
    if (!this.seeded || snapControls) {
      this.distance = this.settings.distance
      this.angle = this.settings.angle
      this.azimuth = this.settings.azimuth
    }
    this.speed = this.travel = 0; this.lookOffset.set(0, 0, 0); this.seeded = true
    this.compose(0)
  }
  update(delta: number, pose: Object3D) {
    if (!this.seeded) this.reseed(pose)
    const dt = Math.min(Math.max(delta, 0), .1), s = this.settings
    this.distance *= Math.exp(Math.log(MathUtils.clamp(s.distance, this.minimumDistance, this.maximumDistance) / this.distance) * (1 - Math.exp(-11 * dt)))
    this.angle = MathUtils.damp(this.angle, s.angle, 18, dt)
    this.azimuth = MathUtils.damp(this.azimuth, s.azimuth, 18, dt)
    pose.getWorldPosition(this.sample); pose.getWorldQuaternion(this.rotation)
    this.forward.set(0, 0, 1).applyQuaternion(this.rotation)
    if (dt > 0) {
      this.offset.copy(this.sample).sub(this.previous)
      const speed = Math.min(35, this.offset.length() / dt)
      const signed = MathUtils.clamp(this.offset.dot(this.forward) / dt / 12, -1, 1)
      this.speed = MathUtils.damp(this.speed, speed, 2, dt)
      this.travel = MathUtils.damp(this.travel, signed, 2, dt)
    }
    const wide = this.wideBlend
    // Exact first-order filter for linearly moving samples; avoids render-rate-dependent lag.
    for (const axis of this.axes) {
      const damping = axis === 'y' ? MathUtils.lerp(s.verticalDamping * 2, s.verticalDamping * .55, wide) : MathUtils.lerp(s.positionDamping * 3, s.positionDamping * .55, wide)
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
  private get wideBlend() { return MathUtils.smoothstep(this.distance, this.minimumDistance, this.minimumDistance + 45) }
  private compose(dt: number) {
    const s = this.settings, azimuth = MathUtils.degToRad(this.azimuth) + this.heading, angle = MathUtils.degToRad(this.angle)
    const wide = this.wideBlend
    this.offset.copy(this.forward).multiplyScalar(s.lookAhead * this.travel * MathUtils.lerp(.32, .08, wide))
    this.lookOffset.lerp(this.offset, 1 - Math.exp(-2 * dt))
    this.target.copy(this.position).add(this.lookOffset); this.target.y += .6
    const distance = this.distance * (1 + this.speed / 35 * s.speedAdaptation * (1 - wide))
    this.desiredPosition.set(Math.sin(azimuth) * Math.cos(angle), Math.sin(angle), Math.cos(azimuth) * Math.cos(angle)).multiplyScalar(distance).add(this.target)
    this.anchor.copy(this.sample); this.anchor.y += .65
    this.resolveObstruction?.(this.anchor, this.desiredPosition, dt)
    for (const camera of this.cameras) { camera.position.copy(this.desiredPosition); camera.lookAt(this.target) }
    this.updateProjection()
  }
}
