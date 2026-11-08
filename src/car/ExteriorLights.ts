import { DataTexture, LinearFilter, MathUtils, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, SpotLight, Vector3, type BufferGeometry, type Material } from 'three'
import { analyzeIslands } from '../debug/GeometryIslands.ts'
import { subsetGeometry, retainInspectionGeometry } from './SteeringAssembly.ts'
import type { CarState } from './CarState.ts'
import type { DoorAssembly } from './DoorAssembly.ts'

type FunctionName = 'coverFront' | 'coverRear' | 'coverReverse' | 'coverSignal' | 'head' | 'frontSignal' | 'rearSignal' | 'mirrorSignal' | 'daylight' | 'tail' | 'tailRun' | 'brake' | 'reverse'
const white = 0xfffaf5
const amber = 0xff6400

/** Shared low-beam mask. The upper edge cuts off near the horizon and the
 * bottom feathers out to keep the road directly in front of the car subdued. */
function createLowBeamMask() {
  const size = 64, pixels = new Uint8Array(size * size * 4)
  for (let row = 0; row < size; row++) {
    const y = 2 * row / (size - 1) - 1
    const height = MathUtils.smoothstep(y, -.92, -.27) * (1 - MathUtils.smoothstep(y, .08, .28))
    for (let column = 0; column < size; column++) {
      const x = Math.abs(2 * column / (size - 1) - 1)
      const value = Math.round(255 * height * (1 - MathUtils.smoothstep(x, .24, 1)))
      pixels.set([value, value, value, 255], 4 * (row * size + column))
    }
  }
  const mask = new DataTexture(pixels, size, size)
  mask.minFilter = mask.magFilter = LinearFilter
  mask.needsUpdate = true
  return mask
}
const specs: [string, string, FunctionName, number, number][] = [
  ['Object_29', 'head', 'head', 2, 360], ['Object_30', 'material_19', 'daylight', 20, 80],
  ['Object_31', 'run_2', 'frontSignal', 26, 156], ['Object_33', 'tail', 'tail', 2, 112],
  ['Object_34', 'tail_run', 'tailRun', 2, 50], ['Object_35', 'break', 'brake', 1, 26],
  ['Object_36', 'revers', 'reverse', 2, 364], ['Object_37', 'signal', 'rearSignal', 2, 56],
]
interface Lamp { kind: FunctionName; side: 'left' | 'right' | 'center'; mesh: Mesh; material: MeshStandardMaterial; original: MeshStandardMaterial; beam?: SpotLight }
export class ExteriorLights {
  readonly lamps: Lamp[] = []
  readonly options = { headlightIntensity: 1, emissiveIntensity: 52, beamIntensity: 340, beamDistance: 36, ledIntensity: 2.1, tailIntensity: .9 }
  private beamMask: DataTexture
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
    this.beamMask = createLowBeamMask()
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
        // These are already isolated optical surfaces. Use their whole area for emission
        // while keeping the original maps for diffuse detail.
        if (kind === 'frontSignal' || kind === 'rearSignal') material.emissiveMap = null
        lampMesh.name = `${kind}_${side}`; lampMesh.castShadow = false; lampMesh.receiveShadow = mesh.receiveShadow
        mesh.add(lampMesh)
        const lamp: Lamp = { kind, side, mesh: lampMesh, material, original }
        if (kind === 'head') {
          const center = lampMesh.geometry.boundingBox!.getCenter(new Vector3())
          const beam = new SpotLight(white, 0, this.options.beamDistance, .4, .85, 2)
          beam.name = `HeadlightBeam_${side}`
          beam.position.copy(center).add(new Vector3(0, 0, .12))
          beam.target.position.copy(beam.position).add(new Vector3(side === 'left' ? -.32 : .32, -1.5, 10))
          beam.map = this.beamMask
          mesh.add(beam, beam.target); lamp.beam = beam
        }
        this.lamps.push(lamp)
      }
    }
    this.addCovers(root, 'Object_10', 'tail_gls')
    this.addCovers(root, 'Object_9', 'glasses')
  }
  attachMirrors(assembly: DoorAssembly) {
    if (this.lamps.some(lamp => lamp.kind === 'mirrorSignal')) return
    const inputs = assembly.doors.map(door => {
      const mesh = door.mirrorLens
      if (!(mesh.material instanceof MeshStandardMaterial) || mesh.material.name !== 'glasses') throw Error('Missing gullwing mirror glass')
      return { mesh, original: mesh.material, side: door.side }
    })
    for (const { mesh, original, side } of inputs) {
      const material = original.clone()
      mesh.material = material
      this.lamps.push({ kind: 'mirrorSignal', side, mesh, material, original })
    }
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
      const kind = name === 'Object_9' && [4, 5, 7, 8].includes(id) ? 'coverSignal' : name === 'Object_10' && id === 6 ? 'coverReverse' : name === 'Object_10' && id < 2 ? 'coverRear' : 'coverFront'
      const side = name === 'Object_10' && id === 6 ? 'center' : island.center.x > 0 ? 'left' : 'right'
      lampMesh.name = `${kind}_${side}`; mesh.add(lampMesh)
      this.lamps.push({ kind, side, mesh: lampMesh, material, original })
    }
  }
  update(state: CarState) {
    const blink = state.blinkOn
    for (const lamp of this.lamps) {
      const m = lamp.material, o = lamp.original
      const selected = state.hazardLights || (lamp.side === 'left' ? state.leftIndicator : lamp.side === 'right' && state.rightIndicator)
      const signal = selected && blink
      m.color.copy(o.color); m.emissive.copy(o.emissive)
      let intensity = 0
      switch (lamp.kind) {
        case 'head':
        case 'daylight':
          m.emissive.set(white)
          if (state.headlights) intensity = this.options.headlightIntensity * (lamp.kind === 'head' ? this.options.emissiveIntensity : this.options.ledIntensity)
          break
        case 'frontSignal':
        case 'rearSignal':
          m.emissive.set(signal ? amber : white)
          intensity = signal ? 2.8 : lamp.kind === 'frontSignal' && state.headlights && !selected ? .6 * this.options.headlightIntensity : 0
          break
        case 'mirrorSignal':
        case 'coverSignal':
          m.opacity = signal ? .9 : o.opacity
          // The thin exporter glass otherwise blends the amber into bright body
          // reflections. Keep the shader path fixed and tint only these light guides.
          if (m instanceof MeshPhysicalMaterial && o instanceof MeshPhysicalMaterial) m.transmission = signal ? o.transmission * .4 : o.transmission
          if (signal) {
            m.color.set(0x944000)
            m.emissive.set(amber)
            intensity = lamp.kind === 'mirrorSignal' ? 1.8 : 1.2
          } else if (lamp.kind === 'coverSignal' && state.headlights) m.color.set(0xffffff)
          break
        case 'tail':
        case 'tailRun':
        case 'brake':
          m.emissive.set(0xff1605)
          intensity = state.brakeLights && lamp.kind !== 'tailRun' ? 3 : state.headlights && lamp.kind !== 'brake' ? this.options.tailIntensity : 0
          break
        case 'reverse':
          m.emissive.set(white)
          intensity = state.reverseLights ? 2 : 0
          break
        case 'coverFront':
        case 'coverRear':
        case 'coverReverse': {
          const clear = lamp.kind === 'coverFront' ? state.headlights || signal : lamp.kind === 'coverRear' ? state.headlights || state.brakeLights || signal : state.reverseLights
          if (clear) m.color.set(0xffffff)
          break
        }
      }
      m.emissiveIntensity = intensity
      if (lamp.beam) {
        // Keep the light count stable. Removing lights from the render list forces
        // Three to compile new variants of every lit shader on the first L press.
        lamp.beam.intensity = state.headlights ? this.options.beamIntensity * this.options.headlightIntensity : 0
        lamp.beam.distance = this.options.beamDistance
      }
    }
  }
  get debugText() { return 'Lights: Object_29 projectors; 30 lower white LEDs; 31 front LED/signal strips; 9 mirror repeaters; 33/34 rear red; 35 high brake; 36 reverse; 37 rear signals. Left = +X.' }
  dispose() {
    for (const lamp of this.lamps) {
      if (lamp.kind === 'mirrorSignal') lamp.mesh.material = lamp.original
      else { lamp.mesh.removeFromParent(); lamp.mesh.geometry.dispose() }
      lamp.material.dispose()
      if (lamp.beam) { lamp.beam.target.removeFromParent(); lamp.beam.removeFromParent(); lamp.beam.dispose() }
    }
    for (const source of this.sources) { source.mesh.geometry = source.geometry; source.mesh.material = source.material; source.remainder.dispose(); retainInspectionGeometry(source.mesh) }
    this.beamMask.dispose()
    this.lamps.length = 0; this.sources = []
  }
}
