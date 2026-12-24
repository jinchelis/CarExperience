import { CatmullRomCurve3, Quaternion, Vector3 } from 'three'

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

export const examBounds = { minX: -88, maxX: 74, minZ: -58, maxZ: 64 }

/**
 * Official Vietnam exam stop-line geometry:
 * - YELLOW line + roadside STOP pole sit at the B-PILLAR sightline ("canh cột B / vai ngang vạch vàng là dừng!").
 * - WHITE front-bumper sensor line sits 2.45m AHEAD of the yellow line (Corolla bumper +2.17m -> stops ~28cm before white line!).
 */
export const B_PILLAR_STOP_LEAD = 2.45

/**
 * Authentic steeper elevation profile of Bài 3 (Dốc Đề-pa cao 2.15m ~13.4%) along East straight x = +58, z ∈ [-30, +10]:
 * 16m climb (z = +10 -> -6, crest 2.15m), 8m flat crest (-6 -> -14), 16m descent (-14 -> -30).
 */
export function smoothHillY(z: number): number {
  if (z >= 10 || z <= -30) return 0
  if (z > -6) {
    const u = (10 - z) / 16
    return 2.15 * (u * u * (3 - 2 * u) * 0.40 + u * 0.60)
  }
  if (z >= -14) return 2.15
  const u = (z + 30) / 16
  return 2.15 * (u * u * (3 - 2 * u) * 0.40 + u * 0.60)
}

/**
 * Bài 6B (Đường vòng quanh co — chuẩn Trường Lái Hậu Giang):
 * Clean straight entry stem (-42.0, -16.0) -> crisp left-then-right S-curve -> straight exit stem (-9.5, -16.0)
 * with yellow entry/exit lines and dark asphalt surface tightly enclosed by lush green grass & trees!
 */
export const sCurveControlPoints: readonly [number, number][] = [
  [-42.0, -16.0],
  [-36.5, -16.5],
  [-31.0, -21.0],
  [-26.5, -26.8],
  [-20.5, -27.2],
  [-15.5, -22.5],
  [-12.0, -17.5],
  [-9.5, -16.0],
]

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
    tipVi: 'Nghe loa Nhà điều hành báo danh! Bật xi-nhan trái (Q), hạ phanh tay (Space), chọn số D tiến qua vạch XUẤT PHÁT.',
    tipEn: 'Listen for PA start call! Left signal (Q), release handbrake (Space), shift to D and roll across START.',
    spawn: { x: 59.8, y: 0.05, z: 41.0, yaw: Math.PI },
    featured: true,
  },
  {
    id: 'pedestrian',
    number: 2,
    nameVi: '2. Nhường người đi bộ',
    nameEn: '2. Pedestrian Yield',
    tipVi: 'Chuẩn sân Thăng Bình: Giữ Z (góc 90° vuông góc) canh cột B & vai NGANG CỌC ĐỎ-TRẮNG / VẠCH ĐEN-TRẮNG BÊN TRÁI (hoặc ngó góc gương trái trùng vạch trắng phía trước)!',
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
    spawn: { x: 35.0, y: 0.05, z: -44.2, yaw: -Math.PI / 2 },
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
    tipVi: 'Tới chữ B to ngoài đường nhựa → bo phải qua vạch vàng vào chữ S (Hậu Giang), tiến bám lưng chậm ~5 km/h rồi bo phải ra thẳng đèn đỏ!',
    tipEn: 'Follow the open road to the painted B marker, turn RIGHT across the yellow line into S-curve 6B, then turn RIGHT straight to the traffic light!',
    spawn: { x: -32.0, y: 0.05, z: -2.5, yaw: -Math.PI / 2 },
    featured: true,
  },
  {
    id: 'vertical-parking',
    number: 7,
    nameVi: '7. Ghép xe dọc (2 chuồng 7B)',
    nameEn: '7. Vertical Bay Parking (2 Courts 7B)',
    tipVi: '2 chuồng dọc song song chuẩn sân thi: bám lề trái vào sân tới vai ngang vạch trắng giữa chuồng → đánh hết lái phải tiến 45° → số R hết lái trái lùi qua 2 vạch vàng cảm biến → tiến ra chuồng rẽ phải ra đường → rẽ trái đi đường riêng lên cánh Tây Ngã tư → dừng đèn đỏ, bật xi-nhan trái (Q) RẼ TRÁI lên Bài 8 Đường sắt!',
    tipEn: 'Two parallel vertical courts: hug left curb to bay-center line → full right 45° → R full left over twin yellow lines → exit court, turn left onto inner West lane up to Crossroads West arm → stop at signal, signal LEFT (Q) and TURN LEFT to Railway!',
    spawn: { x: -36.68, y: 0.05, z: 24.5, yaw: 0 },
    featured: true,
  },
  {
    id: 'rail-crossing',
    number: 8,
    nameVi: '8. Tạm dừng đường sắt',
    nameEn: '8. Railway Crossing',
    tipVi: 'Chuẩn sân Thăng Bình: Giữ Z (90° trái) canh cột B & vai NGANG CỌC TRÁI & VẠCH ĐEN-TRẮNG / VẠCH VÀNG (gương trái trùng vạch trắng) → cản trước dừng cách ray > 5m!',
    tipEn: 'Hold Z (exact 90° left) to align B-pillar directly with the LEFT pole & yellow line — front bumper stops > 5m clear of rails!',
    spawn: { x: -6.0, y: 0.05, z: -45.5, yaw: -Math.PI / 2 },
  },
  {
    id: 'speed-change',
    number: 9,
    nameVi: '9. Tăng tốc đường bằng',
    nameEn: '9. Straight Speed Change',
    tipVi: 'Nhìn cổng biển báo ngay TRƯỚC MẶT trên làn ngoài cùng bên Tây! Qua biển BẮT ĐẦU TĂNG SỐ đạp ga (W) vượt 20 km/h (mở giới hạn 32 km/h), rồi giảm dưới 20 trước biển 20!',
    tipEn: 'Watch the overhead gantries straight ahead on the outer West straight! Accelerate > 20 km/h after START (limit lifts to 32 km/h), then brake < 20 before END!',
    spawn: { x: -72.5, y: 0.05, z: -32.0, yaw: 0 },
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
    nameVi: '11. Kết thúc & Về Nhà điều hành',
    nameEn: '11. Finish & Admin Return',
    tipVi: 'Bật xi-nhan phải (R) đi thẳng dài qua vạch KẾT THÚC (z = 35) → cua trái rộng trước Nhà điều hành về Xuất phát! (Bên phải làn về đích có thêm 1 chuồng Ghép ngang tập tự do ngoài bài thi!)',
    tipEn: 'Right signal (R) straight down the extended FINISH lane (z = 35) → wide left turn past Admin Hall to Start! (Bonus free-practice parallel bay sits on the right side!)',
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
  // Two parallel staggered dead-end vertical parking courts branching South off z = 20.4 (matching YouTube Short layout):
  // Both bays sit on the EAST (+X, driver's left on entry) opening WEST (-X, yaw = -PI/2) so exiting ALWAYS turns RIGHT!
  { id: 'vertical-1', kind: 'vertical', cx: -32.225, cz: 33.0, width: 2.35, depth: 5.55, yaw: -Math.PI / 2 },
  { id: 'vertical-2', kind: 'vertical', cx: -15.225, cz: 29.4, width: 2.35, depth: 5.55, yaw: -Math.PI / 2 },
  { id: 'parallel-1', kind: 'parallel', side: 'right', cx: 16.0, cz: 32.0, width: 2.25, depth: 6.45, yaw: Math.PI },
  { id: 'parallel-2', kind: 'parallel', side: 'right', cx: 16.0, cz: 22.0, width: 2.25, depth: 6.45, yaw: Math.PI },
  { id: 'practice-parallel', kind: 'parallel', side: 'right', practiceOnly: true, cx: 21.8, cz: 22.0, width: 2.25, depth: 6.45, yaw: 0 },
]

/** All FULL-WIDTH (7.4m across both lanes!) yellow stop lines matching Image 1. */
export const examStopLines: readonly StopLineSensor[] = [
  { id: 'stop-start', station: 'start', x: 58.0, y: 0, z: 36.0, width: 7.4, yaw: Math.PI, poleOffsetBack: 0 },
  // Bài 2 Pedestrian (East straight heading -Z): yellow B-pillar line z = +22.0, white bumper line z = +19.55
  { id: 'stop-pedestrian', station: 'pedestrian', x: 58.0, y: 0, z: 22.0, width: 7.4, yaw: Math.PI, poleOffsetBack: B_PILLAR_STOP_LEAD },
  // Bài 3 Gentle Hill (East straight heading -Z): yellow B-pillar line z = +1.0, white bumper line z = -1.45
  { id: 'stop-hill', station: 'hill-start', x: 58.0, y: smoothHillY(1.0), z: 1.0, width: 7.4, yaw: Math.PI, poleOffsetBack: B_PILLAR_STOP_LEAD },
  // Bài 5 Center Crossroads (0, +2) — compact realistic Vietnamese exam intersection!
  { id: 'stop-int-s', station: 'intersection', x: 0.0, y: 0, z: 7.8, width: 7.0, yaw: Math.PI, poleOffsetBack: 0 },
  { id: 'stop-int-n', station: 'intersection', x: 0.0, y: 0, z: -3.8, width: 7.0, yaw: 0, poleOffsetBack: 0 },
  { id: 'stop-int-e', station: 'intersection', x: 5.8, y: 0, z: 2.0, width: 7.0, yaw: -Math.PI / 2, poleOffsetBack: 0 },
  { id: 'stop-int-w', station: 'intersection', x: -5.8, y: 0, z: 2.0, width: 7.0, yaw: Math.PI / 2, poleOffsetBack: 0 },
  // Bài 10B exit traffic light (aligned with rightward-shifted driving lane x = +12.2!)
  { id: 'stop-parallel-exit', station: 'parallel-parking', x: 12.2, y: 0, z: 9.8, width: 7.0, yaw: Math.PI, poleOffsetBack: 0 },
  // Bài 8 Railway crossing (North straight heading -X): yellow B-pillar line x = -16.0, white bumper line x = -18.45 (>5.5m before tracks at -24.5!)
  { id: 'stop-rail', station: 'rail-crossing', x: -16.0, y: 0, z: -44.0, width: 7.4, yaw: -Math.PI / 2, poleOffsetBack: B_PILLAR_STOP_LEAD },
  // Bài 11 Extended Finish straight (shifted rightward to x = +28.5 and extended South to z = +35.0!)
  { id: 'stop-finish', station: 'finish', x: 28.5, y: 0, z: 35.0, width: 7.4, yaw: 0, poleOffsetBack: 0 },
]

/** Returns true when car is inside Bài 9 Speed-Change straight on the outer West edge (x ∈ [-76.5, -66.0], z ∈ [-36, +34]). */
export function isInSpeedChangeZone(x: number, z: number): boolean {
  return x < -66.0 && x > -76.5 && z > -36 && z < 34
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
  // 1. Top-Right islands framing Bài 4B Z-turn & Crossroads 5 NE corner
  { cx: 13.5, cz: -21.3, w: 17.0, d: 35.4 },
  { cx: 40.7, cz: -30.4, w: 24.6, d: 17.2 },
  { cx: 30.3, cz: -8.9, w: 13.8, d: 10.6 },
  { cx: 48.9, cz: -4.2, w: 8.2, d: 33.4 },
  { cx: 37.8, cz: 8.4, w: 12.4, d: 8.4 },
  // 2. Top-Left islands framing Bài 6B Hậu Giang S-curve & B1 lane
  { cx: -28.8, cz: -35.0, w: 47.2, d: 8.4 },
  { cx: -26.8, cz: -9.2, w: 24.4, d: 6.0 },
  { cx: -23.5, cz: -16.8, w: 8.4, d: 7.6 },
  { cx: -41.0, cz: -25.6, w: 9.0, d: 7.6 },
  { cx: -8.8, cz: -26.0, w: 5.4, d: 7.0 },
  // 3. Bottom-Left islands framing the 2 parallel staggered vertical parking courts + dedicated inner West exit lane!
  { cx: -28.8, cz: 9.9, w: 47.2, d: 5.4 },
  { cx: -47.2, cz: 30.2, w: 10.4, d: 19.2 },
  { cx: -29.9, cz: 25.9, w: 9.6, d: 10.6 },
  { cx: -27.0, cz: 33.0, w: 3.8, d: 3.6, decorate: false },
  { cx: -20.4, cz: 37.8, w: 28.4, d: 4.0 },
  { cx: -12.0, cz: 24.1, w: 11.4, d: 7.0 },
  { cx: -9.1, cz: 29.4, w: 5.6, d: 3.6, decorate: false },
  { cx: -12.0, cz: 33.5, w: 11.4, d: 4.6 },
  // 3b. Dedicated curbed West divider separating outer Bài 9 Speed-Change (x=-71) from inner Bài 7 exit corridor (x=-56.5)!
  { cx: -64.3, cz: 0.3, w: 3.8, d: 79.0 },
  // 4. South-Center medians framing Bài 10B & Bài 11 Finish
  { cx: 5.7, cz: 24.9, w: 2.2, d: 28.2 },
  { cx: 18.9, cz: 26.2, w: 3.0, d: 25.4 },
  { cx: 21.8, cz: 16.0, w: 2.6, d: 5.0 },
  { cx: 21.8, cz: 32.2, w: 2.6, d: 13.4 },
]

/** Exclusive AABB Trigger Zones for wrong-sequence ("Đi sai trình tự bài thi") direct-fail checks. */
export const examSequenceTriggerZones: readonly AabbTriggerZone[] = [
  { station: 'wheel-track-z', requires: 'hill-start', minX: 23.2, maxX: 27.4, minZ: -36.0, maxZ: -22.0, labelVi: 'Bài 4 (Đôi đũa)', labelEn: 'Station 4 (Wheel Track)', reqVi: 'Bài 3 (Dốc Đề-pa)', reqEn: 'Station 3 (Hill Start)' },
  { station: 'intersection', requires: 'wheel-track-z', minX: -4.2, maxX: 4.2, minZ: -2.2, maxZ: 6.2, labelVi: 'Bài 5 (Ngã tư)', labelEn: 'Station 5 (Junction)', reqVi: 'Bài 4 (Đôi đũa & Chữ Z)', reqEn: 'Station 4 (Wheel Track & Z)' },
  { station: 's-curve', requires: 'intersection', minX: -40.0, maxX: -14.0, minZ: -28.0, maxZ: -15.0, labelVi: 'Bài 6 (Chữ S)', labelEn: 'Station 6 (S-Curve)', reqVi: 'Bài 5 (Ngã tư)', reqEn: 'Station 5 (Junction)' },
  { station: 'vertical-parking', requires: 's-curve', minX: -41.5, maxX: -18.2, minZ: 23.0, maxZ: 39.0, labelVi: 'Bài 7 (Ghép dọc)', labelEn: 'Station 7 (Vertical Bay)', reqVi: 'Bài 6 (Chữ S)', reqEn: 'Station 6 (S-Curve)' },
  { station: 'rail-crossing', requires: 'vertical-parking', minX: -26.0, maxX: -12.0, minZ: -48.5, maxZ: -40.5, labelVi: 'Bài 8 (Đường sắt)', labelEn: 'Station 8 (Railway)', reqVi: 'Bài 7 (Ghép dọc)', reqEn: 'Station 7 (Vertical Bay)' },
  { station: 'speed-change', requires: 'rail-crossing', minX: -75.5, maxX: -67.0, minZ: -26.0, maxZ: 20.0, labelVi: 'Bài 9 (Tăng tốc)', labelEn: 'Station 9 (Speed Change)', reqVi: 'Bài 8 (Đường sắt)', reqEn: 'Station 8 (Railway)' },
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

/** Checks whether a projected 2D wheel point climbed inside any curbed grass island AABB (margin avoids false curb-brush hits). */
export function isWheelOnGrassIsland2D(wx: number, wz: number, inset = 0.28): boolean {
  for (const isl of examGrassIslands) {
    const hw = isl.w / 2 - inset
    const hd = isl.d / 2 - inset
    if (hw <= 0 || hd <= 0) continue
    if (wx >= isl.cx - hw && wx <= isl.cx + hw && wz >= isl.cz - hd && wz <= isl.cz + hd) {
      return true
    }
  }
  return false
}

export type Segment2D = readonly [number, number, number, number]

/** Precomputed 2D XZ black rubber sensor pipe ("ống hơi") segments for Bài 6B Hậu Giang S-Curve (±2.12m inner pipes). */
export const sCurveSensorSegments2D: readonly Segment2D[] = (() => {
  const curve = new CatmullRomCurve3(sCurveControlPoints.map(([x, z]) => new Vector3(x, 0, z)))
  const steps = 32
  const halfInner = 2.12
  const left: [number, number][] = []
  const right: [number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const p = curve.getPoint(t)
    const tg = curve.getTangent(t)
    const nx = -tg.z, nz = tg.x
    const nLen = Math.hypot(nx, nz) || 1
    const ox = (nx / nLen) * halfInner
    const oz = (nz / nLen) * halfInner
    left.push([p.x + ox, p.z + oz])
    right.push([p.x - ox, p.z - oz])
  }
  const segs: Segment2D[] = []
  for (let i = 0; i < steps; i++) {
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

  const fullyInside = leftCm >= 0 && rightCm >= 0 && backCm >= 0 && frontCm >= 0 && angleErrorDeg <= 8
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
