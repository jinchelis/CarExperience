import { Mesh, MeshStandardMaterial, type Object3D, type Color } from 'three'
import type { CarState } from './CarState.ts'

/** Only the verified dedicated display/needle primitives, never broad interior materials. */
export class DashboardLighting {
  private entries: { mesh: Mesh; original: MeshStandardMaterial; material: MeshStandardMaterial; color: Color; intensity: number }[] = []
  constructor(root: Object3D) {
    for (const [name, materialName] of [['Object_24', 'int_display'], ['Object_25', 'int_needles']]) {
      const mesh = root.getObjectByName(name!)
      if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial) || mesh.material.name !== materialName) continue
      const original = mesh.material, material = original.clone()
      this.entries.push({ mesh, original, material, color: original.color.clone(), intensity: original.emissiveIntensity })
      mesh.material = material
    }
  }
  get status() { return `${this.entries.length}/2 verified emissive meshes; needle geometry uses shared illumination material; button: unverified` }
  update(state: CarState) {
    const power = state.dashboardPower
    for (const entry of this.entries) {
      entry.material.color.copy(entry.color).multiplyScalar(0.18 + 0.82 * power)
      entry.material.emissiveIntensity = entry.intensity * power
    }
  }
  dispose() {
    for (const entry of this.entries) { entry.mesh.material = entry.original; entry.material.dispose() }
    this.entries = []
  }
}
