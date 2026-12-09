import { Group, Mesh, MeshBasicMaterial, Raycaster, Sphere, SphereGeometry, Vector2, Vector3, type Camera, type Object3D } from 'three'
import type { CockpitHotspot } from './CockpitControls.ts'
import { copy, detectLanguage, type Language } from '../ui/i18n.ts'

export class CockpitInteraction {
  readonly hotspots: CockpitHotspot[]
  active = false
  debug = false
  private canvas: HTMLCanvasElement
  private root: Object3D
  private camera: () => Camera
  private isCockpit: () => boolean
  private changeMode: (enabled: boolean) => void
  private inspecting = false
  private hudVisible = false
  private language: Language = detectLanguage()
  private button = document.createElement('button')
  private label = document.createElement('div')
  private pointer = new Vector2(10, 10)
  private raycaster = new Raycaster()
  private gesture?: { id: number; x: number; y: number; dragged: boolean; control?: CockpitHotspot }
  private hovered?: CockpitHotspot
  private elapsed = 0
  private helpers = new Group()
  private sphere = new SphereGeometry(1, 16, 12)
  private helperMeshes: Mesh[] = []
  constructor(container: HTMLElement, canvas: HTMLCanvasElement, root: Object3D, hotspots: CockpitHotspot[], camera: () => Camera, isCockpit: () => boolean, changeMode: (active: boolean) => void) {
    this.canvas = canvas; this.root = root; this.hotspots = hotspots; this.camera = camera; this.isCockpit = isCockpit; this.changeMode = changeMode
    this.button.className = 'cockpit-interact-toggle'; this.button.type = 'button'; this.button.onclick = () => this.setActive(!this.active)
    this.label.className = 'cockpit-control-label'; this.label.setAttribute('role', 'status'); this.label.hidden = true
    this.helpers.name = 'Cockpit interaction DEV helpers'; this.helpers.visible = false; root.add(this.helpers)
    for (const control of hotspots) { const mesh = new Mesh(this.sphere, new MeshBasicMaterial({ color: 0x77e5cc, wireframe: true, transparent: true, opacity: 0.65, depthWrite: false })); mesh.name = `Hotspot_${control.id}`; mesh.raycast = () => {}; this.helpers.add(mesh); this.helperMeshes.push(mesh) }
    container.append(this.button, this.label)
    canvas.addEventListener('pointermove', this.move); canvas.addEventListener('pointerdown', this.down); canvas.addEventListener('pointerup', this.up); canvas.addEventListener('pointercancel', this.cancel); canvas.addEventListener('pointerleave', this.leave); canvas.addEventListener('contextmenu', this.context); canvas.addEventListener('inspectionchange', this.inspection)
    window.addEventListener('blur', this.blur)
    this.update(0)
  }
  setActive(active: boolean) {
    this.active = active && this.isCockpit() && !this.inspecting
    this.gesture = undefined; this.hovered = undefined; this.changeMode(this.active)
    this.refresh()
  }
  setLanguage(language: Language) {
    this.language = language
    this.refresh()
  }
  setHudVisible(visible: boolean) {
    this.hudVisible = visible
    this.refresh()
  }
  private refresh() {
    const t = copy[this.language]
    this.button.hidden = !this.hudVisible || !this.isCockpit(); this.button.disabled = this.inspecting
    const buttonText = this.active ? t.cockpitControlsOn : t.cockpitControlsOff
    if (this.button.textContent !== buttonText) this.button.textContent = buttonText
    this.button.setAttribute('aria-pressed', String(this.active))
    const control = this.hovered
    this.label.hidden = !this.active || !control || this.inspecting
    const labelText = control ? `${control.label} · ${control.state()}${control.enabled && control.canActivate() ? '' : ' (unavailable)'}` : ''
    if (this.label.textContent !== labelText) this.label.textContent = labelText
    this.canvas.style.cursor = this.active && !this.inspecting ? control ? control.enabled && control.canActivate() ? 'pointer' : 'not-allowed' : 'default' : ''
  }
  /** Analytic collider first, then real geometry occlusion; no invisible controls through the wheel/body. */
  pick(ndc: Vector2) {
    this.root.updateWorldMatrix(true, true); const camera = this.camera(); camera.updateWorldMatrix(true, false)
    this.raycaster.setFromCamera(ndc, camera)
    const scale = new Vector3().setFromMatrixScale(this.root.matrixWorld), radiusScale = Math.max(scale.x, scale.y, scale.z)
    const hits = this.hotspots.map(control => {
      const center = this.root.localToWorld(control.position.clone()), hit = this.raycaster.ray.intersectSphere(new Sphere(center, control.radius * radiusScale), new Vector3())
      return hit ? { control, distance: hit.distanceTo(this.raycaster.ray.origin) } : undefined
    }).filter((hit): hit is { control: CockpitHotspot; distance: number } => !!hit).sort((a, b) => a.distance - b.distance)
    if (!hits.length) return undefined
    const nearest = hits[0]!
    const obstruction = this.raycaster.intersectObject(this.root, true).find(hit => {
      if (!(hit.object instanceof Mesh)) return false
      for (let node: Object3D | null = hit.object; node; node = node.parent) if (!node.visible) return false
      const material = Array.isArray(hit.object.material) ? hit.object.material[hit.face?.materialIndex ?? 0] : hit.object.material
      return material?.visible && material.opacity > 0.9 && !('transmission' in material && Number(material.transmission) > 0.1)
    })
    return obstruction && obstruction.distance < nearest.distance - 0.008 * radiusScale ? undefined : nearest.control
  }
  private track(event: PointerEvent) { const rect = this.canvas.getBoundingClientRect(); this.pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1) }
  private move = (event: PointerEvent) => { this.track(event); if (this.gesture && Math.hypot(event.clientX - this.gesture.x, event.clientY - this.gesture.y) > 5) this.gesture.dragged = true }
  private down = (event: PointerEvent) => {
    if (!this.active || this.inspecting || !this.isCockpit() || event.button !== 0) return
    this.track(event); this.gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, dragged: false, control: this.pick(this.pointer) }; event.preventDefault()
  }
  private up = (event: PointerEvent) => {
    const gesture = this.gesture; this.gesture = undefined
    if (!gesture || gesture.id !== event.pointerId || gesture.dragged || !this.active || this.inspecting || !this.isCockpit() || event.button !== 0) return
    this.track(event); const hit = this.pick(this.pointer)
    if (hit && hit === gesture.control && hit.enabled && hit.canActivate()) hit.action()
  }
  private cancel = () => { this.gesture = undefined }
  private leave = () => { this.gesture = undefined; this.hovered = undefined; this.pointer.set(10, 10); this.refresh() }
  private blur = () => this.setActive(false)
  private context = (event: MouseEvent) => { if (this.active && this.isCockpit()) event.preventDefault() }
  private inspection = (event: Event) => { this.inspecting = (event as CustomEvent<boolean>).detail; this.gesture = undefined; this.hovered = undefined; this.refresh() }
  update(delta: number) {
    if (!this.isCockpit() && this.active) this.setActive(false)
    this.helpers.visible = this.debug && this.isCockpit()
    this.hotspots.forEach((control, i) => { this.helperMeshes[i]!.position.copy(control.position); this.helperMeshes[i]!.scale.setScalar(control.radius) })
    this.elapsed += Math.max(0, delta)
    if (this.active && !this.inspecting && this.elapsed >= 0.05) { this.elapsed = 0; this.hovered = this.pick(this.pointer) }
    this.refresh()
  }
  dispose() {
    this.setActive(false)
    this.canvas.removeEventListener('pointermove', this.move); this.canvas.removeEventListener('pointerdown', this.down); this.canvas.removeEventListener('pointerup', this.up); this.canvas.removeEventListener('pointercancel', this.cancel); this.canvas.removeEventListener('pointerleave', this.leave); this.canvas.removeEventListener('contextmenu', this.context); this.canvas.removeEventListener('inspectionchange', this.inspection); window.removeEventListener('blur', this.blur)
    this.helpers.removeFromParent(); this.sphere.dispose(); for (const mesh of this.helperMeshes) (mesh.material as MeshBasicMaterial).dispose()
    this.button.remove(); this.label.remove()
  }
}
