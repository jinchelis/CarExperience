import RAPIER from '@dimforge/rapier3d-compat'
import { Box3, BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, ConeGeometry, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3, type Material } from 'three'
import type { VehiclePhysics } from '../car/VehiclePhysics.ts'
import { B_PILLAR_STOP_LEAD, examBounds, examParkingBays, examStations, examStopLines, getStationPose, sCurveControlPoints, smoothHillY, type ExamStationId } from './ExamCourseData.ts'

export type TrafficSignalPhase = 'G' | 'Y' | 'R'

/**
 * Authentic Vietnam 2026–2027 B-Class Driving Exam Facility:
 * - Full 2-lane yellow stop lines with B-pillar reference STOP poles placed 2.55m BEFORE each line!
 * - Smooth, wide, non-intersecting S-Curve (4.2m wide, 28 spline segments, matching the 2nd wide curve in Thành Công).
 * - Dedicated traffic light after Bài 10 (Parallel Parking) for right-turn blinker practice toward Finish.
 * - Spacious open turnaround past KẾT THÚC to loop left and stage along the right curb in front of the
 *   Vietnamese Driving School Building with PA horn loudspeakers at Start & Finish!
 */
export class ExamGrounds {
  readonly root = new Group()
  readonly dioramaBounds = new Box3(
    new Vector3(examBounds.minX, -1, examBounds.minZ),
    new Vector3(examBounds.maxX, 14, examBounds.maxZ),
  )

  private readonly ownedGeometries: BufferGeometry[] = []
  private readonly ownedMaterials: Material[] = []
  private readonly ownedTextures: CanvasTexture[] = []
  private readonly batches = new Map<string, { geometry: BufferGeometry; material: Material; matrices: Matrix4[]; shadow: boolean }>()
  private readonly dummy = new Object3D()
  private readonly boxGeo = new BoxGeometry(1, 1, 1)
  private readonly cylGeo = new CylinderGeometry(1, 1, 1, 10)
  private readonly hornGeo = new ConeGeometry(0.18, 0.34, 12, 1, true)
  private readonly colliders: { half: [number, number, number]; pos: [number, number, number]; yaw?: number }[] = []
  private hillGeometry!: BufferGeometry

  // Animated Vietnamese countdown traffic lights (shared cycle so intersections & Bài 10 exit stay synced!)
  private signalTimer = 0
  private signalCanvas!: HTMLCanvasElement
  private signalCtx!: CanvasRenderingContext2D
  private signalTexture!: CanvasTexture
  private lastSignalKey = ''
  private lightMats!: { red: MeshStandardMaterial; yellow: MeshStandardMaterial; green: MeshStandardMaterial }
  signalPhase: TrafficSignalPhase = 'G'
  signalRemaining = 14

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
    glass: MeshStandardMaterial
    wallCream: MeshStandardMaterial
  }

  constructor() {
    this.root.name = 'Vietnam 2026-2027 B-Class Driving Exam Grounds'
    this.ownedGeometries.push(this.boxGeo, this.cylGeo, this.hornGeo)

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
      roof: new MeshStandardMaterial({ color: 0x1f4b7c, roughness: 0.62 }),
      glass: new MeshStandardMaterial({ color: 0x6c96b8, roughness: 0.2, metalness: 0.35 }),
      wallCream: new MeshStandardMaterial({ color: 0xe6e2d5, roughness: 0.85 }),
    }
    this.ownedMaterials.push(...Object.values(this.materials))

    this.buildBaseAndIslands()
    this.buildTwoLaneMarkings()
    this.buildHillRamp()
    this.buildWheelTrackAndZ()
    this.buildSCurve()
    this.buildParkingBays()
    this.buildRailwayCrossing()
    this.buildTrafficSignals()
    this.buildGantriesSignsAndStencils()
    this.buildPerimeterAndSchoolBuilding()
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

  private addPole(x: number, y: number, z: number, height = 1.4, redWhite = true) {
    if (redWhite) {
      this.addCyl([x, y + height * 0.25, z], 0.048, height * 0.5, this.materials.curbRed, true)
      this.addCyl([x, y + height * 0.75, z], 0.048, height * 0.5, this.materials.white, true)
    } else {
      this.addCyl([x, y + height * 0.5, z], 0.042, height, this.materials.white, true)
    }
  }

  /** Classic Vietnamese exam PA horn loudspeaker pole (loa phóng thanh báo danh / báo bài!). */
  private addLoudspeakerPole(x: number, z: number, facingYaw: number) {
    this.addCyl([x, 2.3, z], 0.07, 4.6, this.materials.metal, true)
    for (const spread of [-0.45, 0.45]) {
      const horn = new Mesh(this.hornGeo, this.materials.white)
      horn.position.set(x, 4.35, z)
      horn.rotation.order = 'YXZ'
      horn.rotation.y = facingYaw + spread
      horn.rotation.x = -Math.PI / 2 + 0.28
      horn.castShadow = true
      this.root.add(horn)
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
    const maxTextW = c.width - 44
    if (subtext) {
      ctx.font = `bold ${Math.round(c.height * 0.30)}px Arial, sans-serif`
      ctx.fillText(text, c.width / 2, c.height * 0.37, maxTextW)
      ctx.font = `600 ${Math.round(c.height * 0.19)}px Arial, sans-serif`
      ctx.fillText(subtext, c.width / 2, c.height * 0.73, maxTextW)
    } else {
      ctx.font = `bold ${Math.round(c.height * 0.42)}px Arial, sans-serif`
      ctx.fillText(text, c.width / 2, c.height * 0.52, maxTextW)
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
    const lawnGeo = new PlaneGeometry(360, 340)
    lawnGeo.rotateX(-Math.PI / 2)
    this.ownedGeometries.push(lawnGeo)
    const lawn = new Mesh(lawnGeo, this.materials.grass)
    lawn.position.y = -0.04
    lawn.receiveShadow = true
    this.root.add(lawn)

    // Generous asphalt exam pad (144m × 106m) with wide turnaround behind KẾT THÚC!
    const padGeo = new PlaneGeometry(144, 106)
    padGeo.rotateX(-Math.PI / 2)
    this.ownedGeometries.push(padGeo)
    const pad = new Mesh(padGeo, this.materials.road)
    pad.position.y = 0
    pad.receiveShadow = true
    pad.name = 'Exam compound asphalt'
    this.root.add(pad)

    const addIsland = (cx: number, cz: number, w: number, d: number) => {
      this.addBox([cx, 0.06, cz], [w, 0.12, d], this.materials.grass)
      const hw = w / 2, hd = d / 2
      this.addRedWhiteCurb(cx - hw, cz - hd, cx + hw, cz - hd)
      this.addRedWhiteCurb(cx + hw, cz - hd, cx + hw, cz + hd)
      this.addRedWhiteCurb(cx + hw, cz + hd, cx - hw, cz + hd)
      this.addRedWhiteCurb(cx - hw, cz + hd, cx - hw, cz - hd)
    }

    // Island between Bài 7 Vertical Bays and Center Axis
    addIsland(-24, -22, 16, 28)
    // Island between Bài 10 Parallel Bays and Bài 11 Finish straight
    addIsland(-34, 20.5, 34, 3.0)
    // Shorter island south of Bài 11 Finish straight -> leaves wide 20m turnaround apron at x = -50..-68!
    addIsland(-29, 34.5, 28, 7.5)
    // Inner island north of Bài 4 Wheel Track / Z-turn
    addIsland(26, 14, 44, 14)
    // Outer island south of Bài 4 Z-turn / north of Đề-pa
    addIsland(38, 34, 24, 9)
    // Far top-right lawn east of S-curve (clear of the new wide S-curve!)
    addIsland(46, -24, 12, 24)
  }

  private buildTwoLaneMarkings() {
    // Solid yellow outer border around the whole exam facility
    this.addLine(-68, -48.2, 64, -48.2, 0.16, this.materials.yellow)
    this.addLine(64, -48.2, 64, 48.2, 0.16, this.materials.yellow)
    this.addLine(64, 48.2, -68, 48.2, 0.16, this.materials.yellow)
    this.addLine(-68, 48.2, -68, -48.2, 0.16, this.materials.yellow)

    // Bottom 2-lane straight (z = +44: Bài 1 -> Bài 2 -> Bài 3 Đề-pa -> Corner)
    this.addDashedLaneDivider(-60, 44, -10, 44)
    this.addDashedLaneDivider(30, 44, 58, 44)
    this.addLine(-43, 40.2, -10, 40.2, 0.12, this.materials.yellow)
    this.addLine(30, 40.2, 54, 40.2, 0.12, this.materials.yellow)

    // East 2-lane straight (x = +58: Bài 8 Railway Crossing)
    this.addDashedLaneDivider(58, 40, 58, -40)
    this.addLine(54.2, 40, 54.2, -40, 0.12, this.materials.yellow)

    // Top 2-lane straight (z = -44: Bài 9 Speed Change straight)
    this.addDashedLaneDivider(56, -44, -56, -44)
    this.addLine(54, -40.2, -54, -40.2, 0.12, this.materials.yellow)

    // West 2-lane straight (x = -58)
    this.addDashedLaneDivider(-58, -40, -58, 40)

    // Central North-South 2-lane axis through Crossroads (x = -6)
    this.addDashedLaneDivider(-6, 36, -6, 9)
    this.addDashedLaneDivider(-6, -5, -6, -38)

    // Central East-West 2-lane axis through Crossroads (z = +2)
    this.addDashedLaneDivider(-44, 2, -13, 2)
    this.addDashedLaneDivider(1, 2, 52, 2)

    // Bài 10 Eastbound approach lane (z = +13.4)
    this.addDashedLaneDivider(-52, 13.4, -14, 13.4)

    // Bài 11 Westbound Finish straight (z = +26.2)
    this.addDashedLaneDivider(-14, 26.2, -54, 26.2)

    // Bài 2: Zebra pedestrian crossing at x = -25.8, z = +44
    for (let i = -2; i <= 2; i++) {
      this.addBox([-25.8, 0.013, 44 + i * 1.25], [3.0, 0.012, 0.56], this.materials.white)
    }
    // Authentic VN dual stop lines:
    // - YELLOW line + STOP pole at x = -30.5 (align Cột B / vai directly over this yellow line!)
    // - WHITE front-bumper line 2.45m ahead at x = -28.05 (front bumper stops cleanly right before this white line!)
    this.addBox([-30.5 + B_PILLAR_STOP_LEAD, 0.015, 44.0], [7.4, 0.014, 0.28], this.materials.white, Math.PI / 2)
    this.addPole(-30.5, 0, 48.6, 1.45, true)
    this.makeSignBoard('STOP', 'CỘT B NGANG VẠCH VÀNG', '#c83228', '#ffffff', 2.4, 1.1, [-30.5, 2.25, 49.4], 0)

    // All official FULL-WIDTH (7.4m across both lanes!) yellow stop lines
    for (const sl of examStopLines) {
      if (sl.station === 'hill-start') continue
      this.addBox([sl.x, sl.y + 0.014, sl.z], [sl.width, 0.014, 0.30], this.materials.yellow, sl.yaw)
    }
  }

  /** Bài 3: 10% Đề-pa concrete ramp along bottom straight z = +44, x ∈ [-10, +30]. */
  private buildHillRamp() {
    const steps = 40
    const halfW = 3.8
    const zCenter = 44
    const positions: number[] = []
    const uvs: number[] = []
    const indices: number[] = []

    for (let i = 0; i <= steps; i++) {
      const x = -10 + (40 * i) / steps
      const y = smoothHillY(x)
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

    for (let i = 0; i < steps; i++) {
      const x0 = -10 + (40 * i) / steps
      const x1 = -10 + (40 * (i + 1)) / steps
      const xm = (x0 + x1) / 2
      const ym = smoothHillY(xm)
      const slope = Math.atan2(smoothHillY(x1) - smoothHillY(x0), x1 - x0)
      if (i % 4 < 2) {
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

    // Authentic VN Đề-pa dual lines on the 10% climb:
    // - YELLOW B-pillar line + STOP pole at x = 0.0 (align Cột B / vai directly over this yellow line!)
    // - WHITE front-bumper sensor line 2.45m ahead at x = +2.45 (front bumper stops cleanly before this white line!)
    const yellowX = 0.0
    const yellowY = smoothHillY(yellowX)
    const whiteX = yellowX + B_PILLAR_STOP_LEAD
    const whiteY = smoothHillY(whiteX)
    this.addBox([yellowX, yellowY + 0.026, zCenter], [0.34, 0.02, 7.4], this.materials.yellow)
    this.addBox([whiteX, whiteY + 0.026, zCenter], [0.30, 0.02, 7.4], this.materials.white)
    this.addPole(yellowX, yellowY, zCenter + 4.15, 1.5, true)
    this.makeSignBoard('STOP · DỐC 10%', 'CỘT B NGANG VẠCH VÀNG', '#c83228', '#ffffff', 2.6, 1.1, [yellowX, yellowY + 2.3, zCenter + 4.85], 0)
  }

  /** Bài 4: Authentic Vietnam "Đôi đũa" (Vệt bánh xe sát lề phải + vạch vàng vào bài + điểm canh chuẩn tâm người lái) & Chữ Z. */
  private buildWheelTrackAndZ() {
    this.addConcretePad(35, 25, 34, 4.4)
    this.addConcretePad(20, 29.5, 4.4, 13)
    this.addConcretePad(12, 34, 20, 4.4)

    this.addRedWhiteCurb(52, 22.8, 17.8, 22.8)
    this.addRedWhiteCurb(52, 27.2, 22.2, 27.2)
    this.addRedWhiteCurb(17.8, 22.8, 17.8, 31.8)
    this.addRedWhiteCurb(22.2, 27.2, 22.2, 36.2)
    this.addRedWhiteCurb(17.8, 31.8, 2.0, 31.8)
    this.addRedWhiteCurb(22.2, 36.2, 2.0, 36.2)

    // Transverse YELLOW entry line right before the "đôi đũa" channel (matches real VN exam grounds!)
    this.addBox([44.2, 0.019, 25.0], [0.22, 0.014, 4.25], this.materials.yellow)

    // Authentic "Đôi đũa" (two parallel raised rubber/concrete channel rails close to the right curb z = 22.8!)
    // Center z = 23.45 (0.65m from right curb), outer rail z = 23.22, inner rail z = 23.68 (0.46m wheel channel!)
    this.addBox([36, 0.024, 23.22], [14, 0.036, 0.08], this.materials.sensorBlack)
    this.addBox([36, 0.024, 23.68], [14, 0.036, 0.08], this.materials.sensorBlack)
    this.addLine(29, 23.22, 43, 23.22, 0.04, this.materials.white, 0.020)
    this.addLine(29, 23.68, 43, 23.68, 0.04, this.materials.white, 0.020)

    // Exact real-world driver-eye / steering-wheel sightline marker:
    // Right tire centered at z = 23.45 -> car center at 23.45 + 0.74 = 24.19 -> Corolla driver eye (+0.345 left) at z = 24.535!
    const eyeTargetZ = 24.535
    // Crisp white sightline target stripe + slim target post on the opposite curb at x = 17.85, z = 24.535!
    this.addBox([17.92, 0.24, eyeTargetZ], [0.16, 0.42, 0.16], this.materials.white)
    this.addPole(17.75, 0, eyeTargetZ, 1.35, true)
    // Subtle entry reference tick on the concrete floor right on the driver's eye line (x = 44.2, z = 24.535)
    this.addBox([44.2, 0.022, eyeTargetZ], [0.42, 0.014, 0.12], this.materials.white)

    this.addPole(22.2, 0, 27.2, 1.15, true)
    this.addPole(17.8, 0, 31.8, 1.15, true)
    this.makeSignBoard('BÀI 4 · HẠNG B', 'ĐÔI ĐŨA & CHỮ Z', '#1652a8', '#ffffff', 2.4, 1.0, [47, 2.2, 22.0], Math.PI / 2)
  }

  /**
   * Bài 6: Smooth, WIDE, non-intersecting S-Curve (4.2m wide, 28 spline steps!)
   * modeled directly after the wider 2nd S-curve in Thành Công's real photo!
   */
  private buildSCurve() {
    const curve = new CatmullRomCurve3(
      sCurveControlPoints.map(([x, z]) => new Vector3(x, 0, z)),
      false,
      'centripetal',
    )
    const steps = 28
    const halfW = 2.15 // Wide 4.3m lane so B-class learners steer comfortably!
    const leftPts: Vector3[] = []
    const rightPts: Vector3[] = []
    const centerPts: Vector3[] = []

    for (let i = 0; i <= steps; i++) {
      const u = i / steps
      const p = curve.getPointAt(u)
      const t = curve.getTangentAt(u).normalize()
      const n = new Vector3(-t.z, 0, t.x)
      centerPts.push(p)
      leftPts.push(p.clone().addScaledVector(n, halfW))
      rightPts.push(p.clone().addScaledVector(n, -halfW))
    }

    // Build single smooth ribbon mesh for the light-gray concrete S-curve floor (zero overlapping segments!)
    const pos: number[] = []
    const uvs: number[] = []
    const indices: number[] = []
    for (let i = 0; i <= steps; i++) {
      const l = leftPts[i]!, r = rightPts[i]!
      pos.push(l.x, 0.012, l.z, r.x, 0.012, r.z)
      uvs.push(0, i / 3, 1, i / 3)
      if (i < steps) {
        const k = i * 2
        indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
      }
    }
    const sGeo = new BufferGeometry()
    sGeo.setAttribute('position', new Float32BufferAttribute(pos, 3))
    sGeo.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    sGeo.setIndex(indices)
    sGeo.computeVertexNormals()
    this.ownedGeometries.push(sGeo)
    const sMesh = new Mesh(sGeo, this.materials.concretePad)
    sMesh.name = 'S-Curve Concrete Surface'
    sMesh.receiveShadow = true
    this.root.add(sMesh)

    // Smooth non-intersecting red-white curbs along both left and right edges + subtle yellow guide center
    for (let i = 0; i < steps; i++) {
      const l0 = leftPts[i]!, l1 = leftPts[i + 1]!
      const r0 = rightPts[i]!, r1 = rightPts[i + 1]!
      const c0 = centerPts[i]!, c1 = centerPts[i + 1]!
      this.addRedWhiteCurb(l0.x, l0.z, l1.x, l1.z, 0.14, 0.22, true)
      this.addRedWhiteCurb(r0.x, r0.z, r1.x, r1.z, 0.14, 0.22, true)
      this.addLine(c0.x, c0.z, c1.x, c1.z, 0.07, this.materials.yellow, 0.02)
    }

    this.makeSignBoard('BÀI 6 · HẠNG B', 'ĐƯỜNG VÒNG CHỮ S', '#d49a16', '#11151b', 2.4, 1.0, [4, 2.2, -28.0], 0)
  }

  /** Bài 7 (Ghép dọc) & Bài 10 (Ghép ngang). */
  private buildParkingBays() {
    this.addConcretePad(-44.5, -21.5, 11, 26)

    for (const bay of examParkingBays) {
      const cos = Math.cos(bay.yaw), sin = Math.sin(bay.yaw)
      const toWorld = (lx: number, lz: number): [number, number] => [
        bay.cx + lx * cos + lz * sin,
        bay.cz - lx * sin + lz * cos,
      ]
      const hw = bay.width / 2
      const hd = bay.depth / 2

      this.addBox([bay.cx, 0.009, bay.cz], [bay.width + 0.5, 0.018, bay.depth + 0.5], this.materials.concretePad, bay.yaw)

      const fl = toWorld(hw, hd)
      const fr = toWorld(-hw, hd)
      const bl = toWorld(hw, -hd)
      const br = toWorld(-hw, -hd)

      if (bay.kind === 'vertical') {
        this.addLine(bl[0], bl[1], fl[0], fl[1], 0.14, this.materials.yellow, 0.019)
        this.addLine(br[0], br[1], fr[0], fr[1], 0.14, this.materials.yellow, 0.019)
        this.addLine(bl[0], bl[1], br[0], br[1], 0.16, this.materials.yellow, 0.019)
        this.addLine(bl[0], bl[1], fl[0], fl[1], 0.08, this.materials.sensorBlack, 0.026)
        this.addLine(br[0], br[1], fr[0], fr[1], 0.08, this.materials.sensorBlack, 0.026)
        this.addLine(bl[0], bl[1], br[0], br[1], 0.08, this.materials.sensorBlack, 0.026)

        const cfl = toWorld(hw + 0.30, hd)
        const cbl = toWorld(hw + 0.30, -hd - 0.30)
        const cbr = toWorld(-hw - 0.30, -hd - 0.30)
        const cfr = toWorld(-hw - 0.30, hd)
        this.addRedWhiteCurb(cfl[0], cfl[1], cbl[0], cbl[1], 0.15, 0.24, true)
        this.addRedWhiteCurb(cbl[0], cbl[1], cbr[0], cbr[1], 0.15, 0.24, true)
        this.addRedWhiteCurb(cbr[0], cbr[1], cfr[0], cfr[1], 0.15, 0.24, true)

        this.addPole(cfl[0], 0, cfl[1], 1.25, true)
        this.addPole(cfr[0], 0, cfr[1], 1.25, true)
        const midBack = toWorld(0, -hd - 0.30)
        this.addBox([midBack[0], 0.45, midBack[1]], [0.16, 0.65, 0.16], this.materials.white)
        const signPt = toWorld(0, -hd - 0.9)
        this.addBluePSign(signPt[0], signPt[1], -Math.PI / 2)
      } else {
        this.addLine(fl[0], fl[1], fr[0], fr[1], 0.14, this.materials.yellow, 0.019)
        this.addLine(bl[0], bl[1], br[0], br[1], 0.14, this.materials.yellow, 0.019)
        this.addLine(br[0], br[1], fr[0], fr[1], 0.16, this.materials.yellow, 0.019)
        this.addLine(bl[0], bl[1], fl[0], fl[1], 0.13, this.materials.yellow, 0.019)
        this.addLine(fl[0], fl[1], fr[0], fr[1], 0.08, this.materials.sensorBlack, 0.026)
        this.addLine(bl[0], bl[1], br[0], br[1], 0.08, this.materials.sensorBlack, 0.026)
        this.addLine(br[0], br[1], fr[0], fr[1], 0.08, this.materials.sensorBlack, 0.026)

        const cfr = toWorld(-hw - 0.28, hd + 0.26)
        const cbr = toWorld(-hw - 0.28, -hd - 0.26)
        const cfl = toWorld(hw - 0.05, hd + 0.26)
        const cbl = toWorld(hw - 0.05, -hd - 0.26)
        this.addRedWhiteCurb(cfr[0], cfr[1], cbr[0], cbr[1], 0.15, 0.24, true)
        this.addRedWhiteCurb(cfl[0], cfl[1], cfr[0], cfr[1], 0.15, 0.24, true)
        this.addRedWhiteCurb(cbl[0], cbl[1], cbr[0], cbr[1], 0.15, 0.24, true)

        this.addPole(cfl[0], 0, cfl[1], 1.20, true)
        this.addPole(cbl[0], 0, cbl[1], 1.20, true)
        this.addPole(cbr[0], 0, cbr[1], 1.45, false)
        const signPt = toWorld(-hw - 0.9, 0)
        this.addBluePSign(signPt[0], signPt[1], 0)
      }
    }
  }

  /** Bài 8: Railway crossing on East straight (tracks at z = -18; yellow B-pillar line & STOP pole at z = -10.5; white bumper line 2.45m ahead at z = -12.95, >5m clear of rails!). */
  private buildRailwayCrossing() {
    for (let x = 53; x <= 63; x += 0.9) {
      this.addBox([x, 0.012, -18], [0.22, 0.02, 2.4], this.materials.wood)
    }
    this.addBox([58, 0.025, -17.3], [10.4, 0.035, 0.10], this.materials.metal)
    this.addBox([58, 0.025, -18.7], [10.4, 0.035, 0.10], this.materials.metal)
    const yellowZ = -10.5
    const whiteZ = yellowZ - B_PILLAR_STOP_LEAD // -12.95 (>5m before tracks!)
    this.addBox([58.0, 0.015, whiteZ], [7.4, 0.014, 0.28], this.materials.white, Math.PI)
    this.addPole(63.4, 0, yellowZ, 1.45, true)
    this.makeSignBoard('STOP · ĐƯỜNG SẮT', 'CỘT B NGANG VẠCH VÀNG', '#c83228', '#ffffff', 2.6, 1.1, [64.4, 2.3, yellowZ], Math.PI)
  }

  /** Bài 5 Crossroads + dedicated Bài 10 Exit Right-Turn Traffic Light with live countdown! */
  private buildTrafficSignals() {
    // 4 crosswalks at Center Crossroads (-6, +2)
    for (let i = -2; i <= 2; i++) {
      this.addBox([-6 + i * 1.3, 0.013, 8.2], [0.55, 0.012, 2.4], this.materials.white)
      this.addBox([-6 + i * 1.3, 0.013, -4.2], [0.55, 0.012, 2.4], this.materials.white)
      this.addBox([0.2, 0.013, 2 + i * 1.3], [2.4, 0.012, 0.55], this.materials.white)
      this.addBox([-12.2, 0.013, 2 + i * 1.3], [2.4, 0.012, 0.55], this.materials.white)
    }

    const red = new MeshStandardMaterial({ color: 0x3b1111, emissive: 0xff2b20, emissiveIntensity: 0 })
    const yellow = new MeshStandardMaterial({ color: 0x3b3111, emissive: 0xffc820, emissiveIntensity: 0 })
    const green = new MeshStandardMaterial({ color: 0x0f3b22, emissive: 0x1ee36b, emissiveIntensity: 0 })
    this.ownedMaterials.push(red, yellow, green)
    this.lightMats = { red, yellow, green }

    this.signalCanvas = document.createElement('canvas')
    this.signalCanvas.width = 128; this.signalCanvas.height = 128
    this.signalCtx = this.signalCanvas.getContext('2d')!
    this.signalTexture = new CanvasTexture(this.signalCanvas)
    this.signalTexture.colorSpace = SRGBColorSpace
    this.ownedTextures.push(this.signalTexture)
    const cdMat = new MeshBasicMaterial({ map: this.signalTexture })
    this.ownedMaterials.push(cdMat)

    const lampGeo = new CylinderGeometry(0.16, 0.16, 0.50, 16)
    lampGeo.rotateX(Math.PI / 2)
    const cdGeo = new BoxGeometry(0.72, 0.72, 0.08)
    this.ownedGeometries.push(lampGeo, cdGeo)

    const addSignalPost = (mastX: number, mastZ: number, armDirX: number, armDirZ: number, facingYaw: number) => {
      this.addCyl([mastX, 2.6, mastZ], 0.11, 5.2, this.materials.metal, true)
      const headX = mastX + armDirX * 2.2
      const headZ = mastZ + armDirZ * 2.2
      const armLen = Math.hypot(armDirX * 2.5, armDirZ * 2.5)
      this.addBox([mastX + armDirX * 1.25, 4.9, mastZ + armDirZ * 1.25], [0.14, 0.14, armLen], this.materials.metal, Math.atan2(armDirX, armDirZ), true)

      const g = new Group()
      g.position.set(headX, 4.6, headZ)
      g.rotation.y = facingYaw
      const housing = new Mesh(this.boxGeo, this.materials.curbBlack)
      housing.scale.set(0.46, 1.45, 0.46)
      g.add(housing)
      for (const [y, mat] of [[0.42, red], [0, yellow], [-0.42, green]] as const) {
        const m = new Mesh(lampGeo, mat)
        m.position.set(0, y, 0)
        g.add(m)
      }
      const cd = new Mesh(cdGeo, [this.materials.curbBlack, this.materials.curbBlack, this.materials.curbBlack, this.materials.curbBlack, cdMat, cdMat])
      cd.position.set(0.72, 0, 0)
      g.add(cd)
      this.root.add(g)
    }

    // 1. Center Crossroads signal facing Southbound/Northbound traffic (-1.0, -3.8)
    addSignalPost(-1.0, -3.8, -1, 0, 0)
    // 2. Bài 10 Exit Right-Turn signal facing Eastbound traffic leaving Parallel Parking (mast at -11.5, 19.2)!
    addSignalPost(-11.5, 19.2, 0, -1, -Math.PI / 2)
    this.makeSignBoard('BẬT XI-NHAN PHẢI (R)', 'RẼ PHẢI VỀ KẾT THÚC', '#1652a8', '#ffffff', 2.4, 1.0, [-11.5, 2.4, 19.6], -Math.PI / 2)

    this.updateTrafficLight(0)
  }

  private buildGantriesSignsAndStencils() {
    this.addRoadStencil('XUẤT PHÁT', -43.5, 45.8, 3.6, 1.15, Math.PI / 2)
    this.addRoadStencil('KẾT THÚC', -48.0, 24.2, 3.6, 1.15, Math.PI / 2)

    // Start gantry over Bottom straight (x = -46.0, z = +44)
    this.addCyl([-46.0, 2.2, 39.8], 0.11, 4.4, this.materials.metal, true)
    this.addCyl([-46.0, 2.2, 48.2], 0.11, 4.4, this.materials.metal, true)
    this.makeSignBoard('XUẤT PHÁT', 'SÂN SÁT HẠCH LÁI XE HẠNG B · VIỆT NAM', '#1652a8', '#ffffff', 8.4, 1.1, [-46.0, 4.4, 44.0], -Math.PI / 2)

    // Finish gantry over Bài 11 Finish straight (x = -45.5, z = +26)
    this.addCyl([-45.5, 2.2, 22.0], 0.11, 4.4, this.materials.metal, true)
    this.addCyl([-45.5, 2.2, 30.0], 0.11, 4.4, this.materials.metal, true)
    this.makeSignBoard('KẾT THÚC', 'XI-NHAN PHẢI · CUA TRÁI VỀ NHÀ TRƯỜNG', '#1c7c4a', '#ffffff', 8.0, 1.1, [-45.5, 4.4, 26.0], Math.PI / 2)

    // Bài 9 Speed-change signs on Top straight (z = -44)
    this.makeSignBoard('BẮT ĐẦU TĂNG SỐ', 'TĂNG TỐC > 20 KM/H', '#1652a8', '#ffffff', 2.8, 1.1, [28, 2.3, -49.2], Math.PI)
    this.makeSignBoard('20 · GIẢM SỐ', 'BẮT ĐẦU GIẢM TỐC ĐỘ', '#1652a8', '#ffffff', 2.6, 1.1, [-6, 2.3, -49.2], Math.PI)
    this.makeSignBoard('20 · KẾT THÚC', 'GIẢM SỐ < 20 KM/H', '#c83228', '#ffffff', 2.6, 1.1, [-38, 2.3, -49.2], Math.PI)
  }

  /**
   * Perimeter curbs + authentic Vietnamese Driving School Building right beside the Start / Finish
   * staging bay (south-right curb at z = +54) with porch pillars, windows, and PA loudspeaker masts!
   */
  private buildPerimeterAndSchoolBuilding() {
    const hw = 71.5, hd = 52.5
    this.addRedWhiteCurb(-hw, -hd, hw, -hd, 0.5, 0.35, true)
    this.addRedWhiteCurb(hw, -hd, hw, hd, 0.5, 0.35, true)
    this.addRedWhiteCurb(hw, hd, -hw, hd, 0.5, 0.35, true)
    this.addRedWhiteCurb(-hw, hd, -hw, -hd, 0.5, 0.35, true)

    // Authentic medium-sized Driving School House along the right curb of the Start staging zone (x = -52, z = +56)
    const bx = -52, bz = 56.8
    // Main cream-walled hall
    this.addBox([bx, 2.3, bz], [16, 4.6, 7.2], this.materials.wallCream, 0, true)
    // Blue corrugated overhanging porch roof facing the Start lane (-Z)
    this.addBox([bx, 4.85, bz - 1.0], [17.4, 0.45, 9.6], this.materials.roof, 0, true)
    // 4 porch pillars framing the candidate waiting veranda
    for (const px of [-7.2, -2.4, 2.4, 7.2]) {
      this.addBox([bx + px, 2.3, bz - 5.2], [0.28, 4.6, 0.28], this.materials.white, 0, true)
    }
    // Recessed glass windows & entrance doors
    for (const wx of [-4.8, 0, 4.8]) {
      this.addBox([bx + wx, 2.35, bz - 3.62], [3.2, 1.8, 0.08], this.materials.glass)
    }
    // Elevated concrete walkway curb in front of the school building
    this.addBox([bx, 0.14, bz - 4.4], [17.0, 0.28, 2.4], this.materials.concreteWall)
    this.makeSignBoard('TRƯỜNG SÁT HẠCH LÁI XE HẠNG B', 'KHU BÁO DANH & XUẤT PHÁT · LOA THÔNG BÁO', '#164275', '#f7e097', 11.4, 1.35, [bx, 4.15, bz - 5.7], 0)

    // Twin PA Horn Loudspeaker Masts right at Start (-47, 50.5) & Finish turnaround (-52, 31.2)!
    this.addLoudspeakerPole(-47.5, 50.5, Math.PI)
    this.addLoudspeakerPole(-56.5, 50.5, Math.PI)
    this.addLoudspeakerPole(-46.5, 31.0, 0)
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
    let phase: TrafficSignalPhase
    let remaining: number
    if (this.signalTimer < 14) { phase = 'G'; remaining = Math.ceil(14 - this.signalTimer) }
    else if (this.signalTimer < 17) { phase = 'Y'; remaining = Math.ceil(17 - this.signalTimer) }
    else { phase = 'R'; remaining = Math.ceil(30 - this.signalTimer) }

    this.signalPhase = phase
    this.signalRemaining = remaining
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
