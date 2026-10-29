import { Box3, Mesh, MeshStandardMaterial, Raycaster, Vector2, Vector3, type Camera, type Material, type Object3D } from 'three'
import { IslandInspector } from './IslandInspector'

const label = (object: Object3D) => object.name || '(unnamed)'
const vector = (value: { x: number; y: number; z: number }) => [value.x, value.y, value.z].map(n => n.toFixed(4)).join(', ')

/** Temporary inspection only. Original materials and model transforms stay untouched. */
export class VisualMeshInspector {
  private canvas: HTMLCanvasElement
  private camera: Camera
  private root: Object3D
  private enabled = false
  private selected: Object3D | null = null
  private originalHit: Object3D | null = null
  private raycaster = new Raycaster()
  private originals = new Map<Mesh, Material | Material[]>()
  private highlights: Material[] = []
  private pointers = new Set<number>()
  private gesture: { id: number; x: number; y: number; dragged: boolean } | null = null
  private panel = document.createElement('section')
  private toggle = document.createElement('button')
  private info = document.createElement('pre')
  private parentButton = document.createElement('button')
  private hitButton = document.createElement('button')
  private copyButton = document.createElement('button')
  private copyStatus = document.createElement('span')
  private copyText = ''
  private steeringInfo = document.createElement('pre')
  private islands?: IslandInspector
  private islandTarget = document.createElement('select')
  private islandButton = document.createElement('button')
  private islandControls = document.createElement('div')

  constructor(container: HTMLElement, canvas: HTMLCanvasElement, camera: Camera, root: Object3D) {
    this.canvas = canvas
    this.camera = camera
    this.root = root
    this.toggle.className = 'inspector-toggle'
    this.toggle.type = 'button'
    this.toggle.onclick = () => this.setEnabled(!this.enabled)
    this.panel.className = 'mesh-inspector'
    this.panel.setAttribute('aria-label', 'Development mesh inspector')
    const title = document.createElement('h2')
    title.textContent = 'Visual Mesh Inspector · DEV'
    const hint = document.createElement('p')
    hint.textContent = 'Click a car part. Drag to orbit. Names/materials are clues, not verified components. Values use model units; rotations use radians.'
    const actions = document.createElement('div')
    actions.className = 'inspector-actions'
    this.parentButton.textContent = 'Select Parent'
    this.parentButton.onclick = () => {
      if (this.selected && this.selected !== this.root && this.selected.parent) this.select(this.selected.parent)
    }
    this.hitButton.textContent = 'Original Hit'
    this.hitButton.onclick = () => { if (this.originalHit) this.select(this.originalHit) }
    this.copyButton.textContent = 'Copy Object Info'
    this.copyButton.onclick = () => { void this.copy() }
    for (const button of [this.parentButton, this.hitButton, this.copyButton]) button.type = 'button'
    this.copyStatus.setAttribute('role', 'status')
    actions.append(this.parentButton, this.hitButton, this.copyButton)
    root.traverse(node => {
      if (node instanceof Mesh && !node.name.startsWith('SteeringWheel')) {
        const option = document.createElement('option')
        option.value = node.name
        option.textContent = `${node.name} / ${[node.material].flat().map(m => m.name).join(', ')}`
        this.islandTarget.append(option)
      }
    })
    this.islandTarget.value = 'Object_20'
    this.islandTarget.setAttribute('aria-label', 'Mesh for geometry island inspection')
    this.islandTarget.onchange = () => {
      this.islands?.dispose()
      this.islands = undefined
      this.islandControls.hidden = true
      this.islandButton.textContent = 'Mesh islands: OFF'
      this.select(null)
    }
    actions.append(this.islandTarget)
    this.islandButton.type = 'button'
    this.islandButton.textContent = 'Mesh islands: OFF'
    this.islandButton.onclick = () => {
      if (this.islands?.active) {
        this.islands.disable()
        this.islandControls.hidden = true
        this.islandButton.textContent = 'Mesh islands: OFF'
        this.select(null)
        return
      }
      this.select(null)
      this.islands ??= new IslandInspector(this.root, this.islandTarget.value)
      this.islandControls.hidden = false
      this.islandButton.textContent = 'Mesh islands: ON (solo)'
      this.showIsland(this.islands.enable(this.root))
    }
    this.islandControls.className = 'inspector-actions'
    this.islandControls.hidden = true
    for (const [text, direction] of [['Previous island', -1], ['Next island', 1]] as const) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = text
      button.onclick = () => { if (this.islands) this.showIsland(this.islands.step(direction)) }
      this.islandControls.append(button)
    }
    const jump = document.createElement('input')
    jump.type = 'number'
    jump.min = '0'
    jump.placeholder = 'Island ID'
    jump.setAttribute('aria-label', 'Jump to zero-based island ID')
    jump.onchange = () => {
      const id = Number(jump.value)
      if (this.islands && jump.value && Number.isInteger(id) && id >= 0 && id < this.islands.analysis.islands.length) this.showIsland(this.islands.select(id))
    }
    this.islandControls.append(jump)
    actions.append(this.islandButton)
    this.panel.append(title, hint, this.info, actions, this.copyStatus)
    this.panel.append(this.islandControls)
    this.steeringInfo.className = 'steering-info'
    this.panel.append(this.steeringInfo)
    container.append(this.toggle, this.panel)
    canvas.addEventListener('pointerdown', this.pointerDown)
    canvas.addEventListener('pointermove', this.pointerMove)
    canvas.addEventListener('pointerup', this.pointerUp)
    canvas.addEventListener('pointercancel', this.pointerCancel)
    window.addEventListener('keydown', this.keyDown)
    window.addEventListener('blur', this.resetGesture)
    this.setEnabled(false)
  }

  private setEnabled(enabled: boolean) {
    this.canvas.dispatchEvent(new CustomEvent('inspectionchange', { detail: enabled }))
    this.islands?.disable()
    this.islandControls.hidden = true
    this.islandButton.textContent = 'Mesh islands: OFF'
    this.enabled = enabled
    this.panel.hidden = !enabled
    this.toggle.textContent = `Mesh Inspector: ${enabled ? 'ON' : 'OFF'} · F1`
    this.toggle.setAttribute('aria-pressed', String(enabled))
    this.resetGesture()
    if (!enabled) this.originalHit = null
    this.select(null)
  }

  setSteeringInfo(text: string) {
    if (this.enabled && this.steeringInfo.textContent !== text) this.steeringInfo.textContent = text
  }

  get element() { return this.panel }
  setCamera(camera: Camera) { this.camera = camera }

  private keyDown = (event: KeyboardEvent) => {
    if (event.key === 'F1') {
      event.preventDefault()
      if (!event.repeat) this.setEnabled(!this.enabled)
    }
  }
  private resetGesture = () => { this.gesture = null; this.pointers.clear() }
  private pointerDown = (event: PointerEvent) => {
    if (!this.enabled) return
    this.pointers.add(event.pointerId)
    if (this.pointers.size > 1) { if (this.gesture) this.gesture.dragged = true; return }
    if (event.button === 0) this.gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, dragged: false }
  }
  private pointerMove = (event: PointerEvent) => {
    const gesture = this.gesture
    if (gesture && gesture.id === event.pointerId && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 5) gesture.dragged = true
  }
  private pointerCancel = (event: PointerEvent) => {
    this.pointers.delete(event.pointerId)
    this.gesture = null
  }
  private pointerUp = (event: PointerEvent) => {
    const gesture = this.gesture
    this.pointers.delete(event.pointerId)
    if (!gesture || gesture.id !== event.pointerId) return
    this.gesture = null
    if (!this.enabled || gesture.dragged || event.button !== 0 || Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 5) return
    const rect = this.canvas.getBoundingClientRect()
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) return
    this.root.updateWorldMatrix(true, true)
    this.camera.updateWorldMatrix(true, false)
    this.raycaster.setFromCamera(new Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1), this.camera)
    const hit = this.raycaster.intersectObject(this.islands?.active ? this.islands.target : this.root, true).find(({ object, face }) => {
      if (!(object instanceof Mesh)) return false
      for (let node: Object3D | null = object; node; node = node.parent) if (!node.visible) return false
      const material = Array.isArray(object.material) ? object.material[face?.materialIndex ?? 0] : object.material
      return material?.visible && material.opacity > 0
    })
    if (this.islands?.active) {
      if (hit?.faceIndex != null) this.showIsland(this.islands.hit(hit.faceIndex))
      return
    }
    this.originalHit = hit?.object ?? null
    this.select(this.originalHit)
  }

  private restore() {
    for (const [mesh, material] of this.originals) mesh.material = material
    this.originals.clear()
    this.highlights.forEach(material => material.dispose())
    this.highlights = []
  }

  private showIsland(text: string) {
    this.copyText = text
    this.info.textContent = text
    this.copyButton.disabled = false
    this.parentButton.disabled = this.hitButton.disabled = true
    this.copyStatus.textContent = ''
  }

  private select(object: Object3D | null) {
    this.restore()
    this.selected = object
    this.copyStatus.textContent = ''
    this.parentButton.disabled = !object || object === this.root
    this.hitButton.disabled = !this.originalHit || object === this.originalHit
    this.copyButton.disabled = !object
    if (!object) {
      this.copyText = ''
      this.info.textContent = 'Nothing selected. Click a visible car mesh.'
      return
    }
    const ancestors: string[] = []
    for (let node: Object3D | null = object; node; node = node.parent) {
      ancestors.unshift(label(node))
      if (node === this.root) break
    }
    const materials = new Set<string>()
    let meshes = 0, vertices = 0, triangles = 0
    object.traverse(node => {
      if (!(node instanceof Mesh)) return
      meshes++
      vertices += node.geometry.getAttribute('position')?.count ?? 0
      triangles += (node.geometry.index?.count ?? node.geometry.getAttribute('position')?.count ?? 0) / 3
      const source = Array.isArray(node.material) ? node.material : [node.material]
      source.forEach(material => materials.add(material.name || '(unnamed)'))
      this.originals.set(node, node.material)
      const clones = source.map(material => {
        const clone = material.clone()
        if (clone instanceof MeshStandardMaterial) {
          clone.emissive.set(0xffa600)
          clone.emissiveIntensity = 0.8
          clone.color.lerp(clone.emissive, 0.3)
        }
        this.highlights.push(clone)
        return clone
      })
      node.material = Array.isArray(node.material) ? clones : clones[0]!
    })
    const bounds = new Box3().setFromObject(object, true)
    this.copyText = [
      'Selected component:',
      `name: ${label(object)}`,
      `type: ${object.type}`,
      `material${object instanceof Mesh ? '' : 's (descendants)'}: ${[...materials].join(', ') || '(none)'}`,
      `parent: ${object.parent ? label(object.parent) : '(none)'}`,
      `path: ${ancestors.join(' > ')}`,
      `localPosition: ${vector(object.position)}`,
      `localRotation (radians, ${object.rotation.order}): ${vector(object.rotation)}`,
      `localScale: ${vector(object.scale)}`,
      `worldPosition: ${vector(object.getWorldPosition(new Vector3()))}`,
      `bounds (world AABB, model units): ${bounds.isEmpty() ? '(empty)' : vector(bounds.getSize(new Vector3()))}`,
      `geometry: ${meshes} mesh(es), ${vertices} vertices, ${Math.round(triangles)} triangles`,
    ].join('\n')
    this.info.textContent = `${this.copyText}\nUUID: ${object.uuid.slice(0, 8)}`
  }

  private async copy() {
    const text = this.copyText
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      this.copyStatus.textContent = 'Copied object info.'
    } catch {
      this.copyStatus.textContent = 'Clipboard unavailable. Select the text above and copy manually.'
    }
  }

  dispose() {
    this.islands?.dispose()
    this.restore()
    this.canvas.removeEventListener('pointerdown', this.pointerDown)
    this.canvas.removeEventListener('pointermove', this.pointerMove)
    this.canvas.removeEventListener('pointerup', this.pointerUp)
    this.canvas.removeEventListener('pointercancel', this.pointerCancel)
    window.removeEventListener('keydown', this.keyDown)
    window.removeEventListener('blur', this.resetGesture)
    this.panel.remove()
    this.toggle.remove()
  }
}
