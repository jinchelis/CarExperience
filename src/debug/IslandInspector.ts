import { BufferGeometry, Mesh, MeshBasicMaterial, DoubleSide, type Object3D } from 'three'
import { analyzeIslands } from './GeometryIslands.ts'
import { getInspectionGeometry } from '../car/SteeringAssembly.ts'

/** Read-only source geometry; only the temporary highlight owns new geometry. */
export class IslandInspector {
  readonly target: Mesh
  readonly analysis
  private overlay: Mesh
  private visibility = new Map<Mesh, boolean>()
  private index = 0
  private runtimeGeometry?: BufferGeometry
  private originalGeometry: BufferGeometry
  active = false
  constructor(privateRoot: Object3D, name = 'Object_20') {
    const target = privateRoot.getObjectByName(name)
    if (!(target instanceof Mesh)) throw new Error(`${name} mesh missing`)
    this.target = target
    this.originalGeometry = getInspectionGeometry(target)
    this.analysis = analyzeIslands(this.originalGeometry)
    this.overlay = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ color: 0xffb000, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, side: DoubleSide }))
    this.overlay.name = 'Temporary island highlight'
    this.overlay.raycast = () => {}
    this.overlay.renderOrder = 100
    this.overlay.visible = false
  }
  enable(root: Object3D) {
    this.active = true
    this.runtimeGeometry = this.target.geometry
    this.target.geometry = this.originalGeometry
    root.traverse(node => {
      if (node instanceof Mesh && node !== this.overlay) {
        this.visibility.set(node, node.visible)
        node.visible = node === this.target
      }
    })
    this.target.add(this.overlay)
    return this.select(this.index)
  }
  disable() {
    this.active = false
    if (this.runtimeGeometry) this.target.geometry = this.runtimeGeometry
    this.runtimeGeometry = undefined
    for (const [mesh, visible] of this.visibility) mesh.visible = visible
    this.visibility.clear()
    this.overlay.removeFromParent()
    this.overlay.visible = false
  }
  step(direction: number) { return this.select(this.index + direction) }
  hit(faceIndex: number) { return this.select(this.analysis.triangleIsland[faceIndex] ?? this.index) }
  select(id: number) {
    const islands = this.analysis.islands
    this.index = ((id % islands.length) + islands.length) % islands.length
    const island = islands[this.index]!
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', this.target.geometry.getAttribute('position'))
    const sourceIndex = this.target.geometry.index
    geometry.setIndex(island.triangles.flatMap(t => [0, 1, 2].map(c => sourceIndex ? sourceIndex.getX(t * 3 + c) : t * 3 + c)))
    geometry.computeBoundingSphere()
    this.overlay.geometry.dispose()
    this.overlay.geometry = geometry
    this.overlay.visible = true
    const fmt = (v: { toArray(): number[] }) => v.toArray().map(n => n.toFixed(6)).join(', ')
    return [
      'Geometry island candidate (NOT identified):',
      `source: ${this.target.name} / ${[this.target.material].flat().map(m => m.name).join(', ')}`,
      `island ID (zero-based): ${island.id} of ${islands.length}`,
      `triangles: ${island.triangles.length}; source vertices: ${island.vertexCount}`,
      `local bounds min: ${fmt(island.bounds.min)}`,
      `local bounds max: ${fmt(island.bounds.max)}`,
      `local center (AABB, NOT a pivot): ${fmt(island.center)}`,
      `local size: ${fmt(island.size)}`,
      'Connectivity: exact shared positions (including UV/normal seams).',
      'Only the selected mesh is shown; orange includes occluded faces.',
      'A component may span multiple islands/materials; identity is unverified.',
    ].join('\n')
  }
  dispose() {
    this.disable()
    this.overlay.geometry.dispose()
    ;(this.overlay.material as MeshBasicMaterial).dispose()
  }
}

