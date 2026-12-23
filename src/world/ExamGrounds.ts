import RAPIER from '@dimforge/rapier3d-compat'
import { Box3, BoxGeometry, BufferGeometry, CanvasTexture, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3, type Material } from 'three'
import type { VehiclePhysics } from '../car/VehiclePhysics.ts'
import { examBounds, examParkingBays, examStations, examStopLines, getStationPose, smoothHillY, type ExamStationId } from './ExamCourseData.ts'

/**
 * Lightweight, authentic Vietnam B-Class Driving Exam Facility ("Sân Sát Hạch Lái Xe Hạng B").
 * Uses instanced batches & procedural signs to stay under ~65 draw calls for silky 60-120 FPS
 * on laptops and phones while covering all 11 official QCVN sa-hình stations.
 */
export class ExamGrounds {
  readonly root = new Group()
  readonly dioramaBounds = new Box3(
    new Vector3(examBounds.minX, -1, examBounds.minZ),
    new Vector3(examBounds.maxX, 12, examBounds.maxZ),
  )

  private readonly ownedGeometries: BufferGeometry[] = []
  private readonly ownedMaterials: Material[] = []
  private readonly ownedTextures: CanvasTexture[] = []
  private readonly batches = new Map<string, { geometry: BufferGeometry; material: Material; matrices: Matrix4[]; shadow: boolean }>()
  private readonly dummy = new Object3D()
  private readonly boxGeo = new BoxGeometry(1, 1, 1)
  private readonly cylGeo = new CylinderGeometry(1, 1, 1, 10)
  private readonly colliders: { half: [number, number, number]; pos: [number, number, number]; yaw?: number }[] = []
  private hillGeometry!: BufferGeometry

  // Animated Vietnamese countdown traffic light state
  private signalTimer = 0
  private signalCanvas!: HTMLCanvasElement
  private signalCtx!: CanvasRenderingContext2D
  private signalTexture!: CanvasTexture
  private lastSignalKey = ''
  private lightMats!: { red: MeshStandardMaterial; yellow: MeshStandardMaterial; green: MeshStandardMaterial }
  private nightAmount = 0

  readonly materials: {
    road: MeshStandardMaterial
    concrete: MeshStandardMaterial
    grass: MeshStandardMaterial
    white: MeshStandardMaterial
    yellow: MeshStandardMaterial
    curbYellow: MeshStandardMaterial
    curbBlack: MeshStandardMaterial
    curbRed: MeshStandardMaterial
    sensorBlack: MeshStandardMaterial
    metal: MeshStandardMaterial
    wood: MeshStandardMaterial
    roof: MeshStandardMaterial
  }

  constructor() {
    this.root.name = 'Vietnam B-Class Driving Exam Grounds'
    this.ownedGeometries.push(this.boxGeo, this.cylGeo)

    const asphaltTex = this.makeAsphaltTexture()
    const grassTex = this.makeGrassTexture()

    this.materials = {
      road: new MeshStandardMaterial({ color: 0x4b535b, map: asphaltTex, roughness: 0.90, metalness: 0.02 }),
      concrete: new MeshStandardMaterial({ color: 0xc2c5be, roughness: 0.94 }),
      grass: new MeshStandardMaterial({ color: 0x5c8442, map: grassTex, roughness: 0.96 }),
      white: new MeshStandardMaterial({ color: 0xf4f5f0, roughness: 0.78, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
      yellow: new MeshStandardMaterial({ color: 0xf2c138, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
      curbYellow: new MeshStandardMaterial({ color: 0xe6b82e, roughness: 0.85 }),
      curbBlack: new MeshStandardMaterial({ color: 0x252a30, roughness: 0.88 }),
      curbRed: new MeshStandardMaterial({ color: 0xc8372d, roughness: 0.82 }),
      sensorBlack: new MeshStandardMaterial({ color: 0x15181c, roughness: 0.55, metalness: 0.15 }),
      metal: new MeshStandardMaterial({ color: 0x7a838c, roughness: 0.45, metalness: 0.65 }),
      wood: new MeshStandardMaterial({ color: 0x5e4736, roughness: 0.92 }),
      roof: new MeshStandardMaterial({ color: 0x274c77, roughness: 0.65 }),
    }
    this.ownedMaterials.push(...Object.values(this.materials))

    this.buildBasePad()
    this.buildHillRamp()
    this.buildCourseMarkings()
    this.buildWheelTrackAndZ()
    this.buildSCurve()
    this.buildParkingBays()
    this.buildRailwayCrossing()
    this.buildTrafficIntersection()
    this.buildGantriesAndSigns()
    this.buildPerimeterAndAdmin()
    this.flushBatches()
  }

  private makeAsphaltTexture() {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const ctx = c.getContext('2d')!
    const img = ctx.createImageData(128, 128)
    let seed = 421
    for (let i = 0; i < img.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const v = 205 + (seed >>> 27)
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v
      img.data[i + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
    const tex = new CanvasTexture(c)
    tex.wrapS = tex.wrapT = RepeatWrapping
    tex.repeat.set(52, 46)
    tex.colorSpace = SRGBColorSpace
    this.ownedTextures.push(tex)
    return tex
  }

  private makeGrassTexture() {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#5c8442'
    ctx.fillRect(0, 0, 128, 128)
    let seed = 919
    for (let i = 0; i < 240; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const x = (seed & 0xff) % 128
      const y = ((seed >>> 8) & 0xff) % 128
      ctx.fillStyle = i % 2 ? 'rgba(130,162,76,0.22)' : 'rgba(65,98,42,0.22)'
      ctx.fillRect(x, y, 5, 5)
    }
    const tex = new CanvasTexture(c)
    tex.wrapS = tex.wrapT = RepeatWrapping
    tex.repeat.set(36, 32)
    tex.colorSpace = SRGBColorSpace
    this.ownedTextures.push(tex)
    return tex
  }

  private addBox(pos: [number, number, number], scale: [number, number, number], material: Material, yaw = 0, shadow = false) {
    this.addInst(this.boxGeo, material, pos, scale, yaw, shadow)
  }

  private addCyl(pos: [number, number, number], radius: number, height: number, material: Material, shadow = false) {
    this.addInst(this.cylGeo, material, pos, [radius, height, radius], 0, shadow)
  }

  private addInst(geometry: BufferGeometry, material: Material, pos: [number, number, number], scale: [number, number, number], yaw = 0, shadow = false) {
    const key = geometry.uuid + material.uuid + shadow
    let batch = this.batches.get(key)
    if (!batch) {
      batch = { geometry, material, matrices: [], shadow }
      this.batches.set(key, batch)
    }
    this.dummy.position.set(pos[0], pos[1], pos[2])
    this.dummy.scale.set(scale[0], scale[1], scale[2])
    this.dummy.rotation.set(0, yaw, 0)
    this.dummy.updateMatrix()
    batch.matrices.push(this.dummy.matrix.clone())
  }

  /** Draws a painted yellow-black (or red-white) segmented curb along a line segment. */
  private addStripedCurb(
    x1: number, z1: number, x2: number, z2: number,
    height = 0.14, width = 0.24, redWhite = false, withCollider = true,
  ) {
    const dx = x2 - x1, dz = z2 - z1
    const len = Math.hypot(dx, dz)
    if (len < 0.2) return
    const yaw = Math.atan2(dx, dz)
    const segLen = 1.1
    const count = Math.max(1, Math.round(len / segLen))
    const step = len / count
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count
      const mat = redWhite
        ? (i % 2 === 0 ? this.materials.curbRed : this.materials.white)
        : (i % 2 === 0 ? this.materials.curbYellow : this.materials.curbBlack)
      this.addBox([x1 + dx * t, height / 2, z1 + dz * t], [width, height, step - 0.02], mat, yaw, true)
    }
    if (withCollider) {
      this.colliders.push({
        half: [width / 2, height / 2, len / 2],
        pos: [(x1 + x2) / 2, height / 2, (z1 + z2) / 2],
        yaw,
      })
    }
  }

  private addLine(x1: number, z1: number, x2: number, z2: number, width = 0.14, mat: Material = this.materials.white, y = 0.012) {
    const dx = x2 - x1, dz = z2 - z1
    const len = Math.hypot(dx, dz)
    if (len < 0.05) return
    this.addBox([(x1 + x2) / 2, y, (z1 + z2) / 2], [width, 0.012, len], mat, Math.atan2(dx, dz), false)
  }

  private addPole(x: number, y: number, z: number, height = 1.25, redWhite = true) {
    const half = height / 2
    if (redWhite) {
      this.addCyl([x, y + height * 0.25, z], 0.045, half, this.materials.curbRed, true)
      this.addCyl([x, y + height * 0.75, z], 0.045, half, this.materials.white, true)
    } else {
      this.addCyl([x, y + half, z], 0.04, height, this.materials.white, true)
    }
  }

  private makeSignBoard(text: string, subtext: string, bg: string, fg: string, width: number, height: number, pos: [number, number, number], yaw: number) {
    const c = document.createElement('canvas')
    const wide = width / height > 4
    c.width = wide ? 1024 : 512
    c.height = Math.max(128, Math.round(c.width * (height / width)))
    const ctx = c.getContext('2d')!
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.strokeStyle = fg
    ctx.lineWidth = wide ? 8 : 10
    ctx.strokeRect(10, 10, c.width - 20, c.height - 20)
    ctx.fillStyle = fg
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (subtext) {
      ctx.font = `bold ${Math.round(c.height * 0.34)}px Arial, sans-serif`
      ctx.fillText(text, c.width / 2, c.height * 0.37)
      ctx.font = `600 ${Math.round(c.height * 0.21)}px Arial, sans-serif`
      ctx.fillText(subtext, c.width / 2, c.height * 0.73)
    } else {
      ctx.font = `bold ${Math.round(c.height * 0.42)}px Arial, sans-serif`
      ctx.fillText(text, c.width / 2, c.height * 0.52)
    }
    const tex = new CanvasTexture(c)
    tex.colorSpace = SRGBColorSpace
    this.ownedTextures.push(tex)
    const mat = new MeshStandardMaterial({ map: tex, roughness: 0.45 })
    this.ownedMaterials.push(mat)
    const geo = new BoxGeometry(width, height, 0.08)
    this.ownedGeometries.push(geo)
    const m = new Mesh(geo, [this.materials.metal, this.materials.metal, this.materials.metal, this.materials.metal, mat, mat])
    m.position.set(...pos)
    m.rotation.y = yaw
    m.castShadow = true
    this.root.add(m)
  }

  private buildBasePad() {
    // Surrounding green lawn outside the concrete/asphalt exam pad
    const lawnGeo = new PlaneGeometry(360, 360)
    lawnGeo.rotateX(-Math.PI / 2)
    this.ownedGeometries.push(lawnGeo)
    const lawn = new Mesh(lawnGeo, this.materials.grass)
    lawn.position.y = -0.04
    lawn.receiveShadow = true
    this.root.add(lawn)

    // Main continuous exam-compound asphalt apron (152m x 132m, flat & crisp)
    const padGeo = new PlaneGeometry(150, 130)
    padGeo.rotateX(-Math.PI / 2)
    this.ownedGeometries.push(padGeo)
    const pad = new Mesh(padGeo, this.materials.road)
    pad.position.y = 0
    pad.receiveShadow = true
    pad.name = 'Exam compound asphalt'
    this.root.add(pad)

    // Decorative green infield islands (non-drivable lawns framed by striped curbs, giving unmistakable Vietnamese sân sát hạch feel!)
    const addIsland = (cx: number, cz: number, w: number, d: number) => {
      this.addBox([cx, 0.05, cz], [w, 0.10, d], this.materials.grass, 0, false)
      const hw = w / 2, hd = d / 2
      this.addStripedCurb(cx - hw, cz - hd, cx + hw, cz - hd)
      this.addStripedCurb(cx + hw, cz - hd, cx + hw, cz + hd)
      this.addStripedCurb(cx + hw, cz + hd, cx - hw, cz + hd)
      this.addStripedCurb(cx - hw, cz + hd, cx - hw, cz - hd)
    }
    // West infield separating West Start/Hill lane from Center Intersection
    addIsland(-34, -4, 24, 56)
    // South-central lawn north of Speed Change straight
    addIsland(16, -24, 48, 22)
    // Small north-center lawn separating Z-turn & S-curve
    addIsland(26, 52, 24, 12)
  }

  /** Bài 3: Authentic 10% Đề-pa concrete/asphalt hill ramp along x = -56, z ∈ [-8, +36]. */
  private buildHillRamp() {
    const steps = 44
    const halfW = 3.7
    const xCenter = -56
    const positions: number[] = []
    const uvs: number[] = []
    const indices: number[] = []

    for (let i = 0; i <= steps; i++) {
      const z = -8 + (44 * i) / steps
      const y = smoothHillY(z)
      positions.push(xCenter - halfW, y, z, xCenter + halfW, y, z)
      uvs.push(0, i / 4, 1, i / 4)
      if (i < steps) {
        const k = i * 2
        indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
      }
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    this.hillGeometry = geo
    this.ownedGeometries.push(geo)

    const mesh = new Mesh(geo, this.materials.road)
    mesh.name = 'De-pa 10% Hill Ramp'
    mesh.receiveShadow = true
    mesh.castShadow = true
    this.root.add(mesh)

    // Solid side retaining walls under the bridge ramp + red/white guard curbs on top edges
    for (const side of [-1, 1]) {
      const xWall = xCenter + side * (halfW + 0.14)
      for (let i = 0; i < steps; i++) {
        const z0 = -8 + (44 * i) / steps
        const z1 = -8 + (44 * (i + 1)) / steps
        const zm = (z0 + z1) / 2
        const ym = smoothHillY(zm)
        if (ym > 0.04) {
          this.addBox([xWall, ym / 2, zm], [0.28, ym + 0.14, 1.02], this.materials.concrete, 0, true)
        }
        const curbMat = i % 2 === 0 ? this.materials.curbYellow : this.materials.curbBlack
        this.addBox([xWall, ym + 0.14, zm], [0.24, 0.16, 0.98], curbMat, 0, true)
      }
    }

    // Yellow STOP line mid-incline (z = +3.5) + iconic right-side white STOP reference pole!
    const stopZ = 3.5
    const stopY = smoothHillY(stopZ)
    this.addBox([xCenter, stopY + 0.025, stopZ], [6.6, 0.02, 0.34], this.materials.yellow, 0, false)
    this.addPole(xCenter - 3.95, stopY, stopZ, 1.45, true)
    this.makeSignBoard('DỐC ĐỀ-PA 10%', 'DỪNG NGANG VẠCH', '#1c539e', '#ffffff', 2.4, 1.1, [xCenter - 4.4, stopY + 2.2, stopZ], Math.PI)
  }

  private buildCourseMarkings() {
    // Outer lane lines along West Straight (x = -56, z = -54..+52)
    this.addLine(-59.5, -54, -59.5, -8)
    this.addLine(-52.5, -54, -52.5, -8)
    this.addLine(-59.5, 36, -59.5, 52)
    this.addLine(-52.5, 36, -52.5, 52)

    // Bài 2: Zebra pedestrian crossing at x = -56, z = -22
    for (let i = -2; i <= 2; i++) {
      this.addBox([-56 + i * 1.15, 0.012, -22], [0.55, 0.012, 3.2], this.materials.white)
    }
    this.addPole(-59.8, 0, -25.2, 1.35, true)
    this.makeSignBoard('NHƯỜNG NGƯỜI ĐI BỘ', 'DỪNG TRƯỚC VẠCH', '#1c539e', '#ffffff', 2.2, 1.0, [-60.5, 2.2, -22], Math.PI)

    // All official yellow stop lines + black sensor strips
    for (const sl of examStopLines) {
      if (sl.station === 'hill-start') continue
      this.addBox([sl.x, sl.y + 0.014, sl.z], [sl.width, 0.014, 0.30], this.materials.yellow, sl.yaw)
      this.addBox([sl.x, sl.y + 0.016, sl.z + (sl.yaw === 0 ? 0.24 : sl.yaw === Math.PI ? -0.24 : 0)], [sl.width, 0.016, 0.09], this.materials.sensorBlack, sl.yaw)
    }

    // Bài 9: Speed change straight markings along z = -48, x = +44..-10
    this.addLine(48, -51.5, -10, -51.5)
    this.addLine(48, -44.5, -10, -44.5)
    this.makeSignBoard('TĂNG SỐ > 20 KM/H', 'BÀI 9 · ĐƯỜNG THẲNG', '#1c539e', '#ffffff', 2.6, 1.1, [32, 2.3, -43.5], Math.PI / 2)
    this.makeSignBoard('GIẢM TỐC < 20 KM/H', 'CHUẨN BỊ GHÉP NGANG', '#c8372d', '#ffffff', 2.6, 1.1, [4, 2.3, -43.5], Math.PI / 2)
  }

  /** Bài 4: Vệt bánh xe (2 black pneumatic sensor pipes on right side) + 2 narrow 90° Z-turns. */
  private buildWheelTrackAndZ() {
    // Entry corridor heading +X along z = +48 (x = -46 .. -12, lane width 4.0m)
    this.addStripedCurb(-46, 50.2, -10, 50.2)
    this.addStripedCurb(-46, 45.8, -14, 45.8)

    // Two narrow black pneumatic sensor pipes for right tires (heading +X => right is +Z: z = 48.54 & 49.00 => 0.46m gap!)
    this.addBox([-30, 0.02, 48.52], [14, 0.04, 0.09], this.materials.sensorBlack)
    this.addBox([-30, 0.02, 49.02], [14, 0.04, 0.09], this.materials.sensorBlack)
    this.addLine(-37, 48.52, -23, 48.52, 0.05, this.materials.yellow, 0.011)
    this.addLine(-37, 49.02, -23, 49.02, 0.05, this.materials.yellow, 0.011)

    // Front white reference target on the far curb at x = -10, z = 48.03 (align steering center to enter cleanly!)
    this.addBox([-10.1, 0.45, 48.03], [0.14, 0.75, 0.14], this.materials.white)
    this.makeSignBoard('VỆT BÁNH XE', 'CANH TIM THẲNG CHẤM TRẮNG', '#1c539e', '#ffffff', 2.4, 1.0, [-36, 2.2, 51.5], Math.PI)

    // 90° Right turn (-Z) along x = -12, z = 48 -> 34 (narrow 3.6m lane), then 90° Left turn (+X) along z = 34, x = -12 -> +8
    this.addStripedCurb(-10, 50.2, -10, 36.0)
    this.addStripedCurb(-14, 45.8, -14, 32.0)
    this.addStripedCurb(-10, 36.0, 8, 36.0)
    this.addStripedCurb(-14, 32.0, 8, 32.0)

    // Red-white corner sightline poles at the Z-turn apexes
    this.addPole(-14, 0, 45.8, 1.2, true)
    this.addPole(-10, 0, 36.0, 1.2, true)
  }

  /** Bài 6: Winding S-Curve ("Đường vòng quanh co") in North-East quadrant. */
  private buildSCurve() {
    const pts: [number, number][] = [
      [24, 34], [30, 35], [36, 39], [42, 43], [48, 43], [53, 39], [56, 32], [53, 25], [52, 19], [55, 14],
    ]
    const halfW = 2.05
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i]!, [x2, z2] = pts[i + 1]!
      const dx = x2 - x1, dz = z2 - z1
      const len = Math.hypot(dx, dz)
      const nx = -dz / len, nz = dx / len
      this.addStripedCurb(x1 + nx * halfW, z1 + nz * halfW, x2 + nx * halfW, z2 + nz * halfW)
      this.addStripedCurb(x1 - nx * halfW, z1 - nz * halfW, x2 - nx * halfW, z2 - nz * halfW)
      this.addLine(x1, z1, x2, z2, 0.08, this.materials.white, 0.01)
    }
    this.makeSignBoard('ĐƯỜNG VÒNG CHỮ S', 'TIẾN BÁM LƯNG · LÙI BÁM BỤNG', '#1c539e', '#ffffff', 2.6, 1.0, [26, 2.2, 38.5], -Math.PI / 2)
  }

  /** Bài 7 (Ghép dọc) & Bài 10 (Ghép ngang) with authentic sensor pipes & white reference dots! */
  private buildParkingBays() {
    for (const bay of examParkingBays) {
      const cos = Math.cos(bay.yaw), sin = Math.sin(bay.yaw)
      const toWorld = (lx: number, lz: number): [number, number] => [
        bay.cx + lx * cos + lz * sin,
        bay.cz - lx * sin + lz * cos,
      ]
      const hw = bay.width / 2
      const hd = bay.depth / 2

      // Corner coordinates in bay-local frame:
      // +Z = bay exit/front, -Z = bay rear, +X = left, -X = right
      const fl = toWorld(hw, hd)
      const fr = toWorld(-hw, hd)
      const bl = toWorld(hw, -hd)
      const br = toWorld(-hw, -hd)

      if (bay.kind === 'vertical') {
        // Painted bay floor markings + white edge lines (3 closed sides: left, right, back)
        this.addLine(bl[0], bl[1], fl[0], fl[1], 0.14, this.materials.white)
        this.addLine(br[0], br[1], fr[0], fr[1], 0.14, this.materials.white)
        this.addLine(bl[0], bl[1], br[0], br[1], 0.16, this.materials.yellow)
        // Pneumatic black sensor pipes inset slightly along left, right, back
        this.addLine(bl[0], bl[1], fl[0], fl[1], 0.08, this.materials.sensorBlack, 0.022)
        this.addLine(br[0], br[1], fr[0], fr[1], 0.08, this.materials.sensorBlack, 0.022)
        this.addLine(bl[0], bl[1], br[0], br[1], 0.08, this.materials.sensorBlack, 0.022)
        // Outer red-white curb walls framing the bay outside the sensor lines (0.28m clearance)
        const cfl = toWorld(hw + 0.30, hd)
        const cbl = toWorld(hw + 0.30, -hd - 0.30)
        const cbr = toWorld(-hw - 0.30, -hd - 0.30)
        const cfr = toWorld(-hw - 0.30, hd)
        this.addStripedCurb(cfl[0], cfl[1], cbl[0], cbl[1], 0.16, 0.24, true, true)
        this.addStripedCurb(cbl[0], cbl[1], cbr[0], cbr[1], 0.16, 0.24, true, true)
        this.addStripedCurb(cbr[0], cbr[1], cfr[0], cfr[1], 0.16, 0.24, true, true)
        // Corner sightline poles & authentic Vietnamese white "điểm canh" dots!
        this.addPole(cfl[0], 0, cfl[1], 1.15, true)
        this.addPole(cfr[0], 0, cfr[1], 1.15, true)
        // White center dot on back curb ("điểm canh vai giữa chuồng")
        const midBack = toWorld(0, -hd - 0.30)
        this.addBox([midBack[0], 0.45, midBack[1]], [0.16, 0.60, 0.16], this.materials.white)
      } else {
        // Parallel parking bay: open on LEFT (+X, road side), closed on RIGHT (-X, curb), FRONT (+Z), BACK (-Z)
        this.addLine(fl[0], fl[1], fr[0], fr[1], 0.14, this.materials.white)
        this.addLine(bl[0], bl[1], br[0], br[1], 0.14, this.materials.white)
        this.addLine(br[0], br[1], fr[0], fr[1], 0.16, this.materials.yellow)
        // Road-side dashed white line (left boundary)
        this.addLine(bl[0], bl[1], fl[0], fl[1], 0.12, this.materials.white)
        // Pneumatic black sensor pipes on front, back, right curb
        this.addLine(fl[0], fl[1], fr[0], fr[1], 0.08, this.materials.sensorBlack, 0.022)
        this.addLine(bl[0], bl[1], br[0], br[1], 0.08, this.materials.sensorBlack, 0.022)
        this.addLine(br[0], br[1], fr[0], fr[1], 0.08, this.materials.sensorBlack, 0.022)
        // Outer yellow-black curb along the right side + front/rear bayside curbs
        const cfr = toWorld(-hw - 0.28, hd + 0.25)
        const cbr = toWorld(-hw - 0.28, -hd - 0.25)
        const cfl = toWorld(hw - 0.05, hd + 0.25)
        const cbl = toWorld(hw - 0.05, -hd - 0.25)
        this.addStripedCurb(cfr[0], cfr[1], cbr[0], cbr[1], 0.16, 0.24, false, true)
        this.addStripedCurb(cfl[0], cfl[1], cfr[0], cfr[1], 0.16, 0.24, true, true)
        this.addStripedCurb(cbl[0], cbl[1], cbr[0], cbr[1], 0.16, 0.24, true, true)
        // Corner poles & white reference post at the inner-back corner ("góc trong chuồng")!
        this.addPole(cfl[0], 0, cfl[1], 1.15, true)
        this.addPole(cbl[0], 0, cbl[1], 1.15, true)
        this.addPole(cbr[0], 0, cbr[1], 1.35, false)
      }
    }

    // Signs for Bài 7 & Bài 10
    this.makeSignBoard('BÀI 7 · GHÉP DỌC', 'CHUỒNG HẠNG B · 2.35×5.55M', '#1c539e', '#ffffff', 3.0, 1.15, [65.5, 2.4, 2.0], -Math.PI / 2)
    this.makeSignBoard('BÀI 10 · GHÉP NGANG', 'CHUỒNG HẠNG B · 6.45×2.25M', '#1c539e', '#ffffff', 3.2, 1.15, [-21.8, 2.4, -55.0], 0)
  }

  /** Bài 8: Authentic railway tracks crossing at x = +56, z = -37.5. */
  private buildRailwayCrossing() {
    for (let x = 51; x <= 61; x += 0.9) {
      this.addBox([x, 0.012, -37.5], [0.22, 0.02, 2.4], this.materials.wood)
    }
    this.addBox([56, 0.025, -36.8], [10.5, 0.035, 0.10], this.materials.metal)
    this.addBox([56, 0.025, -38.2], [10.5, 0.035, 0.10], this.materials.metal)
    this.addPole(60.0, 0, -34.5, 1.35, true)
    this.makeSignBoard('ĐƯỜNG SẮT', 'DỪNG TRƯỚC VẠCH VÀNG', '#c8372d', '#ffffff', 2.2, 1.0, [60.6, 2.3, -36.0], 0)
  }

  /** Bài 5: Crossroads with working Vietnamese countdown traffic light! */
  private buildTrafficIntersection() {
    // Painted crosswalk lines around intersection center (14, 18)
    this.addLine(7.5, 14.5, 7.5, 21.5, 0.25, this.materials.yellow)
    this.addLine(20.5, 14.5, 20.5, 21.5, 0.25, this.materials.yellow)

    // Traffic light mast at (20.5, 22.5) facing West (-X) toward oncoming cars
    this.addCyl([20.5, 2.6, 22.5], 0.12, 5.2, this.materials.metal, true)
    this.addBox([18.4, 4.9, 22.5], [4.2, 0.14, 0.14], this.materials.metal, 0, true)
    // Housing box
    this.addBox([17.2, 4.6, 22.5], [0.55, 1.45, 0.42], this.materials.curbBlack, 0, true)

    const red = new MeshStandardMaterial({ color: 0x3b1111, emissive: 0xff2b20, emissiveIntensity: 0 })
    const yellow = new MeshStandardMaterial({ color: 0x3b3111, emissive: 0xffc820, emissiveIntensity: 0 })
    const green = new MeshStandardMaterial({ color: 0x0f3b22, emissive: 0x1ee36b, emissiveIntensity: 0 })
    this.ownedMaterials.push(red, yellow, green)
    this.lightMats = { red, yellow, green }

    const lampGeo = new CylinderGeometry(0.16, 0.16, 0.08, 16)
    lampGeo.rotateZ(Math.PI / 2)
    this.ownedGeometries.push(lampGeo)
    const addLamp = (y: number, mat: MeshStandardMaterial) => {
      const m = new Mesh(lampGeo, mat)
      m.position.set(16.90, y, 22.5)
      this.root.add(m)
    }
    addLamp(5.02, red)
    addLamp(4.60, yellow)
    addLamp(4.18, green)

    // 2-digit LED countdown panel next to the signal
    this.signalCanvas = document.createElement('canvas')
    this.signalCanvas.width = 128; this.signalCanvas.height = 128
    this.signalCtx = this.signalCanvas.getContext('2d')!
    this.signalTexture = new CanvasTexture(this.signalCanvas)
    this.signalTexture.colorSpace = SRGBColorSpace
    this.ownedTextures.push(this.signalTexture)
    const cdMat = new MeshBasicMaterial({ map: this.signalTexture })
    this.ownedMaterials.push(cdMat)
    const cdGeo = new PlaneGeometry(0.68, 0.68)
    cdGeo.rotateY(-Math.PI / 2)
    this.ownedGeometries.push(cdGeo)
    const cdMesh = new Mesh(cdGeo, cdMat)
    cdMesh.position.set(16.90, 4.6, 21.85)
    this.root.add(cdMesh)
    this.updateTrafficLight(0)
  }

  private buildGantriesAndSigns() {
    const addGantry = (x: number, z: number, title: string, sub: string, bg: string) => {
      this.addCyl([x - 4.1, 2.2, z], 0.11, 4.4, this.materials.metal, true)
      this.addCyl([x + 4.1, 2.2, z], 0.11, 4.4, this.materials.metal, true)
      this.makeSignBoard(title, sub, bg, '#ffffff', 8.2, 1.05, [x, 4.35, z], Math.PI)
    }
    addGantry(-56, -40.5, 'XUẤT PHÁT', 'SÂN SÁT HẠCH HẠNG B · VIỆT NAM', '#1a5296')
    addGantry(-56, -48.5, 'KẾT THÚC', 'HOÀN THÀNH 11 BÀI SA HÌNH', '#1f7a4c')
  }

  private buildPerimeterAndAdmin() {
    // Low perimeter fence walls around the 150x130m exam ground
    const hw = 74.5, hd = 64.5
    this.addStripedCurb(-hw, -hd, hw, -hd, 0.55, 0.35, false, true)
    this.addStripedCurb(hw, -hd, hw, hd, 0.55, 0.35, false, true)
    this.addStripedCurb(hw, hd, -hw, hd, 0.55, 0.35, false, true)
    this.addStripedCurb(-hw, hd, -hw, -hd, 0.55, 0.35, false, true)

    // Simple Vietnamese driving-center control tower / admin hall outside the north-west corner (pure visual landmark)
    this.addBox([-66, 2.6, -54], [10, 5.2, 14], this.materials.concrete, 0, true)
    this.addBox([-66, 5.45, -54], [10.8, 0.5, 14.8], this.materials.roof, 0, true)
    this.makeSignBoard('TRUNG TÂM SÁT HẠCH', 'LÁI XE CƠ GIỚI HẠNG B1 · B2', '#1a4275', '#f7e097', 8.6, 1.3, [-60.9, 4.4, -54], Math.PI / 2)
  }

  private flushBatches() {
    for (const batch of this.batches.values()) {
      const inst = new InstancedMesh(batch.geometry, batch.material, batch.matrices.length)
      inst.castShadow = batch.shadow
      inst.receiveShadow = true
      batch.matrices.forEach((m, i) => inst.setMatrixAt(i, m))
      inst.instanceMatrix.needsUpdate = true
      inst.computeBoundingSphere()
      this.root.add(inst)
    }
    this.batches.clear()
  }

  private updateTrafficLight(delta: number) {
    // 30s cycle: 0..14s Green, 14..17s Yellow, 17..30s Red
    this.signalTimer = (this.signalTimer + Math.min(Math.max(delta, 0), 0.1)) % 30
    let phase: 'G' | 'Y' | 'R'
    let remaining: number
    if (this.signalTimer < 14) { phase = 'G'; remaining = Math.ceil(14 - this.signalTimer) }
    else if (this.signalTimer < 17) { phase = 'Y'; remaining = Math.ceil(17 - this.signalTimer) }
    else { phase = 'R'; remaining = Math.ceil(30 - this.signalTimer) }

    const key = `${phase}${remaining}`
    if (key === this.lastSignalKey) return
    this.lastSignalKey = key

    this.lightMats.green.emissiveIntensity = phase === 'G' ? 3.2 : 0
    this.lightMats.yellow.emissiveIntensity = phase === 'Y' ? 3.2 : 0
    this.lightMats.red.emissiveIntensity = phase === 'R' ? 3.2 : 0

    const ctx = this.signalCtx
    ctx.fillStyle = '#0d1117'
    ctx.fillRect(0, 0, 128, 128)
    ctx.strokeStyle = '#303945'
    ctx.lineWidth = 6
    ctx.strokeRect(4, 4, 120, 120)
    ctx.fillStyle = phase === 'G' ? '#2ef27e' : phase === 'Y' ? '#ffd13b' : '#ff473d'
    ctx.font = 'bold 74px monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(remaining).padStart(2, '0'), 64, 68)
    this.signalTexture.needsUpdate = true
  }

  /** Installs lightweight Rapier colliders (group 1 = drivable ground + Đề-pa ramp, group 2 = curbs & walls). */
  installPhysics(physics: VehiclePhysics) {
    const roadGroup = (1 << 16) | 0xffff
    const solidGroup = (2 << 16) | 0xffff

    // Keep base ground in group 1
    physics.ground.setCollisionGroups(roadGroup)

    // Install Đề-pa 10% ramp trimesh in group 1 so Rapier wheels climb smoothly!
    const pos = this.hillGeometry.getAttribute('position')
    const idx = this.hillGeometry.getIndex()!
    const vertices = new Float32Array(pos.array as Float32Array)
    const indices = new Uint32Array(idx.array as Uint32Array)
    physics.world.createCollider(
      RAPIER.ColliderDesc.trimesh(vertices, indices).setFriction(0.95).setCollisionGroups(roadGroup),
    )

    // Install perimeter walls & curb colliders in group 2 (excluded from wheel raycasts, collides with chassis gently)
    for (const c of this.colliders) {
      const desc = RAPIER.ColliderDesc.cuboid(...c.half)
        .setTranslation(...c.pos)
        .setFriction(0.4)
        .setCollisionGroups(solidGroup)
      if (c.yaw) {
        const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), c.yaw)
        desc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      }
      physics.world.createCollider(desc)
    }

    physics.setSpawn(getStationPose('start'))
  }

  getStationPose(id: ExamStationId) {
    return getStationPose(id)
  }

  readonly stations = examStations

  update(delta: number) {
    this.updateTrafficLight(delta)
  }

  setNightLighting(amount: number) {
    this.nightAmount = amount
    void this.nightAmount
  }

  dispose() {
    for (const g of this.ownedGeometries) g.dispose()
    for (const m of this.ownedMaterials) m.dispose()
    for (const t of this.ownedTextures) t.dispose()
    this.root.removeFromParent()
  }
}
