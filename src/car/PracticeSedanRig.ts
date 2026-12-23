import { Box3, BoxGeometry, BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group, Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, SpotLight, SRGBColorSpace, Vector3 } from 'three'
import type { CarState } from './CarState.ts'
import { viosSpec } from './DrivingConfig.ts'
import { LiveMirrors } from './LiveMirrors.ts'

export interface WheelRenderPose {
  length: number
  steer: number
  rotation: number
  contact: boolean
}

/**
 * Rigs the 2014 Toyota Corolla E180 EU (`practice_sedan.glb`) into an authentic
 * Vietnam B-class driving-school sedan:
 * - Centers & grounds the body (facing +Z, wheels resting at y = 0).
 * - Splits the combined wheel mesh into 4 independent animated wheels (FL/FR/RL/RR).
 * - Re-pivots the steering wheel to rotate ±540° (1.5 turns each side) around its real column axis.
 * - Makes windows crisp & clear for Cockpit sightlines.
 * - Mounts a roof "TẬP LÁI" magnetic sign, functional headlights/brake/reverse/turn lamps, and LiveMirrors.
 */
export class PracticeSedanRig {
  readonly root = new Group()
  readonly mirrors = new LiveMirrors()
  /** Driver eye point in `root` local coordinates (calibrated for clear hood, A-pillars & both wing mirrors). */
  readonly cockpitEye = new Vector3(.355, 1.13, -.04)

  private readonly wheelPivots: { steer: Group; spin: Group; restY: number }[] = []
  private readonly steeringPivot = new Group()
  private readonly steeringAxis = new Vector3(0, Math.sin(21 * Math.PI / 180), Math.cos(21 * Math.PI / 180)).normalize()
  private readonly headBeams: SpotLight[] = []
  private readonly lampMats: {
    head: MeshStandardMaterial
    brake: MeshStandardMaterial
    reverse: MeshStandardMaterial
    leftSig: MeshStandardMaterial
    rightSig: MeshStandardMaterial
  }
  private readonly ownedGeometries: BufferGeometry[] = []
  private readonly ownedMaterials: Material[] = []
  private readonly ownedTextures: CanvasTexture[] = []

  constructor(model: Object3D) {
    this.root.name = 'Practice Sedan (Corolla E180 / B-Class Trainer)'

    // 1. Measure & center the imported model so wheels rest cleanly at y = 0 and X/Z centered
    model.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(model, true)
    const center = bounds.getCenter(new Vector3())
    const offset = new Vector3(-center.x, -bounds.min.y, -center.z)
    model.position.add(offset)
    model.updateMatrixWorld(true)
    this.root.add(model)

    // 2. Tune materials: clear cockpit glass, hide baked mirror glass behind live mirrors, enable shadows
    model.traverse(node => {
      if (!(node instanceof Mesh)) return
      node.castShadow = true
      node.receiveShadow = true
      if (node.name.includes('windows')) {
        const mats = Array.isArray(node.material) ? node.material : [node.material]
        for (const m of mats) {
          if (m instanceof MeshStandardMaterial) {
            m.transparent = true
            m.opacity = 0.20
            m.roughness = 0.08
            m.metalness = 0.1
            m.depthWrite = false
            m.side = DoubleSide
          }
        }
        node.castShadow = false
      }
    })

    // 3. Split combined wheel meshes into 4 animated wheel assemblies (FL, FR, RL, RR)
    this.splitWheels(model)

    // 4. Re-pivot steering wheel around its exact center for ±540° rotation
    this.rigSteeringWheel(model)

    // 5. Add roof "TẬP LÁI" driving-school sign
    this.addDrivingSchoolSign()

    // 6. Add functional exterior lighting (headlight beams, brake, reverse, left/right indicators)
    this.lampMats = this.addExteriorLamps()

    // 7. Attach live cockpit mirrors
    this.root.add(this.mirrors.root)
  }

  private splitWheels(model: Object3D) {
    const wheelsNode = model.getObjectByName('corolla_e180_wheels')
    const specs = viosSpec.wheels // [FL (+X,+Z), FR (-X,+Z), RL (+X,-Z), RR (-X,-Z)]

    for (const w of specs) {
      const steer = new Group()
      steer.name = `WheelSteer_${w.id}`
      steer.position.set(w.x, w.y, w.z)
      const spin = new Group()
      spin.name = `WheelSpin_${w.id}`
      steer.add(spin)
      this.root.add(steer)
      this.wheelPivots.push({ steer, spin, restY: w.y })
    }

    if (!wheelsNode) return
    this.root.updateMatrixWorld(true)
    const invRoot = this.root.matrixWorld.clone().invert()
    const v = new Vector3()
    const n = new Vector3()

    wheelsNode.traverse(node => {
      if (!(node instanceof Mesh)) return
      const src = node.geometry
      const posAttr = src.getAttribute('position')
      if (!posAttr) return
      const normAttr = src.getAttribute('normal')
      const uvAttr = src.getAttribute('uv')
      const index = src.getIndex()
      const triCount = index ? index.count / 3 : posAttr.count / 3
      const toRoot = node.matrixWorld.clone().premultiply(invRoot)
      const normalMat = toRoot.clone().extractRotation(toRoot)

      const buckets: { pos: number[]; norm: number[]; uv: number[] }[] = specs.map(() => ({ pos: [], norm: [], uv: [] }))
      const triPts = [new Vector3(), new Vector3(), new Vector3()]

      for (let t = 0; t < triCount; t++) {
        const i0 = index ? index.getX(t * 3) : t * 3
        const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1
        const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2
        const ids = [i0, i1, i2]
        let cx = 0, cz = 0
        for (let k = 0; k < 3; k++) {
          triPts[k]!.fromBufferAttribute(posAttr, ids[k]!).applyMatrix4(toRoot)
          cx += triPts[k]!.x
          cz += triPts[k]!.z
        }
        cx /= 3; cz /= 3
        // Quadrant index matches specs order: 0=FL(+,+), 1=FR(-,+), 2=RL(+,-), 3=RR(-,-)
        const qIdx = (cz >= 0 ? 0 : 2) + (cx >= 0 ? 0 : 1)
        const bucket = buckets[qIdx]!
        const wSpec = specs[qIdx]!
        for (let k = 0; k < 3; k++) {
          const p = triPts[k]!
          bucket.pos.push(p.x - wSpec.x, p.y - wSpec.y, p.z - wSpec.z)
          if (normAttr) {
            n.fromBufferAttribute(normAttr, ids[k]!).applyMatrix4(normalMat).normalize()
            bucket.norm.push(n.x, n.y, n.z)
          }
          if (uvAttr) {
            bucket.uv.push(uvAttr.getX(ids[k]!), uvAttr.getY(ids[k]!))
          }
        }
      }

      buckets.forEach((b, qIdx) => {
        if (!b.pos.length) return
        const geom = new BufferGeometry()
        geom.setAttribute('position', new Float32BufferAttribute(b.pos, 3))
        if (b.norm.length) geom.setAttribute('normal', new Float32BufferAttribute(b.norm, 3))
        else geom.computeVertexNormals()
        if (b.uv.length) geom.setAttribute('uv', new Float32BufferAttribute(b.uv, 2))
        this.ownedGeometries.push(geom)
        const part = new Mesh(geom, node.material)
        part.castShadow = true
        part.receiveShadow = true
        this.wheelPivots[qIdx]!.spin.add(part)
      })
    })

    wheelsNode.visible = false
    // Prevent unused original wheel meshes from rendering
    v.set(0, 0, 0)
  }

  private rigSteeringWheel(model: Object3D) {
    const wheel = model.getObjectByName('corolla_e180_steering_wheel')
    if (!wheel) return
    this.root.updateMatrixWorld(true)
    const box = new Box3().setFromObject(wheel, true)
    const pivotWorld = box.getCenter(new Vector3())
    const invRoot = this.root.matrixWorld.clone().invert()
    const pivotLocal = pivotWorld.clone().applyMatrix4(invRoot)

    this.steeringPivot.name = 'SteeringWheelPivot'
    this.steeringPivot.position.copy(pivotLocal)
    this.root.add(this.steeringPivot)
    this.steeringPivot.updateMatrixWorld(true)
    // Attach preserves world transform of the steering wheel while reparenting under the centered pivot
    this.steeringPivot.attach(wheel)
  }

  private addDrivingSchoolSign() {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 160
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#f6f7f9'
    ctx.fillRect(0, 0, 512, 160)
    ctx.strokeStyle = '#1b4f9c'
    ctx.lineWidth = 10
    ctx.strokeRect(8, 8, 496, 144)
    ctx.fillStyle = '#c82424'
    ctx.font = 'bold 82px Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('TẬP LÁI', 256, 84)
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    this.ownedTextures.push(tex)

    const sideMat = new MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.45 })
    const faceMat = new MeshStandardMaterial({ map: tex, roughness: 0.4, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.15 })
    this.ownedMaterials.push(sideMat, faceMat)
    const geo = new BoxGeometry(0.46, 0.13, 0.11)
    this.ownedGeometries.push(geo)
    const sign = new Mesh(geo, [sideMat, sideMat, sideMat, sideMat, faceMat, faceMat])
    sign.name = 'TapLaiRoofSign'
    sign.position.set(0, 1.435, -0.06)
    sign.castShadow = true
    this.root.add(sign)
  }

  private addExteriorLamps() {
    const head = new MeshStandardMaterial({ color: 0xeef6ff, emissive: 0xfff4df, emissiveIntensity: 0, roughness: 0.2 })
    const brake = new MeshStandardMaterial({ color: 0x701414, emissive: 0xff2218, emissiveIntensity: 0, roughness: 0.25 })
    const reverse = new MeshStandardMaterial({ color: 0xdce4ea, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.2 })
    const leftSig = new MeshStandardMaterial({ color: 0x995510, emissive: 0xffa61a, emissiveIntensity: 0, roughness: 0.25 })
    const rightSig = new MeshStandardMaterial({ color: 0x995510, emissive: 0xffa61a, emissiveIntensity: 0, roughness: 0.25 })
    this.ownedMaterials.push(head, brake, reverse, leftSig, rightSig)

    // Real road-illuminating headlight beams (enabled when carState.headlights is true; no floating bumper strips)
    for (const side of [0.60, -0.60]) {
      const spot = new SpotLight(0xfff5e4, 0, 42, Math.PI * 0.28, 0.55, 1.4)
      spot.position.set(side, 0.70, 2.02)
      spot.target.position.set(side * 0.6, 0.05, 18)
      this.root.add(spot, spot.target)
      this.headBeams.push(spot)
    }

    return { head, brake, reverse, leftSig, rightSig }
  }

  update(state: CarState, wheelPoses: readonly WheelRenderPose[]) {
    // 1. Update 4 animated wheels from Rapier suspension/steer/spin
    for (let i = 0; i < Math.min(this.wheelPivots.length, wheelPoses.length); i++) {
      const pivot = this.wheelPivots[i]!
      const pose = wheelPoses[i]!
      const compression = viosSpec.rest - pose.length
      pivot.steer.position.y = pivot.restY + compression
      pivot.steer.rotation.y = pose.steer
      pivot.spin.rotation.x = pose.rotation
    }

    // 2. Rotate steering wheel ±540° (±1.5 full turns) around column axis
    const wheelAngleRad = -state.steering * (viosSpec.steeringWheelMaxDeg * Math.PI / 180)
    this.steeringPivot.quaternion.setFromAxisAngle(this.steeringAxis, wheelAngleRad)

    // 3. Update exterior lights
    this.lampMats.head.emissiveIntensity = state.headlights ? 2.4 : 0
    for (const beam of this.headBeams) beam.intensity = state.headlights ? 16 : 0
    this.lampMats.brake.emissiveIntensity = state.brakeLights ? 2.8 : (state.headlights ? 0.55 : 0)
    this.lampMats.reverse.emissiveIntensity = state.reverseLights ? 2.5 : 0
    this.lampMats.leftSig.emissiveIntensity = (state.leftIndicator || state.hazardLights) && state.blinkOn ? 3.0 : 0
    this.lampMats.rightSig.emissiveIntensity = (state.rightIndicator || state.hazardLights) && state.blinkOn ? 3.0 : 0
  }

  dispose() {
    this.mirrors.dispose()
    for (const g of this.ownedGeometries) g.dispose()
    for (const m of this.ownedMaterials) m.dispose()
    for (const t of this.ownedTextures) t.dispose()
    this.root.removeFromParent()
  }
}

/** Tiny dummy export so MeshBasicMaterial stays clean if extended later. */
export const _unusedRef = MeshBasicMaterial
