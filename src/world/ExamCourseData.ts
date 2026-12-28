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
  /** For parallel bays: 'right' = bay on driver's right curb (default), 'left' = bay on driver's left curb. */
  side?: 'right' | 'left'
  /** Bonus free-practice bay (ignored during scored exam / Auto-Demo, still measured by Bay Helper!). */
  practiceOnly?: boolean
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
  /** White front-bumper sensor line distance AHEAD of the yellow B-pillar stop line (2.45m). */
  poleOffsetBack: number
}

export type EmergencySpotId = 'D1' | 'D2' | 'D3'

export interface EmergencySpotSpec {
  id: EmergencySpotId
  /** Ground marker center X/Z and travel direction yaw. */
  x: number
  z: number
  yaw: number
  /** Trigger AABB on straight road segment. */
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  /** Prerequisite station that must be completed before this D spot can fire. */
  requires: ExamStationId
  /** Roadside D warning post offset (x, z). */
  postX: number
  postZ: number
  labelVi: string
  labelEn: string
}

/**
 * Official 3 Vietnam B1/B2 Emergency-Stop ("3 Điểm D — Tình huống khẩn cấp") locations:
 * - D1: Straight road after Crossroads 5 (1st pass) approaching Bài 6B S-Curve.
 * - D2: Straight road after Bài 7B Vertical Parking heading North toward Bài 8 Railway.
 * - D3: Straight road right before Bài 9 Speed Change (after Bài 8 Railway).
 * Each exam run randomly activates EXACTLY ONE of D1, D2, or D3 — once triggered, later D spots never fire again!
 */
export const examEmergencySpots: readonly EmergencySpotSpec[] = [
  {
    id: 'D1',
    x: -24.0,
    z: -2.0,
    yaw: -Math.PI / 2,
    minX: -31.0,
    maxX: -17.0,
    minZ: -5.2,
    maxZ: 1.5,
    requires: 'intersection',
    postX: -24.0,
    postZ: -6.8,
    labelVi: 'Điểm D1 (sau Ngã tư lần đầu tiến vào Chữ S)',
    labelEn: 'Point D1 (after 1st intersection toward S-Curve)',
  },
  {
    id: 'D2',
    x: 2.2,
    z: -19.0,
    yaw: Math.PI,
    minX: -0.8,
    maxX: 5.0,
    minZ: -24.0,
    maxZ: -14.0,
    requires: 'vertical-parking',
    postX: 5.4,
    postZ: -19.0,
    labelVi: 'Điểm D2 (sau Ghép dọc lên Đường sắt)',
    labelEn: 'Point D2 (after Vertical Parking toward Railway)',
  },
  {
    id: 'D3',
    x: -44.0,
    z: -42.35,
    yaw: -Math.PI / 2,
    minX: -50.0,
    maxX: -38.0,
    minZ: -44.6,
    maxZ: -40.1,
    requires: 'rail-crossing',
    postX: -44.0,
    postZ: -45.4,
    labelVi: 'Điểm D3 (trước bài Tăng tốc đường bằng)',
    labelEn: 'Point D3 (before Straight Speed Change)',
  },
]

export const examBounds = { minX: -88, maxX: 74, minZ: -58, maxZ: 64 }

/**
 * Official Vietnam exam stop-line geometry:
 * - YELLOW line + roadside STOP pole sit at the B-PILLAR sightline ("canh cột B / vai ngang vạch vàng là dừng!").
 * - WHITE front-bumper sensor line sits 2.45m AHEAD of the yellow line (Corolla bumper +2.17m -> stops ~28cm before white line!).
 */
export const B_PILLAR_STOP_LEAD = 2.45

/**
 * Calibrated Bài 3 (Dốc Đề-pa) elevation profile along East straight x = +58:
 * - Exact 12.0% grade (10% QCVN + 2% laptop-practice margin ≈ 6.84° angle)
 * - 15m climb (z = +10.0 -> -5.5 with 0.5m smooth C1 entry/crest fillets) -> exact 1.80m flat crest (-5.5 -> -13.5)
 * - Symmetric 15m descent (-13.5 -> -29.0) back to y = 0.
 */
export function smoothHillY(z: number): number {
  if (z >= 10 || z <= -29) return 0
  // Climb (z: +10.0 -> -5.5)
  if (z > 9.5) {
    const s = 10 - z
    return 0.12 * s * s
  }
  if (z >= -5.0) {
    return 0.03 + 0.12 * (9.5 - z)
  }
  if (z > -5.5) {
    const s = z + 5.5
    return 1.8 - 0.12 * s * s
  }
  // Flat 8m crest at 1.80m
  if (z >= -13.5) return 1.8
  // Descent (z: -13.5 -> -29.0)
  if (z > -14.0) {
    const s = -13.5 - z
    return 1.8 - 0.12 * s * s
  }
  if (z >= -28.5) {
    return 1.77 - 0.12 * (-14.0 - z)
  }
  const s = z + 29.0
  return 0.12 * s * s
}

/**
 * Bài 6B (Đường vòng quanh co — TRUE capital letter "S" matching the official QCVN exam video):
 * Enclosed inside a seamless full-grass block (`S_CURVE_BLOCK`: x ∈ [-43.0, -8.5], z ∈ [-38.5, -7.5]):
 * - West entry straight stem: (-43.0, -11.4) -> (-24.5, -11.4) heading East (+X)
 * - Bend 1 (180° CCW / LEFT turn, center (-24.5, -17.2), R = 5.80m) -> waist (-24.5, -23.0) -> (-27.5, -23.0)
 * - Bend 2 (180° CW / RIGHT turn, center (-27.5, -28.8), R = 5.80m) -> top (-27.5, -34.6)
 * - East exit straight stem: (-27.5, -34.6) -> (-8.5, -34.6) heading East (+X) -> turns RIGHT onto x = -2.2 to Bài 5!
 */
export const S_CURVE_BLOCK = { minX: -43.0, maxX: -8.5, minZ: -38.5, maxZ: -7.5 } as const
export const S_CURVE_HALF_WIDTH = 2.30

export const sCurveControlPoints: readonly [number, number][] = (() => {
  const pts: [number, number][] = []
  const R = 5.8
  // Entry straight stem (-43.0 -> -24.5 at z = -11.4)
  for (let i = 0; i <= 5; i++) {
    pts.push([-43.0 + ((-24.5 - -43.0) * i) / 5, -11.4])
  }
  // Bend 1: 180° CCW (LEFT turn) around C1 = (-24.5, -17.2)
  const arcSteps = 20
  for (let i = 1; i <= arcSteps; i++) {
    const a = Math.PI / 2 - (Math.PI * i) / arcSteps
    pts.push([-24.5 + R * Math.cos(a), -17.2 + R * Math.sin(a)])
  }
  // Short straight waist (-24.5 -> -27.5 at z = -23.0)
  pts.push([-26.0, -23.0], [-27.5, -23.0])
  // Bend 2: 180° CW (RIGHT turn) around C2 = (-27.5, -28.8)
  for (let i = 1; i <= arcSteps; i++) {
    const a = Math.PI / 2 + (Math.PI * i) / arcSteps
    pts.push([-27.5 + R * Math.cos(a), -28.8 + R * Math.sin(a)])
  }
  // Exit straight stem (-27.5 -> -8.5 at z = -34.6)
  for (let i = 1; i <= 5; i++) {
    pts.push([-27.5 + ((-8.5 - -27.5) * i) / 5, -34.6])
  }
  return pts
})()

/** Exact 2D XZ normals & curb edge polylines for Bài 6B S-curve (shared by ExamGrounds & ExamScoring!). */
export function buildSCurveEdges(halfW = S_CURVE_HALF_WIDTH): { left: [number, number][]; right: [number, number][] } {
  const nPts = sCurveControlPoints.length
  const left: [number, number][] = []
  const right: [number, number][] = []
  for (let i = 0; i < nPts; i++) {
    const prev = sCurveControlPoints[Math.max(0, i - 1)]!
    const next = sCurveControlPoints[Math.min(nPts - 1, i + 1)]!
    const tx = next[0] - prev[0]
    const tz = next[1] - prev[1]
    const len = Math.hypot(tx, tz) || 1
    // Heading East (+X, tz=0): driver's LEFT is North (-Z) = (tz, -tx); driver's RIGHT is South (+Z) = (-tz, tx)
    const lx = (tz / len) * halfW
    const lz = (-tx / len) * halfW
    const [x, z] = sCurveControlPoints[i]!
    left.push([x + lx, z + lz])
    right.push([x - lx, z - lz])
  }
  return { left, right }
}

/**
 * Official 11-station Vietnam B1/B2 Driving Exam layout matching the user's exact diagram (Image 1 & Image 2):
 * 1 (East S->N) -> 2 (Pedestrian) -> 3 (Gentle Hill) -> 4B (Wide 5.2m Đôi đũa & Z) -> 5 (Crossroads)
 * -> 6B (180° Right-loop S-curve -> Right exit straight through Crossroads 5) -> 7B (Image 2 T-shaped vertical bays)
 * -> 5 (Northbound) -> 8 (North straight Railway) -> 9 (West straight Speed Change with overhead gantries)
 * -> 10B (South-Center Parallel bays + exit signal) -> 11 (Finish straight) -> Nhà Điều Hành -> 1!
 */
export const examStations: readonly ExamStation[] = [
  {
    id: 'start',
    number: 1,
    nameVi: '1. Xuất phát',
    nameEn: '1. Start Line',
    tipVi: 'Tiến nhẹ tới trước vạch XUẤT PHÁT rồi dừng thẳng xe để nghe loa hô "Bắt đầu thi!" → bật xi-nhan trái (Q), hạ phanh tay (Space), tiến qua vạch XUẤT PHÁT.',
    tipEn: 'Roll up before START and stop straight to hear "Exam begins!" → left signal (Q), release handbrake (Space), roll across START.',
    spawn: { x: 59.8, y: 0.05, z: 44.2, yaw: Math.PI },
    featured: true,
  },
  {
    id: 'pedestrian',
    number: 2,
    nameVi: '2. Nhường người đi bộ',
    nameEn: '2. Pedestrian Yield',
    tipVi: 'Chuẩn QCVN: Giữ Z (góc 90° vuông góc) canh cột B & vai NGANG CỌC ĐỎ-TRẮNG / VẠCH ĐEN-TRẮNG BÊN TRÁI (hoặc ngó góc gương trái trùng vạch trắng phía trước)!',
    tipEn: 'Hold Z (exact 90° left) to align your B-pillar directly with the LEFT red-white pole & yellow line (or left mirror corner over the white line)!',
    spawn: { x: 59.8, y: 0.05, z: 30.0, yaw: Math.PI },
  },
  {
    id: 'hill-start',
    number: 3,
    nameVi: '3. Dốc Đề-pa',
    nameEn: '3. Hill Start',
    tipVi: 'Lên dốc chậm, giữ Z (90° trái) canh cột B & vai NGANG CỌC ĐỎ-TRẮNG BÊN TRÁI & VẠCH VÀNG → kéo phanh tay (Space), mớm ga/côn rồi hạ phanh vượt dốc!',
    tipEn: 'Climb slowly, hold Z (exact 90° left) to align B-pillar with the LEFT pole & yellow line → handbrake (Space), add gas/clutch, release handbrake!',
    spawn: { x: 59.8, y: 0.05, z: 12.5, yaw: Math.PI },
    featured: true,
  },
  {
    id: 'wheel-track-z',
    number: 4,
    nameVi: '4. Đôi đũa & Chữ Z',
    nameEn: '4. Wheel Track & Z-Turn',
    tipVi: 'Bò chậm trên đường Bắc tới vai trái (giữ Z) ngang vạch trắng & cọc đỏ-trắng → đánh HẾT LÁI TRÁI (A) bò chậm là vừa y thẳng tâm đôi đũa (không cần chỉnh qua phải)!',
    tipEn: 'Creep West until left shoulder (Z) meets the white line & left pole → hold FULL LEFT (A) at creep speed to slot dead-straight into the 7.5m wheel track!',
    spawn: { x: 35.0, y: 0.05, z: -42.35, yaw: -Math.PI / 2 },
    featured: true,
  },
  {
    id: 'intersection',
    number: 5,
    nameVi: '5. Ngã tư đèn tín hiệu (7s xanh)',
    nameEn: '5. Traffic Light Junction (7s Green)',
    tipVi: 'Đèn xanh chỉ 7 giây! Canh dừng trước biển báo bên cạnh & vạch vàng khi đèn đỏ/cuối vàng, đi thẳng khi xanh.',
    tipEn: 'Green lasts 7s! Stop before the roadside sign & yellow line on red, proceed smoothly on green.',
    spawn: { x: 12.2, y: 0.05, z: 0.2, yaw: -Math.PI / 2 },
  },
  {
    id: 's-curve',
    number: 6,
    nameVi: '6. Đường vòng quanh co (6B)',
    nameEn: '6. S-Curve Alley (6B)',
    tipVi: 'Tới chữ B to ngoài đường nhựa → đi chậm vừa tới chữ B chỗ gương thì đánh hết lái phải tiến vào chữ S, bám lưng chậm ~4 km/h rồi bo phải ra thẳng đèn đỏ!',
    tipEn: 'Follow the open road to the painted B marker, slow down & turn full RIGHT into S-curve 6B, hug the outer arc slowly then turn RIGHT to the traffic light!',
    spawn: { x: -32.0, y: 0.05, z: -2.5, yaw: -Math.PI / 2 },
    featured: true,
  },
  {
    id: 'vertical-parking',
    number: 7,
    nameVi: '7. Ghép xe dọc (2 chuồng 7B)',
    nameEn: '7. Vertical Bay Parking (2 Courts 7B)',
    tipVi: 'Đi đường Nam (phía trên vạch vàng đôi) rẽ phải vào sân ghép dọc hướng Bắc, bám lề trái tới vai ngang vạch trắng giữa chuồng → hết lái phải tiến 45° → số R hết lái trái lùi qua 2 vạch vàng cảm biến → ra chuồng rẽ phải ra đường Nam → rẽ phải lên làn trong (bên phải vạch vàng đôi) tới cánh Tây Ngã tư → dừng đèn đỏ, bật xi-nhan trái (Q) RẼ TRÁI lên Bài 8!',
    tipEn: 'Enter vertical court heading North from the South road, hug left curb to bay-center white line → full right 45° → R full left over twin yellow lines → exit right onto South road → right onto inner West lane (right of double yellow divider) to Crossroads West arm → stop at signal, signal LEFT (Q) & TURN LEFT to Railway!',
    spawn: { x: -36.32, y: 0.05, z: 34.5, yaw: Math.PI },
    featured: true,
  },
  {
    id: 'rail-crossing',
    number: 8,
    nameVi: '8. Tạm dừng đường sắt',
    nameEn: '8. Railway Crossing',
    tipVi: 'Chuẩn QCVN: Giữ Z (90° trái) canh cột B & vai NGANG CỌC TRÁI & VẠCH ĐEN-TRẮNG / VẠCH VÀNG (gương trái trùng vạch trắng) → cản trước dừng cách ray > 5m!',
    tipEn: 'Hold Z (exact 90° left) to align B-pillar directly with the LEFT pole & yellow line — front bumper stops > 5m clear of rails!',
    spawn: { x: -6.0, y: 0.05, z: -42.35, yaw: -Math.PI / 2 },
  },
  {
    id: 'speed-change',
    number: 9,
    nameVi: '9. Tăng tốc đường bằng',
    nameEn: '9. Straight Speed Change',
    tipVi: 'Nhìn 3 biển báo bên lề phải! Qua vạch vàng & biển BẮT ĐẦU TĂNG SỐ đạp ga (W) vượt > 20 km/h (mở giới hạn 32 km/h) qua biển 20 xanh, rồi phanh giảm dưới 20 km/h trước biển 20 đỏ!',
    tipEn: 'Watch the 3 roadside signs on the right shoulder! Cross the yellow line at START & accelerate > 20 km/h past blue 20, then slow < 20 before the red-bordered 20 sign!',
    spawn: { x: -66.55, y: 0.05, z: -32.0, yaw: 0 },
  },
  {
    id: 'parallel-parking',
    number: 10,
    nameVi: '10. Ghép xe ngang (10B)',
    nameEn: '10. Parallel Parking Bay (10B)',
    tipVi: 'Trước khi cua vào bài: canh vai ngang vạch trắng giữa đường rồi dừng hẳn đánh hết lái trái cua vào thẳng làn! Bật Cụp gương → gương ngang vỉa → hết lái trái 37° → số R trả thẳng lùi chạm ống su đen → hết lái trái vào chuồng → hết lái trái thoát chuồng → xi-nhan phải (R) về KẾT THÚC!',
    tipEn: 'Before turning in: align shoulder with white centerline, stop & turn full left cleanly into lane! Dip Mirrors → mirror at curb → full left 37° → R straight to black pipe → full left in → full left out → signal right (R) to FINISH!',
    spawn: { x: 13.55, y: 0.05, z: 39.5, yaw: Math.PI },
    featured: true,
  },
  {
    id: 'finish',
    number: 11,
    nameVi: '11. Kết thúc & Đỗ xe bên trường',
    nameEn: '11. Finish & Park at School',
    tipVi: 'Bật xi-nhan phải (R) đi thẳng qua vạch KẾT THÚC (z = 35) → cua trái đỗ gọn vào lề trước Nhà điều hành (bên trường) trả xe! (Muốn thi vòng mới chỉ cần lái lên trước vạch Xuất phát đứng thẳng xe.)',
    tipEn: 'Right signal (R) straight across FINISH (z = 35) → turn left and park cleanly beside the Driving School hall! (To start a new run, drive up and stop straight before START.)',
    spawn: { x: 28.5, y: 0.05, z: 12.0, yaw: 0 },
  },
]

/**
 * 5 parking bays:
 * - Bài 7B (`vertical-1` & `vertical-2`): QCVN enclosed T-box vertical bays.
 * - Bài 10B (`parallel-1` & `parallel-2`): Flush right-side parallel bays (cx = +16.0, left bay removed for wide clean lane!).
 * - Bonus `practice-parallel` (`practiceOnly: true`): Free-practice right-side parallel bay tucked into the median edge along
 *   the extended Bài 11 Finish straight (ignored during scored exam / Auto-Demo!).
 */
export const examParkingBays: readonly ParkingBayZone[] = [
  // Two flipped staggered vertical parking courts opening SOUTH toward the wide South road (z = 38.6):
  // Entering Northbound (yaw = PI), both bays sit on the WEST (-X, driver's left!) opening EAST (+X, yaw = +PI/2)
  // so exiting ALWAYS turns RIGHT (South out court -> RIGHT West along South road -> RIGHT North up inner West lane)!
  { id: 'vertical-1', kind: 'vertical', cx: -40.775, cz: 26.0, width: 2.65, depth: 5.55, yaw: Math.PI / 2 },
  { id: 'vertical-2', kind: 'vertical', cx: -21.275, cz: 29.6, width: 2.65, depth: 5.55, yaw: Math.PI / 2 },
  { id: 'parallel-1', kind: 'parallel', side: 'right', cx: 16.0, cz: 33.0, width: 2.40, depth: 8.40, yaw: Math.PI },
  { id: 'parallel-2', kind: 'parallel', side: 'right', cx: 16.0, cz: 21.0, width: 2.40, depth: 8.40, yaw: Math.PI },
  { id: 'practice-parallel', kind: 'parallel', side: 'right', practiceOnly: true, cx: 21.8, cz: 22.0, width: 2.40, depth: 8.40, yaw: 0 },
]

/** All FULL-WIDTH (7.4m across both lanes!) yellow stop lines matching Image 1. */
export const examStopLines: readonly StopLineSensor[] = [
  { id: 'stop-start', station: 'start', x: 58.0, y: 0, z: 36.0, width: 7.4, yaw: Math.PI, poleOffsetBack: 0 },
  // Bài 2 Pedestrian (East straight heading -Z): yellow B-pillar line z = +22.0 extended past left yellow border to left curb!
  { id: 'stop-pedestrian', station: 'pedestrian', x: 57.7, y: 0, z: 22.0, width: 8.6, yaw: Math.PI, poleOffsetBack: B_PILLAR_STOP_LEAD },
  // Bài 3 QCVN 10% Hill (15m climb -> 1.50m crest, 7m wide): yellow B-pillar line z = +1.5 (8.5m up from foot +10 -> rear bumper 6.33m past foot!), white bumper line z = -0.95
  { id: 'stop-hill', station: 'hill-start', x: 58.0, y: smoothHillY(1.5), z: 1.5, width: 6.8, yaw: Math.PI, poleOffsetBack: B_PILLAR_STOP_LEAD },
  // Bài 5 Center Crossroads (0, +2) — compact realistic Vietnamese exam intersection!
  { id: 'stop-int-s', station: 'intersection', x: 0.0, y: 0, z: 7.8, width: 7.0, yaw: Math.PI, poleOffsetBack: 0 },
  { id: 'stop-int-n', station: 'intersection', x: 0.0, y: 0, z: -3.8, width: 7.0, yaw: 0, poleOffsetBack: 0 },
  { id: 'stop-int-e', station: 'intersection', x: 5.8, y: 0, z: 2.0, width: 7.0, yaw: -Math.PI / 2, poleOffsetBack: 0 },
  { id: 'stop-int-w', station: 'intersection', x: -5.8, y: 0, z: 2.0, width: 7.0, yaw: Math.PI / 2, poleOffsetBack: 0 },
  // Bài 10B exit traffic light (aligned with rightward-shifted driving lane x = +12.2!)
  { id: 'stop-parallel-exit', station: 'parallel-parking', x: 12.2, y: 0, z: 9.8, width: 7.0, yaw: Math.PI, poleOffsetBack: 0 },
  // Bài 8 Railway crossing (crisp 4.5m single-lane North straight, extended across left yellow line -40.1 to left curb -39.3 for cockpit sightline!)
  { id: 'stop-rail', station: 'rail-crossing', x: -16.0, y: 0, z: -41.95, width: 5.3, yaw: -Math.PI / 2, poleOffsetBack: B_PILLAR_STOP_LEAD },
  // Bài 11 Extended Finish straight (shifted rightward to x = +28.5 and extended South to z = +35.0!)
  { id: 'stop-finish', station: 'finish', x: 28.5, y: 0, z: 35.0, width: 7.4, yaw: 0, poleOffsetBack: 0 },
]

/** Returns true when car is inside Bài 9 Speed-Change straight on the crisp 4.5m outer West edge (x ∈ [-69.4, -64.2], z ∈ [-36, +34]). */
export function isInSpeedChangeZone(x: number, z: number): boolean {
  return x < -64.2 && x > -69.4 && z > -36 && z < 34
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
  practiceOnly?: boolean
  leftCm: number
  rightCm: number
  backCm: number
  angleErrorDeg: number
  fullyInside: boolean
  distanceM: number
}

export interface GrassIslandSpec {
  cx: number
  cz: number
  w: number
  d: number
  decorate?: boolean
}

export interface AabbTriggerZone {
  station: ExamStationId
  requires: ExamStationId
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  labelVi: string
  labelEn: string
  reqVi: string
  reqEn: string
}

/**
 * Single source of truth for all curbed grass islands inside the exam grounds.
 * Shared by ExamGrounds (3D curbs + landscaping) and ExamScoring (lightweight 2D curb-mount detection).
 */
export const examGrassIslands: readonly GrassIslandSpec[] = [
  // 1. Top-Right islands framing widened Bài 4B 4.6m Đôi đũa & Chữ Z (90° Left -> short leg -> 90° Right) & Crossroads 5 NE corner
  { cx: 14.1, cz: -21.3, w: 18.2, d: 35.4 },
  { cx: 40.4, cz: -30.05, w: 25.2, d: 17.9 },
  { cx: 28.5, cz: -10.05, w: 10.6, d: 12.9 },
  { cx: 45.7, cz: -4.25, w: 14.6, d: 33.7 },
  { cx: 35.0, cz: 8.4, w: 6.4, d: 8.4 },
  // 2. Top-Left Bài 6B (true letter "S") uses two seamless extruded grass polygons hugging S_CURVE_BLOCK (no boxy islands!)
  // 3. Compact Bottom-Left islands framing the 2 flipped South-opening vertical courts
  //    West edge extended to x = -58.5 so inner West exit road is a crisp SINGLE lane (x ∈ [-64.3, -58.5], 5.8m wide)!
  { cx: -32.25, cz: 13.4, w: 52.5, d: 12.2 },
  { cx: -51.35, cz: 29.2, w: 14.3, d: 18.8 },
  { cx: -27.8, cz: 29.2, w: 6.2, d: 18.8 },
  { cx: -8.6, cz: 29.2, w: 5.6, d: 18.8 },
  // 4. South-Center medians framing Bài 10B & Bài 11 Finish (median x=18.9 extended North to z=9.0 to house final intersection signal cleanly!)
  { cx: 5.7, cz: 24.9, w: 2.2, d: 28.2 },
  { cx: 18.9, cz: 23.95, w: 3.0, d: 29.9 },
  { cx: 21.8, cz: 16.0, w: 2.6, d: 5.0 },
  { cx: 21.8, cz: 32.2, w: 2.6, d: 13.4 },
]

/** Exclusive AABB Trigger Zones for wrong-sequence ("Đi sai trình tự bài thi") direct-fail checks. */
export const examSequenceTriggerZones: readonly AabbTriggerZone[] = [
  { station: 'wheel-track-z', requires: 'hill-start', minX: 23.2, maxX: 27.4, minZ: -36.0, maxZ: -22.0, labelVi: 'Bài 4 (Đôi đũa)', labelEn: 'Station 4 (Wheel Track)', reqVi: 'Bài 3 (Dốc Đề-pa)', reqEn: 'Station 3 (Hill Start)' },
  { station: 'intersection', requires: 'wheel-track-z', minX: -4.2, maxX: 4.2, minZ: -2.2, maxZ: 6.2, labelVi: 'Bài 5 (Ngã tư)', labelEn: 'Station 5 (Junction)', reqVi: 'Bài 4 (Đôi đũa & Chữ Z)', reqEn: 'Station 4 (Wheel Track & Z)' },
  { station: 's-curve', requires: 'intersection', minX: -41.5, maxX: -10.5, minZ: -37.0, maxZ: -9.5, labelVi: 'Bài 6 (Chữ S)', labelEn: 'Station 6 (S-Curve)', reqVi: 'Bài 5 (Ngã tư)', reqEn: 'Station 5 (Junction)' },
  { station: 'vertical-parking', requires: 's-curve', minX: -44.0, maxX: -11.5, minZ: 19.8, maxZ: 38.6, labelVi: 'Bài 7 (Ghép dọc)', labelEn: 'Station 7 (Vertical Bay)', reqVi: 'Bài 6 (Chữ S)', reqEn: 'Station 6 (S-Curve)' },
  { station: 'rail-crossing', requires: 'vertical-parking', minX: -26.0, maxX: -12.0, minZ: -45.0, maxZ: -40.2, labelVi: 'Bài 8 (Đường sắt)', labelEn: 'Station 8 (Railway)', reqVi: 'Bài 7 (Ghép dọc)', reqEn: 'Station 7 (Vertical Bay)' },
  { station: 'speed-change', requires: 'rail-crossing', minX: -69.2, maxX: -64.4, minZ: -26.0, maxZ: 20.0, labelVi: 'Bài 9 (Tăng tốc)', labelEn: 'Station 9 (Speed Change)', reqVi: 'Bài 8 (Đường sắt)', reqEn: 'Station 8 (Railway)' },
  { station: 'parallel-parking', requires: 'speed-change', minX: 9.5, maxX: 17.5, minZ: 19.0, maxZ: 37.5, labelVi: 'Bài 10 (Ghép ngang)', labelEn: 'Station 10 (Parallel Bay)', reqVi: 'Bài 9 (Tăng tốc)', reqEn: 'Station 9 (Speed Change)' },
  { station: 'finish', requires: 'parallel-parking', minX: 24.5, maxX: 32.5, minZ: 35.0, maxZ: 40.5, labelVi: 'Bài 11 (Kết thúc)', labelEn: 'Station 11 (Finish)', reqVi: 'Bài 10 (Ghép ngang)', reqEn: 'Station 10 (Parallel Bay)' },
]

/** Exact Corolla/Vios 4-wheel offsets matching viosSpec.wheels ([FL, FR, RL, RR]). */
const WHEEL_OFFSETS_2D: readonly [number, number][] = [
  [0.74, 1.253],
  [-0.74, 1.253],
  [0.74, -1.293],
  [-0.74, -1.293],
]

/** Zero-allocation 2D XZ projection of all 4 wheel contact points into `out` (8 floats: x0,z0..x3,z3). */
export function projectFourWheels2D(x: number, z: number, yaw: number, out: Float64Array) {
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  for (let i = 0; i < 4; i++) {
    const [lx, lz] = WHEEL_OFFSETS_2D[i]!
    out[i * 2] = x + lx * cos + lz * sin
    out[i * 2 + 1] = z - lx * sin + lz * cos
  }
}

/** Fast 2D point-to-segment distance on the XZ plane (zero heap allocations). */
export function distPointToSegment2D(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax
  const vz = bz - az
  const lenSq = vx * vx + vz * vz
  if (lenSq < 1e-8) return Math.hypot(px - ax, pz - az)
  let t = ((px - ax) * vx + (pz - az) * vz) / lenSq
  if (t < 0) t = 0
  else if (t > 1) t = 1
  return Math.hypot(px - (ax + t * vx), pz - (az + t * vz))
}

/** Checks whether a projected 2D wheel point climbed inside any curbed grass island AABB or Bài 6B S-curve grass block. */
export function isWheelOnGrassIsland2D(wx: number, wz: number, inset = 0.28): boolean {
  for (const isl of examGrassIslands) {
    const hw = isl.w / 2 - inset
    const hd = isl.d / 2 - inset
    if (hw <= 0 || hd <= 0) continue
    if (wx >= isl.cx - hw && wx <= isl.cx + hw && wz >= isl.cz - hd && wz <= isl.cz + hd) {
      return true
    }
  }
  // Check seamless extruded grass polygons inside Bài 6B S_CURVE_BLOCK
  if (
    wx >= S_CURVE_BLOCK.minX + inset &&
    wx <= S_CURVE_BLOCK.maxX - inset &&
    wz >= S_CURVE_BLOCK.minZ + inset &&
    wz <= S_CURVE_BLOCK.maxZ - inset
  ) {
    let minD = Infinity
    for (let i = 0; i < sCurveControlPoints.length - 1; i++) {
      const a = sCurveControlPoints[i]!
      const b = sCurveControlPoints[i + 1]!
      const d = distPointToSegment2D(wx, wz, a[0], a[1], b[0], b[1])
      if (d < minD) minD = d
    }
    if (minD > S_CURVE_HALF_WIDTH + inset) return true
  }
  return false
}

export type Segment2D = readonly [number, number, number, number]

/** Builds smooth quarter-circle arc segments on XZ plane so curved yellow corner dividers share exact geometry & scoring! */
export function buildArcSegments2D(cx: number, cz: number, r: number, startRad: number, endRad: number, steps = 10): Segment2D[] {
  const segs: Segment2D[] = []
  for (let i = 0; i < steps; i++) {
    const a0 = startRad + ((endRad - startRad) * i) / steps
    const a1 = startRad + ((endRad - startRad) * (i + 1)) / steps
    segs.push([cx + r * Math.cos(a0), cz + r * Math.sin(a0), cx + r * Math.cos(a1), cz + r * Math.sin(a1)])
  }
  return segs
}

/** Smooth curved single yellow divider arcs at NW entry (-58.3, -34.1) & SW exit (-58.3, 37.8) of Bài 9 (R = 6.0m). */
export const westCornerYellowArcs2D: readonly Segment2D[] = [
  // NW corner: smoothly connects North yellow edge (-58.3, -40.1) -> West divider (-64.3, -34.1)
  ...buildArcSegments2D(-58.3, -34.1, 6.0, -Math.PI / 2, -Math.PI, 10),
  // SW corner: smoothly connects West divider (-64.3, 37.8) -> South divider (-58.3, 43.8)
  ...buildArcSegments2D(-58.3, 37.8, 6.0, Math.PI, Math.PI / 2, 10),
]

/** Solid yellow lane dividers & compound perimeter yellow lines (touching with any wheel deducts -5 pts, repeating every 5s!). */
export const solidYellowDividerSegments2D: readonly Segment2D[] = [
  // Continuous single solid yellow divider along West -> SW curve -> South (plus NW curve into North edge!)
  [-64.3, -34.1, -64.3, 37.8],
  [-58.3, 43.8, 4.2, 43.8],
  ...westCornerYellowArcs2D,
  // Continuous solid yellow centerline along Crossroads 5 West & East arms
  [-58.5, 2.0, -5.8, 2.0],
  [5.8, 2.0, 22.0, 2.0],
  // Continuous solid yellow centerline along Central North-South axis (x = 0) North & South of Crossroads 5!
  [0.0, -39.5, 0.0, -3.8],
  [0.0, 7.8, 0.0, 38.6],
  // Outer compound solid yellow perimeter boundary lines (North -44.6 & West -68.8 crisp 4.5m single lanes, South +49.0!)
  [-68.8, -44.6, 62.5, -44.6],
  [62.5, -44.6, 62.5, 49.0],
  [62.5, 49.0, -68.8, 49.0],
  [-68.8, 49.0, -68.8, -44.6],
]

/** QCVN 4.2 Diagonal Hatched No-Entry Island separating Bài 10B Ghép ngang & Bài 11 Kết thúc (touching deducts -5 pts!). */
export const hatchedNoEntryZone2D = { minX: 18.0, maxX: 23.4, minZ: 39.2, maxZ: 48.8 } as const

/** Precomputed 2D XZ black rubber sensor pipe ("ống hơi") segments for widened Bài 4B Đường hẹp vuông góc (Chữ Z, 4.6m curb-to-curb -> 4.24m clear). */
export const zTurnSensorSegments2D: readonly Segment2D[] = [
  // Inner/outer 90° Z-alley pipes (inset 0.18m from red-white curbs -> 4.24m clear width)
  [27.62, -22.2, 27.62, -20.92],
  [27.62, -20.92, 38.22, -20.92],
  [38.22, -20.92, 38.22, -6.0],
  [23.38, -22.2, 23.38, -16.68],
  [23.38, -16.68, 33.98, -16.68],
  [33.98, -16.68, 33.98, -6.0],
]

/** Precomputed 2D XZ black rubber sensor pipe ("ống hơi") segments for Bài 6B true letter "S" (4.60m road, ±2.08m inner pipes -> 4.16m clear). */
export const sCurveSensorSegments2D: readonly Segment2D[] = (() => {
  const { left, right } = buildSCurveEdges(2.08)
  const segs: Segment2D[] = []
  for (let i = 0; i < left.length - 1; i++) {
    const l0 = left[i]!, l1 = left[i + 1]!
    const r0 = right[i]!, r1 = right[i + 1]!
    segs.push([l0[0], l0[1], l1[0], l1[1]])
    segs.push([r0[0], r0[1], r1[0], r1[1]])
  }
  return segs
})()

/** Precomputed 2D XZ inner black rubber sensor pipe ("ống hơi") segments for every scored parking bay. */
export const baySensorSegments2D: ReadonlyMap<string, readonly Segment2D[]> = (() => {
  const map = new Map<string, readonly Segment2D[]>()
  for (const bay of examParkingBays) {
    if (bay.practiceOnly) continue
    const cos = Math.cos(bay.yaw), sin = Math.sin(bay.yaw)
    const toW = (lx: number, lz: number): [number, number] => [
      bay.cx + lx * cos + lz * sin,
      bay.cz - lx * sin + lz * cos,
    ]
    const hw = bay.width / 2
    const hd = bay.depth / 2
    if (bay.kind === 'vertical') {
      const fl = toW(hw, hd), fr = toW(-hw, hd), bl = toW(hw, -hd), br = toW(-hw, -hd)
      map.set(bay.id, [
        [bl[0], bl[1], fl[0], fl[1]],
        [br[0], br[1], fr[0], fr[1]],
        [bl[0], bl[1], br[0], br[1]],
      ])
    } else {
      const isLeft = bay.side === 'left'
      const backX = isLeft ? hw : -hw
      const mouthX = isLeft ? -hw : hw
      const bF = toW(backX, hd), bR = toW(backX, -hd)
      const mF = toW(mouthX, hd), mR = toW(mouthX, -hd)
      map.set(bay.id, [
        [bF[0], bF[1], bR[0], bR[1]],
        [mF[0], mF[1], bF[0], bF[1]],
        [mR[0], mR[1], bR[0], bR[1]],
      ])
    }
  }
  return map
})()

export function evaluateNearestBay(carPos: Vector3, carYaw: number): BayHelperReading | undefined {
  let bestBay: ParkingBayZone | undefined
  let bestDist = 9.0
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
  // Exact inverse of Three.js Y-rotation toWorld(lx, lz) = [lx*cos + lz*sin, -lx*sin + lz*cos]
  const cos = Math.cos(bestBay.yaw)
  const sin = Math.sin(bestBay.yaw)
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

  // Authentic QCVN bay acceptance:
  // - Vertical bay (5.55m × 2.65m): all 4 corners inside inner yellow/black bounds + rear wheels past deeper twin yellow lines (backCm ∈ [2, 65] cm, <= 8°).
  // - Parallel bay (8.40m × 2.40m): must straighten wheel & back straight ~1.2m past the lowered rear yellow lines (backCm ∈ [2, 45] cm, angle <= 8°)!
  const fullyInside = bestBay.kind === 'parallel'
    ? leftCm >= 5 && rightCm >= 5 && backCm >= 2 && backCm <= 45 && frontCm >= 5 && angleErrorDeg <= 8
    : leftCm >= 0 && rightCm >= 0 && backCm >= 2 && backCm <= 65 && frontCm >= 0 && angleErrorDeg <= 8
  return {
    bayId: bestBay.id,
    kind: bestBay.kind,
    practiceOnly: bestBay.practiceOnly,
    leftCm,
    rightCm,
    backCm,
    angleErrorDeg,
    fullyInside,
    distanceM: bestDist,
  }
}
