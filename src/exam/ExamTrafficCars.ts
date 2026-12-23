import { Box3, BoxGeometry, BufferGeometry, CanvasTexture, DoubleSide, Group, Material, Mesh, MeshStandardMaterial, Object3D, SRGBColorSpace, Vector3 } from 'three'
import { createSeatedDriver } from '../car/PracticeSedanRig.ts'
import { sCurveControlPoints, smoothHillY } from '../world/ExamCourseData.ts'
import type { TrafficSignalPhase } from '../world/ExamGrounds.ts'

type ExamZoneId =
  | 'hill-start'
  | 'wheel-track-z'
  | 's-curve'
  | 'vertical-parking'
  | 'rail-crossing'
  | 'parallel-parking'

interface TrafficWaypoint {
  x: number
  z: number
  speedKmh: number
  waitRedLight?: boolean
  holdSec?: number
  signal?: 'left' | 'right' | 'none'
  /** Single-car exam station zone: AI cars queue politely before entering if occupied by player or another AI car! */
  zone?: ExamZoneId
}

interface TrafficAgent {
  id: string
  group: Group
  leftMat: MeshStandardMaterial
  rightMat: MeshStandardMaterial
  brakeMat: MeshStandardMaterial
  route: readonly TrafficWaypoint[]
  index: number
  pos: Vector3
  yaw: number
  speedMs: number
  holdTimer: number
  activeSignal?: 'left' | 'right'
  braking: boolean
}

interface ZoneBox {
  id: ExamZoneId
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

const EXAM_ZONES: readonly ZoneBox[] = [
  { id: 'hill-start', minX: 53.5, maxX: 62.5, minZ: -12.0, maxZ: 10.5 },
  { id: 'wheel-track-z', minX: 22.5, maxX: 44.5, minZ: -39.5, maxZ: 3.5 },
  { id: 's-curve', minX: -43.5, maxX: -8.5, minZ: -30.0, maxZ: -13.0 },
  { id: 'vertical-parking', minX: -43.0, maxX: -12.0, minZ: 20.0, maxZ: 40.0 },
  { id: 'rail-crossing', minX: -27.0, maxX: -12.0, minZ: -49.0, maxZ: -39.0 },
  { id: 'parallel-parking', minX: 9.0, maxX: 18.0, minZ: 17.5, maxZ: 36.5 },
]

function getZoneAt(x: number, z: number): ExamZoneId | undefined {
  for (const box of EXAM_ZONES) {
    if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ) return box.id
  }
  return undefined
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

/**
 * Full authentic 11-Station Vietnam Exam Circuit for AI Training Cars (`XE 02`, `XE 03`, `XE 04`):
 * Every AI car performs the REAL 11 stations (Start with left blinker -> Pedestrian stop -> Hill stop & 2.15m climb
 * -> Bài 4B Đôi đũa & Chữ Z -> Crossroads 5 -> Hậu Giang S-curve -> Bài 7B T-box -> Crossroads 5 left signal
 * -> Bài 8 Railway stop -> Bài 9 Speed change -> Bài 10B Parallel -> Bài 11 Finish right signal -> Admin Hall -> Start!)
 * AND queues politely outside any occupied station just like a real driving exam!
 */
function buildFullExamCircuit(): TrafficWaypoint[] {
  const sPts: TrafficWaypoint[] = sCurveControlPoints.map(([x, z]) => ({
    x,
    z,
    speedKmh: 8.5,
    zone: 's-curve',
  }))
  return [
    // Bài 1 Start -> Bài 2 Pedestrian stop -> Bài 3 Hill 2.15m stop & climb
    { x: 59.8, z: 34.0, speedKmh: 10, signal: 'left' },
    { x: 59.8, z: 22.0, speedKmh: 8, signal: 'none', holdSec: 1.4 },
    { x: 59.8, z: 11.5, speedKmh: 12 },
    { x: 59.8, z: 1.0, speedKmh: 8, zone: 'hill-start', holdSec: 1.8 },
    { x: 59.8, z: -14.0, speedKmh: 13, zone: 'hill-start' },
    { x: 59.8, z: -38.5, speedKmh: 16 },
    // Bài 4B Đôi đũa & Chữ Z (canh vai vạch trắng x=27.6 -> rẽ trái!)
    { x: 55.5, z: -44.2, speedKmh: 10 },
    { x: 27.6, z: -44.2, speedKmh: 12 },
    { x: 24.8, z: -36.5, speedKmh: 8, zone: 'wheel-track-z' },
    { x: 24.8, z: -18.2, speedKmh: 8, zone: 'wheel-track-z' },
    { x: 41.0, z: -18.0, speedKmh: 9, zone: 'wheel-track-z' },
    { x: 41.0, z: 0.2, speedKmh: 9, zone: 'wheel-track-z' },
    // Bài 5 Crossroads Westbound
    { x: 9.5, z: 0.2, speedKmh: 10, waitRedLight: true },
    { x: -24.0, z: -2.0, speedKmh: 14 },
    { x: -46.8, z: -9.5, speedKmh: 10 },
    { x: -46.8, z: -16.0, speedKmh: 8 },
    // Bài 6B Hậu Giang S-Curve
    ...sPts,
    { x: -2.2, z: -7.0, speedKmh: 9, waitRedLight: true },
    { x: -2.2, z: 15.8, speedKmh: 12 },
    // Bài 7B Two parallel vertical courts (AI car enters Court 2 -> pauses at bay -> turns RIGHT North -> turns RIGHT East -> LEFT signal into Crossroads 5!)
    { x: -18.0, z: 14.6, speedKmh: 11 },
    { x: -21.4, z: 22.5, speedKmh: 8 },
    { x: -21.4, z: 29.4, speedKmh: 7, zone: 'vertical-parking', holdSec: 2.2 },
    { x: -21.4, z: 21.0, speedKmh: 8 },
    { x: -15.0, z: 18.4, speedKmh: 11 },
    { x: -3.5, z: 18.4, speedKmh: 12 },
    // Crossroads 5 Northbound with LEFT turn signal -> straight North -> LEFT turn to Bài 8 Railway!
    { x: 2.2, z: 11.0, speedKmh: 10, signal: 'left', waitRedLight: true },
    { x: 2.2, z: -41.5, speedKmh: 16, signal: 'left' },
    { x: -4.0, z: -45.5, speedKmh: 10, signal: 'none' },
    { x: -16.0, z: -45.5, speedKmh: 8, zone: 'rail-crossing', holdSec: 1.5 },
    { x: -53.5, z: -45.5, speedKmh: 16 },
    // Bài 9 Speed change straight
    { x: -59.5, z: -38.0, speedKmh: 12 },
    { x: -59.5, z: 8.0, speedKmh: 22 },
    { x: -59.5, z: 40.5, speedKmh: 14 },
    // Bài 10B Parallel parking station
    { x: -52.0, z: 45.5, speedKmh: 11 },
    { x: 9.5, z: 45.5, speedKmh: 16 },
    { x: 13.7, z: 39.5, speedKmh: 9 },
    { x: 13.7, z: 31.5, speedKmh: 7, zone: 'parallel-parking', holdSec: 2.4 },
    { x: 12.4, z: 13.0, speedKmh: 10, signal: 'right', waitRedLight: true },
    // Bài 11 Extended Finish straight -> Admin Hall return
    { x: 16.0, z: 7.2, speedKmh: 9, signal: 'right' },
    { x: 28.5, z: 11.0, speedKmh: 10, signal: 'right' },
    { x: 28.5, z: 39.5, speedKmh: 14, signal: 'right' },
    { x: 34.0, z: 45.2, speedKmh: 10, signal: 'left' },
    { x: 56.0, z: 45.2, speedKmh: 12, signal: 'left' },
    { x: 59.8, z: 41.2, speedKmh: 8, signal: 'none', holdSec: 1.2 },
  ]
}

const FULL_CIRCUIT = buildFullExamCircuit()

/**
 * Spawns 3 spaced-out AI driving-school cars (`XE 02`, `XE 03`, `XE 04`) running the REAL 11-station exam course:
 * - Each car stops at Pedestrian, Hill 2.15m, Crossroads 5 (7s cycle), S-curve 6B, Vertical 7B, Railway 8, Parallel 10B, and Finish 11!
 * - Real station-occupancy queueing: AI cars wait outside occupied stations so cars never collide or crowd each other.
 * - Reports `isPlayerWaitingForTraffic()` so `ExamScoring` pauses the exam clock while the player waits for a car ahead!
 * - GPU-optimized: shares Corolla GLB geometry/textures and limits shadow casting to outer body shell only.
 */
export class ExamTrafficCars {
  readonly root = new Group()
  private enabled = true
  private blinkClock = 0
  private readonly agents: TrafficAgent[] = []
  private readonly ownedGeometries: BufferGeometry[] = []
  private readonly ownedMaterials: Material[] = []
  private readonly ownedTextures: CanvasTexture[] = []

  constructor(sourceModel: Object3D) {
    this.root.name = 'Exam AI Training Cars'

    // Nicely spaced across the 11-station circuit so Bài 1 Start is clear while the whole exam grounds feel genuinely alive!
    const specs: { id: string; label: string; shirtHex: number; startIdx: number }[] = [
      { id: 'xe-02', label: 'XE 02', shirtHex: 0x3b6e4c, startIdx: 11 }, // Exiting Bài 4B toward Crossroads 5!
      { id: 'xe-03', label: 'XE 03', shirtHex: 0x7c3b3b, startIdx: 24 }, // Inside Bài 7B -> Crossroads 5!
      { id: 'xe-04', label: 'XE 04', shirtHex: 0x4b4f5c, startIdx: 35 }, // Heading into Bài 9/10B!
    ]

    for (const spec of specs) {
      const built = this.buildCarVisual(sourceModel, spec.label, spec.shirtHex)
      const idx = spec.startIdx % FULL_CIRCUIT.length
      const wp = FULL_CIRCUIT[idx]!
      const next = FULL_CIRCUIT[(idx + 1) % FULL_CIRCUIT.length]!
      const yaw = Math.atan2(next.x - wp.x, next.z - wp.z)
      const y = wp.x > 53 ? smoothHillY(wp.z) : 0
      const pos = new Vector3(wp.x, y, wp.z)
      built.group.position.copy(pos)
      built.group.rotation.set(0, yaw, 0)
      this.root.add(built.group)

      this.agents.push({
        id: spec.id,
        group: built.group,
        leftMat: built.leftMat,
        rightMat: built.rightMat,
        brakeMat: built.brakeMat,
        route: FULL_CIRCUIT,
        index: (idx + 1) % FULL_CIRCUIT.length,
        pos,
        yaw,
        speedMs: 2.0,
        holdTimer: 0,
        activeSignal: wp.signal === 'none' ? undefined : wp.signal,
        braking: false,
      })
    }
  }

  private buildCarVisual(sourceModel: Object3D, label: string, shirtHex: number) {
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

    // Seated 3D driver inside each AI car
    const driver = createSeatedDriver(shirtHex)
    this.ownedGeometries.push(...driver.geometries)
    this.ownedMaterials.push(...driver.materials)
    group.add(driver.group)

    // Compact exterior amber turn signals & red brake lights on AI cars!
    const leftMat = new MeshStandardMaterial({ color: 0x5c3608, emissive: 0xff9d00, emissiveIntensity: 0 })
    const rightMat = new MeshStandardMaterial({ color: 0x5c3608, emissive: 0xff9d00, emissiveIntensity: 0 })
    const brakeMat = new MeshStandardMaterial({ color: 0x5c0e0e, emissive: 0xff1e1e, emissiveIntensity: 0.15 })
    this.ownedMaterials.push(leftMat, rightMat, brakeMat)
    const addLamp = (pos: [number, number, number], size: [number, number, number], mat: Material) => {
      const g = new BoxGeometry(...size)
      this.ownedGeometries.push(g)
      const m = new Mesh(g, mat)
      m.position.set(...pos)
      group.add(m)
    }
    addLamp([0.69, 0.66, 1.88], [0.12, 0.05, 0.05], leftMat)
    addLamp([0.68, 0.78, -2.01], [0.14, 0.05, 0.05], leftMat)
    addLamp([-0.69, 0.66, 1.88], [0.12, 0.05, 0.05], rightMat)
    addLamp([-0.68, 0.78, -2.01], [0.14, 0.05, 0.05], rightMat)
    addLamp([0.58, 0.83, -2.04], [0.18, 0.055, 0.04], brakeMat)
    addLamp([-0.58, 0.83, -2.04], [0.18, 0.055, 0.04], brakeMat)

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

    return { group, leftMat, rightMat, brakeMat }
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

  /**
   * Returns true if an AI training car is currently occupying a station directly in front of the player
   * so the player/Auto-Demo waits politely and the exam clock pauses automatically (no time penalty!).
   */
  isPlayerWaitingForTraffic(playerPos: Vector3, playerYaw: number): boolean {
    if (!this.enabled) return false
    const fwdX = Math.sin(playerYaw)
    const fwdZ = Math.cos(playerYaw)
    for (const car of this.agents) {
      const dx = car.pos.x - playerPos.x
      const dz = car.pos.z - playerPos.z
      const d = Math.hypot(dx, dz)
      if (d < 1.0 || d > 13.5) continue
      const ahead = (dx * fwdX + dz * fwdZ) / d
      if (ahead > 0.58 && d < 11.5) return true
      // Also detect waiting right outside a single-car station that an AI car is currently inside!
      const carZone = getZoneAt(car.pos.x, car.pos.z)
      const playerZone = getZoneAt(playerPos.x, playerPos.z)
      if (carZone && !playerZone && ahead > 0.35 && d < 13.5) return true
    }
    return false
  }

  private isZoneOccupied(zone: ExamZoneId, self: TrafficAgent, playerPos: Vector3): boolean {
    if (getZoneAt(playerPos.x, playerPos.z) === zone) return true
    for (const other of this.agents) {
      if (other === self) continue
      if (getZoneAt(other.pos.x, other.pos.z) === zone) return true
    }
    return false
  }

  update(delta: number, playerPos: Vector3, signalPhase: TrafficSignalPhase) {
    if (!this.enabled || !Number.isFinite(delta) || delta <= 0) return
    const dt = Math.min(delta, 0.05)
    this.blinkClock = (this.blinkClock + dt) % 0.75
    const blinkOn = this.blinkClock < 0.375

    for (const car of this.agents) {
      const wp = car.route[car.index]!
      const dx = wp.x - car.pos.x
      const dz = wp.z - car.pos.z
      const dist = Math.hypot(dx, dz)

      if (wp.signal === 'none') car.activeSignal = undefined
      else if (wp.signal) car.activeSignal = wp.signal

      if (dist < 1.8) {
        if (wp.holdSec && car.holdTimer < wp.holdSec) {
          car.holdTimer += dt
          car.speedMs = Math.max(0, car.speedMs - 5.0 * dt)
          car.braking = true
          this.updateCarLights(car, blinkOn)
          continue
        }
        car.holdTimer = 0
        car.index = (car.index + 1) % car.route.length
      }

      const targetYaw = Math.atan2(dx, dz)
      const yawErr = wrapAngle(targetYaw - car.yaw)
      const turnRate = 2.2 * dt
      car.yaw = wrapAngle(car.yaw + Math.max(-turnRate, Math.min(turnRate, yawErr * 3.4 * dt)))

      let desiredSpeed = wp.speedKmh / 3.6
      if (Math.abs(yawErr) > 0.35) desiredSpeed = Math.min(desiredSpeed, 2.3)

      // 1. Obey Crossroads 5 & Bài 10B red/yellow signals
      if (wp.waitRedLight && signalPhase !== 'G' && dist < 5.5) {
        desiredSpeed = 0
      }

      // 2. Station-occupancy queueing: wait cleanly outside any single-car exam zone if occupied!
      const myZone = getZoneAt(car.pos.x, car.pos.z)
      if (wp.zone && myZone !== wp.zone && dist < 8.5 && this.isZoneOccupied(wp.zone, car, playerPos)) {
        desiredSpeed = 0
      }

      // 3. Yield cleanly to player car ahead so AI cars NEVER bump or crowd the learner!
      const px = playerPos.x - car.pos.x
      const pz = playerPos.z - car.pos.z
      const playerDist = Math.hypot(px, pz)
      const fwdX = Math.sin(car.yaw)
      const fwdZ = Math.cos(car.yaw)
      const playerAhead = (px * fwdX + pz * fwdZ) / Math.max(0.01, playerDist)
      if (playerDist < 6.2 || (playerDist < 12.5 && playerAhead > 0.45)) {
        desiredSpeed = 0
      }

      // 4. Keep polite spacing behind other AI cars
      for (const other of this.agents) {
        if (other === car) continue
        const ox = other.pos.x - car.pos.x
        const oz = other.pos.z - car.pos.z
        const od = Math.hypot(ox, oz)
        const ahead = (ox * fwdX + oz * fwdZ) / Math.max(0.01, od)
        if (od < 10.5 && ahead > 0.45) desiredSpeed = 0
      }

      const accel = desiredSpeed > car.speedMs ? 1.8 : 4.5
      car.braking = desiredSpeed < car.speedMs - 0.25 || desiredSpeed === 0
      const diff = desiredSpeed - car.speedMs
      car.speedMs += Math.sign(diff) * Math.min(Math.abs(diff), accel * dt)
      car.speedMs = Math.max(0, car.speedMs)

      car.pos.x += Math.sin(car.yaw) * car.speedMs * dt
      car.pos.z += Math.cos(car.yaw) * car.speedMs * dt

      // Follow the 2.15m hill surface & pitch angle cleanly when on East straight!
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
      this.updateCarLights(car, blinkOn)
    }
  }

  private updateCarLights(car: TrafficAgent, blinkOn: boolean) {
    car.leftMat.emissiveIntensity = car.activeSignal === 'left' && blinkOn ? 3.5 : 0
    car.rightMat.emissiveIntensity = car.activeSignal === 'right' && blinkOn ? 3.5 : 0
    car.brakeMat.emissiveIntensity = car.braking ? 3.0 : 0.15
  }

  dispose() {
    for (const g of this.ownedGeometries) g.dispose()
    for (const m of this.ownedMaterials) m.dispose()
    for (const t of this.ownedTextures) t.dispose()
    this.root.clear()
    this.root.removeFromParent()
  }
}
