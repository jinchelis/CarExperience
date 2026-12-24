import { MiniatureCamera } from './MiniatureCamera.ts'
import { Euler, PerspectiveCamera, Vector3, MathUtils, type Object3D } from 'three'
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { SteeringAssembly } from '../car/SteeringAssembly'
import { copy, detectLanguage, type Language } from '../ui/i18n.ts'

export type CameraMode = 'orbit' | 'chase' | 'cockpit' | 'miniature'
export type PlayerCameraMode = 'chase' | 'cockpit' | 'miniature'
export class CameraManager {
  mode: CameraMode = 'miniature'
  readonly miniature: MiniatureCamera
  private playerMode: PlayerCameraMode = 'miniature'
  private readonly miniaturePreset = { distance: 27, angle: 43, azimuth: 135, heading: 'fixed' as const }
  private readonly chasePreset = { distance: 6.8, angle: 16, azimuth: 180, heading: 'direct' as const }
  private vehicle: Object3D
  private lastOrbitPosition = new Vector3()
  private movement = new Vector3()
  private eyeWorld = new Vector3()
  private direction = new Vector3()
  private lookEuler = new Euler(0, 0, 0, 'YXZ')
  readonly cockpit = new PerspectiveCamera(68, 1, 0.005, 1000)
  readonly eye: Vector3
  readonly limits = { yaw: 110, pitchUp: 45, pitchDown: 50 }
  private source: Object3D
  private orbit: PerspectiveCamera
  private controls: OrbitControls
  private container: HTMLElement
  private canvas: HTMLCanvasElement
  private yaw = 0
  private pitch = -5.5 * Math.PI / 180
  private targetYaw = 0
  private targetPitch = this.pitch
  private inspecting = false
  private interacting = false
  private drag: { id: number; x: number; y: number } | null = null
  private dragged = false
  private touches = new Map<number, { x: number; y: number }>()
  private pinchDistance: number | null = null
  private hint = document.createElement('div')
  private toggle = document.createElement('button')
  private fade = document.createElement('div')
  private pendingMode?: PlayerCameraMode
  private fadeOpacity = 0
  private language: Language = detectLanguage()
  private hudVisible = false
  instantSwitch = false
  inputBlocked = () => false

  constructor(container: HTMLElement, canvas: HTMLCanvasElement, orbit: PerspectiveCamera, controls: OrbitControls, assembly: SteeringAssembly | { source: Object3D; eye: Vector3 }, vehicle: Object3D, miniature = new MiniatureCamera()) {
    this.miniature = miniature
    this.miniaturePreset.distance = miniature.settings.distance
    this.miniaturePreset.angle = miniature.settings.angle
    this.miniaturePreset.azimuth = miniature.settings.azimuth
    this.vehicle = vehicle
    controls.enabled = false
    this.miniature.reseed(vehicle)
    this.source = assembly.source
    this.orbit = orbit
    this.controls = controls
    this.container = container
    this.canvas = canvas
    // Eye estimate: 50 cm back along the measured column axis + 8 cm vertically for SLS, or calibrated eye for custom rigs.
    this.eye = 'eye' in assembly
      ? assembly.eye.clone()
      : assembly.fit.pivot.clone().addScaledVector(assembly.fit.axis, 0.50).add(new Vector3(0, 0.08, 0))
    this.cockpit.far = orbit.far
    this.resize(orbit.aspect)
    this.toggle.className = 'camera-toggle'
    this.toggle.type = 'button'
    this.toggle.onclick = () => this.switchMode()
    this.hint.className = 'camera-hint'
    this.hint.setAttribute('role', 'status')
    this.fade.className = 'camera-fade'
    this.fade.setAttribute('aria-hidden', 'true')
    container.append(this.fade, this.toggle, this.hint)
    this.refreshUI()
    window.addEventListener('keydown', this.keyDown)
    window.addEventListener('blur', this.blur)
    window.addEventListener('pointerup', this.pointerUp)
    window.addEventListener('pointercancel', this.pointerUp)
    document.addEventListener('mousemove', this.mouseMove)
    document.addEventListener('pointerlockchange', this.lockChange)
    document.addEventListener('pointerlockerror', this.lockError)
    canvas.addEventListener('click', this.requestLook)
    canvas.addEventListener('pointerdown', this.pointerDown)
    canvas.addEventListener('pointermove', this.pointerMove)
    canvas.addEventListener('pointerup', this.pointerUp)
    canvas.addEventListener('pointercancel', this.pointerUp)
    canvas.addEventListener('pointerleave', this.pointerLeave)
    canvas.addEventListener('lostpointercapture', this.pointerUp)
    container.addEventListener('wheel', this.wheel, { passive: false })
    canvas.addEventListener('inspectionchange', this.inspectionChange)
  }
  get camera() { return this.mode === 'orbit' ? this.orbit : this.mode === 'cockpit' ? this.cockpit : this.miniature.camera }
  switchMode() {
    if (this.pendingMode) { this.pendingMode = undefined; return }
    this.releaseLook()
    const next: PlayerCameraMode = this.playerMode === 'chase' ? 'cockpit' : this.playerMode === 'cockpit' ? 'miniature' : 'chase'
    if (this.instantSwitch) { this.setMode(next); return }
    this.pendingMode = next
  }
  setPlayerMode(mode: PlayerCameraMode, immediate = false) {
    if (this.mode === mode && !this.pendingMode) return
    this.releaseLook()
    if (immediate || this.instantSwitch) {
      this.pendingMode = undefined
      this.setMode(mode)
      return
    }
    this.pendingMode = mode
  }
  setLanguage(language: Language) {
    this.language = language
    this.refreshUI()
  }
  setHudVisible(visible: boolean) {
    this.hudVisible = visible
    this.refreshUI()
  }
  setDevelopmentOrbit(active: boolean) {
    if (import.meta.env.DEV) {
      this.pendingMode = undefined
      this.setMode(active ? 'orbit' : this.playerMode)
    }
  }
  private setMode(mode: CameraMode) {
    this.mode = mode
    if (mode !== 'orbit') this.playerMode = mode
    this.releaseLook()
    this.controls.enabled = mode === 'orbit'
    if (mode === 'orbit') {
      this.vehicle.getWorldPosition(this.lastOrbitPosition)
      this.movement.copy(this.orbit.position).sub(this.controls.target)
      this.controls.target.copy(this.lastOrbitPosition).add(new Vector3(0, .65, 0))
      this.orbit.position.copy(this.controls.target).add(this.movement)
    }
    if (mode === 'miniature') {
      this.miniature.settings.distance = this.miniaturePreset.distance
      this.miniature.settings.angle = this.miniaturePreset.angle
      this.miniature.settings.azimuth = this.miniaturePreset.azimuth
      this.miniature.settings.heading = this.miniaturePreset.heading
      this.miniature.reseed(this.vehicle, true)
    } else if (mode === 'chase') {
      this.miniature.settings.distance = this.chasePreset.distance
      this.miniature.settings.angle = this.chasePreset.angle
      this.miniature.settings.azimuth = this.chasePreset.azimuth
      this.miniature.settings.heading = this.chasePreset.heading
      this.miniature.reseed(this.vehicle, true)
    }
    this.refreshUI()
  }
  reseed(snapControls = true) {
    this.miniature.reseed(this.vehicle, snapControls)
    if (this.mode === 'orbit') this.setMode('orbit')
    this.update(0)
  }
  setInteractionMode(active: boolean) { this.interacting = active; this.releaseLook(); this.refreshUI() }
  private refreshUI() {
    const t = copy[this.language]
    this.toggle.hidden = true
    this.toggle.textContent = `C — ${this.playerMode === 'miniature' ? t.cameraCockpit : t.cameraMiniature}`
    this.toggle.setAttribute('aria-pressed', String(this.mode === 'cockpit'))
    this.hint.hidden = !this.hudVisible || this.mode === 'orbit'
    this.hint.textContent = this.mode === 'chase' ? t.hintChase : this.mode === 'miniature' ? t.hintMiniature : this.interacting && !this.inspecting ? t.hintCockpitInteract : this.inspecting ? t.hintCockpitInspect : document.pointerLockElement === this.canvas ? t.hintCockpitLocked : t.hintCockpitLook
  }
  private keyDown = (event: KeyboardEvent) => {
    if (event.code === 'Escape') { this.releaseLook(); return }
    if (this.inputBlocked()) return
    const target = event.target
    if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT','TEXTAREA','SELECT'].includes(target.tagName))) return
    if (event.code === 'KeyC' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); this.switchMode(); return }
    if ((this.mode === 'miniature' || this.mode === 'chase') && !this.inspecting && !this.pendingMode && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (event.code === 'Equal' || event.code === 'NumpadAdd') { event.preventDefault(); this.miniature.zoom(-140); return }
      if (event.code === 'Minus' || event.code === 'NumpadSubtract') { event.preventDefault(); this.miniature.zoom(140); return }
    }
  }
  private requestLook = () => {
    if (this.inputBlocked()) return
    if (this.dragged) { this.dragged = false; return }
    if (this.mode !== 'cockpit' || this.pendingMode || this.inspecting || this.interacting || document.pointerLockElement === this.canvas) return
    if (!this.canvas.requestPointerLock) { this.lockError(); return }
    const request = this.canvas.requestPointerLock()
    request?.catch(this.lockError)
  }
  private lockChange = () => this.refreshUI()
  private lockError = () => { this.hint.textContent = copy[this.language].hintPointerFallback }
  private releaseLook() {
    this.endDrag()
    this.touches.clear()
    this.pinchDistance = null
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
  }
  private inspectionChange = (event: Event) => {
    this.inspecting = (event as CustomEvent<boolean>).detail
    if (this.inspecting) this.releaseLook()
    this.refreshUI()
  }
  private mouseMove = (event: MouseEvent) => {
    if (this.mode !== 'cockpit' || this.inspecting || this.interacting || document.pointerLockElement !== this.canvas) return
    this.look(event.movementX, event.movementY)
  }
  private getTouchPinchDistance() {
    if (this.touches.size !== 2) return null
    const [a, b] = Array.from(this.touches.values())
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  private pointerDown = (event: PointerEvent) => {
    if (this.inputBlocked()) return
    if (this.mode === 'orbit' || this.pendingMode || this.inspecting || document.pointerLockElement) return
    const exterior = this.mode === 'miniature' || this.mode === 'chase'
    if (exterior && event.pointerType === 'touch') {
      event.preventDefault()
      this.touches.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (this.touches.size === 2) {
        this.endDrag()
        this.pinchDistance = this.getTouchPinchDistance()
      } else if (this.touches.size === 1) {
        this.dragged = false
        this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY }
        this.pinchDistance = null
      }
      return
    }
    if (this.drag) return
    if (event.button !== (!exterior && this.interacting ? 2 : 0)) return
    this.dragged = false
    this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY }
    if (exterior) event.preventDefault()
    else this.canvas.setPointerCapture(event.pointerId)
  }
  private pointerMove = (event: PointerEvent) => {
    if (document.pointerLockElement) return
    const exterior = this.mode === 'miniature' || this.mode === 'chase'
    if (exterior && this.touches.has(event.pointerId)) {
      this.touches.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (this.touches.size === 2) {
        const dist = this.getTouchPinchDistance()
        if (dist !== null && this.pinchDistance !== null) {
          this.miniature.zoom(MathUtils.clamp((this.pinchDistance - dist) * 3.5, -1000, 1000))
        }
        this.pinchDistance = dist
        return
      }
    }
    if (!this.drag || event.pointerId !== this.drag.id) return
    const dx = event.clientX - this.drag.x, dy = event.clientY - this.drag.y
    if (dx || dy) this.dragged = true
    if (exterior) {
      if (event.pointerType === 'mouse' && !(event.buttons & 1)) { this.endDrag(); return }
      this.miniature.orbit(dx, dy)
    } else this.look(dx, dy)
    this.drag.x = event.clientX; this.drag.y = event.clientY
  }
  private pointerUp = (event: PointerEvent) => {
    if (this.touches.delete(event.pointerId)) {
      this.pinchDistance = this.touches.size === 2 ? this.getTouchPinchDistance() : null
    }
    if (event.pointerId === this.drag?.id) this.endDrag()
  }
  private pointerLeave = (event: PointerEvent) => {
    if (this.mode === 'miniature' || this.mode === 'chase') this.pointerUp(event)
  }
  private endDrag() {
    const id = this.drag?.id
    this.drag = null
    if (id !== undefined && this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id)
  }
  private blur = () => this.releaseLook()
  private wheel = (event: WheelEvent) => {
    if (this.inputBlocked()) return
    if ((this.mode !== 'miniature' && this.mode !== 'chase') || this.inspecting || this.pendingMode) return
    const target = event.target
    if (target instanceof Element && target.closest('.help-dialog, .hud-popover, .exam-faults, select, input, textarea')) return
    event.preventDefault()
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.canvas.clientHeight : 1
    const raw = event.deltaY * unit
    // Windows Precision Touchpad & macOS trackpad 2-finger pinch fires wheel events with ctrlKey=true and small pixel deltas (~1–15 px).
    const pinchBoost = event.ctrlKey && Math.abs(raw) < 40 ? 8 : 1
    this.miniature.zoom(MathUtils.clamp(raw * pinchBoost, -1000, 1000))
  }
  private look(dx: number, dy: number) {
    // Relative pointer movement is already independent of frame rate; smoothing uses delta time.
    this.targetYaw = MathUtils.clamp(this.targetYaw - dx * 0.002, -MathUtils.degToRad(this.limits.yaw), MathUtils.degToRad(this.limits.yaw))
    this.targetPitch = MathUtils.clamp(this.targetPitch - dy * 0.002, -MathUtils.degToRad(this.limits.pitchDown), MathUtils.degToRad(this.limits.pitchUp))
  }
  resize(aspect: number) { this.cockpit.aspect = aspect; this.cockpit.updateProjectionMatrix(); this.miniature.resize(aspect) }
  resetLook() { this.targetYaw = this.yaw = 0; this.targetPitch = this.pitch = MathUtils.degToRad(-5.5) }
  /** Smooth cockpit glance presets: exact 90° perpendicular left B-pillar/shoulder glance (0 parallax error!) & right wing mirror. */
  setCockpitLook(preset: 'front' | 'left-bpillar' | 'right-mirror') {
    if (preset === 'front') {
      this.targetYaw = 0
      this.targetPitch = MathUtils.degToRad(-5.5)
    } else if (preset === 'left-bpillar') {
      this.targetYaw = MathUtils.degToRad(90)
      this.targetPitch = MathUtils.degToRad(-19)
    } else {
      this.targetYaw = MathUtils.degToRad(-42)
      this.targetPitch = MathUtils.degToRad(-10)
    }
  }
  update(delta: number) {
    if (this.pendingMode || this.fadeOpacity > 0) {
      const step = Math.min(delta, .1) / .11
      this.fadeOpacity = MathUtils.clamp(this.fadeOpacity + (this.pendingMode ? step : -step), 0, 1)
      if (this.pendingMode && this.fadeOpacity === 1) {
        const mode = this.pendingMode
        this.pendingMode = undefined
        // The cockpit and exterior poses can have bodywork between them.
        this.setMode(mode)
      }
      this.fade.style.opacity = String(this.fadeOpacity)
    }
    if (this.mode === 'orbit') {
      this.vehicle.getWorldPosition(this.movement)
      this.movement.sub(this.lastOrbitPosition)
      this.controls.target.add(this.movement); this.orbit.position.add(this.movement)
      this.vehicle.getWorldPosition(this.lastOrbitPosition)
      this.controls.update(Math.min(delta, .1))
    }
    if (this.mode === 'miniature' || this.mode === 'chase') this.miniature.update(delta, this.vehicle)
    const blend = 1 - Math.exp(-18 * Math.min(delta, 0.1))
    this.yaw = MathUtils.lerp(this.yaw, this.targetYaw, blend)
    this.pitch = MathUtils.lerp(this.pitch, this.targetPitch, blend)
    this.source.updateWorldMatrix(true, false)
    this.cockpit.position.copy(this.source.localToWorld(this.eyeWorld.copy(this.eye)))
    // +Z is forward in Object_20; imported rotations are applied via transformDirection.
    const direction = this.direction.set(0, 0, -1).applyEuler(this.lookEuler.set(this.pitch, this.yaw + Math.PI, 0)).transformDirection(this.source.matrixWorld)
    this.cockpit.up.set(0, 1, 0).transformDirection(this.source.matrixWorld)
    this.cockpit.lookAt(this.eyeWorld.copy(this.cockpit.position).add(direction))
  }
  get config() {
    return { coordinateSpace: 'Object_20 local', eye: this.eye.toArray(), forward: new Vector3(0,0,-1).applyEuler(new Euler(this.pitch,this.yaw+Math.PI,0,'YXZ')).toArray(), yawDegrees: MathUtils.radToDeg(this.yaw), initialPitchDegrees: MathUtils.radToDeg(this.pitch), fov: this.cockpit.fov, near: this.cockpit.near, lookLimitsDegrees: this.limits }
  }
  get debugText() {
    return `Eye (Object_20 local): ${this.eye.toArray().map(n=>n.toFixed(4)).join(', ')}\nEye (world): ${this.cockpit.position.toArray().map(n=>n.toFixed(4)).join(', ')}\nLook (world): ${this.cockpit.getWorldDirection(new Vector3()).toArray().map(n=>n.toFixed(3)).join(', ')}\nFOV: ${this.cockpit.fov}° · Yaw: ${MathUtils.radToDeg(this.yaw).toFixed(1)}° · Pitch: ${MathUtils.radToDeg(this.pitch).toFixed(1)}°`
  }
  dispose() {
    this.releaseLook()
    window.removeEventListener('keydown',this.keyDown)
    window.removeEventListener('blur',this.blur)
    window.removeEventListener('pointerup',this.pointerUp)
    window.removeEventListener('pointercancel',this.pointerUp)
    document.removeEventListener('mousemove',this.mouseMove)
    document.removeEventListener('pointerlockchange',this.lockChange)
    document.removeEventListener('pointerlockerror',this.lockError)
    this.canvas.removeEventListener('click',this.requestLook)
    this.canvas.removeEventListener('pointerdown',this.pointerDown)
    this.canvas.removeEventListener('pointermove',this.pointerMove)
    this.canvas.removeEventListener('pointerup',this.pointerUp)
    this.canvas.removeEventListener('pointercancel',this.pointerUp)
    this.canvas.removeEventListener('pointerleave',this.pointerLeave)
    this.canvas.removeEventListener('lostpointercapture',this.pointerUp)
    this.container.removeEventListener('wheel',this.wheel)
    this.canvas.removeEventListener('inspectionchange',this.inspectionChange)
    this.toggle.remove();this.hint.remove();this.fade.remove()
  }
}




