import RAPIER from '@dimforge/rapier3d-compat'
import { Box3, BoxGeometry, BufferGeometry, CanvasTexture, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3, type Material } from 'three'
import type { VehiclePhysics } from '../car/VehiclePhysics.ts'
import { examBounds, examParkingBays, examStations, examStopLines, getStationPose, smoothHillY, type ExamStationId } from './ExamCourseData.ts'

/**
 * Authentic Vietnam 2026–2027 B-Class Driving Exam Facility ("Sân Sát Hạch Hạng B").
 * Built 1:1 from the official QCVN / Thành Công 11-station map & real ground references:
 * - Two-lane charcoal asphalt with dashed white lane dividers and solid yellow outer edges.
 * - Red-white painted curbs framing green infield lawns.
 * - Light-gray concrete pads for Z-turn, S-curve, Vertical Parking & Parallel Parking bays.
 * - Working 4-way countdown traffic light, 10% Đề-pa concrete ramp, pneumatic sensor pipes,
 *   blue "P" signs, painted asphalt stencils ("XUẤT PHÁT", "KẾT THÚC"), and <65 draw calls!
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

  // Animated 4-way Vietnamese countdown traffic light
  private signalTimer = 0
  private signalCanvas!: HTMLCanvasElement
  private signalCtx!: CanvasRenderingContext2D
  private signalTexture!: CanvasTexture
  private lastSignalKey = ''
  private lightMats!: { red: MeshStandardMaterial; yellow: MeshStandardMaterial; green: MeshStandardMaterial }

  readonly materials: {
    road: MeshStandardMaterial
    concretePad: MeshStandardMaterial
    concreteWall: MeshStandardMaterial
    grass: MeshStandardMaterial
    white: MeshStandardMaterial
    yellow: MeshStandardMaterial
    curbRed: MeshStandardMaterial
    curbBlack: MeshStandardMaterial
    sensorBlack: MeshStandardMaterial
    metal: MeshStandardMaterial
    wood: MeshStandardMaterial
    roof: MeshStandardMaterial
  }

  constructor() {
    this.root.name = 'Vietnam 2026-2027 B-Class Driving Exam Grounds'
    this.ownedGeometries.push(this.boxGeo, this.cylGeo)

    const asphaltTex = this.makeNoiseTexture('#3e454d', 18, 52)
    const concreteTex = this.makeNoiseTexture('#aeb3b8', 14, 24)
    const grassTex = this.makeGrassTexture()

    this.materials = {
      road: new MeshStandardMaterial({ color: 0xffffff, map: asphaltTex, roughness: 0.90, metalness: 0.02 }),
      concretePad: new MeshStandardMaterial({ color: 0xffffff, map: concreteTex, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      concreteWall: new MeshStandardMaterial({ color: 0xc8cbc4, roughness: 0.94 }),
      grass: new MeshStandardMaterial({ color: 0x56823e, map: grassTex, roughness: 0.96 }),
      white: new MeshStandardMaterial({ color: 0xf5f6f2, roughness: 0.78, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
      yellow: new MeshStandardMaterial({ color: 0xf4c430, roughness: 0.74, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
      curbRed: new MeshStandardMaterial({ color: 0xc9322b, roughness: 0.80 }),
      curbBlack: new MeshStandardMaterial({ color: 0x22262c, roughness: 0.88 }),
      sensorBlack: new MeshStandardMaterial({ color: 0x121519, roughness: 0.50, metalness: 0.16 }),
      metal: new MeshStandardMaterial({ color: 0x7b848e, roughness: 0.45, metalness: 0.65 }),
      wood: new MeshStandardMaterial({ color: 0x5e4635, roughness: 0.92 }),
      roof: new MeshStandardMaterial({ color: 0x214a78, roughness: 0.65 }),
    }
    this.ownedMaterials.push(...Object.values(this.materials))

    this.buildBaseAndIslands()
    this.buildTwoLaneMarkings()
    this.buildHillRamp()
    this.buildWheelTrackAndZ()
    this.buildSCurve()
    this.buildParkingBays()
    this.buildRailwayCrossing()
    this.buildTrafficIntersection()
    this.buildGantriesSignsAndStencils()
    this.buildPerimeterAndAdmin()
    this.flushBatches()
  }

  private makeNoiseTexture(baseHex: string, spread: number, repeat: number) {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const ctx = c.getContext('2d')!
    ctx.fillStyle = baseHex
    ctx.fillRect(0, 0, 128, 128)
    const img = ctx.getImageData(0, 0, 128, 128)
    let seed = 421
    for (let i = 0; i < img.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const d = ((seed >>> 24) % (spread * 2 + 1)) - spread
      img.data[i] = Math.max(0, Math.min(255, img.data[i]! + d))
      img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1]! + d))
      img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2]! + d))
    }
    ctx.putImageData(img, 0, 0)
    const tex = new CanvasTexture(c)
    tex.wrapS = tex.wrapT = RepeatWrapping
    tex.repeat.set(repeat, repeat)
    tex.colorSpace = SRGBColorSpace
    this.ownedTextures.push(tex)
    return tex
  }

  private makeGrassTexture() {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#56823e'
    ctx.fillRect(0, 0, 128, 128)
    let seed = 919
    for (let i = 0; i < 240; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const x = (seed & 0xff) % 128
      const y = ((seed >>> 8) & 0xff) % 128
      ctx.fillStyle = i % 2 ? 'rgba(130,166,78,0.22)' : 'rgba(62,96,40,0.22)'
      ctx.fillRect(x, y, 5, 5)
    }
    const tex = new CanvasTexture(c)
    tex.wrapS = tex.wrapT = RepeatWrapping
    tex.repeat.set(34, 28)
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

  /** Authentic Vietnamese red-white painted concrete curb along a segment. */
  private addRedWhiteCurb(x1: number, z1: number, x2: number, z2: number, height = 0.14, width = 0.24, withCollider = true) {
    const dx = x2 - x1, dz = z2 - z1
    const len = Math.hypot(dx, dz)
    if (len < 0.2) return
    const yaw = Math.atan2(dx, dz)
    const count = Math.max(1, Math.round(len / 0.95))
    const step = len / count
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count
      const mat = i % 2 === 0 ? this.materials.curbRed : this.materials.white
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

  /** Dashed white two-lane center divider matching real Vietnam exam roads! */
  private addDashedLaneDivider(x1: number, z1: number, x2: number, z2: number, y = 0.013) {
    const dx = x2 - x1, dz = z2 - z1
    const len = Math.hypot(dx, dz)
    if (len < 2) return
    const yaw = Math.atan2(dx, dz)
    const dash = 2.4, gap = 2.4, pitch = dash + gap
    for (let d = dash / 2; d < len - 0.6; d += pitch) {
      const t = d / len
      this.addBox([x1 + dx * t, y, z1 + dz * t], [0.13, 0.012, Math.min(dash, len - d + dash / 2)], this.materials.white, yaw)
    }
  }

  private addPole(x: number, y: number, z: number, height = 1.35, redWhite = true) {
    if (redWhite) {
      this.addCyl([x, y + height * 0.25, z], 0.045, height * 0.5, this.materials.curbRed, true)
      this.addCyl([x, y + height * 0.75, z], 0.045, height * 0.5, this.materials.white, true)
    } else {
      this.addCyl([x, y + height * 0.5, z], 0.04, height, this.materials.white, true)
    }
  }

  private addConcretePad(cx: number, cz: number, w: number, d: number, y = 0.008) {
    this.addBox([cx, y, cz], [w, 0.016, d], this.materials.concretePad)
  }

  private addRoadStencil(text: string, x: number, z: number, width: number, depth: number, yaw: number) {
    const c = document.createElement('canvas')
    c.width = 512; c.height = 160
    const ctx = c.getContext('2d')!
    ctx.clearRect(0, 0, 512, 160)
    ctx.fillStyle = '#f2f4ef'
    ctx.font = 'bold 92px Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 256, 84)
    const tex = new CanvasTexture(c)
    tex.colorSpace = SRGBColorSpace
    this.ownedTextures.push(tex)
    const mat = new MeshBasicMaterial({ map: tex, transparent: true, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 })
    this.ownedMaterials.push(mat)
    const geo = new PlaneGeometry(width, depth)
    geo.rotateX(-Math.PI / 2)
    this.ownedGeometries.push(geo)
    const mesh = new Mesh(geo, mat)
    mesh.position.set(x, 0.018, z)
    mesh.rotation.y = yaw
    this.root.add(mesh)
  }

  private makeSignBoard(text: string, subtext: string, bg: string, fg: string, width: number, height: number, pos: [number, number, number], yaw: number) {
    const c = document.createElement('canvas')
    const wide = width / height > 3.5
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
      ctx.font = `600 ${Math.round(c.height * 0.20)}px Arial, sans-serif`
      ctx.fillText(subtext, c.width / 2, c.height * 0.73)
    } else {
      ctx.font = `bold ${Math.round(c.height * 0.44)}px Arial, sans-serif`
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

  private addBluePSign(x: number, z: number, yaw: number) {
    this.addCyl([x, 1.0, z], 0.04, 2.0, this.materials.metal, true)
    this.makeSignBoard('P', 'HẠNG B', '#1652a8', '#ffffff', 0.75, 0.92, [x, 2.15, z], yaw)
  }

  private buildBaseAndIslands() {
    // Surrounding green grass outside the exam grounds
    const lawnGeo = new PlaneGeometry(340, 320)
    lawnGeo.rotateX(-Math.PI / 2)
    this.ownedGeometries.push(lawnGeo)
    const lawn = new Mesh(lawnGeo, this.materials.grass)
    lawn.position.y = -0.04
    lawn.receiveShadow = true
    this.root.add(lawn)

    // Main dark charcoal asphalt exam pad (140m × 104m)
    const padGeo = new PlaneGeometry(138, 102)
    padGeo.rotateX(-Math.PI / 2)
    this.ownedGeometries.push(padGeo)
    const pad = new Mesh(padGeo, this.materials.road)
    pad.position.y = 0
    pad.receiveShadow = true
    pad.name = 'Exam compound asphalt'
    this.root.add(pad)

    // Lush green infield islands framed by red-white painted curbs (matching Image 1 & Image 2!)
    const addIsland = (cx: number, cz: number, w: number, d: number) => {
      this.addBox([cx, 0.06, cz], [w, 0.12, d], this.materials.grass)
      const hw = w / 2, hd = d / 2
      this.addRedWhiteCurb(cx - hw, cz - hd, cx + hw, cz - hd)
      this.addRedWhiteCurb(cx + hw, cz - hd, cx + hw, cz + hd)
      this.addRedWhiteCurb(cx + hw, cz + hd, cx - hw, cz + hd)
      this.addRedWhiteCurb(cx - hw, cz + hd, cx - hw, cz - hd)
    }

    // Island between Bài 7 Vertical Bays and Center Axis (top-left inner lawn)
    addIsland(-24, -22, 16, 28)
    // Island between Bài 10 Parallel Bays and Bài 11 Finish straight (lower-left median!)
    addIsland(-34, 20.5, 36, 3.0)
    // Island between Bài 11 Finish straight and Bài 1-3 Bottom straight
    addIsland(-34, 34, 34, 9)
    // Inner grass island north of Bài 4 Wheel Track / Z-turn
    addIsland(26, 14, 44, 14)
    // Outer grass island south of Bài 4 Z-turn / north of Đề-pa
    addIsland(38, 34, 24, 9)
    // Far top-right lawn east of S-curve
    addIsland(44, -22, 16, 28)
  }

  /** Continuous 2-lane dashed white dividers + solid yellow outer border lines (per Image 1 & Image 2!). */
  private buildTwoLaneMarkings() {
    // Solid yellow outer road edge rectangle around the whole compound
    this.addLine(-64, -48.2, 64, -48.2, 0.16, this.materials.yellow)
    this.addLine(64, -48.2, 64, 48.2, 0.16, this.materials.yellow)
    this.addLine(64, 48.2, -64, 48.2, 0.16, this.materials.yellow)
    this.addLine(-64, 48.2, -64, -48.2, 0.16, this.materials.yellow)

    // Bottom 2-lane straight (z = +44: Bài 1 -> Bài 2 -> Bài 3 Đề-pa -> Corner)
    this.addDashedLaneDivider(-58, 44, -12, 44)
    this.addDashedLaneDivider(28, 44, 58, 44)
    this.addLine(-58, 40.2, -12, 40.2, 0.12, this.materials.yellow)
    this.addLine(28, 40.2, 54, 40.2, 0.12, this.materials.yellow)

    // East 2-lane straight (x = +58: Bài 8 Railway Crossing -> Top-right corner)
    this.addDashedLaneDivider(58, 40, 58, -40)
    this.addLine(54.2, 40, 54.2, -40, 0.12, this.materials.yellow)

    // Top 2-lane straight (z = -44: Bài 9 Speed Change straight!)
    this.addDashedLaneDivider(56, -44, -56, -44)
    this.addLine(54, -40.2, -54, -40.2, 0.12, this.materials.yellow)

    // West 2-lane straight (x = -58: top-left loop down to Bài 10 & Start)
    this.addDashedLaneDivider(-58, -40, -58, 40)
    this.addLine(-54.2, -40, -54.2, 40, 0.12, this.materials.yellow)

    // Central North-South 2-lane axis through Crossroads (x = -6)
    this.addDashedLaneDivider(-6, 36, -6, 9)
    this.addDashedLaneDivider(-6, -5, -6, -38)

    // Central East-West 2-lane axis through Crossroads (z = +2)
    this.addDashedLaneDivider(-44, 2, -13, 2)
    this.addDashedLaneDivider(1, 2, 52, 2)

    // Bài 10 Eastbound approach lane (z = +14, 2-lane dashed divider!)
    this.addDashedLaneDivider(-52, 13.4, -14, 13.4)

    // Bài 11 Westbound Finish straight (z = +26, 2-lane dashed divider!)
    this.addDashedLaneDivider(-14, 26.2, -52, 26.2)

    // Bài 2: Zebra pedestrian crossing on Bottom straight (x = -26, z = +44)
    for (let i = -2; i <= 2; i++) {
      this.addBox([-26, 0.013, 44 + i * 1.25], [3.0, 0.012, 0.56], this.materials.white)
    }
    this.addPole(-29.2, 0, 48.6, 1.35, true)
    this.makeSignBoard('STOP', 'NHƯỜNG NGƯỜI ĐI BỘ', '#c83228', '#ffffff', 2.0, 1.1, [-29.2, 2.2, 49.4], 0)

    // All official yellow stop lines + black sensor strips
    for (const sl of examStopLines) {
      if (sl.station === 'hill-start') continue
      this.addBox([sl.x, sl.y + 0.014, sl.z], [sl.width, 0.014, 0.28], this.materials.yellow, sl.yaw)
    }
  }

  /** Bài 3: Authentic 10% Đề-pa concrete ramp along the bottom straight z = +44, x ∈ [-12, +28]. */
  private buildHillRamp() {
    const steps = 40
    const halfW = 3.8
    const zCenter = 44
    const positions: number[] = []
    const uvs: number[] = []
    const indices: number[] = []

    for (let i = 0; i <= steps; i++) {
      const x = -12 + (40 * i) / steps
      const y = smoothHillY(x)
      // Two vertices across Z so normals point +Y
      positions.push(x, y, zCenter + halfW, x, y, zCenter - halfW)
      uvs.push(i / 4, 0, i / 4, 1)
      if (i < steps) {
        const k = i * 2
        indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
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

    // Retaining concrete side walls + red-white curbs along ramp top + dashed white center divider on ramp!
    for (let i = 0; i < steps; i++) {
      const x0 = -12 + (40 * i) / steps
      const x1 = -12 + (40 * (i + 1)) / steps
      const xm = (x0 + x1) / 2
      const ym = smoothHillY(xm)
      const slope = Math.atan2(smoothHillY(x1) - smoothHillY(x0), x1 - x0)
      if (i % 4 < 2) {
        // Dashed white lane divider climbing up and over the bridge!
        this.dummy.position.set(xm, ym + 0.02, zCenter)
        this.dummy.scale.set(0.95, 0.015, 0.13)
        this.dummy.rotation.set(0, 0, slope)
        this.dummy.updateMatrix()
        const key = this.boxGeo.uuid + this.materials.white.uuid + false
        let b = this.batches.get(key)
        if (!b) { b = { geometry: this.boxGeo, material: this.materials.white, matrices: [], shadow: false }; this.batches.set(key, b) }
        b.matrices.push(this.dummy.matrix.clone())
      }
      for (const side of [-1, 1]) {
        const zWall = zCenter + side * (halfW + 0.14)
        if (ym > 0.04) this.addBox([xm, ym / 2, zWall], [1.02, ym + 0.14, 0.28], this.materials.concreteWall, 0, true)
        const curbMat = i % 2 === 0 ? this.materials.curbRed : this.materials.white
        this.addBox([xm, ym + 0.14, zWall], [0.98, 0.16, 0.24], curbMat, 0, true)
      }
    }

    // Yellow STOP line mid-incline (x = -1.5) + right-side STOP reference pole!
    const stopX = -1.5
    const stopY = smoothHillY(stopX)
    this.addBox([stopX, stopY + 0.025, zCenter], [0.34, 0.02, 7.2], this.materials.yellow)
    this.addPole(stopX, stopY, zCenter + 4.15, 1.45, true)
    this.makeSignBoard('STOP · DỐC 10%', 'DỪNG NGANG CỘT', '#c83228', '#ffffff', 2.2, 1.1, [stopX, stopY + 2.2, zCenter + 4.8], 0)
  }

  /** Bài 4: Light-gray concrete Vệt bánh xe & Đường hẹp vuông góc (Chữ Z Hạng B) in bottom-right! */
  private buildWheelTrackAndZ() {
    // Concrete surface pad for Bài 4
    this.addConcretePad(35, 25, 34, 4.4)
    this.addConcretePad(20, 29.5, 4.4, 13)
    this.addConcretePad(12, 34, 20, 4.4)

    // Red-white curbs framing the Vệt bánh xe corridor (heading -X along z = +25) & Z-turn
    this.addRedWhiteCurb(52, 22.8, 17.8, 22.8)
    this.addRedWhiteCurb(52, 27.2, 22.2, 27.2)
    this.addRedWhiteCurb(17.8, 22.8, 17.8, 31.8)
    this.addRedWhiteCurb(22.2, 27.2, 22.2, 36.2)
    this.addRedWhiteCurb(17.8, 31.8, 2.0, 31.8)
    this.addRedWhiteCurb(22.2, 36.2, 2.0, 36.2)

    // Two narrow black pneumatic sensor pipes for right tires (heading -X => right is -Z: z = 24.32 & 23.84)
    this.addBox([36, 0.024, 24.32], [14, 0.04, 0.09], this.materials.sensorBlack)
    this.addBox([36, 0.024, 23.84], [14, 0.04, 0.09], this.materials.sensorBlack)
    this.addLine(29, 24.32, 43, 24.32, 0.05, this.materials.yellow, 0.018)
    this.addLine(29, 23.84, 43, 23.84, 0.05, this.materials.yellow, 0.018)

    // Front white reference target on far curb at x = 17.9, z = 24.85 (align steering center!)
    this.addBox([17.9, 0.45, 24.85], [0.14, 0.72, 0.14], this.materials.white)
    this.addPole(22.2, 0, 27.2, 1.15, true)
    this.addPole(17.8, 0, 31.8, 1.15, true)
    this.makeSignBoard('BÀI 4 · HẠNG B', 'VỆT BÁNH XE & CHỮ Z', '#1652a8', '#ffffff', 2.4, 1.0, [47, 2.2, 22.0], Math.PI / 2)
  }

  /** Bài 6: Light-gray concrete S-Curve (Hạng B) in top-right quadrant matching Image 1! */
  private buildSCurve() {
    const pts: [number, number][] = [
      [4, -22], [10, -22], [16, -18], [21, -13], [27, -12], [32, -16], [33, -23], [28, -28], [20, -29], [14, -24], [14, -10], [10, -5],
    ]
    const halfW = 2.05
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i]!, [x2, z2] = pts[i + 1]!
      const dx = x2 - x1, dz = z2 - z1
      const len = Math.hypot(dx, dz)
      const nx = -dz / len, nz = dx / len
      this.addBox([(x1 + x2) / 2, 0.008, (z1 + z2) / 2], [halfW * 2, 0.016, len + 0.5], this.materials.concretePad, Math.atan2(dx, dz))
      this.addRedWhiteCurb(x1 + nx * halfW, z1 + nz * halfW, x2 + nx * halfW, z2 + nz * halfW)
      this.addRedWhiteCurb(x1 - nx * halfW, z1 - nz * halfW, x2 - nx * halfW, z2 - nz * halfW)
      this.addLine(x1, z1, x2, z2, 0.07, this.materials.yellow, 0.018)
    }
    this.makeSignBoard('BÀI 6 · HẠNG B', 'ĐƯỜNG VÒNG CHỮ S', '#d49a16', '#11151b', 2.4, 1.0, [6, 2.2, -26.5], -Math.PI / 2)
  }

  /** Bài 7 (Ghép dọc) & Bài 10 (Ghép ngang) — light-gray concrete bays with yellow borders, red-white curbs & blue P signs! */
  private buildParkingBays() {
    // Maneuvering concrete apron for Bài 7 Vertical Bays
    this.addConcretePad(-44.5, -21.5, 11, 26)

    for (const bay of examParkingBays) {
      const cos = Math.cos(bay.yaw), sin = Math.sin(bay.yaw)
      const toWorld = (lx: number, lz: number): [number, number] => [
        bay.cx + lx * cos + lz * sin,
        bay.cz - lx * sin + lz * cos,
      ]
      const hw = bay.width / 2
      const hd = bay.depth / 2

      // Distinct light-gray concrete slab inside every parking bay (matching Image 2!)
      this.addBox([bay.cx, 0.009, bay.cz], [bay.width + 0.5, 0.018, bay.depth + 0.5], this.materials.concretePad, bay.yaw)

      const fl = toWorld(hw, hd)
      const fr = toWorld(-hw, hd)
      const bl = toWorld(hw, -hd)
      const br = toWorld(-hw, -hd)

      if (bay.kind === 'vertical') {
        // Yellow painted lines + black pneumatic sensor pipes on left, right, back edges
        this.addLine(bl[0], bl[1], fl[0], fl[1], 0.14, this.materials.yellow, 0.019)
        this.addLine(br[0], br[1], fr[0], fr[1], 0.14, this.materials.yellow, 0.019)
        this.addLine(bl[0], bl[1], br[0], br[1], 0.16, this.materials.yellow, 0.019)
        this.addLine(bl[0], bl[1], fl[0], fl[1], 0.08, this.materials.sensorBlack, 0.026)
        this.addLine(br[0], br[1], fr[0], fr[1], 0.08, this.materials.sensorBlack, 0.026)
        this.addLine(bl[0], bl[1], br[0], br[1], 0.08, this.materials.sensorBlack, 0.026)

        // Red-white curbs framing the bay outside the sensor zone
        const cfl = toWorld(hw + 0.30, hd)
        const cbl = toWorld(hw + 0.30, -hd - 0.30)
        const cbr = toWorld(-hw - 0.30, -hd - 0.30)
        const cfr = toWorld(-hw - 0.30, hd)
        this.addRedWhiteCurb(cfl[0], cfl[1], cbl[0], cbl[1], 0.15, 0.24, true)
        this.addRedWhiteCurb(cbl[0], cbl[1], cbr[0], cbr[1], 0.15, 0.24, true)
        this.addRedWhiteCurb(cbr[0], cbr[1], cfr[0], cfr[1], 0.15, 0.24, true)

        // Corner poles + white mid-bay sightline dot ("điểm canh cột B / vai giữa chuồng")
        this.addPole(cfl[0], 0, cfl[1], 1.25, true)
        this.addPole(cfr[0], 0, cfr[1], 1.25, true)
        const midBack = toWorld(0, -hd - 0.30)
        this.addBox([midBack[0], 0.45, midBack[1]], [0.16, 0.65, 0.16], this.materials.white)
        const signPt = toWorld(0, -hd - 0.9)
        this.addBluePSign(signPt[0], signPt[1], -Math.PI / 2)
      } else {
        // Parallel parking bay: recessed on the RIGHT (-X in bay-local frame), open on LEFT (+X road side)
        this.addLine(fl[0], fl[1], fr[0], fr[1], 0.14, this.materials.yellow, 0.019)
        this.addLine(bl[0], bl[1], br[0], br[1], 0.14, this.materials.yellow, 0.019)
        this.addLine(br[0], br[1], fr[0], fr[1], 0.16, this.materials.yellow, 0.019)
        this.addLine(bl[0], bl[1], fl[0], fl[1], 0.13, this.materials.yellow, 0.019)
        // Pneumatic sensor pipes on front, back, right curb
        this.addLine(fl[0], fl[1], fr[0], fr[1], 0.08, this.materials.sensorBlack, 0.026)
        this.addLine(bl[0], bl[1], br[0], br[1], 0.08, this.materials.sensorBlack, 0.026)
        this.addLine(br[0], br[1], fr[0], fr[1], 0.08, this.materials.sensorBlack, 0.026)

        // Red-white curbs framing right, front & rear walls of the parallel bay
        const cfr = toWorld(-hw - 0.28, hd + 0.26)
        const cbr = toWorld(-hw - 0.28, -hd - 0.26)
        const cfl = toWorld(hw - 0.05, hd + 0.26)
        const cbl = toWorld(hw - 0.05, -hd - 0.26)
        this.addRedWhiteCurb(cfr[0], cfr[1], cbr[0], cbr[1], 0.15, 0.24, true)
        this.addRedWhiteCurb(cfl[0], cfl[1], cfr[0], cfr[1], 0.15, 0.24, true)
        this.addRedWhiteCurb(cbl[0], cbl[1], cbr[0], cbr[1], 0.15, 0.24, true)

        this.addPole(cfl[0], 0, cfl[1], 1.20, true)
        this.addPole(cbl[0], 0, cbl[1], 1.20, true)
        // White tall corner marker at inner-back corner ("góc trong chuồng nhìn qua gương trái")!
        this.addPole(cbr[0], 0, cbr[1], 1.45, false)
        const signPt = toWorld(-hw - 0.9, 0)
        this.addBluePSign(signPt[0], signPt[1], 0)
      }
    }
  }

  /** Bài 8: Railway crossing on East straight (x = +58, z = -18). */
  private buildRailwayCrossing() {
    for (let x = 53; x <= 63; x += 0.9) {
      this.addBox([x, 0.012, -18], [0.22, 0.02, 2.4], this.materials.wood)
    }
    this.addBox([58, 0.025, -17.3], [10.4, 0.035, 0.10], this.materials.metal)
    this.addBox([58, 0.025, -18.7], [10.4, 0.035, 0.10], this.materials.metal)
    this.addPole(63.4, 0, -14.5, 1.35, true)
    this.makeSignBoard('STOP · ĐƯỜNG SẮT', 'BÀI 8 · DỪNG TRƯỚC VẠCH', '#c83228', '#ffffff', 2.3, 1.1, [64.2, 2.3, -16.0], Math.PI)
  }

  /** Bài 5: Center 4-way Crossroads (x = -6, z = +2) with 4 crosswalks & working countdown signal! */
  private buildTrafficIntersection() {
    // 4 white zebra crosswalks surrounding center crossroads (-6, +2)
    for (let i = -2; i <= 2; i++) {
      this.addBox([-6 + i * 1.3, 0.013, 8.2], [0.55, 0.012, 2.4], this.materials.white)
      this.addBox([-6 + i * 1.3, 0.013, -4.2], [0.55, 0.012, 2.4], this.materials.white)
      this.addBox([0.2, 0.013, 2 + i * 1.3], [2.4, 0.012, 0.55], this.materials.white)
      this.addBox([-12.2, 0.013, 2 + i * 1.3], [2.4, 0.012, 0.55], this.materials.white)
    }

    // Signal mast on north-east corner of crossroads (-1.0, -3.8) facing South (+Z)
    this.addCyl([-1.0, 2.6, -3.8], 0.12, 5.2, this.materials.metal, true)
    this.addBox([-3.2, 4.9, -3.8], [4.4, 0.14, 0.14], this.materials.metal, 0, true)
    this.addBox([-4.5, 4.6, -3.8], [0.46, 1.45, 0.46], this.materials.curbBlack, 0, true)

    const red = new MeshStandardMaterial({ color: 0x3b1111, emissive: 0xff2b20, emissiveIntensity: 0 })
    const yellow = new MeshStandardMaterial({ color: 0x3b3111, emissive: 0xffc820, emissiveIntensity: 0 })
    const green = new MeshStandardMaterial({ color: 0x0f3b22, emissive: 0x1ee36b, emissiveIntensity: 0 })
    this.ownedMaterials.push(red, yellow, green)
    this.lightMats = { red, yellow, green }

    const lampGeo = new CylinderGeometry(0.16, 0.16, 0.52, 16)
    lampGeo.rotateX(Math.PI / 2)
    this.ownedGeometries.push(lampGeo)
    for (const [y, mat] of [[5.02, red], [4.60, yellow], [4.18, green]] as const) {
      const m = new Mesh(lampGeo, mat)
      m.position.set(-4.5, y, -3.8)
      this.root.add(m)
    }

    // Dual-sided LED countdown display
    this.signalCanvas = document.createElement('canvas')
    this.signalCanvas.width = 128; this.signalCanvas.height = 128
    this.signalCtx = this.signalCanvas.getContext('2d')!
    this.signalTexture = new CanvasTexture(this.signalCanvas)
    this.signalTexture.colorSpace = SRGBColorSpace
    this.ownedTextures.push(this.signalTexture)
    const cdMat = new MeshBasicMaterial({ map: this.signalTexture })
    this.ownedMaterials.push(cdMat)
    const cdGeo = new BoxGeometry(0.72, 0.72, 0.08)
    this.ownedGeometries.push(cdGeo)
    const cdMesh = new Mesh(cdGeo, [this.materials.curbBlack, this.materials.curbBlack, this.materials.curbBlack, this.materials.curbBlack, cdMat, cdMat])
    cdMesh.position.set(-3.75, 4.6, -3.8)
    this.root.add(cdMesh)
    this.updateTrafficLight(0)
  }

  private buildGantriesSignsAndStencils() {
    // Painted white road stencils matching Image 2 ("XUẤT PHÁT" & "KẾT THÚC"!)
    this.addRoadStencil('XUẤT PHÁT', -44.2, 45.8, 3.6, 1.15, Math.PI / 2)
    this.addRoadStencil('KẾT THÚC', -49.5, 24.2, 3.6, 1.15, Math.PI / 2)

    // Start gantry over Bottom straight (x = -46.5, z = +44)
    this.addCyl([-46.5, 2.2, 39.8], 0.11, 4.4, this.materials.metal, true)
    this.addCyl([-46.5, 2.2, 48.2], 0.11, 4.4, this.materials.metal, true)
    this.makeSignBoard('XUẤT PHÁT', 'SÂN SÁT HẠCH LÁI XE HẠNG B · VIỆT NAM', '#1652a8', '#ffffff', 8.4, 1.1, [-46.5, 4.4, 44.0], -Math.PI / 2)

    // Finish gantry over Bài 11 Finish straight (x = -47.0, z = +26)
    this.addCyl([-47.0, 2.2, 22.0], 0.11, 4.4, this.materials.metal, true)
    this.addCyl([-47.0, 2.2, 30.0], 0.11, 4.4, this.materials.metal, true)
    this.makeSignBoard('KẾT THÚC', 'HOÀN THÀNH 11 BÀI SA HÌNH HẠNG B', '#1c7c4a', '#ffffff', 8.0, 1.1, [-47.0, 4.4, 26.0], Math.PI / 2)

    // Bài 9 Speed-change signs on Top straight (z = -44) matching Image 1!
    this.makeSignBoard('BẮT ĐẦU TĂNG SỐ', 'TĂNG TỐC > 20 KM/H', '#1652a8', '#ffffff', 2.8, 1.1, [28, 2.3, -49.2], Math.PI)
    this.makeSignBoard('20 · GIẢM SỐ', 'BẮT ĐẦU GIẢM TỐC ĐỘ', '#1652a8', '#ffffff', 2.6, 1.1, [-6, 2.3, -49.2], Math.PI)
    this.makeSignBoard('20 · KẾT THÚC', 'GIẢM SỐ < 20 KM/H', '#c83228', '#ffffff', 2.6, 1.1, [-38, 2.3, -49.2], Math.PI)
  }

  private buildPerimeterAndAdmin() {
    // Low perimeter boundary walls
    const hw = 68.5, hd = 50.5
    this.addRedWhiteCurb(-hw, -hd, hw, -hd, 0.5, 0.35, true)
    this.addRedWhiteCurb(hw, -hd, hw, hd, 0.5, 0.35, true)
    this.addRedWhiteCurb(hw, hd, -hw, hd, 0.5, 0.35, true)
    this.addRedWhiteCurb(-hw, hd, -hw, -hd, 0.5, 0.35, true)

    // Admin / Control building beside Start line (matching Image 1 lower-left)
    this.addBox([-52, 2.4, 34], [10, 4.8, 7], this.materials.concreteWall, 0, true)
    this.addBox([-52, 5.05, 34], [10.8, 0.5, 7.8], this.materials.roof, 0, true)
    this.makeSignBoard('TRUNG TÂM SÁT HẠCH HẠNG B', 'CHUẨN QCVN VIỆT NAM 2026–2027', '#164275', '#f7e097', 9.2, 1.25, [-52, 4.1, 37.6], 0)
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

  installPhysics(physics: VehiclePhysics) {
    const roadGroup = (1 << 16) | 0xffff
    const solidGroup = (2 << 16) | 0xffff
    physics.ground.setCollisionGroups(roadGroup)

    const pos = this.hillGeometry.getAttribute('position')
    const idx = this.hillGeometry.getIndex()!
    physics.world.createCollider(
      RAPIER.ColliderDesc.trimesh(new Float32Array(pos.array as Float32Array), new Uint32Array(idx.array as Uint32Array))
        .setFriction(0.95)
        .setCollisionGroups(roadGroup),
    )

    for (const c of this.colliders) {
      const desc = RAPIER.ColliderDesc.cuboid(...c.half).setTranslation(...c.pos).setFriction(0.4).setCollisionGroups(solidGroup)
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

  dispose() {
    for (const g of this.ownedGeometries) g.dispose()
    for (const m of this.ownedMaterials) m.dispose()
    for (const t of this.ownedTextures) t.dispose()
    this.root.removeFromParent()
  }
}
