import { Mesh, MeshStandardMaterial, Object3D, PointLight, SpotLight, Vector3, type BufferGeometry, type Material } from 'three'
import { analyzeIslands } from '../debug/GeometryIslands.ts'
import { subsetGeometry, retainInspectionGeometry } from './SteeringAssembly.ts'
import type { CarState } from './CarState.ts'

type FunctionName = 'coverFront' | 'coverRear' | 'coverReverse' | 'head' | 'frontSignal' | 'rearSignal' | 'daylight' | 'tail' | 'tailRun' | 'brake' | 'reverse'
const specs: [string, string, FunctionName, number, number][] = [
  ['Object_29', 'head', 'head', 2, 360], ['Object_30', 'material_19', 'daylight', 20, 80],
  ['Object_31', 'run_2', 'frontSignal', 26, 156], ['Object_33', 'tail', 'tail', 2, 112],
  ['Object_34', 'tail_run', 'tailRun', 2, 50], ['Object_35', 'break', 'brake', 1, 26],
  ['Object_36', 'revers', 'reverse', 2, 364], ['Object_37', 'signal', 'rearSignal', 2, 56],
]
interface Lamp { kind: FunctionName; side: 'left' | 'right' | 'center'; mesh: Mesh; material: MeshStandardMaterial; original: MeshStandardMaterial; beam?: SpotLight; spill?: PointLight }
export class ExteriorLights {
  readonly lamps: Lamp[] = []
  readonly options = { headlightIntensity: 1, emissiveIntensity: 65, beamIntensity: 6000, beamDistance: 45, ledIntensity: 3, tailIntensity: 1.1 }
  private sources: { mesh: Mesh; geometry: BufferGeometry; material: Material | Material[]; remainder: BufferGeometry }[] = []
  constructor(root: Object3D) {
    // Validate every source before changing any runtime geometry.
    for (const [name, materialName, islands, triangles] of [['Object_10', 'tail_gls', 7, 1539], ['Object_9', 'glasses', 13, 1198]] as const) {
      const mesh = root.getObjectByName(name)
      if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial) || mesh.material.name !== materialName || mesh.geometry.groups.length || Object.keys(mesh.geometry.morphAttributes).length || 'isSkinnedMesh' in mesh) throw Error(`Unsupported lamp cover ${name}`)
      const analysis = analyzeIslands(mesh.geometry)
      if (analysis.islands.length !== islands || analysis.triangleIsland.length !== triangles) throw Error(`Lamp cover topology changed: ${name}`)
    }
    const inputs = specs.map(([name, materialName, kind, count, triangles]) => {
      const mesh = root.getObjectByName(name)
      if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial) || mesh.material.name !== materialName || mesh.geometry.groups.length || Object.keys(mesh.geometry.morphAttributes).length || 'isSkinnedMesh' in mesh) throw Error(`Unsupported light source ${name}`)
      const analysis = analyzeIslands(mesh.geometry)
      if (analysis.islands.length !== count || analysis.triangleIsland.length !== triangles) throw Error(`Light topology changed: ${name}`)
      return { mesh, analysis, kind }
    })
    for (const { mesh, analysis, kind } of inputs) {
      const geometry = mesh.geometry, original = mesh.material as MeshStandardMaterial
      const sides = new Map<Lamp['side'], number[]>()
      for (const island of analysis.islands) {
        // +Z is nose, +X is driver's left; verified with cockpit/steering location.
        const side = kind === 'brake' || kind === 'reverse' ? 'center' : island.center.x > 0 ? 'left' : 'right'
        if (!sides.has(side)) sides.set(side, [])
        sides.get(side)!.push(...island.triangles)
      }
      const remainder = subsetGeometry(geometry, [])
      this.sources.push({ mesh, geometry, material: mesh.material, remainder })
      retainInspectionGeometry(mesh, geometry); mesh.geometry = remainder
      for (const [side, triangles] of sides) {
        const material = original.clone(), lampMesh = new Mesh(subsetGeometry(geometry, triangles), material)
        lampMesh.name = `${kind}_${side}`; lampMesh.castShadow = false; lampMesh.receiveShadow = mesh.receiveShadow
        mesh.add(lampMesh)
        const lamp: Lamp = { kind, side, mesh: lampMesh, material, original }
        if (kind === 'head') {
          const center = lampMesh.geometry.boundingBox!.getCenter(new Vector3())
          const beam = new SpotLight(0xf4f6ff, this.options.beamIntensity, this.options.beamDistance, 0.28, 1, 2)
          beam.name = `HeadlightBeam_${side}`; beam.position.copy(center).add(new Vector3(0, 0, 0.03))
          beam.target.position.copy(center).add(new Vector3(0, -0.7, 10))
          mesh.add(beam, beam.target); lamp.beam = beam
          const spill = new PointLight(0xf4f6ff, 3, 0.5, 2)
          spill.name = `ProjectorHousingLight_${side}`
          spill.position.copy(center).add(new Vector3(0, 0, 0.08))
          mesh.add(spill); lamp.spill = spill
        }
        this.lamps.push(lamp)
      }
    }
    this.addCovers(root, 'Object_10', 'tail_gls')
    this.addCovers(root, 'Object_9', 'glasses')
  }
  private addCovers(root: Object3D, name: string, materialName: string) {
    const mesh = root.getObjectByName(name)
    if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial) || mesh.material.name !== materialName) throw Error('Lamp cover source changed')
    const geometry = mesh.geometry, analysis = analyzeIslands(geometry), original = mesh.material
    if (analysis.islands.length !== (name === 'Object_10' ? 7 : 13) || analysis.triangleIsland.length !== (name === 'Object_10' ? 1539 : 1198)) throw Error('Lamp cover topology changed')
    const selected = name === 'Object_10' ? [0, 1, 2, 3, 6] : [4, 5, 6, 7, 8, 9], removed = new Set(selected.flatMap(i => analysis.islands[i]!.triangles))
    const remainder = subsetGeometry(geometry, Array.from({ length: analysis.triangleIsland.length }, (_, i) => i).filter(i => !removed.has(i)))
    this.sources.push({ mesh, geometry, material: original, remainder }); mesh.geometry = remainder; retainInspectionGeometry(mesh, geometry)
    for (const id of selected) {
      const island = analysis.islands[id]!, material = original.clone(), lampMesh = new Mesh(subsetGeometry(geometry, island.triangles), material)
      const kind = name === 'Object_9' ? 'coverFront' : id === 6 ? 'coverReverse' : id < 2 ? 'coverRear' : 'coverFront'
      const side = name === 'Object_10' && id === 6 ? 'center' : island.center.x > 0 ? 'left' : 'right'
      lampMesh.name = `${kind}_${side}`; mesh.add(lampMesh)
      this.lamps.push({ kind, side, mesh: lampMesh, material, original })
    }
  }
  update(state: CarState) {
    for (const lamp of this.lamps) {
      const m = lamp.material, o = lamp.original
      m.color.copy(o.color); m.emissive.copy(o.emissive); m.emissiveMap = o.emissiveMap
      let intensity = 0
      if (lamp.kind === 'head' || lamp.kind === 'daylight') { m.emissive.set(0xf4f6ff); intensity = state.headlights ? this.options.headlightIntensity * (lamp.kind === 'head' ? this.options.emissiveIntensity : this.options.ledIntensity) : 0 }
      if (lamp.kind === 'frontSignal' || lamp.kind === 'rearSignal') {
        const active = state.blinkOn && (state.hazardLights || (lamp.side === 'left' ? state.leftIndicator : state.rightIndicator))
        // Upper headlamp LED strips are dual-purpose: restrained white position light, amber signal priority.
        m.emissiveMap = o.map; m.emissive.set(active ? 0xff7900 : 0xffffff)
        intensity = active ? 2 : lamp.kind === 'frontSignal' && state.headlights ? 0.6 * this.options.headlightIntensity : 0
      }
      if (lamp.kind === 'tail' || lamp.kind === 'tailRun') { m.emissive.set(0xff1605); intensity = state.brakeLights && lamp.kind === 'tail' ? 2 : state.headlights ? this.options.tailIntensity : 0 }
      if (lamp.kind === 'brake') { m.emissive.set(0xff1605); intensity = state.brakeLights ? 2 : 0 }
      if (lamp.kind === 'reverse') { m.emissive.set(0xffffff); intensity = state.reverseLights ? 1.25 : 0 }
      if (lamp.kind.startsWith('cover')) {
        const signal = state.blinkOn && (state.hazardLights || (lamp.side === 'left' ? state.leftIndicator : state.rightIndicator))
        const active = lamp.kind === 'coverFront' ? state.headlights || signal : lamp.kind === 'coverRear' ? state.headlights || state.brakeLights || signal : state.reverseLights
        // Exported black transmission tint absorbs underlying emitters. Clear only active exterior covers.
        if (active) m.color.set(0xffffff)
      }
      m.emissiveIntensity = intensity
      if (lamp.beam) {
        lamp.beam.visible = state.headlights
        lamp.beam.intensity = this.options.beamIntensity * this.options.headlightIntensity
        lamp.beam.distance = this.options.beamDistance
      }
      if (lamp.spill) { lamp.spill.visible = state.headlights; lamp.spill.intensity = 3 * this.options.headlightIntensity }
    }
  }
  get debugText() { return 'Lights: Object_29 projectors; 30 lower white LEDs; 31 front LED/signal strips; 33/34 rear red; 35 high brake; 36 reverse; 37 rear signals. Left = +X.' }
  dispose() {
    for (const lamp of this.lamps) { lamp.mesh.removeFromParent(); lamp.mesh.geometry.dispose(); lamp.material.dispose(); if (lamp.spill) { lamp.spill.removeFromParent(); lamp.spill.dispose() } if (lamp.beam) { lamp.beam.target.removeFromParent(); lamp.beam.removeFromParent(); lamp.beam.dispose() } }
    for (const source of this.sources) { source.mesh.geometry = source.geometry; source.mesh.material = source.material; source.remainder.dispose(); retainInspectionGeometry(source.mesh) }
    this.lamps.length = 0; this.sources = []
  }
}
