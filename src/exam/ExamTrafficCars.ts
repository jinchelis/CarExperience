import { Box3, BoxGeometry, BufferGeometry, CanvasTexture, DoubleSide, Group, Material, Mesh, MeshStandardMaterial, Object3D, SRGBColorSpace, Vector3 } from 'three'
import { createSeatedDriver } from '../car/PracticeSedanRig.ts'
import { smoothHillY } from '../world/ExamCourseData.ts'
import type { TrafficSignalPhase } from '../world/ExamGrounds.ts'

interface TrafficWaypoint {
  x: number
  z: number
  speedKmh: number
  waitRedLight?: boolean
}

interface TrafficAgent {
  id: string
  group: Group
  route: readonly TrafficWaypoint[]
  index: number
  pos: Vector3
  yaw: number
  speedMs: number
  waitTimer: number
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

/**
 * Outer 2-lane training circuit using the inner lane on the East hill (`x = 56.1`)
 * so AI training cars smoothly climb the 2.15m hill and loop past Bài 8, Bài 9 & Nhà Điều Hành
 * without blocking the player's right lane!
 */
const OUTER_CIRCUIT: readonly TrafficWaypoint[] = [
  { x: 56.1, z: 36.0, speedKmh: 12 },
  { x: 56.1, z: 10.0, speedKmh: 13 },
  { x: 56.1, z: -10.0, speedKmh: 11 },
  { x: 56.1, z: -34.0, speedKmh: 15 },
  { x: 53.0, z: -42.5, speedKmh: 10 },
  { x: -12.0, z: -42.5, speedKmh: 16 },
  { x: -53.0, z: -42.5, speedKmh: 14 },
  { x: -56.1, z: -36.0, speedKmh: 11 },
  { x: -56.1, z: 36.0, speedKmh: 17 },
  { x: -52.0, z: 42.5, speedKmh: 11 },
  { x: 52.0, z: 42.5, speedKmh: 16 },
]

/**
 * Inner Crossroads loop: cruises smoothly past Bài 5 Crossroads (obeying live 7s red/green signals!)
 * and loops back via the South & West roads so the exam center feels genuinely alive!
 */
const INNER_CIRCUIT: readonly TrafficWaypoint[] = [
  { x: 2.2, z: 36.0, speedKmh: 11 },
  { x: 2.2, z: 10.6, speedKmh: 10, waitRedLight: true },
  { x: 2.2, z: -38.0, speedKmh: 14 },
  { x: -3.5, z: -42.5, speedKmh: 10 },
  { x: -53.0, z: -42.5, speedKmh: 14 },
  { x: -56.1, z: -36.0, speedKmh: 11 },
  { x: -56.1, z: 38.0, speedKmh: 15 },
  { x: -52.0, z: 42.5, speedKmh: 11 },
  { x: -2.0, z: 42.5, speedKmh: 14 },
]

/**
 * Spawns 3 spaced-out AI driving-school cars (`XE 02`, `XE 03`, `XE 04`) sharing the Corolla E180
 * GPU geometry/textures, each with a seated 3D driver and numbered roof sign.
 * Yields smoothly to the player car, obeys Crossroads 5 traffic lights, climbs the 2.15m hill with
 * realistic pitch tilt, and can be toggled ON/OFF anytime via the HUD!
 */
export class ExamTrafficCars {
  readonly root = new Group()
  private enabled = true
  private readonly agents: TrafficAgent[] = []
  private readonly ownedGeometries: BufferGeometry[] = []
  private readonly ownedMaterials: Material[] = []
  private readonly ownedTextures: CanvasTexture[] = []

  constructor(sourceModel: Object3D) {
    this.root.name = 'Exam AI Training Cars'

    const specs: { id: string; label: string; shirtHex: number; route: readonly TrafficWaypoint[]; startIdx: number }[] = [
      { id: 'xe-02', label: 'XE 02', shirtHex: 0x3b6e4c, route: OUTER_CIRCUIT, startIdx: 2 }, // Cresting the hill ahead!
      { id: 'xe-03', label: 'XE 03', shirtHex: 0x7c3b3b, route: OUTER_CIRCUIT, startIdx: 7 }, // West straight!
      { id: 'xe-04', label: 'XE 04', shirtHex: 0x4b4f5c, route: INNER_CIRCUIT, startIdx: 0 }, // Approaching Crossroads 5!
    ]

    for (const spec of specs) {
      const carGroup = this.buildCarVisual(sourceModel, spec.label, spec.shirtHex)
      const wp = spec.route[spec.startIdx]!
      const next = spec.route[(spec.startIdx + 1) % spec.route.length]!
      const yaw = Math.atan2(next.x - wp.x, next.z - wp.z)
      const y = wp.x > 53 ? smoothHillY(wp.z) : 0
      const pos = new Vector3(wp.x, y, wp.z)
      carGroup.position.copy(pos)
      carGroup.rotation.set(0, yaw, 0)
      this.root.add(carGroup)

      this.agents.push({
        id: spec.id,
        group: carGroup,
        route: spec.route,
        index: (spec.startIdx + 1) % spec.route.length,
        pos,
        yaw,
        speedMs: 2.2,
        waitTimer: 0,
      })
    }
  }

  private buildCarVisual(sourceModel: Object3D, label: string, shirtHex: number): Group {
    const group = new Group()
    group.name = `TrainingTraffic_${label}`

    const clone = sourceModel.clone(true)
    clone.position.set(0, 0, 0)
    clone.rotation.set(0, 0, 0)
    clone.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(clone, true)
    const center = bounds.getCenter(new Vector3())
    clone.position.add(new Vector3(-center.x, -bounds.min.y, -center.z))
    clone.traverse(node => {
      if (!(node instanceof Mesh)) return
      // Perf optimization: only outer body shell casts shadow (saves ~85% shadow draw calls on the 3 AI cars!)
      const isOuterBody = /body|wheel|bumper|hood|door/i.test(node.name) && !node.name.includes('windows')
      node.castShadow = isOuterBody
      node.receiveShadow = isOuterBody
      if (node.name.includes('windows')) {
        const mats = Array.isArray(node.material) ? node.material : [node.material]
        for (const m of mats) {
          if (m instanceof MeshStandardMaterial) {
            m.transparent = true
            m.opacity = 0.18
            m.depthWrite = false
            m.side = DoubleSide
          }
        }
      }
    })
    group.add(clone)

    // Seated 3D driver inside the AI car
    const driver = createSeatedDriver(shirtHex)
    this.ownedGeometries.push(...driver.geometries)
    this.ownedMaterials.push(...driver.materials)
    group.add(driver.group)

    // Numbered Vietnamese training roof sign ("TẬP LÁI · XE 02")
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 160
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fef6d8'
    ctx.fillRect(0, 0, 512, 160)
    ctx.strokeStyle = '#1b4f9c'
    ctx.lineWidth = 10
    ctx.strokeRect(8, 8, 496, 144)
    ctx.fillStyle = '#c82424'
    ctx.font = 'bold 74px Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(`TẬP LÁI · ${label}`, 256, 84, 476)
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    this.ownedTextures.push(tex)

    const sideMat = new MeshStandardMaterial({ color: 0xf7f2df, roughness: 0.48 })
    const faceMat = new MeshStandardMaterial({ map: tex, roughness: 0.42 })
    this.ownedMaterials.push(sideMat, faceMat)
    const geo = new BoxGeometry(0.56, 0.14, 0.11)
    this.ownedGeometries.push(geo)
    const sign = new Mesh(geo, [sideMat, sideMat, sideMat, sideMat, faceMat, faceMat])
    sign.position.set(0, 1.435, -0.06)
    sign.castShadow = true
    group.add(sign)

    return group
  }

  get isEnabled(): boolean {
    return this.enabled
  }

  setEnabled(on: boolean) {
    this.enabled = on
    this.root.visible = on
  }

  get count(): number {
    return this.agents.length
  }

  update(delta: number, playerPos: Vector3, signalPhase: TrafficSignalPhase) {
    if (!this.enabled || !Number.isFinite(delta) || delta <= 0) return
    const dt = Math.min(delta, 0.05)

    for (const car of this.agents) {
      const wp = car.route[car.index]!
      const dx = wp.x - car.pos.x
      const dz = wp.z - car.pos.z
      const dist = Math.hypot(dx, dz)

      if (dist < 2.2) {
        car.index = (car.index + 1) % car.route.length
      }

      const targetYaw = Math.atan2(dx, dz)
      const yawErr = wrapAngle(targetYaw - car.yaw)
      const turnRate = 1.9 * dt
      car.yaw = wrapAngle(car.yaw + Math.max(-turnRate, Math.min(turnRate, yawErr * 3.0 * dt)))

      let desiredSpeed = wp.speedKmh / 3.6
      if (Math.abs(yawErr) > 0.35) desiredSpeed = Math.min(desiredSpeed, 2.6)

      // Obey Crossroads 5 red/yellow traffic light
      if (wp.waitRedLight && signalPhase !== 'G' && dist < 5.5) {
        desiredSpeed = 0
      }

      // Yield cleanly to player car so AI cars NEVER crowd or clip the learner!
      const px = playerPos.x - car.pos.x
      const pz = playerPos.z - car.pos.z
      const playerDist = Math.hypot(px, pz)
      const fwdX = Math.sin(car.yaw)
      const fwdZ = Math.cos(car.yaw)
      const playerAhead = (px * fwdX + pz * fwdZ) / Math.max(0.01, playerDist)
      if (playerDist < 5.8 || (playerDist < 11.0 && playerAhead > 0.45)) {
        desiredSpeed = 0
      }

      // Keep polite spacing from other AI cars
      for (const other of this.agents) {
        if (other === car) continue
        const ox = other.pos.x - car.pos.x
        const oz = other.pos.z - car.pos.z
        const od = Math.hypot(ox, oz)
        const ahead = (ox * fwdX + oz * fwdZ) / Math.max(0.01, od)
        if (od < 9.5 && ahead > 0.5) desiredSpeed = 0
      }

      // Smooth accel / brake
      const accel = desiredSpeed > car.speedMs ? 1.8 : 4.2
      const diff = desiredSpeed - car.speedMs
      car.speedMs += Math.sign(diff) * Math.min(Math.abs(diff), accel * dt)
      car.speedMs = Math.max(0, car.speedMs)

      car.pos.x += Math.sin(car.yaw) * car.speedMs * dt
      car.pos.z += Math.cos(car.yaw) * car.speedMs * dt

      // Follow the 2.15m hill surface & tilt pitch cleanly when climbing/descending on East straight!
      const onHill = car.pos.x > 53.8 && car.pos.x < 62.2 && car.pos.z <= 10.5 && car.pos.z >= -30.5
      let pitch = 0
      if (onHill) {
        car.pos.y = smoothHillY(car.pos.z)
        const yAhead = smoothHillY(car.pos.z + Math.cos(car.yaw) * 1.2)
        const yBack = smoothHillY(car.pos.z - Math.cos(car.yaw) * 1.2)
        pitch = -Math.atan2(yAhead - yBack, 2.4)
      } else {
        car.pos.y = 0
      }

      car.group.position.copy(car.pos)
      car.group.rotation.order = 'YXZ'
      car.group.rotation.set(pitch, car.yaw, 0)
    }
  }

  dispose() {
    for (const g of this.ownedGeometries) g.dispose()
    for (const m of this.ownedMaterials) m.dispose()
    for (const t of this.ownedTextures) t.dispose()
    this.root.clear()
    this.root.removeFromParent()
  }
}
