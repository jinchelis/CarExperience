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
  /** Tracks how long this agent has been stopped waiting for another car (breaks rare multi-car ties!). */
  yieldWaitTimer: number
  activeSignal?: 'left' | 'right'
  braking: boolean
}

export interface VehicleKinematics2D {
  x: number
  z: number
  yaw: number
  speedMs: number
  /** Lower rank wins deterministic tie-breaks when two cars arrive simultaneously. */
  priorityRank?: number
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
  { id: 'wheel-track-z', minX: 22.5, maxX: 39.2, minZ: -39.5, maxZ: 3.5 },
  { id: 's-curve', minX: -43.5, maxX: -8.0, minZ: -38.8, maxZ: -7.2 },
  { id: 'vertical-parking', minX: -44.0, maxX: -11.5, minZ: 19.8, maxZ: 38.6 },
  { id: 'rail-crossing', minX: -27.0, maxX: -12.0, minZ: -49.0, maxZ: -39.0 },
  { id: 'parallel-parking', minX: 9.0, maxX: 18.0, minZ: 17.5, maxZ: 36.5 },
]

function getZoneAt(x: number, z: number): ExamZoneId | undefined {
  for (const box of EXAM_ZONES) {
    if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ) return box.id
  }
  return undefined
}

/** Inner Crossroads 5 intersection box (`0, +2`) and Bài 10B exit junction box. */
export function isInsideIntersectionBox(x: number, z: number): boolean {
  const inCrossroads5 = Math.abs(x) <= 5.5 && Math.abs(z - 2.0) <= 5.5
  const inExitJunction = x >= 8.5 && x <= 16.5 && z >= 4.8 && z <= 9.6
  return inCrossroads5 || inExitJunction
}

function isNearIntersection(x: number, z: number): boolean {
  return (Math.abs(x) <= 15.0 && Math.abs(z - 2.0) <= 15.0) || (x >= 7.0 && x <= 20.0 && z >= 3.5 && z <= 14.5)
}

/**
 * Vietnam Traffic Law Right-of-Way Evaluator (`shouldYieldToVehicle`):
 * 1. Same-lane following: only yield if vehicle `other` is genuinely in our lane corridor (`|lat| < 2.15m`) ahead!
 *    Prevents false deadlocks when exiting Bài 4 next to cars on adjacent/opposing lanes.
 * 2. Opposite-direction traffic: two cars in separate right-hand lanes (`|lat| >= 1.9m`) pass each other freely!
 * 3. Crossing / Intersection priority:
 *    - Rule A ("Xe đã đi vào giao lộ trước"): a car already inside the intersection box NEVER yields to cars outside!
 *    - Rule B ("Nhường đường cho xe bên phải không vướng"): when entering simultaneously, yield to vehicles approaching from our RIGHT;
 *      vehicles approaching from our LEFT must yield to us!
 */
export function shouldYieldToVehicle(self: VehicleKinematics2D, other: VehicleKinematics2D): boolean {
  const dx = other.x - self.x
  const dz = other.z - self.z
  const dist = Math.hypot(dx, dz)
  if (dist < 0.25 || dist > 12.5) return false

  const fwdX = Math.sin(self.yaw)
  const fwdZ = Math.cos(self.yaw)
  // In Three.js Y-up with forward = (sin(yaw), cos(yaw)), local LEFT is (+cos, -sin) -> local RIGHT is (-cos, +sin)
  const rightX = -Math.cos(self.yaw)
  const rightZ = Math.sin(self.yaw)

  const fwd = dx * fwdX + dz * fwdZ
  const right = dx * rightX + dz * rightZ
  const absRight = Math.abs(right)

  // Never yield to a vehicle completely behind us
  if (fwd <= 0.35) return false

  const cosHeading = Math.cos(other.yaw - self.yaw)

  // Immediate physical collision shield directly in front of our bumper (any angle)
  if (fwd > 0.4 && fwd < 4.5 && absRight < 1.85) return true

  // 1. Same-direction following: tight lane corridor check (|right| < 2.15m)
  if (cosHeading > 0.55) {
    return fwd > 1.2 && fwd < 9.5 && absRight < 2.15
  }

  // 2. Opposing direction: cars in separate right-hand lanes pass freely!
  if (cosHeading < -0.55) {
    if (absRight >= 1.95) return false
    // Same-lane head-on encroachment: only yield if other is already in box or closer/higher priority
    const inSelf = isInsideIntersectionBox(self.x, self.z)
    const inOther = isInsideIntersectionBox(other.x, other.z)
    if (inSelf && !inOther) return false
    if (!inSelf && inOther) return fwd < 8.5
    return fwd < 7.2 && (self.priorityRank ?? 1) > (other.priorityRank ?? 0)
  }

  // 3. Crossing paths (intersections / merges): apply Vietnam right-of-way rules!
  if (fwd > 11.0 || absRight > 7.8) return false

  // Check if the other car is moving toward our forward path (not already clearing away from us)
  const otherFwdX = Math.sin(other.yaw)
  const otherFwdZ = Math.cos(other.yaw)
  // Positive when `other` moves toward our +right; so if `other` is on our right (right > 0) and moving left (toward us), dot < 0
  const otherVelAlongOurRight = otherFwdX * rightX + otherFwdZ * rightZ
  const otherMovingAway = (right > 2.4 && otherVelAlongOurRight > 0.25) || (right < -2.4 && otherVelAlongOurRight < -0.25)
  if (otherMovingAway) return false

  const inSelf = isInsideIntersectionBox(self.x, self.z)
  const inOther = isInsideIntersectionBox(other.x, other.z)

  // Rule A: Vehicle already inside the intersection has absolute priority over vehicles outside!
  if (inSelf && !inOther) return false
  if (!inSelf && inOther) {
    return fwd < 10.5 && absRight < 5.2
  }

  // Both inside intersection: only stop if other is right in front of us or coming from right & close
  if (inSelf && inOther) {
    if (fwd < 6.2 && absRight < 2.8) {
      if (right > 0.6) return true
      if (right < -0.6) return false
      return (self.priorityRank ?? 1) > (other.priorityRank ?? 0)
    }
    return false
  }

  // Rule B: Neither inside intersection yet (approaching simultaneously):
  // Yield to vehicles coming from our RIGHT ("nhường đường cho xe bên phải không vướng")!
  if (isNearIntersection(self.x, self.z) || isNearIntersection(other.x, other.z)) {
    // Check if `other` is actually coming from our right and heading into the intersection (not stopped far away on red)
    const oDx = self.x - other.x
    const oDz = self.z - other.z
    const otherSeesUsAhead = oDx * otherFwdX + oDz * otherFwdZ > -2.5
    if (right > 1.1 && otherSeesUsAhead && fwd < 10.5 && absRight < 7.2) {
      // If the right-side car is moving OR queued right at the intersection entrance, yield to it!
      if (other.speedMs > 0.25 || dist < 9.0) return true
    }
    // Vehicle on our LEFT must yield to us!
    if (right < -1.1) return false
  }

  // Non-intersection merge: yield only if crossing closely in front of our nose
  return fwd < 7.0 && absRight < 2.4
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

/**
 * Full authentic 11-Station Vietnam Exam Circuit for AI Training Cars (`XE 02`, `XE 03`, `XE 04`):
 * Every AI car performs the REAL 11 stations (Start with left blinker -> Pedestrian stop -> Hill stop & 2.15m climb
 * -> Bài 4B Đôi đũa & Chữ Z -> Crossroads 5 -> Bài 6B S-curve -> Bài 7B T-box -> Crossroads 5 left signal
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
    // Bài 1 Start -> Bài 2 Pedestrian stop -> Bài 3 Hill 10% (1.50m) stop & climb
    { x: 59.8, z: 34.0, speedKmh: 10, signal: 'left' },
    { x: 59.8, z: 22.0, speedKmh: 8, signal: 'none', holdSec: 1.4 },
    { x: 59.8, z: 11.5, speedKmh: 12 },
    { x: 59.8, z: 1.5, speedKmh: 8, zone: 'hill-start', holdSec: 1.8 },
    { x: 59.8, z: -14.0, speedKmh: 13, zone: 'hill-start' },
    { x: 59.8, z: -38.5, speedKmh: 16 },
    // Bài 4B Đôi đũa & Chữ Z (4.2m crisp Z-turn -> exit straight West onto z = +0.2 into Crossroads 5!)
    { x: 55.5, z: -42.35, speedKmh: 10 },
    { x: 27.6, z: -42.35, speedKmh: 12 },
    { x: 24.8, z: -36.5, speedKmh: 8, zone: 'wheel-track-z' },
    { x: 24.8, z: -18.8, speedKmh: 7.5, zone: 'wheel-track-z' },
    { x: 36.1, z: -18.8, speedKmh: 7.5, zone: 'wheel-track-z' },
    { x: 36.1, z: 0.2, speedKmh: 8.5, zone: 'wheel-track-z' },
    // Bài 5 Crossroads Westbound -> Bài 6B True Letter "S"
    { x: 9.5, z: 0.2, speedKmh: 10, waitRedLight: true },
    { x: -24.0, z: -2.0, speedKmh: 14 },
    { x: -48.5, z: -5.5, speedKmh: 10 },
    { x: -48.5, z: -11.4, speedKmh: 8 },
    // Bài 6B True Letter "S" -> East exit at (-8.5, -34.6) -> turn RIGHT Southbound onto x = -2.2!
    ...sPts,
    { x: -4.2, z: -33.2, speedKmh: 8.5 },
    { x: -2.2, z: -28.0, speedKmh: 10 },
    { x: -2.2, z: -7.0, speedKmh: 9, waitRedLight: true },
    { x: -2.2, z: 37.0, speedKmh: 14 },
    // Bài 7B Two flipped vertical courts opening SOUTH (AI enters Court 2 Northbound -> pauses -> exits South -> West above double yellow -> North inner West lane x=-58 -> Crossroads 5 West arm!)
    { x: -11.0, z: 41.2, speedKmh: 10 },
    { x: -15.1, z: 36.5, speedKmh: 8 },
    { x: -15.1, z: 29.6, speedKmh: 7, zone: 'vertical-parking', holdSec: 2.2 },
    { x: -15.1, z: 38.4, speedKmh: 8 },
    { x: -57.5, z: 41.2, speedKmh: 11 },
    { x: -61.2, z: 36.5, speedKmh: 8.5 },
    { x: -61.2, z: 7.5, speedKmh: 12 },
    { x: -55.5, z: 4.2, speedKmh: 10 },
    // Crossroads 5 West arm with LEFT turn signal -> TURN LEFT Northbound -> Bài 8 Railway!
    { x: -9.2, z: 4.2, speedKmh: 10, signal: 'left', waitRedLight: true },
    { x: -1.5, z: 4.2, speedKmh: 9, signal: 'left' },
    { x: 2.2, z: -2.0, speedKmh: 11, signal: 'left' },
    { x: 2.2, z: -41.5, speedKmh: 16, signal: 'left' },
    { x: -4.0, z: -42.35, speedKmh: 10, signal: 'none' },
    { x: -16.0, z: -42.35, speedKmh: 8, zone: 'rail-crossing', holdSec: 1.5 },
    { x: -62.5, z: -42.35, speedKmh: 15 },
    // Bài 9 Speed change straight on crisp 4.5m OUTER WEST single lane (x = -66.55, left of yellow divider!)
    { x: -66.55, z: -38.0, speedKmh: 12 },
    { x: -66.55, z: 8.0, speedKmh: 22 },
    { x: -66.55, z: 42.0, speedKmh: 14 },
    // Bài 10B Parallel parking station (Eastbound below double yellow divider z = 46.4!)
    { x: -61.5, z: 46.4, speedKmh: 11 },
    { x: 9.5, z: 46.4, speedKmh: 16 },
    { x: 13.7, z: 39.5, speedKmh: 9 },
    { x: 13.7, z: 31.5, speedKmh: 7, zone: 'parallel-parking', holdSec: 1.2 },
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

    // Nicely spaced across the 11-station circuit (dynamic lookup so spline resolution changes never shift spawn positions!)
    const findIdx = (pred: (w: TrafficWaypoint) => boolean, fallback: number) => {
      const i = FULL_CIRCUIT.findIndex(pred)
      return i >= 0 ? i : fallback
    }
    const specs: { id: string; label: string; shirtHex: number; startIdx: number }[] = [
      { id: 'xe-02', label: 'XE 02', shirtHex: 0x3b6e4c, startIdx: findIdx(w => w.x === 9.5 && w.z === 0.2, 11) }, // Exiting Bài 4B toward Crossroads 5!
      { id: 'xe-03', label: 'XE 03', shirtHex: 0x7c3b3b, startIdx: findIdx(w => w.zone === 'vertical-parking', 66) }, // Inside Bài 7B -> Crossroads 5!
      { id: 'xe-04', label: 'XE 04', shirtHex: 0x4b4f5c, startIdx: findIdx(w => w.x === -67.2 && w.z === -38.0, 78) }, // Heading into Bài 9/10B!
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
        yieldWaitTimer: 0,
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

  setShadowsEnabled(on: boolean) {
    this.root.traverse(node => {
      if (!(node instanceof Mesh)) return
      const isOuterBody = /body|wheel|bumper|hood|door/i.test(node.name) && !node.name.includes('windows')
      node.castShadow = on && isOuterBody
      node.receiveShadow = on && isOuterBody
    })
  }

  /** Nudges any AI car sitting right on top of a station teleport spawn ahead along its circuit so it never overlaps the player! */
  clearAround(pos: Vector3, minDist = 8.5) {
    for (const car of this.agents) {
      if (Math.hypot(car.pos.x - pos.x, car.pos.z - pos.z) >= minDist) continue
      const nextIdx = (car.index + 4) % car.route.length
      const wp = car.route[nextIdx]!
      const after = car.route[(nextIdx + 1) % car.route.length]!
      car.index = (nextIdx + 1) % car.route.length
      car.pos.set(wp.x, wp.x > 53 ? smoothHillY(wp.z) : 0, wp.z)
      car.yaw = Math.atan2(after.x - wp.x, after.z - wp.z)
      car.speedMs = 1.5
      car.holdTimer = 0
      car.yieldWaitTimer = 0
      car.group.position.copy(car.pos)
      car.group.rotation.set(0, car.yaw, 0)
    }
  }

  /**
   * Returns true if an AI training car is genuinely blocking the player's lane ahead,
   * has right-of-way at an intersection (already inside or approaching from right),
   * or is occupying a single-car station directly ahead that the player is about to enter.
   * Uses strict corridor & heading checks so adjacent/opposing cars NEVER cause false waits (e.g. exiting Bài 4)!
   */
  isPlayerWaitingForTraffic(playerPos: Vector3, playerYaw: number, playerSpeedMs = 0): boolean {
    if (!this.enabled) return false
    const fwdX = Math.sin(playerYaw)
    const fwdZ = Math.cos(playerYaw)
    const playerZone = getZoneAt(playerPos.x, playerPos.z)
    const probeZoneAhead = getZoneAt(playerPos.x + fwdX * 5.8, playerPos.z + fwdZ * 5.8)
    const playerKin: VehicleKinematics2D = {
      x: playerPos.x,
      z: playerPos.z,
      yaw: playerYaw,
      speedMs: Math.abs(playerSpeedMs),
      priorityRank: 0, // Player wins equal-rank ties at intersections so AI never deadlocks the learner!
    }

    for (let i = 0; i < this.agents.length; i++) {
      const car = this.agents[i]!
      const carKin: VehicleKinematics2D = {
        x: car.pos.x,
        z: car.pos.z,
        yaw: car.yaw,
        speedMs: car.speedMs,
        priorityRank: i + 1,
      }
      if (shouldYieldToVehicle(playerKin, carKin)) return true

      // Only wait for a single-car station if the player is outside AND literally heading INTO that exact occupied station!
      const carZone = getZoneAt(car.pos.x, car.pos.z)
      if (carZone && !playerZone && probeZoneAhead === carZone) {
        const dx = car.pos.x - playerPos.x
        const dz = car.pos.z - playerPos.z
        const d = Math.hypot(dx, dz)
        const fwd = dx * fwdX + dz * fwdZ
        if (fwd > 0.5 && d < 13.5) return true
      }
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

  update(delta: number, playerPos: Vector3, signalPhase: TrafficSignalPhase, playerYaw = 0, playerSpeedMs = 0) {
    if (!this.enabled || !Number.isFinite(delta) || delta <= 0) return
    const dt = Math.min(delta, 0.05)
    this.blinkClock = (this.blinkClock + dt) % 0.75
    const blinkOn = this.blinkClock < 0.375

    const playerKin: VehicleKinematics2D = {
      x: playerPos.x,
      z: playerPos.z,
      yaw: playerYaw,
      speedMs: Math.abs(playerSpeedMs),
      priorityRank: 0,
    }

    for (let i = 0; i < this.agents.length; i++) {
      const car = this.agents[i]!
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

      // 1. Obey Crossroads 5 & Bài 10B red/yellow signals (only BEFORE entering intersection box; once inside, clear it!)
      const inBox = isInsideIntersectionBox(car.pos.x, car.pos.z)
      let stoppedForLight = false
      if (wp.waitRedLight && !inBox && signalPhase !== 'G' && dist < 5.5) {
        desiredSpeed = 0
        stoppedForLight = true
      }

      // 2. Station-occupancy queueing: wait cleanly outside any single-car exam zone if occupied!
      const myZone = getZoneAt(car.pos.x, car.pos.z)
      let stoppedForZone = false
      if (wp.zone && myZone !== wp.zone && dist < 8.5 && this.isZoneOccupied(wp.zone, car, playerPos)) {
        desiredSpeed = 0
        stoppedForZone = true
      }

      // 3. Yield cleanly using Vietnam Traffic Right-of-Way Rules (in-intersection priority > right-hand rule > lane corridor!)
      const selfKin: VehicleKinematics2D = {
        x: car.pos.x,
        z: car.pos.z,
        yaw: car.yaw,
        speedMs: car.speedMs,
        priorityRank: i + 1,
      }
      let yieldedToVehicle = false
      let hardBlockedNose = false
      let hardBlockedByPlayer = false

      const checkOther = (otherKin: VehicleKinematics2D, isPlayer: boolean) => {
        const odx = otherKin.x - car.pos.x
        const odz = otherKin.z - car.pos.z
        const distOther = Math.hypot(odx, odz)
        const fwd = odx * Math.sin(car.yaw) + odz * Math.cos(car.yaw)
        const lat = Math.abs(-odx * Math.cos(car.yaw) + odz * Math.sin(car.yaw))

        if (isPlayer) {
          // ABSOLUTE PLAYER SAFETY SHIELD: NEVER drive into or clip through the player (even head-on or angled)!
          if ((fwd > -0.6 && fwd < 8.2 && lat < 2.65) || (distOther < 5.4 && fwd > -0.9)) {
            hardBlockedByPlayer = true
            hardBlockedNose = true
            yieldedToVehicle = true
            return
          }
          if (shouldYieldToVehicle(selfKin, otherKin)) {
            hardBlockedByPlayer = true
            yieldedToVehicle = true
          }
          return
        }

        // Anti-bunching shield ONLY for same-direction NPCs directly ahead in our lane (never deadlock 90° crossing NPCs!)
        const sameDir = Math.cos(otherKin.yaw - car.yaw) > 0.45
        if (sameDir && fwd > 0.3 && fwd < 7.2 && lat < 2.0) {
          hardBlockedNose = true
          yieldedToVehicle = true
          return
        }
        if (shouldYieldToVehicle(selfKin, otherKin)) {
          yieldedToVehicle = true
        }
      }

      checkOther(playerKin, true)
      for (let j = 0; j < this.agents.length; j++) {
        if (j === i) continue
        const other = this.agents[j]!
        checkOther({
          x: other.pos.x,
          z: other.pos.z,
          yaw: other.yaw,
          speedMs: other.speedMs,
          priorityRank: j + 1,
        }, false)
      }

      if (yieldedToVehicle) {
        car.yieldWaitTimer += dt
        // NEVER override player safety shield or red light! Break multi-NPC intersection ties cleanly after 2.2s so NPCs NEVER deadlock!
        if (hardBlockedByPlayer || stoppedForLight || stoppedForZone || (hardBlockedNose && car.yieldWaitTimer < 4.5) || car.yieldWaitTimer < 2.2) {
          desiredSpeed = 0
        }
      } else {
        car.yieldWaitTimer = 0
      }

      const accel = desiredSpeed > car.speedMs ? 1.8 : (hardBlockedByPlayer || hardBlockedNose ? 14.0 : 5.5)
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
