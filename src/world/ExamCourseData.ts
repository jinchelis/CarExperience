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
  spawn: { x: number; y: number; z: number; yaw: number }
  featured?: boolean
}

export interface ParkingBayZone {
  id: string
  kind: 'vertical' | 'parallel'
  cx: number
  cz: number
  width: number
  depth: number
  /** Orientation yaw (radians, 0 = facing +Z, +PI/2 = facing +X, -PI/2 = facing -X) of a parked car. */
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

export const examBounds = { minX: -72, maxX: 72, minZ: -54, maxZ: 54 }

/**
 * Smooth C1 elevation profile of Bài 3 (Dốc Đề-pa 10%) along the bottom straight z = +44, x ∈ [-12, +28]:
 * 16m climb (-12 -> +4, crest 1.6m = 10% grade), 8m flat top (+4 -> +12), 16m descent (+12 -> +28).
 */
export function smoothHillY(x: number): number {
  if (x <= -12 || x >= 28) return 0
  if (x < 4) {
    const u = (x + 12) / 16
    return 1.6 * (u * u * (3 - 2 * u) * 0.25 + u * 0.75)
  }
  if (x <= 12) return 1.6
  const u = (28 - x) / 16
  return 1.6 * (u * u * (3 - 2 * u) * 0.25 + u * 0.75)
}

/**
 * Official 11-station Vietnam B-Class Driving Exam layout (QCVN / Thành Công 2026–2027 standard):
 * Top-down map matches the official diagram 1:1 (-Z = Top/North, +Z = Bottom/South, +X = Right/East).
 */
export const examStations: readonly ExamStation[] = [
  {
    id: 'start',
    number: 1,
    nameVi: '1. Xuất phát',
    nameEn: '1. Start Line',
    tipVi: 'Bật xi-nhan trái (Q), hạ phanh tay (Space), bấm 4 (số D) rồi từ từ đi qua vạch xuất phát.',
    tipEn: 'Left signal (Q), release handbrake (Space), press 4 (D) and roll out smoothly.',
    spawn: { x: -51, y: 0.05, z: 45.8, yaw: Math.PI / 2 },
    featured: true,
  },
  {
    id: 'pedestrian',
    number: 2,
    nameVi: '2. Nhường người đi bộ',
    nameEn: '2. Pedestrian Yield',
    tipVi: 'Giữ làn phải (phía dưới vạch đứt trắng), canh cột B (nhấn giữ Z) ngang cột STOP dừng trước vạch vàng.',
    tipEn: 'Stay in right lane, hold Z to align B-pillar with the STOP post and stop before the yellow line.',
    spawn: { x: -37, y: 0.05, z: 45.8, yaw: Math.PI / 2 },
  },
  {
    id: 'hill-start',
    number: 3,
    nameVi: '3. Dốc Đề-pa (10%)',
    nameEn: '3. Hill Start (10%)',
    tipVi: 'Lên dốc 10%, dừng đúng cột STOP giữa dốc. Kéo phanh tay (Space), giữ nửa côn (B2) / mớm ga nhẹ rồi hạ phanh tay vượt dốc!',
    tipEn: 'Stop at the mid-slope STOP post. Pull handbrake (Space), apply half-clutch/light gas, then release handbrake cleanly.',
    spawn: { x: -17, y: 0.05, z: 45.8, yaw: Math.PI / 2 },
    featured: true,
  },
  {
    id: 'wheel-track-z',
    number: 4,
    nameVi: '4. Vệt bánh xe & Chữ Z',
    nameEn: '4. Wheel Track & Z-Turn',
    tipVi: 'Canh tim vô lăng thẳng hàng chấm trắng phía trước để bánh phải lọt giữa 2 thanh cảm biến, rồi cua 2 góc 90° chữ Z.',
    tipEn: 'Align steering center with the front white target so right tires track between the two sensor bars, then take two 90° turns.',
    spawn: { x: 52, y: 0.05, z: 25.0, yaw: -Math.PI / 2 },
    featured: true,
  },
  {
    id: 'intersection',
    number: 5,
    nameVi: '5. Ngã tư đèn tín hiệu',
    nameEn: '5. Traffic Light Junction',
    tipVi: 'Dừng trước vạch vàng khi đèn đỏ, quan sát đồng hồ đếm giây và qua ngã tư khi đèn xanh.',
    tipEn: 'Stop before the yellow line on red, watch the countdown timer, and cross cleanly on green.',
    spawn: { x: -4.0, y: 0.05, z: 16.0, yaw: Math.PI },
  },
  {
    id: 's-curve',
    number: 6,
    nameVi: '6. Đường vòng quanh co (Chữ S)',
    nameEn: '6. S-Curve Alley',
    tipVi: 'Tiến bám lưng, lùi bám bụng — đi chậm ~5 km/h, nhấn giữ V xem gương phải và nhìn gương trái giữ bánh sau cách vỉa đỏ-trắng.',
    tipEn: 'Hug outer curve slowly (~5 km/h); check left & right (hold V) mirrors for rear-wheel clearance.',
    spawn: { x: 4.0, y: 0.05, z: -22.0, yaw: Math.PI / 2 },
    featured: true,
  },
  {
    id: 'vertical-parking',
    number: 7,
    nameVi: '7. Ghép xe dọc (Chuồng dọc)',
    nameEn: '7. Vertical Bay Parking',
    tipVi: 'Bật Cụp gương! Nhấn giữ Z canh cột B/vai ngang giữa chuồng → hết lái trái/phải tiến 45° → vào số R (phím 2) nhìn 2 gương cụp thấy bánh sau lọt gọn trong vạch vàng!',
    tipEn: 'Enable Dip Mirrors! Hold Z for B-pillar mid-bay → angle 45° → shift to R (key 2) and watch rear tires inside yellow lines in both dipped mirrors.',
    spawn: { x: -47.2, y: 0.05, z: -7.5, yaw: Math.PI },
    featured: true,
  },
  {
    id: 'rail-crossing',
    number: 8,
    nameVi: '8. Tạm dừng đường sắt',
    nameEn: '8. Railway Crossing',
    tipVi: 'Giữ làn phải mặt Đông, dừng trước vạch vàng ngang cột STOP đường sắt rồi đi tiếp.',
    tipEn: 'Keep right on east straight, halt cleanly before the yellow railway stop line, then proceed.',
    spawn: { x: 59.8, y: 0.05, z: -4.0, yaw: Math.PI },
  },
  {
    id: 'speed-change',
    number: 9,
    nameVi: '9. Tăng tốc đường bằng',
    nameEn: '9. Straight Speed Change',
    tipVi: 'Qua biển TĂNG SỐ đạp ga > 20 km/h (lên số 2 ở B2), rồi giảm tốc < 20 km/h trước biển GIẢM SỐ.',
    tipEn: 'Accelerate past 20 km/h after the blue start sign, then slow below 20 km/h before the 20 end sign.',
    spawn: { x: 44, y: 0.05, z: -45.8, yaw: -Math.PI / 2 },
  },
  {
    id: 'parallel-parking',
    number: 10,
    nameVi: '10. Ghép xe ngang (Song song)',
    nameEn: '10. Parallel Parking Bay',
    tipVi: 'Bật Cụp gương! Chạy song song chuồng phải → giữ V canh cột B ngang góc trước chuồng → số R (phím 2) hết lái phải nhìn gương trái thấy góc trong → trả thẳng (F) lùi bánh sau gần vạch → hết lái trái lùi gọn!',
    tipEn: 'Enable Dip Mirrors! Align parallel → hold V for B-pillar at front corner → reverse (2) full right until left mirror shows inner corner → straighten (F) → full left lock parallel.',
    spawn: { x: -49.5, y: 0.05, z: 14.8, yaw: Math.PI / 2 },
    featured: true,
  },
  {
    id: 'finish',
    number: 11,
    nameVi: '11. Kết thúc',
    nameEn: '11. Finish Line',
    tipVi: 'Bật xi-nhan phải (R) và giữ thẳng tay lái đi qua vạch KẾT THÚC.',
    tipEn: 'Turn on right indicator (R) and drive straight across the FINISH line.',
    spawn: { x: -24, y: 0.05, z: 24.2, yaw: -Math.PI / 2 },
  },
]

/** Authentic QCVN B-Class parking bays matching the official Thành Công 2026–2027 map. */
export const examParkingBays: readonly ParkingBayZone[] = [
  // Bài 7: Two vertical bays (2.35m × 5.55m) on top-left concrete apron, opening West (-X) so parked car faces -X
  { id: 'vertical-1', kind: 'vertical', cx: -39.6, cz: -14.0, width: 2.35, depth: 5.55, yaw: -Math.PI / 2 },
  { id: 'vertical-2', kind: 'vertical', cx: -39.6, cz: -29.0, width: 2.35, depth: 5.55, yaw: -Math.PI / 2 },
  // Bài 10: Two parallel bays (6.45m × 2.25m) recessed on the right (+Z) curb of the lower-left eastbound lane
  { id: 'parallel-1', kind: 'parallel', cx: -42.0, cz: 17.65, width: 2.25, depth: 6.45, yaw: Math.PI / 2 },
  { id: 'parallel-2', kind: 'parallel', cx: -26.5, cz: 17.65, width: 2.25, depth: 6.45, yaw: Math.PI / 2 },
]

export const examStopLines: readonly StopLineSensor[] = [
  { id: 'stop-start', station: 'start', x: -46.5, y: 0, z: 45.8, width: 3.8, yaw: Math.PI / 2 },
  { id: 'stop-pedestrian', station: 'pedestrian', x: -29.2, y: 0, z: 45.8, width: 3.8, yaw: Math.PI / 2 },
  { id: 'stop-hill', station: 'hill-start', x: -1.5, y: smoothHillY(-1.5), z: 44.0, width: 7.4, yaw: Math.PI / 2 },
  { id: 'stop-int-s', station: 'intersection', x: -4.0, y: 0, z: 9.2, width: 3.8, yaw: 0 },
  { id: 'stop-int-n', station: 'intersection', x: -8.0, y: 0, z: -5.2, width: 3.8, yaw: Math.PI },
  { id: 'stop-int-e', station: 'intersection', x: 1.2, y: 0, z: 0.0, width: 3.8, yaw: Math.PI / 2 },
  { id: 'stop-int-w', station: 'intersection', x: -13.2, y: 0, z: 4.0, width: 3.8, yaw: -Math.PI / 2 },
  { id: 'stop-rail', station: 'rail-crossing', x: 59.8, y: 0, z: -14.5, width: 3.8, yaw: Math.PI },
  { id: 'stop-finish', station: 'finish', x: -47.0, y: 0, z: 24.2, width: 3.8, yaw: -Math.PI / 2 },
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
  leftCm: number
  rightCm: number
  backCm: number
  angleErrorDeg: number
  fullyInside: boolean
  distanceM: number
}

export function evaluateNearestBay(carPos: Vector3, carYaw: number): BayHelperReading | undefined {
  let bestBay: ParkingBayZone | undefined
  let bestDist = 9.5
  for (const bay of examParkingBays) {
    const d = Math.hypot(carPos.x - bay.cx, carPos.z - bay.cz)
    if (d < bestDist) {
      bestDist = d
      bestBay = bay
    }
  }
  if (!bestBay) return undefined

  const dx = carPos.x - bestBay.cx
  const dz = carPos.z - bestBay.cz
  const cos = Math.cos(-bestBay.yaw)
  const sin = Math.sin(-bestBay.yaw)
  const localX = dx * cos - dz * sin
  const localZ = dx * sin + dz * cos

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
  return {
    bayId: bestBay.id,
    kind: bestBay.kind,
    leftCm,
    rightCm,
    backCm,
    angleErrorDeg,
    fullyInside,
    distanceM: bestDist,
  }
}
