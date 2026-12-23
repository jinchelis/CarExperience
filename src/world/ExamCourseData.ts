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
  yaw: number
}

export interface StopLineSensor {
  id: string
  station: ExamStationId
  /** Center of the yellow stop line across the road. */
  x: number
  y: number
  z: number
  width: number
  /** Travel direction yaw (0 = +Z, +PI/2 = +X, PI = -Z, -PI/2 = -X). */
  yaw: number
  /** Position of the roadside B-pillar reference STOP pole (2.55m before the yellow line!). */
  poleOffsetBack: number
}

export const examBounds = { minX: -76, maxX: 76, minZ: -56, maxZ: 60 }

/**
 * Official Vietnam exam stop-line geometry:
 * - YELLOW line + roadside STOP pole sit at the B-PILLAR sightline ("canh cột B / vai ngang vạch vàng là dừng!").
 * - WHITE front-bumper sensor line sits 2.45m AHEAD of the yellow line (Corolla front bumper is +2.17m ahead of B-pillar -> stops ~28cm cleanly before the white line!).
 */
export const B_PILLAR_STOP_LEAD = 2.45

/**
 * Smooth C1 elevation profile of Bài 3 (Dốc Đề-pa 10%) along bottom straight z = +44, x ∈ [-10, +30]:
 * 16m climb (-10 -> +6, crest 1.6m = 10% grade), 8m flat top (+6 -> +14), 16m descent (+14 -> +30).
 */
export function smoothHillY(x: number): number {
  if (x <= -10 || x >= 30) return 0
  if (x < 6) {
    const u = (x + 10) / 16
    return 1.6 * (u * u * (3 - 2 * u) * 0.25 + u * 0.75)
  }
  if (x <= 14) return 1.6
  const u = (30 - x) / 16
  return 1.6 * (u * u * (3 - 2 * u) * 0.25 + u * 0.75)
}

/**
 * Wide, smooth, non-intersecting S-Curve centerline points (matching the 2nd wide S-curve in Thành Công photo!).
 * Enters from West (+X) at (2, -24), curves gently South-East then North-East then exits smoothly South onto the East approach!
 */
export const sCurveControlPoints: readonly [number, number][] = [
  [2, -24],
  [9, -24],
  [16, -29],
  [24, -30],
  [30, -25],
  [28, -18],
  [20, -14],
  [17, -8],
  [22, -2],
  [30, 0],
  [36, 2],
]

/**
 * Official 11-station Vietnam B-Class Driving Exam layout (QCVN / Thành Công 2026–2027 standard).
 */
export const examStations: readonly ExamStation[] = [
  {
    id: 'start',
    number: 1,
    nameVi: '1. Xuất phát',
    nameEn: '1. Start Line',
    tipVi: 'Nghe loa báo danh! Bật xi-nhan trái (Q), hạ phanh tay (Space), vào D (phím 4) đi chậm qua vạch XUẤT PHÁT.',
    tipEn: 'Listen for start chime! Left signal (Q), release handbrake (Space), shift to D (4) and roll across START.',
    spawn: { x: -50, y: 0.05, z: 45.8, yaw: Math.PI / 2 },
    featured: true,
  },
  {
    id: 'pedestrian',
    number: 2,
    nameVi: '2. Nhường người đi bộ',
    nameEn: '2. Pedestrian Yield',
    tipVi: 'Giữ Z canh cột B (vai) NGANG VẠCH VÀNG & cột STOP → cản trước sẽ dừng đẹp ngay trước vạch trắng!',
    tipEn: 'Hold Z to align your B-pillar directly over the YELLOW line & STOP pole — front bumper stops cleanly before the white line!',
    spawn: { x: -38, y: 0.05, z: 45.8, yaw: Math.PI / 2 },
  },
  {
    id: 'hill-start',
    number: 3,
    nameVi: '3. Dốc Đề-pa (10%)',
    nameEn: '3. Hill Start (10%)',
    tipVi: 'Lên dốc, giữ Z canh cột B (vai) NGANG VẠCH VÀNG & cột STOP giữa dốc → kéo phanh tay (Space), mớm côn/ga rồi hạ phanh tay vượt dốc!',
    tipEn: 'Climb ramp, align B-pillar directly over the YELLOW line & STOP pole → pull handbrake (Space), apply half-clutch/gas, release handbrake!',
    spawn: { x: -16, y: 0.05, z: 45.8, yaw: Math.PI / 2 },
    featured: true,
  },
  {
    id: 'wheel-track-z',
    number: 4,
    nameVi: '4. Đôi đũa & Chữ Z',
    nameEn: '4. Wheel Track & Z-Turn',
    tipVi: 'Canh tâm người lái / tâm vô lăng thẳng hàng vạch trắng trên vỉa đối diện → 2 bánh phải lọt gọn giữa đôi đũa sát lề phải!',
    tipEn: 'Align steering/driver center straight with the white target stripe on the opposite curb so your right tires pass cleanly inside the rails!',
    spawn: { x: 52, y: 0.05, z: 24.2, yaw: -Math.PI / 2 },
    featured: true,
  },
  {
    id: 'intersection',
    number: 5,
    nameVi: '5. Ngã tư đèn tín hiệu',
    nameEn: '5. Traffic Light Junction',
    tipVi: 'Quan sát đèn đếm giây; dừng trước vạch vàng khi đèn đỏ và qua ngã tư khi đèn xanh.',
    tipEn: 'Watch the countdown signal; stop before the yellow line on red and cross on green.',
    spawn: { x: -4.0, y: 0.05, z: 16.0, yaw: Math.PI },
  },
  {
    id: 's-curve',
    number: 6,
    nameVi: '6. Đường vòng quanh co (Chữ S)',
    nameEn: '6. S-Curve Alley',
    tipVi: 'Tiến bám lưng, lùi bám bụng — đi chậm ~4–5 km/h bám sát mép ngoài, nhìn gương trái & giữ V xem gương phải.',
    tipEn: 'Hug outer curve slowly (~4–5 km/h); check left & right (hold V) mirrors for rear-wheel clearance.',
    spawn: { x: 1.0, y: 0.05, z: -24.0, yaw: Math.PI / 2 },
    featured: true,
  },
  {
    id: 'vertical-parking',
    number: 7,
    nameVi: '7. Ghép xe dọc (Chuồng dọc)',
    nameEn: '7. Vertical Bay Parking',
    tipVi: 'Bật Cụp gương! Giữ Z canh cột B giữa chuồng → đánh lái tiến 45° → số R (phím 2) lùi nhìn gương cụp thấy bánh sau lọt gọn trong vạch vàng!',
    tipEn: 'Enable Dip Mirrors! Hold Z for B-pillar mid-bay → angle 45° → shift to R (2) and watch rear tires inside yellow lines!',
    spawn: { x: -47.2, y: 0.05, z: -7.5, yaw: Math.PI },
    featured: true,
  },
  {
    id: 'rail-crossing',
    number: 8,
    nameVi: '8. Tạm dừng đường sắt',
    nameEn: '8. Railway Crossing',
    tipVi: 'Giữ Z canh cột B (vai) NGANG VẠCH VÀNG & cột STOP trước đường sắt → cản trước dừng đẹp trước vạch trắng, cách ray 5m!',
    tipEn: 'Hold Z to align B-pillar directly over the YELLOW line & railway STOP pole — front bumper stops cleanly 5m clear of the rails!',
    spawn: { x: 59.8, y: 0.05, z: 0.0, yaw: Math.PI },
  },
  {
    id: 'speed-change',
    number: 9,
    nameVi: '9. Tăng tốc đường bằng',
    nameEn: '9. Straight Speed Change',
    tipVi: 'Qua biển BẮT ĐẦU TĂNG SỐ đạp ga (W) vượt quá 20 km/h (sân tự mở giới hạn 32 km/h), rồi phanh giảm dưới 20 km/h trước biển KẾT THÚC!',
    tipEn: 'Accelerate past 20 km/h after the blue sign (limit lifts to 32 km/h here), then brake below 20 km/h before the 20 end sign!',
    spawn: { x: 44, y: 0.05, z: -45.8, yaw: -Math.PI / 2 },
  },
  {
    id: 'parallel-parking',
    number: 10,
    nameVi: '10. Ghép xe ngang (Song song)',
    nameEn: '10. Parallel Parking Bay',
    tipVi: 'Bật Cụp gương! Ghép gọn chuồng xong chạy tới đèn tín hiệu phía trước, bật xi-nhan phải (R) rẽ phải về vạch KẾT THÚC!',
    tipEn: 'Dip Mirrors! After parallel parking, drive to the signal ahead, turn on right signal (R) and turn right toward FINISH!',
    spawn: { x: -49.5, y: 0.05, z: 14.8, yaw: Math.PI / 2 },
    featured: true,
  },
  {
    id: 'finish',
    number: 11,
    nameVi: '11. Kết thúc & Về khu nhà trường',
    nameEn: '11. Finish & Staging Return',
    tipVi: 'Bật xi-nhan phải (R) đi thẳng qua KẾT THÚC → cua trái rộng vòng xuống đậu sát lề phải trước Nhà trường có loa để bắt đầu lượt thi mới!',
    tipEn: 'Right signal (R) through FINISH → wide left loop back to the right curb beside the School House with PA speakers!',
    spawn: { x: -24, y: 0.05, z: 24.2, yaw: -Math.PI / 2 },
  },
]

export const examParkingBays: readonly ParkingBayZone[] = [
  { id: 'vertical-1', kind: 'vertical', cx: -39.6, cz: -14.0, width: 2.35, depth: 5.55, yaw: -Math.PI / 2 },
  { id: 'vertical-2', kind: 'vertical', cx: -39.6, cz: -29.0, width: 2.35, depth: 5.55, yaw: -Math.PI / 2 },
  { id: 'parallel-1', kind: 'parallel', cx: -42.0, cz: 17.65, width: 2.25, depth: 6.45, yaw: Math.PI / 2 },
  { id: 'parallel-2', kind: 'parallel', cx: -26.5, cz: 17.65, width: 2.25, depth: 6.45, yaw: Math.PI / 2 },
]

/**
 * Official FULL-WIDTH (7.4m across both lanes!) yellow stop lines.
 * For Bài 2 (Pedestrian), Bài 3 (Hill) and Bài 8 (Railway):
 * - YELLOW line + STOP pole sit at the B-pillar sightline (`x`/`z` below).
 * - WHITE front-bumper sensor line sits `B_PILLAR_STOP_LEAD` (2.45m) ahead!
 */
export const examStopLines: readonly StopLineSensor[] = [
  { id: 'stop-start', station: 'start', x: -46.0, y: 0, z: 44.0, width: 7.4, yaw: Math.PI / 2, poleOffsetBack: 0 },
  { id: 'stop-pedestrian', station: 'pedestrian', x: -30.5, y: 0, z: 44.0, width: 7.4, yaw: Math.PI / 2, poleOffsetBack: B_PILLAR_STOP_LEAD },
  { id: 'stop-hill', station: 'hill-start', x: 0.0, y: smoothHillY(0.0), z: 44.0, width: 7.4, yaw: Math.PI / 2, poleOffsetBack: B_PILLAR_STOP_LEAD },
  { id: 'stop-int-s', station: 'intersection', x: -6.0, y: 0, z: 9.2, width: 7.4, yaw: Math.PI, poleOffsetBack: 0 },
  { id: 'stop-int-n', station: 'intersection', x: -6.0, y: 0, z: -5.2, width: 7.4, yaw: 0, poleOffsetBack: 0 },
  { id: 'stop-int-e', station: 'intersection', x: 1.2, y: 0, z: 2.0, width: 7.4, yaw: -Math.PI / 2, poleOffsetBack: 0 },
  { id: 'stop-int-w', station: 'intersection', x: -13.2, y: 0, z: 2.0, width: 7.4, yaw: Math.PI / 2, poleOffsetBack: 0 },
  // Bài 10 exit right-turn signal stop line (facing Eastbound traffic leaving Parallel Parking!)
  { id: 'stop-parallel-exit', station: 'parallel-parking', x: -14.2, y: 0, z: 14.0, width: 7.4, yaw: Math.PI / 2, poleOffsetBack: 0 },
  // Bài 8 Railway crossing: yellow B-pillar line at z = -10.5, white bumper line at z = -12.95 (5.05m before rails at z = -18!)
  { id: 'stop-rail', station: 'rail-crossing', x: 58.0, y: 0, z: -10.5, width: 7.4, yaw: Math.PI, poleOffsetBack: B_PILLAR_STOP_LEAD },
  { id: 'stop-finish', station: 'finish', x: -45.5, y: 0, z: 26.0, width: 7.4, yaw: -Math.PI / 2, poleOffsetBack: 0 },
]

/** Returns true when car is inside Bài 9 Speed-Change straight (allows >20 km/h acceleration up to 32 km/h). */
export function isInSpeedChangeZone(x: number, z: number): boolean {
  return z < -39 && z > -50 && x > -46 && x < 42
}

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
  let bestDist = 8.5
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
