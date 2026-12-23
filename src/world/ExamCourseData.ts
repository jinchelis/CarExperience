import { Quaternion, Vector3 } from 'three'

export type ExamStationId =
  | 'start'
  | 'pedestrian'
  | 'hill-start'
  | 'wheel-track-z'
  | 'intersection'
  | 's-curve'
  | 'vertical-parking'
  | 'rail-crossing'
  | 'speed-change'
  | 'parallel-parking'
  | 'finish'

export interface ExamStation {
  id: ExamStationId
  number: number
  nameVi: string
  nameEn: string
  tipVi: string
  tipEn: string
  /** Teleport spawn pose for practicing this station directly. */
  spawn: { x: number; y: number; z: number; yaw: number }
  /** Quick-practice stations featured prominently in the teleport selector. */
  featured?: boolean
}

export interface ParkingBayZone {
  id: string
  kind: 'vertical' | 'parallel'
  /** Center of the bay rectangle on the ground (y = 0). */
  cx: number
  cz: number
  /** Width along local X (across the bay), depth along local Z (length of bay). */
  width: number
  depth: number
  /** Orientation yaw (radians, 0 = facing +Z) of a properly parked car inside the bay. */
  yaw: number
}

export interface StopLineSensor {
  id: string
  station: ExamStationId
  x: number
  y: number
  z: number
  width: number
  yaw: number
}

export const examBounds = { minX: -76, maxX: 76, minZ: -66, maxZ: 66 }

/** Height function of the 10% Đề-pa hill along x = -56, z ∈ [-8, +36]. */
export function examHillHeight(x: number, z: number): number {
  if (x < -60.5 || x > -51.5) return 0
  if (z <= -8 || z >= 36) return 0
  // Smooth 18m 10% climb (-8 -> +10, crest 1.8m), 8m flat crest (+10 -> +18), 18m descent (+18 -> +36)
  if (z < 10) {
    const t = (z + 8) / 18
    // Smooth transitions at bottom & top of ramp to avoid wheel jolt
    return 1.8 * (t < 0.15 ? (t * t) / 0.3 + 0.075 * 0 : t > 0.85 ? 1 - ((1 - t) * (1 - t)) / 0.3 : (t - 0.075) / 0.85)
  }
  if (z <= 18) return 1.8
  const t = (36 - z) / 18
  return 1.8 * (t < 0.15 ? (t * t) / 0.3 : t > 0.85 ? 1 - ((1 - t) * (1 - t)) / 0.3 : (t - 0.075) / 0.85)
}

/** Smooth hill elevation (continuous C1 profile for Rapier trimesh). */
export function smoothHillY(z: number): number {
  if (z <= -8 || z >= 36) return 0
  if (z < 10) {
    const u = (z + 8) / 18
    return 1.8 * (u * u * (3 - 2 * u) * 0.25 + u * 0.75)
  }
  if (z <= 18) return 1.8
  const u = (36 - z) / 18
  return 1.8 * (u * u * (3 - 2 * u) * 0.25 + u * 0.75)
}

export const examStations: readonly ExamStation[] = [
  {
    id: 'start',
    number: 1,
    nameVi: '1. Xuất phát',
    nameEn: '1. Start Line',
    tipVi: 'Bật xi-nhan trái (Q), hạ phanh tay (Space), vào số D từ từ xuất phát.',
    tipEn: 'Left signal (Q), release handbrake (Space), shift to D and roll out smoothly.',
    spawn: { x: -56, y: 0.05, z: -43, yaw: 0 },
    featured: true,
  },
  {
    id: 'pedestrian',
    number: 2,
    nameVi: '2. Nhường người đi bộ',
    nameEn: '2. Pedestrian Yield',
    tipVi: 'Canh vai / gương ngang cột STOP màu trắng bên phải, dừng trước vạch vàng.',
    tipEn: 'Align shoulder/mirror with the right STOP post and halt cleanly before the yellow line.',
    spawn: { x: -56, y: 0.05, z: -33, yaw: 0 },
  },
  {
    id: 'hill-start',
    number: 3,
    nameVi: '3. Dốc Đề-pa (10%)',
    nameEn: '3. Hill Start (10%)',
    tipVi: 'Dừng đúng vạch ngang cột STOP giữa dốc. Kéo phanh tay (Space), đỡ côn/ga nhẹ rồi nhả phanh tay bò qua dốc!',
    tipEn: 'Stop at the mid-slope post. Engage handbrake (Space), hold bite/gas, then release handbrake without rollback.',
    spawn: { x: -56, y: 0.05, z: -14, yaw: 0 },
    featured: true,
  },
  {
    id: 'wheel-track-z',
    number: 4,
    nameVi: '4. Vệt bánh xe & Chữ Z',
    nameEn: '4. Wheel Track & Z-Turn',
    tipVi: 'Canh tim vô lăng thẳng hàng chấm trắng phía trước để bánh phải lọt giữa 2 ống hơi, sau đó cua vuông góc chữ Z.',
    tipEn: 'Align steering center with the front white target so right wheels track between the two black sensor bars, then take two 90° turns.',
    spawn: { x: -44, y: 0.05, z: 48, yaw: Math.PI / 2 },
    featured: true,
  },
  {
    id: 'intersection',
    number: 5,
    nameVi: '5. Ngã tư đèn tín hiệu',
    nameEn: '5. Traffic Light Junction',
    tipVi: 'Quan sát đèn đếm giây; dừng trước vạch vàng khi đèn đỏ và đi qua khi đèn xanh.',
    tipEn: 'Watch the countdown signal; stop before the yellow line on red and proceed on green.',
    spawn: { x: 2, y: 0.05, z: 18, yaw: Math.PI / 2 },
  },
  {
    id: 's-curve',
    number: 6,
    nameVi: '6. Đường vòng chữ S',
    nameEn: '6. S-Curve Alley',
    tipVi: 'Tiến bám lưng, lùi bám bụng — đi chậm ~5 km/h và nhìn gương trái/phải giữ bánh sau cách vỉa.',
    tipEn: 'Hug the outer curve slowly (~5 km/h) and check both wing mirrors for rear-wheel clearance.',
    spawn: { x: 24, y: 0.05, z: 34, yaw: Math.PI / 2 },
    featured: true,
  },
  {
    id: 'vertical-parking',
    number: 7,
    nameVi: '7. Ghép xe dọc (Chuồng dọc)',
    nameEn: '7. Vertical Bay Parking',
    tipVi: 'Bật Cụp gương lùi chuồng! Vai giữa chuồng → hết lái phải tiến 45° → nhìn gương trái thấy góc chuồng → vào R hết lái trái lùi thẳng vào chuồng.',
    tipEn: 'Enable Mirror Dip! Shoulder mid-bay → full right lock forward to 45° → check left mirror for bay corner → reverse (R) full left lock straight in.',
    spawn: { x: 54.4, y: 0.05, z: 8.8, yaw: Math.PI },
    featured: true,
  },
  {
    id: 'rail-crossing',
    number: 8,
    nameVi: '8. Tạm dừng đường sắt',
    nameEn: '8. Railway Crossing Stop',
    tipVi: 'Dừng xe đúng vạch vàng trước đường ray, quan sát rồi tiếp tục.',
    tipEn: 'Halt cleanly before the yellow railway stop line, check clear, then continue.',
    spawn: { x: 56, y: 0.05, z: -24, yaw: Math.PI },
  },
  {
    id: 'speed-change',
    number: 9,
    nameVi: '9. Tăng tốc đường thẳng',
    nameEn: '9. Straight Speed Change',
    tipVi: 'Đạp ga vượt quá 20 km/h qua biển TĂNG SỐ rồi rà phanh giảm tốc dưới 20 km/h trước biển GIẢM TỐC.',
    tipEn: 'Accelerate past 20 km/h after the sign, then brake below 20 km/h before the slow-down marker.',
    spawn: { x: 46, y: 0.05, z: -48, yaw: -Math.PI / 2 },
  },
  {
    id: 'parallel-parking',
    number: 10,
    nameVi: '10. Ghép xe ngang (Song song)',
    nameEn: '10. Parallel Parking Bay',
    tipVi: 'Bật Cụp gương! Vai ngang góc trước chuồng → vào R hết lái phải lùi tới khi gương trái thấy góc trong chuồng → trả thẳng lùi bánh sau chạm vạch → hết lái trái lùi song song.',
    tipEn: 'Enable Mirror Dip! Shoulder at front corner → reverse (R) full right until left mirror sees inner corner → straighten until rear wheel nears line → full left parallel.',
    spawn: { x: -13.5, y: 0.05, z: -48.6, yaw: -Math.PI / 2 },
    featured: true,
  },
  {
    id: 'finish',
    number: 11,
    nameVi: '11. Kết thúc',
    nameEn: '11. Finish Gate',
    tipVi: 'Bật xi-nhan phải (R) và giữ thẳng lái đi qua cổng KẾT THÚC.',
    tipEn: 'Activate right indicator (R) and drive straight through the FINISH gantry.',
    spawn: { x: -56, y: 0.05, z: -55, yaw: 0 },
  },
]

/** Authentic Vietnam B-class parking bays (dimensions per QCVN B1/B2 exam standards). */
export const examParkingBays: readonly ParkingBayZone[] = [
  // Two vertical bays on the east apron (opening toward -X, car backs in facing -X)
  { id: 'vertical-1', kind: 'vertical', cx: 61.8, cz: 2.0, width: 2.35, depth: 5.55, yaw: -Math.PI / 2 },
  { id: 'vertical-2', kind: 'vertical', cx: 61.8, cz: -7.5, width: 2.35, depth: 5.55, yaw: -Math.PI / 2 },
  // Two parallel bays along the south-west right curb (car heading -X parks facing -X)
  { id: 'parallel-1', kind: 'parallel', cx: -21.8, cz: -51.65, width: 2.25, depth: 6.45, yaw: -Math.PI / 2 },
  { id: 'parallel-2', kind: 'parallel', cx: -33.5, cz: -51.65, width: 2.25, depth: 6.45, yaw: -Math.PI / 2 },
]

export const examStopLines: readonly StopLineSensor[] = [
  { id: 'stop-start', station: 'start', x: -56, y: 0, z: -40.5, width: 6.2, yaw: 0 },
  { id: 'stop-pedestrian', station: 'pedestrian', x: -56, y: 0, z: -25.2, width: 6.2, yaw: 0 },
  { id: 'stop-hill', station: 'hill-start', x: -56, y: smoothHillY(3.5), z: 3.5, width: 6.2, yaw: 0 },
  { id: 'stop-intersection-w', station: 'intersection', x: 7.5, y: 0, z: 18, width: 6.0, yaw: Math.PI / 2 },
  { id: 'stop-rail', station: 'rail-crossing', x: 56, y: 0, z: -34.5, width: 6.2, yaw: Math.PI },
  { id: 'stop-finish', station: 'finish', x: -56, y: 0, z: -48.5, width: 6.2, yaw: 0 },
]

export function getStationPose(id: ExamStationId): { position: Vector3; rotation: Quaternion } {
  const station = examStations.find(s => s.id === id) ?? examStations[0]!
  const s = station.spawn
  return {
    position: new Vector3(s.x, s.y, s.z),
    rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), s.yaw),
  }
}

export interface BayHelperReading {
  bayId: string
  kind: 'vertical' | 'parallel'
  /** Clearance in cm from car sides/rear to bay sensor boundaries (negative = over line!). */
  leftCm: number
  rightCm: number
  backCm: number
  angleErrorDeg: number
  fullyInside: boolean
}

/**
 * Computes real-time parking bay clearances for the optional "Thước căn chuồng" practice aid
 * and provides the exact geometric foundation for the future Scoring milestone.
 */
export function evaluateNearestBay(carPos: Vector3, carYaw: number): BayHelperReading | undefined {
  let bestBay: ParkingBayZone | undefined
  let bestDist = 11
  for (const bay of examParkingBays) {
    const d = Math.hypot(carPos.x - bay.cx, carPos.z - bay.cz)
    if (d < bestDist) {
      bestDist = d
      bestBay = bay
    }
  }
  if (!bestBay) return undefined

  // Transform car position into bay-local coordinates (+Z = bay forward/exit direction, +X = bay left)
  const dx = carPos.x - bestBay.cx
  const dz = carPos.z - bestBay.cz
  const cos = Math.cos(-bestBay.yaw)
  const sin = Math.sin(-bestBay.yaw)
  const localX = dx * cos - dz * sin
  const localZ = dx * sin + dz * cos

  // Corolla / Vios half-width (~0.87m body, ~0.82m outer tire) & half-length (~2.17m)
  const halfW = 0.85
  const halfL = 2.17
  const leftCm = Math.round((bestBay.width / 2 - (localX + halfW)) * 100)
  const rightCm = Math.round((bestBay.width / 2 + (localX - halfW)) * 100)
  const backCm = Math.round((bestBay.depth / 2 + (localZ - halfL)) * 100)
  const frontCm = Math.round((bestBay.depth / 2 - (localZ + halfL)) * 100)

  let deltaYaw = carYaw - bestBay.yaw
  while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2
  while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2
  const angleErrorDeg = Math.round(Math.abs(deltaYaw) * 180 / Math.PI)

  const fullyInside = leftCm >= 0 && rightCm >= 0 && backCm >= 0 && frontCm >= 0 && angleErrorDeg <= 8
  return { bayId: bestBay.id, kind: bestBay.kind, leftCm, rightCm, backCm, angleErrorDeg, fullyInside }
}
