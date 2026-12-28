import RAPIER from '@dimforge/rapier3d-compat'
import { Box3, BoxGeometry, BufferGeometry, CanvasTexture, ConeGeometry, CylinderGeometry, DodecahedronGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, RepeatWrapping, Shape, SRGBColorSpace, Vector3, type Material } from 'three'
import type { VehiclePhysics } from '../car/VehiclePhysics.ts'
import type { GraphicsProfile } from '../core/GraphicsSettings.ts'
import { B_PILLAR_STOP_LEAD, buildSCurveEdges, examBounds, examGrassIslands, examParkingBays, examStations, examStopLines, getStationPose, S_CURVE_BLOCK, S_CURVE_HALF_WIDTH, sCurveControlPoints, smoothHillY, westCornerYellowArcs2D, type ExamStationId } from './ExamCourseData.ts'

export type TrafficSignalPhase = 'G' | 'Y' | 'R'

/**
 * Authentic Vietnam 2026–2027 B1/B2 Driving Exam Center matching Image 1 & Image 2:
 * - East straight (S->N): Bài 1 Start -> Bài 2 Pedestrian (yellow B-pillar + white bumper) -> Bài 3 Gentle Hill.
 * - Top-Right (4B): Wide 5.2m concrete Đôi đũa (with exact driver-eye sightline target) & easy 90° Z-turn.
 * - Center Crossroads (5): 4-way animated countdown traffic signals.
 * - Top-Left (6B): 180° right-hand hairpin entry -> wide 4.6m S-curve -> right exit straight into Crossroads 5.
 * - Bottom-Left (7B): Spacious T-shaped concrete vertical parking courtyards matching Image 2.
 * - North straight (8): Railway crossing with >5.5m clearance.
 * - West straight (9): Straight speed change with 3 OVERHEAD GANTRIES directly in front of the windshield!
 * - South-Center (10B & 11): Parallel bays + exit countdown signal -> Finish straight -> Bãi đỗ xe & Nhà Điều Hành with PA speakers + Cột cờ!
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
  private readonly batches = new Map<string, { geometry: BufferGeometry; material: Material; matrices: Matrix4[]; shadow: boolean; decorative: boolean }>()
  private readonly decorativeMeshes: Object3D[] = []
  private readonly shadowCasters: Mesh[] = []
  private readonly dummy = new Object3D()
  private readonly boxGeo = new BoxGeometry(1, 1, 1)
  private readonly cylGeo = new CylinderGeometry(1, 1, 1, 10)
  private readonly hornGeo = new ConeGeometry(0.18, 0.34, 12, 1, true)
  private readonly foliageGeo = new DodecahedronGeometry(1, 1)
  private readonly colliders: { half: [number, number, number]; pos: [number, number, number]; yaw?: number }[] = []
  private hillGeometry!: BufferGeometry

  private signalTimer = 0
  private signalCanvas!: HTMLCanvasElement
  private signalCtx!: CanvasRenderingContext2D
  private signalTexture!: CanvasTexture
  private lastSignalKey = ''
  private lightMats!: { red: MeshStandardMaterial; yellow: MeshStandardMaterial; green: MeshStandardMaterial }
  private railLampLeft!: MeshStandardMaterial
  private railLampRight!: MeshStandardMaterial
  private railBlinkClock = 0
  signalPhase: TrafficSignalPhase = 'G'
  signalRemaining = 7

  readonly materials: {
    road: MeshStandardMaterial
    concretePad: MeshStandardMaterial
    concreteWall: MeshStandardMaterial
    grass: MeshStandardMaterial
    white: MeshStandardMaterial
    yellow: MeshStandardMaterial
    curbRed: MeshStandardMaterial
    vividRed: MeshStandardMaterial
    vividYellow: MeshStandardMaterial
    curbBlack: MeshStandardMaterial
    sensorBlack: MeshStandardMaterial
    metal: MeshStandardMaterial
    wood: MeshStandardMaterial
    roof: MeshStandardMaterial
    glass: MeshStandardMaterial
    wallCream: MeshStandardMaterial
    shrubDark: MeshStandardMaterial
    shrubBright: MeshStandardMaterial
    trunk: MeshStandardMaterial
  }

  constructor() {
    this.root.name = 'Vietnam 2026-2027 B-Class Driving Exam Center'
    this.ownedGeometries.push(this.boxGeo, this.cylGeo, this.hornGeo, this.foliageGeo)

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
      vividRed: new MeshStandardMaterial({ color: 0xff1628, emissive: 0x9c0814, emissiveIntensity: 0.55, roughness: 0.35 }),
      vividYellow: new MeshStandardMaterial({ color: 0xffe600, emissive: 0x9a7800, emissiveIntensity: 0.65, roughness: 0.30 }),
      curbBlack: new MeshStandardMaterial({ color: 0x22262c, roughness: 0.88 }),
      sensorBlack: new MeshStandardMaterial({ color: 0x121519, roughness: 0.50, metalness: 0.16 }),
      metal: new MeshStandardMaterial({ color: 0x7b848e, roughness: 0.45, metalness: 0.65 }),
      wood: new MeshStandardMaterial({ color: 0x5e4635, roughness: 0.92 }),
      roof: new MeshStandardMaterial({ color: 0x1f4b7c, roughness: 0.62 }),
      glass: new MeshStandardMaterial({ color: 0x6c96b8, roughness: 0.2, metalness: 0.35 }),
      wallCream: new MeshStandardMaterial({ color: 0xe6e2d5, roughness: 0.85 }),
      shrubDark: new MeshStandardMaterial({ color: 0x2f6127, roughness: 0.92 }),
      shrubBright: new MeshStandardMaterial({ color: 0x457d34, roughness: 0.90 }),
      trunk: new MeshStandardMaterial({ color: 0x614734, roughness: 0.95 }),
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
    this.buildPerimeterAndAdminHall()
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
    ctx.fillStyle = '#4e7b37'
    ctx.fillRect(0, 0, 128, 128)
    const img = ctx.getImageData(0, 0, 128, 128)
    let seed = 919
    for (let i = 0; i < img.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const d = ((seed >>> 24) % 21) - 10
      img.data[i] = Math.max(0, Math.min(255, img.data[i]! + d))
      img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1]! + d))
      img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2]! + d))
    }
    ctx.putImageData(img, 0, 0)
    const tex = new CanvasTexture(c)
    tex.wrapS = tex.wrapT = RepeatWrapping
    tex.repeat.set(42, 42)
    tex.colorSpace = SRGBColorSpace
    this.ownedTextures.push(tex)
    return tex
  }

  private pushInstance(geometry: BufferGeometry, material: Material, pos: [number, number, number], scale: [number, number, number], yaw = 0, shadow = false, decorative = false) {
    const key = `${geometry.uuid}:${material.uuid}:${shadow ? 1 : 0}:${decorative ? 1 : 0}`
    let b = this.batches.get(key)
    if (!b) {
      b = { geometry, material, matrices: [], shadow, decorative }
      this.batches.set(key, b)
    }
    this.dummy.position.set(...pos)
    this.dummy.scale.set(...scale)
    this.dummy.rotation.set(0, yaw, 0)
    this.dummy.updateMatrix()
    b.matrices.push(this.dummy.matrix.clone())
  }

  private addBox(pos: [number, number, number], size: [number, number, number], mat: Material, yaw = 0, shadow = false, collide = false, decorative = false) {
    this.pushInstance(this.boxGeo, mat, pos, size, yaw, shadow, decorative)
    if (collide) this.colliders.push({ half: [size[0] / 2, size[1] / 2, size[2] / 2], pos, yaw })
  }

  private addCyl(pos: [number, number, number], radius: number, height: number, mat: Material, shadow = false, decorative = false) {
    this.pushInstance(this.cylGeo, mat, pos, [radius, height, radius], 0, shadow, decorative)
  }

  private addRedWhiteCurb(x1: number, z1: number, x2: number, z2: number, height = 0.14, width = 0.24, collide = true) {
    const dx = x2 - x1, dz = z2 - z1
    const len = Math.hypot(dx, dz)
    if (len < 0.08) return
    const yaw = Math.atan2(dx, dz)
    const segLen = 1.0
    const count = Math.max(1, Math.round(len / segLen))
    const step = len / count
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count
      const mat = i % 2 === 0 ? this.materials.curbRed : this.materials.white
      // 14cm curbs receive shadows cleanly without needing to cast shadows (cuts hundreds of curb instances from the shadow pass!)
      this.addBox([x1 + dx * t, height / 2, z1 + dz * t], [width, height, step + 0.01], mat, yaw, false, false)
    }
    if (collide) {
      this.colliders.push({ half: [width / 2, height * 0.85, len / 2], pos: [(x1 + x2) / 2, height * 0.65, (z1 + z2) / 2], yaw })
    }
  }

  private addLine(x1: number, z1: number, x2: number, z2: number, width: number, mat: Material, y = 0.015) {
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

  /** High-visibility vivid bright red sightline post ("cọc đỏ chói") for bay corners & mirrors! */
  private addVividRedPole(x: number, y: number, z: number, height = 1.45) {
    this.addCyl([x, y + height * 0.5, z], 0.058, height, this.materials.vividRed, true)
    this.addCyl([x, y + height * 0.72, z], 0.062, 0.14, this.materials.white, true)
    this.addBox([x, y + height + 0.06, z], [0.15, 0.14, 0.15], this.materials.vividRed, 0, true)
  }

  /** High-visibility vivid bright YELLOW sightline post ("cọc vàng nổi bật") for Bài 10B parallel bay corners in wing mirrors! */
  private addVividYellowPole(x: number, y: number, z: number, height = 1.50) {
    this.addCyl([x, y + height * 0.5, z], 0.064, height, this.materials.vividYellow, true)
    this.addCyl([x, y + height * 0.72, z], 0.068, 0.16, this.materials.curbBlack, true)
    this.addBox([x, y + height + 0.07, z], [0.18, 0.16, 0.18], this.materials.vividYellow, 0, true)
  }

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

  /** Giant crisp single/short ground marker (e.g. "B" or "B1") filling ~85% of a square stencil on the asphalt! */
  private addGroundLetter(text: string, x: number, z: number, size: number, yaw: number) {
    const c = document.createElement('canvas')
    c.width = 256; c.height = 256
    const ctx = c.getContext('2d')!
    ctx.clearRect(0, 0, 256, 256)
    ctx.fillStyle = '#ffffff'
    ctx.font = `900 ${text.length > 1 ? 150 : 210}px Arial, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 128, 134, 236)
    const tex = new CanvasTexture(c)
    tex.colorSpace = SRGBColorSpace
    this.ownedTextures.push(tex)
    const mat = new MeshBasicMaterial({ map: tex, transparent: true, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 })
    this.ownedMaterials.push(mat)
    const geo = new PlaneGeometry(size, size)
    geo.rotateX(-Math.PI / 2)
    this.ownedGeometries.push(geo)
    const mesh = new Mesh(geo, mat)
    mesh.position.set(x, 0.019, z)
    mesh.rotation.y = yaw
    this.root.add(mesh)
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
    ctx.fillText(text, 256, 84, 480)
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

  private addBluePSign(x: number, z: number, yaw: number, label = 'GHÉP DỌC', sub = 'HẠNG B') {
    this.addQcvnSignPost(x, 0, z, yaw, [
      { kind: 'blue-p' },
      { kind: 'blue-rect', line1: label, line2: sub },
    ])
  }

  /**
   * Authentic lightweight QCVN 41:2019 Vietnamese driving-school road sign post:
   * Zero extra GLB downloads & zero extra GPU overhead — draws crisp vector octagons (R.122 STOP),
   * red-bordered yellow warning triangles (W.224, W.220, W.219, W.202a/b, W.211a), blue P (I.408),
   * and blue rectangular class plates onto a single transparent CanvasTexture mounted on a striped pole!
   */
  private addQcvnSignPost(
    x: number,
    y: number,
    z: number,
    yaw: number,
    signs: readonly (
      | { kind: 'stop' | 'pedestrian' | 'hill-up-10' | 'hill-down-10' | 'z-turn' | 's-curve' | 'train' | 'blue-p' }
      | { kind: 'blue-rect'; line1: string; line2?: string }
    )[],
  ) {
    // Authentic red-white striped Vietnamese sign pole
    const poleSegs = signs.length >= 2 ? 6 : 5
    for (let k = 0; k < poleSegs; k++) {
      this.addCyl([x, y + 0.24 + k * 0.48, z], 0.048, 0.48, k % 2 === 0 ? this.materials.curbRed : this.materials.white, true)
    }

    const slotH = 220
    const padY = 18
    const canvasW = 280
    const canvasH = padY * 2 + signs.length * slotH
    const c = document.createElement('canvas')
    c.width = canvasW
    c.height = canvasH
    const ctx = c.getContext('2d')!
    ctx.clearRect(0, 0, canvasW, canvasH)

    const drawWarningTriangle = (cx: number, cy: number, r = 92) => {
      const topY = cy - r * 0.88
      const botY = cy + r * 0.72
      const halfB = r * 0.96
      ctx.beginPath()
      ctx.moveTo(cx, topY)
      ctx.lineTo(cx + halfB, botY)
      ctx.lineTo(cx - halfB, botY)
      ctx.closePath()
      ctx.lineJoin = 'round'
      ctx.fillStyle = '#f9d423'
      ctx.fill()
      ctx.lineWidth = 17
      ctx.strokeStyle = '#d32920'
      ctx.stroke()
    }

    signs.forEach((s, idx) => {
      const cx = canvasW / 2
      const cy = padY + idx * slotH + slotH / 2

      if (s.kind === 'stop') {
        // R.122 Authentic Red Octagon STOP sign with crisp white border
        const r = 88
        ctx.beginPath()
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI / 8) + (i * Math.PI) / 4
          const px = cx + r * Math.cos(a)
          const py = cy + r * Math.sin(a)
          if (i === 0) ctx.moveTo(px, py)
          else ctx.lineTo(px, py)
        }
        ctx.closePath()
        ctx.fillStyle = '#d3231c'
        ctx.fill()
        ctx.lineWidth = 10
        ctx.strokeStyle = '#ffffff'
        ctx.stroke()
        ctx.fillStyle = '#ffffff'
        ctx.font = 'bold 54px Arial, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('STOP', cx, cy + 3)
      } else if (s.kind === 'pedestrian') {
        // W.224 Pedestrian crossing warning triangle
        drawWarningTriangle(cx, cy)
        ctx.fillStyle = '#14171c'
        // Zebra stripes along bottom
        for (let i = -2; i <= 2; i++) {
          ctx.fillRect(cx + i * 24 - 6, cy + 40, 12, 16)
        }
        // Walking pedestrian silhouette
        ctx.beginPath(); ctx.arc(cx, cy - 22, 10, 0, Math.PI * 2); ctx.fill()
        ctx.lineWidth = 9
        ctx.strokeStyle = '#14171c'
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(cx, cy - 10); ctx.lineTo(cx - 2, cy + 16) // torso
        ctx.moveTo(cx - 2, cy - 4); ctx.lineTo(cx - 18, cy + 12) // left arm
        ctx.moveTo(cx - 2, cy - 4); ctx.lineTo(cx + 16, cy + 10) // right arm
        ctx.moveTo(cx - 2, cy + 16); ctx.lineTo(cx - 16, cy + 38) // left leg
        ctx.moveTo(cx - 2, cy + 16); ctx.lineTo(cx + 14, cy + 38) // right leg
        ctx.stroke()
      } else if (s.kind === 'hill-up-10' || s.kind === 'hill-down-10') {
        // W.220 Uphill 10% / W.219 Downhill 10% warning triangle (matching exact user reference photo!)
        drawWarningTriangle(cx, cy)
        ctx.fillStyle = '#14171c'
        ctx.beginPath()
        if (s.kind === 'hill-up-10') {
          ctx.moveTo(cx - 56, cy + 54)
          ctx.lineTo(cx + 56, cy + 54)
          ctx.lineTo(cx + 56, cy + 12)
        } else {
          ctx.moveTo(cx - 56, cy + 54)
          ctx.lineTo(cx + 56, cy + 54)
          ctx.lineTo(cx - 56, cy + 12)
        }
        ctx.closePath()
        ctx.fill()
        ctx.font = 'bold 34px Arial, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('10%', cx + (s.kind === 'hill-up-10' ? -10 : 10), cy + 2)
      } else if (s.kind === 'z-turn' || s.kind === 's-curve') {
        // W.202a/b Successive sharp turns (Z-turn / S-curve) warning triangle
        drawWarningTriangle(cx, cy)
        ctx.strokeStyle = '#14171c'
        ctx.fillStyle = '#14171c'
        ctx.lineWidth = 13
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.beginPath()
        if (s.kind === 'z-turn') {
          ctx.moveTo(cx - 20, cy + 48)
          ctx.lineTo(cx - 20, cy + 16)
          ctx.lineTo(cx + 18, cy + 16)
          ctx.lineTo(cx + 18, cy - 22)
        } else {
          ctx.moveTo(cx - 18, cy + 48)
          ctx.bezierCurveTo(cx - 26, cy + 18, cx + 26, cy + 18, cx + 16, cy - 22)
        }
        ctx.stroke()
        // Arrowhead at top
        const ax = s.kind === 'z-turn' ? cx + 18 : cx + 16
        ctx.beginPath()
        ctx.moveTo(ax, cy - 42)
        ctx.lineTo(ax - 15, cy - 18)
        ctx.lineTo(ax + 15, cy - 18)
        ctx.closePath()
        ctx.fill()
      } else if (s.kind === 'train') {
        // W.211a Unbarriered railway crossing with steam locomotive silhouette (matching exact user reference photo!)
        drawWarningTriangle(cx, cy)
        ctx.fillStyle = '#14171c'
        // Locomotive body + cab + smokestack + cowcatcher + wheels
        ctx.fillRect(cx - 34, cy + 8, 56, 26)
        ctx.fillRect(cx + 4, cy - 8, 22, 18)
        ctx.fillRect(cx - 26, cy - 10, 11, 20)
        // Smoke puffs
        ctx.beginPath()
        ctx.arc(cx - 18, cy - 20, 7, 0, Math.PI * 2)
        ctx.arc(cx - 6, cy - 25, 9, 0, Math.PI * 2)
        ctx.arc(cx + 8, cy - 27, 8, 0, Math.PI * 2)
        ctx.fill()
        // Wheels & rail bar
        for (const wx of [-22, -6, 10]) {
          ctx.beginPath(); ctx.arc(cx + wx, cy + 40, 7, 0, Math.PI * 2); ctx.fill()
        }
        ctx.fillRect(cx - 46, cy + 48, 92, 6)
      } else if (s.kind === 'blue-p') {
        // I.408 Authentic blue rounded-square P parking sign
        const w = 152, h = 152
        ctx.fillStyle = '#1658b8'
        ctx.fillRect(cx - w / 2, cy - h / 2, w, h)
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 8
        ctx.strokeRect(cx - w / 2 + 9, cy - h / 2 + 9, w - 18, h - 18)
        ctx.fillStyle = '#ffffff'
        ctx.font = 'bold 104px Arial, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('P', cx, cy + 6)
      } else if (s.kind === 'blue-rect') {
        // Authentic Vietnamese blue rectangular driving-school sign plate (HẠNG B1, B2 / GHÉP DỌC HẠNG B)
        const w = 248, h = 112
        ctx.fillStyle = '#1658b8'
        ctx.fillRect(cx - w / 2, cy - h / 2, w, h)
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 6
        ctx.strokeRect(cx - w / 2 + 8, cy - h / 2 + 8, w - 16, h - 16)
        ctx.fillStyle = '#ffffff'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        if (s.line2) {
          ctx.font = 'bold 34px Arial, sans-serif'
          ctx.fillText(s.line1, cx, cy - 18, w - 30)
          ctx.font = 'bold 32px Arial, sans-serif'
          ctx.fillText(s.line2, cx, cy + 24, w - 30)
        } else {
          ctx.font = 'bold 40px Arial, sans-serif'
          ctx.fillText(s.line1, cx, cy + 2, w - 30)
        }
      }
    })

    const tex = new CanvasTexture(c)
    tex.colorSpace = SRGBColorSpace
    this.ownedTextures.push(tex)
    const mat = new MeshBasicMaterial({ map: tex, transparent: true, side: 2 })
    this.ownedMaterials.push(mat)
    const worldW = 1.05
    const worldH = worldW * (canvasH / canvasW)
    const geo = new PlaneGeometry(worldW, worldH)
    this.ownedGeometries.push(geo)
    const mesh = new Mesh(geo, mat)
    // Mount plate cleanly 6cm in front of the striped steel pole along its facing normal (zero pole z-clipping!)
    mesh.position.set(x + Math.sin(yaw) * 0.06, y + 1.55 + worldH * 0.46, z + Math.cos(yaw) * 0.06)
    mesh.rotation.y = yaw
    this.root.add(mesh)
  }

  /** Overhead gantry spanning across a road so drivers see Bài 9 / Start / Finish commands directly ahead! */
  private addOverheadGantry(x: number, z: number, span: number, yaw: number, title: string, sub: string, bg: string, fg = '#ffffff') {
    const half = span / 2
    const cos = Math.cos(yaw), sin = Math.sin(yaw)
    const lx = x - half * cos, lz = z + half * sin
    const rx = x + half * cos, rz = z - half * sin
    this.addCyl([lx, 2.0, lz], 0.10, 4.0, this.materials.metal, true)
    this.addCyl([rx, 2.0, rz], 0.10, 4.0, this.materials.metal, true)
    this.addBox([x, 4.0, z], [span + 0.3, 0.16, 0.16], this.materials.metal, yaw, true)
    this.makeSignBoard(title, sub, bg, fg, Math.min(6.4, span - 1.2), 1.10, [x, 3.45, z], yaw)
  }

  private buildBaseAndIslands() {
    const lawnGeo = new PlaneGeometry(400, 340)
    lawnGeo.rotateX(-Math.PI / 2)
    this.ownedGeometries.push(lawnGeo)
    const lawn = new Mesh(lawnGeo, this.materials.grass)
    lawn.position.set(-8, -0.04, 0)
    lawn.receiveShadow = true
    this.root.add(lawn)

    // Generous asphalt exam pad (160m × 114m, x ∈ [-88, +72]) giving dedicated outer Bài 9 + inner Bài 7 exit wing!
    const padGeo = new PlaneGeometry(160, 114)
    padGeo.rotateX(-Math.PI / 2)
    this.ownedGeometries.push(padGeo)
    const pad = new Mesh(padGeo, this.materials.road)
    pad.position.set(-8, 0, 0)
    pad.receiveShadow = true
    pad.name = 'Exam compound asphalt'
    this.root.add(pad)

    const addBush = (x: number, z: number, r = 0.72, bright = false) => {
      this.pushInstance(
        this.foliageGeo,
        bright ? this.materials.shrubBright : this.materials.shrubDark,
        [x, r * 0.52 + 0.10, z],
        [r * 1.15, r * 0.72, r * 1.15],
        (x * 1.7 + z * 2.3) % 6.28,
        true,
        true,
      )
    }

    const addTree = (x: number, z: number, scale = 1.0) => {
      this.addCyl([x, 1.35 * scale, z], 0.14 * scale, 2.7 * scale, this.materials.trunk, true, true)
      this.pushInstance(this.foliageGeo, this.materials.shrubDark, [x, 3.1 * scale, z], [1.65 * scale, 1.35 * scale, 1.65 * scale], x, true, true)
      this.pushInstance(this.foliageGeo, this.materials.shrubBright, [x + 0.4 * scale, 3.7 * scale, z - 0.3 * scale], [1.15 * scale, 1.0 * scale, 1.15 * scale], z, true, true)
    }

    const addIsland = (cx: number, cz: number, w: number, d: number, decorate = true) => {
      this.addBox([cx, 0.06, cz], [w, 0.12, d], this.materials.grass)
      const hw = w / 2, hd = d / 2
      this.addRedWhiteCurb(cx - hw, cz - hd, cx + hw, cz - hd)
      this.addRedWhiteCurb(cx + hw, cz - hd, cx + hw, cz + hd)
      this.addRedWhiteCurb(cx + hw, cz + hd, cx - hw, cz + hd)
      this.addRedWhiteCurb(cx - hw, cz + hd, cx - hw, cz - hd)

      if (!decorate) return
      // Neat trimmed ornamental bushes along the interior of every grass island (zero draw-call overhead via instancing!)
      const insetX = Math.max(0.8, Math.min(2.0, hw - 0.8))
      const insetZ = Math.max(0.8, Math.min(2.0, hd - 0.8))
      if (w >= 4.2 && d >= 4.2) {
        const nx = Math.max(1, Math.min(4, Math.floor((w - 2.2) / 5.8)))
        const nz = Math.max(1, Math.min(4, Math.floor((d - 2.2) / 5.8)))
        for (let ix = 0; ix < nx; ix++) {
          for (let iz = 0; iz < nz; iz++) {
            const bx = nx === 1 ? cx : cx - (hw - insetX) + (ix / (nx - 1)) * (w - insetX * 2)
            const bz = nz === 1 ? cz : cz - (hd - insetZ) + (iz / (nz - 1)) * (d - insetZ * 2)
            addBush(bx, bz, 0.65 + ((ix + iz) % 3) * 0.14, (ix + iz) % 2 === 0)
          }
        }
      } else if (d >= 8 && w >= 2.0) {
        for (let bz = cz - hd + 2.2; bz <= cz + hd - 2.2; bz += 5.5) {
          addBush(cx, bz, 0.58, Math.round(bz) % 2 === 0)
        }
      } else if (w >= 8 && d >= 2.8) {
        for (let bx = cx - hw + 2.4; bx <= cx + hw - 2.4; bx += 5.8) {
          addBush(bx, cz, 0.62, Math.round(bx) % 2 === 0)
        }
      }
      // Compact shade trees in the center of spacious grass islands (clear of all road sightlines!)
      if (w >= 9.5 && d >= 9.5) {
        addTree(cx, cz, 1.05)
      } else if (w >= 18 && d >= 6.5) {
        addTree(cx - w * 0.28, cz, 0.92)
        addTree(cx + w * 0.28, cz, 0.95)
      }
    }

    // Build every curbed grass island from the single shared `examGrassIslands` source of truth!
    for (const isl of examGrassIslands) {
      addIsland(isl.cx, isl.cz, isl.w, isl.d, isl.decorate ?? true)
    }

    // 5. Perimeter shade trees outside the outer yellow-black fence for authentic Vietnamese exam-center atmosphere!
    for (const [tx, tz] of [
      [-77.0, -44], [-77.0, -18], [-77.0, 12], [-77.0, 38],
      [73, -42], [73, -10], [73, 22], [73, 44],
      [-68, -53], [-36, -53], [-4, -53], [28, -53], [54, -53],
      [-66, 57], [-34, 57], [56, 57],
    ] as const) {
      addTree(tx, tz, 1.25)
    }

    // 6. BÃI ĐỖ XE / KV CHỜ THI HÌNH (concrete waiting pad between Finish 11 & Start 1!)
    //    Open wide South-West entrance (z = 38.0 x ∈ [34.5, 43.5] & x = 34.5 z ∈ [32.0, 38.0]) facing Nhà Điều Hành so cars drive straight in!
    this.addConcretePad(42.5, 26.0, 16.0, 24.0, 0.01)
    this.addRedWhiteCurb(34.5, 14.0, 50.5, 14.0)
    this.addRedWhiteCurb(50.5, 14.0, 50.5, 38.0)
    this.addRedWhiteCurb(50.5, 38.0, 43.5, 38.0)
    this.addRedWhiteCurb(34.5, 32.0, 34.5, 14.0)
    for (let z = 18; z <= 34; z += 4) {
      this.addLine(43.5, z, 49.5, z, 0.12, this.materials.white, 0.018)
    }
    this.addRoadStencil('BÃI ĐỖ XE', 38.8, 26.0, 6.2, 2.0, Math.PI / 2)
  }

  private buildTwoLaneMarkings() {
    // Outer solid yellow boundary around the perimeter ring (North -44.6 & West -68.8 crisp 4.5m single lanes, South +49.0!)
    this.addLine(-68.8, -44.6, 62.5, -44.6, 0.16, this.materials.yellow)
    this.addLine(62.5, -44.6, 62.5, 49.0, 0.16, this.materials.yellow)
    this.addLine(62.5, 49.0, -68.8, 49.0, 0.16, this.materials.yellow)
    this.addLine(-68.8, 49.0, -68.8, -44.6, 0.16, this.materials.yellow)

    // East 2-lane straight (x = +58: Bài 1 -> Bài 2 -> Bài 3 Taller 2.15m Hill -> Corner)
    this.addDashedLaneDivider(58, 42, 58, 10)
    this.addDashedLaneDivider(58, -30, 58, -42)
    this.addLine(54.1, 42, 54.1, 10, 0.12, this.materials.yellow)
    this.addLine(54.1, -30, 54.1, -40.1, 0.12, this.materials.yellow)

    // North crisp 6.1m single-lane straight (z ∈ [-46.2, -40.1], center -43.2, NO white dashed centerline — solid yellow borders only!)
    // Break solid yellow edge cleanly at Bài 4B entry (x ∈ [22.4, 28.6]) AND Crossroads 5 North junction (x ∈ [-5.2, +5.2])
    // using legal white dashed crossing lines so cars NEVER cross a solid yellow line when turning toward Bài 8 Railway!
    this.addLine(54.0, -40.1, 28.6, -40.1, 0.12, this.materials.yellow)
    this.addDashedLaneDivider(28.4, -40.1, 22.6, -40.1, 0.015)
    this.addLine(22.4, -40.1, 5.2, -40.1, 0.12, this.materials.yellow)
    this.addDashedLaneDivider(5.0, -40.1, -5.0, -40.1, 0.015)
    this.addLine(-5.2, -40.1, -58.3, -40.1, 0.14, this.materials.yellow)

    // West & South 2-way divider: clean SINGLE SOLID YELLOW LINE with smooth R=6.0m curved corner arcs at NW & SW corners!
    this.addLine(-64.3, -34.1, -64.3, 37.8, 0.18, this.materials.yellow, 0.017)
    for (const [x1, z1, x2, z2] of westCornerYellowArcs2D) {
      this.addLine(x1, z1, x2, z2, 0.18, this.materials.yellow, 0.017)
    }
    this.addGroundLetter('↱', -61.2, 40.8, 2.6, Math.PI / 2)
    this.addGroundLetter('↱', -61.2, 4.2, 2.6, Math.PI)
    this.addRoadStencil('RA NGÃ TƯ', -61.2, 22.0, 4.4, 1.4, Math.PI / 2)

    // South 2-way road (z ∈ [38.6, 49.0]):
    // Continuous SINGLE SOLID YELLOW LINE (z = 43.8, meeting SW curve cleanly at x = -58.3!)
    // Separates 5.2m North lane (z=41.2 Westbound Bài 7) & 5.2m South lane (z=46.4 Eastbound Bài 9->10B)!
    // Leave Bài 10B mouth, Bài 11 Finish exit & BÃI ĐỖ XE SW entrance cleanly dashed!
    this.addLine(-58.3, 43.8, 4.2, 43.8, 0.18, this.materials.yellow, 0.017)
    this.addDashedLaneDivider(6.0, 45.2, 17.4, 45.2)
    this.addDashedLaneDivider(24.0, 45.2, 56, 45.2)
    this.addDashedLaneDivider(6.5, 40.1, 17.8, 40.1, 0.015)
    this.addDashedLaneDivider(23.6, 40.1, 43.5, 40.1, 0.015)
    this.addLine(43.5, 40.1, 50.5, 40.1, 0.12, this.materials.yellow)
    // QCVN 4.2 Diagonal Hatched No-Entry Island ("Vạch chéo kênh hóa") separating Bài 10B Ghép ngang from Bài 11 Kết thúc!
    {
      const hx0 = 18.0, hx1 = 23.4, hz0 = 39.2, hz1 = 48.8
      this.addLine(hx0, hz0, hx1, hz0, 0.16, this.materials.white, 0.017)
      this.addLine(hx0, hz1, hx1, hz1, 0.16, this.materials.white, 0.017)
      this.addLine(hx0, hz0, hx0, hz1, 0.16, this.materials.white, 0.017)
      this.addLine(hx1, hz0, hx1, hz1, 0.16, this.materials.white, 0.017)
      // 45° diagonal white hatch bars clipped cleanly inside [hx0, hx1] x [hz0, hz1]
      for (let d = 0.8; d < (hx1 - hx0) + (hz1 - hz0) - 0.6; d += 1.05) {
        const xStart = Math.max(hx0 + 0.12, hx0 + d - (hz1 - hz0) + 0.12)
        const zStart = hz0 + d - (xStart - hx0)
        const xEnd = Math.min(hx1 - 0.12, hx0 + d - 0.12)
        const zEnd = hz0 + d - (xEnd - hx0)
        if (xEnd > xStart + 0.25 && zStart >= hz0 + 0.08 && zEnd <= hz1 - 0.08) {
          this.addLine(xStart, zStart, xEnd, zEnd, 0.22, this.materials.white, 0.017)
        }
      }
    }
    this.addGroundLetter('↰', 10.5, 46.4, 2.6, Math.PI / 2)
    this.addGroundLetter('↰', -34.6, 41.2, 2.6, Math.PI / 2)
    this.addGroundLetter('↰', -15.1, 41.2, 2.6, Math.PI / 2)

    // Central North-South 2-lane axis through Crossroads 5 (x = 0): SOLID YELLOW centerline (-5 pts on touch!)
    this.addLine(0.0, 7.8, 0.0, 38.6, 0.18, this.materials.yellow, 0.017)
    this.addLine(0.0, -3.8, 0.0, -39.5, 0.18, this.materials.yellow, 0.017)

    // Central East-West axis through Crossroads 5 (z = +2): BOTH West arm (-58.5..-5.8) & East arm (5.8..22.0) use continuous SOLID YELLOW divider!
    this.addLine(5.8, 2.0, 22.0, 2.0, 0.18, this.materials.yellow, 0.017)

    // Bài 10B Northbound lane (shifted rightward to x = +12.2!) & Bài 11 Finish straight (shifted rightward to x = +28.5!)
    this.addDashedLaneDivider(12.2, 40, 12.2, 10.0)
    this.addDashedLaneDivider(28.5, 10, 28.5, 40)

    // Bài 2: Zebra pedestrian crossing on East straight (z = +17.2, heading -Z)
    for (let i = -2; i <= 2; i++) {
      this.addBox([58 + i * 1.25, 0.013, 17.2], [0.56, 0.012, 3.0], this.materials.white)
    }
    // Dual QCVN sightlines (heading -Z):
    // - YELLOW B-pillar line at z = +22.0 with LEFT-SIDE red-white-black B-pillar sightline pole + curb mark (x = 53.9!) for exact 90° Z-glance!
    // - WHITE front-bumper line 2.45m ahead at z = +19.55 extended across left yellow border (54.1) to left curb!
    this.addBox([57.7, 0.015, 22.0 - B_PILLAR_STOP_LEAD], [8.6, 0.014, 0.28], this.materials.white, Math.PI)
    this.addPole(53.85, 0, 22.0, 1.45, true)
    this.addBox([54.05, 0.09, 22.0], [0.35, 0.18, 0.42], this.materials.curbBlack)
    this.addBox([54.05, 0.09, 22.42], [0.35, 0.18, 0.36], this.materials.white)
    this.addPole(62.8, 0, 22.0, 1.45, true)
    // Authentic QCVN Bài 2 stacked post: W.224 Pedestrian Crossing + R.122 Red Octagon STOP!
    this.addQcvnSignPost(63.4, 0, 22.0, 0, [{ kind: 'pedestrian' }, { kind: 'stop' }])

    // All official FULL-WIDTH (7.4m) yellow stop lines (Crossroads 5 & Bài 10B final intersection get white stop bars; Bài 11 Finish gets a crisp white threshold line!)
    for (const sl of examStopLines) {
      if (sl.station === 'hill-start' || sl.station === 'intersection' || sl.station === 'finish' || sl.id === 'stop-parallel-exit') continue
      this.addBox([sl.x, sl.y + 0.014, sl.z], [sl.width, 0.014, 0.30], this.materials.yellow, sl.yaw)
    }
    // Bài 11 Finish threshold: crisp white line (no solid yellow stop bar!) matching real Vietnamese exam centers
    this.addBox([28.5, 0.015, 35.0], [7.4, 0.014, 0.22], this.materials.white, 0)
  }

  /** Bài 3: Official QCVN 10% (~5.7°) Đề-pa ramp — 15m climb -> 1.50m crest, 7.0m road width (x = +58, z ∈ [+10, -29]). */
  private buildHillRamp() {
    const steps = 48
    const halfW = 3.5 // Exact 7.0m ramp surface width
    const xCenter = 58
    const positions: number[] = []
    const uvs: number[] = []
    const indices: number[] = []

    for (let i = 0; i <= steps; i++) {
      const z = 10 - (40 * i) / steps // +10 -> -30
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
    mesh.name = 'De-pa Hill Ramp'
    mesh.receiveShadow = true
    mesh.castShadow = true
    this.root.add(mesh)

    for (let i = 0; i < steps; i++) {
      const z0 = 10 - (40 * i) / steps
      const z1 = 10 - (40 * (i + 1)) / steps
      const zm = (z0 + z1) / 2
      const ym = smoothHillY(zm)
      const slope = Math.atan2(smoothHillY(z1) - smoothHillY(z0), z0 - z1)
      if (i % 4 < 2) {
        this.dummy.position.set(xCenter, ym + 0.025, zm)
        this.dummy.scale.set(0.13, 0.015, 0.85)
        this.dummy.rotation.set(slope, 0, 0)
        this.dummy.updateMatrix()
        const key = `${this.boxGeo.uuid}:${this.materials.white.uuid}:0:0`
        let b = this.batches.get(key)
        if (!b) { b = { geometry: this.boxGeo, material: this.materials.white, matrices: [], shadow: false, decorative: false }; this.batches.set(key, b) }
        b.matrices.push(this.dummy.matrix.clone())
      }
      for (const side of [-1, 1]) {
        const xWall = xCenter + side * (halfW + 0.14)
        if (ym > 0.04) this.addBox([xWall, ym / 2, zm], [0.28, ym + 0.14, 0.88], this.materials.concreteWall, 0, true)
        const curbMat = i % 2 === 0 ? this.materials.curbRed : this.materials.white
        this.addBox([xWall, ym + 0.14, zm], [0.24, 0.16, 0.86], curbMat, 0, true)
      }
    }

    // Dual hill stop lines on the 10% ramp (heading -Z):
    // YELLOW B-pillar line at z = +1.5 (8.5m up from foot z = +10 -> entire car body sits > 6.3m up on the 10% incline!), WHITE bumper line at -0.95!
    const yellowZ = 1.5
    const yellowY = smoothHillY(yellowZ)
    const whiteZ = yellowZ - B_PILLAR_STOP_LEAD
    const whiteY = smoothHillY(whiteZ)
    this.addBox([xCenter, yellowY + 0.04, yellowZ], [6.8, 0.03, 0.34], this.materials.yellow)
    this.addBox([xCenter, whiteY + 0.04, whiteZ], [6.8, 0.03, 0.30], this.materials.white)
    // Left-side B-pillar sightline pole + black-white curb target (directly visible when holding Z at 90° left!)
    this.addPole(xCenter - (halfW + 0.35), yellowY, yellowZ, 1.5, true)
    this.addBox([xCenter - (halfW + 0.15), yellowY + 0.22, yellowZ], [0.28, 0.22, 0.42], this.materials.curbBlack)
    this.addPole(xCenter + (halfW + 0.35), yellowY, yellowZ, 1.5, true)
    // Authentic QCVN Bài 3 Hill signs: W.220 Uphill 10% + R.122 Red Octagon STOP at climb, plus W.219 Downhill 10% at crest!
    this.addQcvnSignPost(xCenter + halfW + 0.95, yellowY, yellowZ, 0, [{ kind: 'hill-up-10' }, { kind: 'stop' }])
    this.addQcvnSignPost(xCenter + halfW + 0.85, smoothHillY(-13.8), -13.8, 0, [{ kind: 'hill-down-10' }])
  }

  /**
   * Bài 4B (Top-Right — Authentic QCVN "Vệt bánh xe & Đường hẹp vuông góc" Chữ Z matching the exam video):
   * - Enters Southbound (+Z) along x ∈ [23.4, 27.4] with concrete right-side Đôi đũa strip (rails x = 23.82 & 24.28, z ∈ [-32.0, -24.5]).
   * - Yellow dashed threshold at z = -22.2 -> Crisp 4.2m narrow 90° LEFT turn (z ∈ [-20.9, -16.7], x = 23.4..38.2)
   *   -> Crisp 4.2m narrow 90° RIGHT turn (x ∈ [34.0, 38.2], z = -20.9..-5.5) -> Yellow dashed exit at z = -6.0!
   * - Smooth exit corner with white diagonal safety hatching & arrow turning RIGHT onto z = +0.2 straight into Crossroads 5!
   */
  private buildWheelTrackAndZ() {
    // Concrete wheel-track strip on right half of Đôi đũa (just like real exam video!) + asphalt Z-corridor
    this.addConcretePad(24.25, -28.6, 1.7, 17.5) // Right-wheel concrete strip: x ∈ [23.4, 25.1], z ∈ [-37.35, -19.85]

    // Continuous red-white curbs framing widened 4.6m Đôi đũa mouth & 4.6m Chữ Z (90° Left -> short leg -> 90° Right!)
    this.addRedWhiteCurb(22.55, -39.5, 23.2, -37.8)
    this.addRedWhiteCurb(28.45, -39.5, 27.8, -37.8)
    this.addRedWhiteCurb(23.2, -37.8, 23.2, -16.5)
    this.addRedWhiteCurb(27.8, -37.8, 27.8, -21.1)
    this.addRedWhiteCurb(27.8, -21.1, 38.4, -21.1)
    this.addRedWhiteCurb(23.2, -16.5, 33.8, -16.5)
    this.addRedWhiteCurb(38.4, -21.1, 38.4, 2.8)
    this.addRedWhiteCurb(33.8, -16.5, 33.8, -2.4)
    this.addRedWhiteCurb(33.8, -2.4, 14.0, -2.4)
    this.addRedWhiteCurb(38.4, 2.8, 22.0, 2.8)

    // Exact Rapier-calibrated 1-shot WHITE shoulder turn-in line at x = 28.25 + crisp red-white reference pole (B-pillar / shoulder dead-on -> full left straight into Đôi đũa!):
    this.addLine(28.25, -44.4, 28.25, -40.1, 0.24, this.materials.white, 0.020)
    this.addPole(28.25, 0, -39.7, 1.45, true)
    this.addBox([28.25, 0.09, -39.9], [0.36, 0.18, 0.36], this.materials.curbBlack)

    // Crisp yellow entry threshold line right before the 3.8m Đôi đũa rails (9.0m straight approach BEFORE for easy alignment + 3.9m run-out AFTER before Chữ Z!)
    this.addBox([25.5, 0.019, -29.0], [4.4, 0.014, 0.22], this.materials.yellow)
    // Compact 0.62m × 3.8m "Đôi đũa" channel (center x = 24.05, rails x = 23.74 & 24.36, z ∈ [-28.8, -25.0])!
    this.addBox([23.74, 0.024, -26.9], [0.09, 0.036, 3.8], this.materials.sensorBlack)
    this.addBox([24.36, 0.024, -26.9], [0.09, 0.036, 3.8], this.materials.sensorBlack)
    this.addLine(23.74, -28.8, 23.74, -25.0, 0.07, this.materials.yellow, 0.024)
    this.addLine(24.36, -28.8, 24.36, -25.0, 0.07, this.materials.yellow, 0.024)

    // Yellow dashed entry & exit threshold lines framing Đường hẹp vuông góc (Chữ Z)
    for (let x = 23.6; x <= 27.4; x += 0.85) {
      this.addLine(x, -22.2, Math.min(27.6, x + 0.48), -22.2, 0.16, this.materials.yellow, 0.022)
    }
    for (let x = 34.2; x <= 38.0; x += 0.85) {
      this.addLine(x, -6.0, Math.min(38.2, x + 0.48), -6.0, 0.16, this.materials.yellow, 0.022)
    }

    // Crisp bright yellow inner edge lines + black rubber pneumatic sensor pipes ("ống su đen") hugging ALL walls of widened Bài 4B Chữ Z!
    const zPipes: readonly [number, number, number, number][] = [
      [27.62, -39.5, 27.62, -20.92],
      [27.62, -20.92, 38.22, -20.92],
      [38.22, -20.92, 38.22, -6.0],
      [23.38, -22.2, 23.38, -16.68],
      [23.38, -16.68, 33.98, -16.68],
      [33.98, -16.68, 33.98, -6.0],
    ]
    for (const [x1, z1, x2, z2] of zPipes) {
      this.addLine(x1, z1, x2, z2, 0.12, this.materials.yellow, 0.020)
      this.addLine(x1, z1, x2, z2, 0.065, this.materials.sensorBlack, 0.026)
    }

    // Exit corner white directional arrows & diagonal corner safety hatching leading smoothly onto z = +0.2 -> Crossroads 5!
    this.addGroundLetter('↱', 36.1, -3.5, 2.6, Math.PI / 2)
    for (let i = 0; i < 4; i++) {
      this.addLine(36.2 + i * 0.55, 2.55, 37.9, 0.9 + i * 0.45, 0.16, this.materials.white, 0.018)
    }

    // Exact Corolla driver-eye sightline when heading South (+Z, yaw = 0):
    // Right wheel at x = 24.05 -> car center x = 24.79 -> driver eye (+0.345 local X) at x = 25.135 on opposite curb z = -16.5!
    const eyeTargetX = 25.135
    this.addBox([eyeTargetX, 0.24, -16.62], [0.16, 0.42, 0.16], this.materials.white)
    this.addPole(eyeTargetX, 0, -16.42, 1.35, true)
    this.addBox([eyeTargetX, 0.022, -34.0], [0.12, 0.014, 0.42], this.materials.white)

    this.addPole(27.8, 0, -21.1, 1.15, true)
    this.addPole(33.8, 0, -16.5, 1.15, true)
    // Authentic QCVN Bài 4B stacked post: W.202a Z-Turn Warning + Blue "HẠNG B" plate!
    this.addQcvnSignPost(22.2, 0, -35.5, Math.PI, [{ kind: 'z-turn' }, { kind: 'blue-rect', line1: 'HẠNG B' }])
  }

  /**
   * Bài 6B (Top-Left — Authentic QCVN True Capital Letter "S" matching the exam video):
   * - Seamless full green grass block (`S_CURVE_BLOCK`: x ∈ [-43.0, -8.5], z ∈ [-38.5, -7.5]) formed by 2 exact
   *   ExtrudeGeometry grass polygons hugging both sides of the true double-semicircle S-curve (zero grey gaps!).
   * - Crisp 4.10m dark-asphalt S-curve road, red-white curbs, bright yellow inner boundary lines + black rubber
   *   sensor pipes ("ống su đen"), yellow dashed entry/exit threshold lines, and giant white "B" marker!
   */
  private buildSCurve() {
    const { left: left2D, right: right2D } = buildSCurveEdges(S_CURVE_HALF_WIDTH)
    const { left: innerLeft2D, right: innerRight2D } = buildSCurveEdges(2.08)
    const count = sCurveControlPoints.length
    const steps = count - 1

    // 1. Crisp 4.10m dark-asphalt S-curve ribbon
    const pos: number[] = []
    const uvs: number[] = []
    const indices: number[] = []
    for (let i = 0; i < count; i++) {
      const l = left2D[i]!, r = right2D[i]!
      pos.push(l[0], 0.012, l[1], r[0], 0.012, r[1])
      uvs.push(0, i / 3, 1, i / 3)
      if (i < steps) {
        const k = i * 2
        indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
      }
    }
    const sGeo = new BufferGeometry()
    sGeo.setAttribute('position', new Float32BufferAttribute(pos, 3))
    sGeo.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    sGeo.setIndex(indices)
    sGeo.computeVertexNormals()
    this.ownedGeometries.push(sGeo)
    const sMesh = new Mesh(sGeo, this.materials.road)
    sMesh.name = 'S-Curve 6B Asphalt Surface (True S)'
    sMesh.receiveShadow = true
    this.root.add(sMesh)

    // 2. Two seamless extruded green grass polygons filling S_CURVE_BLOCK on BOTH sides of the true S-curve!
    //    Note: Shape (u, v) rotated by -PI/2 around X maps (u, v, z_extrude) -> world (x = u, y = z_extrude, z = -v)!
    const { minX, maxX, minZ, maxZ } = S_CURVE_BLOCK
    const addGrassPolygon = (ptsXZ: [number, number][], name: string) => {
      const shape = new Shape()
      shape.moveTo(ptsXZ[0]![0], -ptsXZ[0]![1])
      for (let i = 1; i < ptsXZ.length; i++) {
        shape.lineTo(ptsXZ[i]![0], -ptsXZ[i]![1])
      }
      shape.closePath()
      const geo = new ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false })
      geo.rotateX(-Math.PI / 2)
      this.ownedGeometries.push(geo)
      const mesh = new Mesh(geo, this.materials.grass)
      mesh.name = name
      mesh.receiveShadow = true
      this.root.add(mesh)
    }

    // North-West grass polygon (follows left/North edge of S from West mouth to East mouth, then wraps North-West outer edge)
    addGrassPolygon([...left2D, [maxX, minZ], [minX, minZ]], 'S-Curve Grass NW')
    // South-East grass polygon (follows right/South edge of S from West mouth to East mouth, then wraps South-East outer edge)
    addGrassPolygon([...right2D, [maxX, maxZ], [minX, maxZ]], 'S-Curve Grass SE')

    // Outer red-white perimeter curbs around S_CURVE_BLOCK (leaving West entry & East exit mouths cleanly open!)
    const entryLeftZ = left2D[0]![1], entryRightZ = right2D[0]![1]
    const exitLeftZ = left2D[steps]![1], exitRightZ = right2D[steps]![1]
    this.addRedWhiteCurb(minX, minZ, maxX, minZ, 0.14, 0.24, true)
    this.addRedWhiteCurb(minX, maxZ, maxX, maxZ, 0.14, 0.24, true)
    this.addRedWhiteCurb(minX, minZ, minX, entryLeftZ, 0.14, 0.24, true)
    this.addRedWhiteCurb(minX, entryRightZ, minX, maxZ, 0.14, 0.24, true)
    this.addRedWhiteCurb(maxX, minZ, maxX, exitLeftZ, 0.14, 0.24, true)
    this.addRedWhiteCurb(maxX, exitRightZ, maxX, maxZ, 0.14, 0.24, true)

    // Continuous red-white curbs + bright yellow edge lines + black rubber sensor pipes ("ống su đen") along both bends of the S!
    for (let i = 0; i < steps; i++) {
      const l0 = left2D[i]!, l1 = left2D[i + 1]!
      const r0 = right2D[i]!, r1 = right2D[i + 1]!
      const il0 = innerLeft2D[i]!, il1 = innerLeft2D[i + 1]!
      const ir0 = innerRight2D[i]!, ir1 = innerRight2D[i + 1]!
      this.addRedWhiteCurb(l0[0], l0[1], l1[0], l1[1], 0.14, 0.22, true)
      this.addRedWhiteCurb(r0[0], r0[1], r1[0], r1[1], 0.14, 0.22, true)
      this.addLine(il0[0], il0[1], il1[0], il1[1], 0.11, this.materials.yellow, 0.020)
      this.addLine(ir0[0], ir0[1], ir1[0], ir1[1], 0.11, this.materials.yellow, 0.020)
      this.addLine(il0[0], il0[1], il1[0], il1[1], 0.06, this.materials.sensorBlack, 0.026)
      this.addLine(ir0[0], ir0[1], ir1[0], ir1[1], 0.06, this.materials.sensorBlack, 0.026)
    }

    // Yellow dashed entry & exit threshold lines across both open mouths of 6B (matching video!)
    for (let z = entryLeftZ + 0.25; z <= entryRightZ - 0.35; z += 0.85) {
      this.addLine(minX + 0.25, z, minX + 0.25, Math.min(entryRightZ - 0.15, z + 0.48), 0.18, this.materials.yellow, 0.022)
    }
    for (let z = exitLeftZ + 0.25; z <= exitRightZ - 0.35; z += 0.85) {
      this.addLine(maxX - 0.25, z, maxX - 0.25, Math.min(exitRightZ - 0.15, z + 0.48), 0.18, this.materials.yellow, 0.022)
    }

    // Low ornamental bushes tucked well inside the circular grass peninsulas (never blocking cockpit sightlines!)
    for (const [bx, bz, r] of [
      [-24.5, -17.2, 0.85],
      [-27.5, -28.8, 0.85],
      [-13.5, -18.0, 0.90],
      [-38.5, -28.0, 0.90],
    ] as const) {
      this.pushInstance(this.foliageGeo, this.materials.shrubBright, [bx, r * 0.52 + 0.12, bz], [r * 1.15, r * 0.68, r * 1.15], bx, true, true)
    }

    // GIANT painted white "B" & directional arrows matching the exam video!
    this.addGroundLetter('B', -46.8, -11.4, 4.0, Math.PI / 2)
    this.addGroundLetter('↱', -45.2, -11.4, 2.8, Math.PI)
    this.addGroundLetter('↱', -5.4, -34.6, 2.8, -Math.PI / 2)
    this.addGroundLetter('B1', -34.0, -2.5, 3.2, -Math.PI / 2)
    this.addRoadStencil('ĐI THẲNG', -2.2, -9.2, 4.6, 1.6, Math.PI)
    this.addGroundLetter('B', 26.0, -41.5, 3.8, 0)
    this.addGroundLetter('B', -34.6, 36.2, 3.2, Math.PI)
    this.addGroundLetter('B', -15.1, 36.2, 3.2, Math.PI)
    this.addGroundLetter('B', 12.4, 37.8, 3.6, Math.PI)

    // Authentic QCVN Bài 6B stacked post: W.202b S-Curve Warning + Blue "HẠNG B" plate!
    this.addQcvnSignPost(-40.5, 0, -7.8, -Math.PI / 2, [{ kind: 's-curve' }, { kind: 'blue-rect', line1: 'HẠNG B' }])
  }

  /**
   * Bài 7B — Two flipped staggered dead-end vertical parking courts opening SOUTH (z = 38.6) toward the wide South road:
   * - Entering Northbound (yaw = PI), both recessed bays sit on the WEST (-X, driver's left!) opening EAST (+X, yaw = +PI/2)
   *   so exiting ALWAYS turns RIGHT (South out court -> RIGHT West along South road above double yellow line -> RIGHT North up inner West lane -> Crossroads 5 West arm)!
   */
  private buildParkingBays() {
    const buildVerticalCourt = (
      xWest: number,
      xEast: number,
      zMouth: number,
      zDeadEnd: number,
      zThroatLine: number,
      bayCenterZ: number,
      bayHalfW: number,
      sightlineZ: number,
    ) => {
      const w = xEast - xWest
      const len = zMouth - zDeadEnd
      const cx = (xWest + xEast) / 2
      const cz = (zDeadEnd + zMouth) / 2
      // Concrete court slab + realistic slab joints
      this.addConcretePad(cx, cz, w, len)
      this.addLine(cx, zDeadEnd + 0.2, cx, zMouth - 0.2, 0.04, this.materials.curbBlack, 0.017)
      this.addLine(xWest + 0.2, zThroatLine, xEast - 0.2, zThroatLine, 0.16, this.materials.white, 0.020)
      // White inner border lines along North dead-end maneuvering box
      this.addLine(xEast - 0.32, zDeadEnd + 0.32, xEast - 0.32, zThroatLine, 0.10, this.materials.white, 0.019)
      this.addLine(xWest + 0.32, zDeadEnd + 0.32, xEast - 0.32, zDeadEnd + 0.32, 0.10, this.materials.white, 0.019)
      this.addLine(xWest + 0.32, zDeadEnd + 0.32, xWest + 0.32, bayCenterZ - bayHalfW, 0.10, this.materials.white, 0.019)
      this.addLine(xWest + 0.32, bayCenterZ + bayHalfW, xWest + 0.32, zThroatLine, 0.10, this.materials.white, 0.019)
      // White threshold line across the bay mouth on the West wall
      this.addLine(xWest, bayCenterZ - bayHalfW, xWest, bayCenterZ + bayHalfW, 0.14, this.materials.white, 0.020)

      // Continuous red-white curbs framing East wall, North dead-end wall, and West wall (split cleanly at bay mouth!)
      this.addRedWhiteCurb(xEast, zDeadEnd, xEast, zMouth, 0.15, 0.24, true)
      this.addRedWhiteCurb(xWest, zDeadEnd, xEast, zDeadEnd, 0.15, 0.24, true)
      this.addRedWhiteCurb(xWest, zDeadEnd, xWest, bayCenterZ - bayHalfW - 0.30, 0.15, 0.24, true)
      this.addRedWhiteCurb(xWest, bayCenterZ + bayHalfW + 0.30, xWest, zMouth, 0.15, 0.24, true)

      // South entrance posts & sightline markers (white bay-center strip on LEFT/West curb + opposite 45° NE corner post on East wall)
      this.addPole(xWest, 0, zMouth, 1.35, true)
      this.addPole(xEast, 0, zMouth, 1.35, true)
      this.addLine(xWest + 0.25, sightlineZ, xWest + 1.75, sightlineZ, 0.16, this.materials.white, 0.021)
      this.addPole(xEast + 0.18, 0, bayCenterZ - 3.4, 1.35, true)
      this.addBox([xEast - 0.02, 0.28, bayCenterZ - 3.4], [0.16, 0.45, 0.22], this.materials.white)
    }

    // Court 1 (West — widened 2.65m bay mouth so learners & Auto-Demo never graze bay rails!)
    buildVerticalCourt(-38.0, -31.2, 38.6, 19.8, 31.6, 26.0, 1.325, 26.15)
    // Court 2 (East — widened 2.65m bay mouth)
    buildVerticalCourt(-18.5, -11.7, 38.6, 23.4, 35.2, 29.6, 1.325, 29.75)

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
        // White side/rear guide border + black rubber sensor pipes ("ống su đen")
        this.addLine(bl[0], bl[1], fl[0], fl[1], 0.12, this.materials.white, 0.019)
        this.addLine(br[0], br[1], fr[0], fr[1], 0.12, this.materials.white, 0.019)
        this.addLine(bl[0], bl[1], br[0], br[1], 0.14, this.materials.white, 0.019)
        this.addLine(bl[0], bl[1], fl[0], fl[1], 0.07, this.materials.sensorBlack, 0.026)
        this.addLine(br[0], br[1], fr[0], fr[1], 0.07, this.materials.sensorBlack, 0.026)
        this.addLine(bl[0], bl[1], br[0], br[1], 0.07, this.materials.sensorBlack, 0.026)

        // Authentic TWO PARALLEL YELLOW REAR SENSOR LINES pushed deeper toward the rear curb of each vertical bay!
        for (const sensorZ of [-1.70, -2.15]) {
          const sl = toWorld(hw - 0.08, sensorZ)
          const sr = toWorld(-hw + 0.08, sensorZ)
          this.addLine(sl[0], sl[1], sr[0], sr[1], 0.16, this.materials.yellow, 0.022)
        }

        const cfl = toWorld(hw + 0.30, hd)
        const cbl = toWorld(hw + 0.30, -hd - 0.30)
        const cbr = toWorld(-hw - 0.30, -hd - 0.30)
        const cfr = toWorld(-hw - 0.30, hd)
        this.addRedWhiteCurb(cfl[0], cfl[1], cbl[0], cbl[1], 0.15, 0.24, true)
        this.addRedWhiteCurb(cbl[0], cbl[1], cbr[0], cbr[1], 0.15, 0.24, true)
        this.addRedWhiteCurb(cbr[0], cbr[1], cfr[0], cfr[1], 0.15, 0.24, true)

        // High-visibility vivid red sightline poles on bay corners (unmistakable in normal & dipped mirrors!)
        this.addVividRedPole(cfl[0], 0, cfl[1], 1.40)
        this.addVividRedPole(cfr[0], 0, cfr[1], 1.40)
        const midBack = toWorld(0, -hd - 0.30)
        this.addVividRedPole(midBack[0], 0, midBack[1], 1.45)
        const signPt = toWorld(0, -hd - 0.9)
        this.addBluePSign(signPt[0], signPt[1], bay.yaw)
      } else {
        const isLeft = bay.side === 'left'
        // Back wall sits on local -hw for right-side bays, or local +hw for left-side bays!
        const backX = isLeft ? hw : -hw
        const mouthX = isLeft ? -hw : hw
        const backDir = isLeft ? 1 : -1

        this.addLine(fl[0], fl[1], fr[0], fr[1], 0.14, this.materials.yellow, 0.019)
        this.addLine(bl[0], bl[1], br[0], br[1], 0.14, this.materials.yellow, 0.019)
        const bFront = toWorld(backX, hd), bRear = toWorld(backX, -hd)
        const mFront = toWorld(mouthX, hd), mRear = toWorld(mouthX, -hd)
        this.addLine(bRear[0], bRear[1], bFront[0], bFront[1], 0.16, this.materials.yellow, 0.019)
        this.addLine(mRear[0], mRear[1], mFront[0], mFront[1], 0.13, this.materials.yellow, 0.019)
        // Authentic QCVN yellow REAR WHEEL ACCEPTANCE SENSOR LINES pushed deep near the rear curb of the 8.40m parallel bay
        // so learners MUST straighten the wheel and back straight ~1.2m across them to trigger "Bính boong!"
        for (const sensorZ of [-3.45, -3.80]) {
          const sl = toWorld(hw - 0.08, sensorZ)
          const sr = toWorld(-hw + 0.08, sensorZ)
          this.addLine(sl[0], sl[1], sr[0], sr[1], 0.16, this.materials.yellow, 0.022)
        }
        // Sensor hoses on front, rear & closed back wall (plus red-white curb flush with median!)
        this.addLine(fl[0], fl[1], fr[0], fr[1], 0.08, this.materials.sensorBlack, 0.026)
        this.addLine(bl[0], bl[1], br[0], br[1], 0.08, this.materials.sensorBlack, 0.026)
        this.addLine(bRear[0], bRear[1], bFront[0], bFront[1], 0.08, this.materials.sensorBlack, 0.026)

        const cBackFront = toWorld(backX + backDir * 0.28, hd + 0.26)
        const cBackRear = toWorld(backX + backDir * 0.28, -hd - 0.26)
        const cMouthFront = toWorld(mouthX + backDir * 0.04, hd + 0.26)
        const cMouthRear = toWorld(mouthX + backDir * 0.04, -hd - 0.26)
        this.addRedWhiteCurb(cBackFront[0], cBackFront[1], cBackRear[0], cBackRear[1], 0.15, 0.24, true)
        this.addRedWhiteCurb(cMouthFront[0], cMouthFront[1], cBackFront[0], cBackFront[1], 0.15, 0.24, true)
        this.addRedWhiteCurb(cMouthRear[0], cMouthRear[1], cBackRear[0], cBackRear[1], 0.15, 0.24, true)

        // Vivid bright YELLOW sightline poles at parallel bay corners & inner-rear corner target (pops cleanly in dipped wing mirrors!)
        this.addVividYellowPole(cMouthFront[0], 0, cMouthFront[1], 1.45)
        this.addVividYellowPole(cMouthRear[0], 0, cMouthRear[1], 1.45)
        this.addVividYellowPole(cBackRear[0], 0, cBackRear[1], 1.65)
        this.addBox([cBackRear[0], 0.36, cBackRear[1]], [0.26, 0.58, 0.26], this.materials.vividYellow)
        this.addBox([cBackRear[0], 0.68, cBackRear[1]], [0.34, 0.14, 0.28], this.materials.curbBlack)
        const signPt = toWorld(backX + backDir * 0.85, 0)
        if (bay.practiceOnly) {
          this.addCyl([signPt[0], 1.0, signPt[1]], 0.04, 2.0, this.materials.metal, true)
          this.makeSignBoard('TẬP GHÉP NGANG', 'TỰ DO · NGOÀI BÀI THI', '#177a52', '#ffffff', 1.65, 0.92, [signPt[0], 2.15, signPt[1]], bay.yaw - Math.PI / 2)
        } else {
          this.addBluePSign(signPt[0], signPt[1], isLeft ? bay.yaw + Math.PI / 2 : bay.yaw - Math.PI / 2, 'GHÉP NGANG', 'HẠNG B')
        }
      }
    }
  }

  /**
   * Bài 8 (North straight, heading -X): Authentic Vietnamese Railway Crossing ("Đường ngang giao cắt đường sắt")!
   * Gravel ballast bed extending into the grass on both sides, 34 timber sleepers (tà-vẹt), twin raised steel rails,
   * St. Andrew's X red-white signs (W.211a), alternating flashing red warning lights & raised open barrier arms!
   */
  private buildRailwayCrossing() {
    // Crushed gray stone ballast bed cleanly fitted to the crisp 4.5m North single lane (z ∈ [-48.2, -38.8], center -43.5)
    this.addBox([-24.5, 0.006, -43.5], [4.6, 0.014, 9.4], this.materials.concretePad)
    this.addBox([-24.5, 0.008, -43.5], [3.6, 0.016, 9.2], this.materials.concreteWall)

    // Timber railway sleepers (tà-vẹt) spaced every 0.60m across the narrowed track span
    for (let z = -48.0; z <= -39.0; z += 0.60) {
      this.addBox([-24.5, 0.022, z], [2.85, 0.036, 0.22], this.materials.wood, 0, true)
    }

    // Twin raised metallic steel I-rails (x = -23.78 & -25.22) + inner timber/asphalt road crossing deck planks
    this.addBox([-23.78, 0.056, -43.5], [0.11, 0.075, 9.4], this.materials.metal, 0, true)
    this.addBox([-25.22, 0.056, -43.5], [0.11, 0.075, 9.4], this.materials.metal, 0, true)
    this.addBox([-24.5, 0.036, -42.35], [1.26, 0.04, 5.0], this.materials.road)
    // Yellow-black hazard border stripes framing the railway deck edges
    this.addLine(-23.2, -44.8, -23.2, -39.8, 0.16, this.materials.yellow, 0.024)
    this.addLine(-25.8, -44.8, -25.8, -39.8, 0.16, this.materials.yellow, 0.024)

    // Alternating flashing red railway warning lamps
    this.railLampLeft = new MeshStandardMaterial({ color: 0x451212, emissive: 0xff2218, emissiveIntensity: 2.5 })
    this.railLampRight = new MeshStandardMaterial({ color: 0x451212, emissive: 0xff2218, emissiveIntensity: 0.05 })
    this.ownedMaterials.push(this.railLampLeft, this.railLampRight)
    const lampGeo = new CylinderGeometry(0.15, 0.15, 0.12, 12)
    lampGeo.rotateZ(Math.PI / 2)
    this.ownedGeometries.push(lampGeo)

    // St. Andrew's Cross (Biển chữ thập X đỏ-trắng W.211a) + Flashing Signals + Open Barrier Arms on BOTH roadsides!
    for (const sideZ of [-45.6, -39.0]) {
      const mx = -22.2
      // Red-white striped railway mast
      for (let k = 0; k < 4; k++) {
        this.addCyl([mx, 0.45 + k * 0.9, sideZ], 0.075, 0.9, k % 2 === 0 ? this.materials.curbRed : this.materials.white, true)
      }
      // Crisp St. Andrew's Cross X facing East (+X) toward oncoming traffic!
      const crossGroup = new Group()
      crossGroup.position.set(mx + 0.12, 3.05, sideZ)
      const barGeo = new BoxGeometry(0.06, 1.32, 0.18)
      this.ownedGeometries.push(barGeo)
      const b1 = new Mesh(barGeo, this.materials.curbRed); b1.rotation.x = Math.PI / 4
      const b2 = new Mesh(barGeo, this.materials.white); b2.rotation.x = -Math.PI / 4
      crossGroup.add(b1, b2)
      this.root.add(crossGroup)

      // Flashing dual red warning light head
      this.addBox([mx + 0.08, 2.25, sideZ], [0.16, 0.34, 0.88], this.materials.curbBlack)
      const l1 = new Mesh(lampGeo, this.railLampLeft); l1.position.set(mx + 0.16, 2.25, sideZ - 0.24)
      const l2 = new Mesh(lampGeo, this.railLampRight); l2.position.set(mx + 0.16, 2.25, sideZ + 0.24)
      this.root.add(l1, l2)

      // Open red-white crossing barrier arm tilted cleanly up (~72°) beside the track!
      const armGroup = new Group()
      armGroup.position.set(mx, 1.05, sideZ)
      armGroup.rotation.x = sideZ < -42 ? 0.32 : -0.32
      for (let s = 0; s < 5; s++) {
        const segGeo = new BoxGeometry(0.08, 0.72, 0.08)
        this.ownedGeometries.push(segGeo)
        const seg = new Mesh(segGeo, s % 2 === 0 ? this.materials.curbRed : this.materials.white)
        seg.position.set(0, 0.36 + s * 0.72, 0)
        armGroup.add(seg)
      }
      this.root.add(armGroup)
    }

    // Yellow B-pillar stop line (x = -16.0) & WHITE bumper line (-18.45) extended past left yellow border (-40.1) to left curb (-39.3) for easy cockpit sightline!
    const yellowX = -16.0
    const whiteX = yellowX - B_PILLAR_STOP_LEAD
    this.addBox([whiteX, 0.015, -41.95], [5.3, 0.014, 0.28], this.materials.white, -Math.PI / 2)
    this.addPole(yellowX, 0, -39.2, 1.45, true)
    this.addBox([yellowX, 0.09, -39.4], [0.42, 0.18, 0.35], this.materials.curbBlack)
    this.addBox([yellowX + 0.42, 0.09, -39.4], [0.36, 0.18, 0.35], this.materials.white)
    this.addPole(yellowX, 0, -45.2, 1.45, true)
    // Authentic QCVN Bài 8 Railway stacked post: W.211a Steam Train Warning + R.122 Red Octagon STOP!
    this.addQcvnSignPost(yellowX, 0, -46.0, Math.PI / 2, [{ kind: 'train' }, { kind: 'stop' }])
  }

  /**
   * Bài 5 Authentic Vietnam Crossroads (0, +2) matching the TikTok reference photo:
   * - White zebra pedestrian crosswalks across all 4 arms
   * - White approach stop bar + yellow solid left lane divider + yellow dashed B-pillar stop marks
   * - Yellow curved left-turn arc guiding West-arm Bài 7 exit cars turning LEFT Northbound toward Bài 8!
   * - Red-white poles with stacked Vietnamese traffic signs (blue round arrow + yellow intersection/signal warning triangles)
   * - 7s GREEN / 3s YELLOW / 10s RED 4-sided countdown lights
   */
  private buildTrafficSignals() {
    // 1. White zebra pedestrian crosswalks on all 4 arms (just inside each stop bar, identical to TikTok reference!)
    for (let i = -3; i <= 3; i++) {
      // North & South arms (stripes oriented along Z)
      this.addBox([i * 1.0, 0.014, -2.55], [0.46, 0.012, 1.85], this.materials.white)
      this.addBox([i * 1.0, 0.014, 6.55], [0.46, 0.012, 1.85], this.materials.white)
      // East & West arms (stripes oriented along X)
      this.addBox([4.55, 0.014, 2.0 + i * 1.0], [1.85, 0.012, 0.46], this.materials.white)
      this.addBox([-4.55, 0.014, 2.0 + i * 1.0], [1.85, 0.012, 0.46], this.materials.white)
    }

    // 2. Approach-lane white stop bars + yellow solid left lane dividers + yellow dashed B-pillar guides (TikTok reference!)
    // East approach (Westbound, north lane z ∈ [-1.8, +2.0], stop bar at x = +5.8)
    this.addBox([5.8, 0.015, 0.1], [0.34, 0.014, 3.8], this.materials.white)
    this.addLine(5.8, 2.0, 15.0, 2.0, 0.18, this.materials.yellow, 0.017)
    this.addLine(7.6, -1.5, 7.6, -0.3, 0.14, this.materials.yellow, 0.017)
    this.addLine(7.6, 0.6, 7.6, 1.7, 0.14, this.materials.yellow, 0.017)

    // North approach (Southbound, west lane x ∈ [-3.8, 0], stop bar at z = -3.8)
    this.addBox([-1.9, 0.015, -3.8], [3.8, 0.014, 0.34], this.materials.white)
    this.addLine(0.0, -3.8, 0.0, -13.0, 0.18, this.materials.yellow, 0.017)
    this.addLine(-3.5, -5.6, -2.3, -5.6, 0.14, this.materials.yellow, 0.017)
    this.addLine(-1.4, -5.6, -0.3, -5.6, 0.14, this.materials.yellow, 0.017)

    // West approach (Eastbound from Bài 7 exit -> RẼ TRÁI Northbound! Continuous SOLID YELLOW divider all the way to x = -58.5!)
    this.addBox([-5.8, 0.015, 4.1], [0.34, 0.014, 4.0], this.materials.white)
    this.addLine(-5.8, 2.0, -58.5, 2.0, 0.18, this.materials.yellow, 0.017)
    this.addLine(-7.6, 2.3, -7.6, 3.4, 0.14, this.materials.yellow, 0.017)
    this.addLine(-7.6, 4.6, -7.6, 5.8, 0.14, this.materials.yellow, 0.017)
    // Painted white LEFT-TURN ground arrow + yellow curved left-turn dashed guide inside the intersection!
    this.addGroundLetter('↰', -11.5, 4.2, 3.0, Math.PI / 2)
    this.addRoadStencil('XI-NHAN TRÁI', -17.5, 4.2, 5.0, 1.5, Math.PI / 2)
    // Smooth 90° yellow dashed left-turn arc tangentially connecting West yellow divider (-4.0, +2.0) -> North yellow divider (0.0, -2.0)!
    // Keeps left-turning cars cleanly on the outside (r ~ 5.3m) without ever cutting into oncoming lanes.
    for (let s = 0; s < 5; s++) {
      const a0 = ((s + 0.15) / 5) * (Math.PI / 2)
      const a1 = ((s + 0.72) / 5) * (Math.PI / 2)
      const r = 4.0
      const x0 = -4.0 + Math.sin(a0) * r, z0 = -2.0 + Math.cos(a0) * r
      const x1 = -4.0 + Math.sin(a1) * r, z1 = -2.0 + Math.cos(a1) * r
      this.addLine(x0, z0, x1, z1, 0.16, this.materials.yellow, 0.017)
    }

    // South approach (Northbound, east lane x ∈ [0, +3.8], stop bar at z = +7.8)
    this.addBox([1.9, 0.015, 7.8], [3.8, 0.014, 0.34], this.materials.white)
    this.addLine(0.0, 7.8, 0.0, 16.0, 0.18, this.materials.yellow, 0.017)
    this.addLine(0.3, 9.6, 1.4, 9.6, 0.14, this.materials.yellow, 0.017)
    this.addLine(2.3, 9.6, 3.5, 9.6, 0.14, this.materials.yellow, 0.017)

    // 3. Authentic Vietnamese red-white pole stacked sign clusters (TikTok photo: blue round arrow + 2 yellow warning triangles!)
    const makeStackedRoadSign = (px: number, pz: number, yaw: number, arrow: '↑' | '↰' | '↱') => {
      // Striped red-white vertical sign pole
      for (let k = 0; k < 5; k++) {
        this.addCyl([px, 0.25 + k * 0.48, pz], 0.045, 0.48, k % 2 === 0 ? this.materials.curbRed : this.materials.white, true)
      }
      const c = document.createElement('canvas')
      c.width = 256; c.height = 512
      const ctx = c.getContext('2d')!
      ctx.clearRect(0, 0, 256, 512)
      const drawWarnTriangle = (cy: number, symbol: 'cross' | 'lights') => {
        ctx.beginPath()
        ctx.moveTo(128, cy - 72)
        ctx.lineTo(208, cy + 56)
        ctx.lineTo(48, cy + 56)
        ctx.closePath()
        ctx.fillStyle = '#f8d22a'
        ctx.fill()
        ctx.lineWidth = 14
        ctx.strokeStyle = '#d32920'
        ctx.stroke()
        if (symbol === 'cross') {
          ctx.fillStyle = '#15181f'
          ctx.fillRect(118, cy - 26, 20, 62)
          ctx.fillRect(94, cy - 4, 68, 20)
        } else {
          ctx.fillStyle = '#1b1f26'
          ctx.fillRect(112, cy - 30, 32, 72)
          ctx.fillStyle = '#ef3226'; ctx.beginPath(); ctx.arc(128, cy - 16, 8, 0, Math.PI * 2); ctx.fill()
          ctx.fillStyle = '#f8cf28'; ctx.beginPath(); ctx.arc(128, cy + 6, 8, 0, Math.PI * 2); ctx.fill()
          ctx.fillStyle = '#24cc66'; ctx.beginPath(); ctx.arc(128, cy + 28, 8, 0, Math.PI * 2); ctx.fill()
        }
      }
      // Top: W.207 Intersection warning; Middle: W.209 Traffic signal warning
      drawWarnTriangle(92, 'cross')
      drawWarnTriangle(244, 'lights')
      // Bottom: R.301 Blue mandatory direction circle
      ctx.beginPath()
      ctx.arc(128, 404, 72, 0, Math.PI * 2)
      ctx.fillStyle = '#1658b8'
      ctx.fill()
      ctx.lineWidth = 8
      ctx.strokeStyle = '#ffffff'
      ctx.stroke()
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 96px Arial, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(arrow, 128, 408)

      const tex = new CanvasTexture(c)
      tex.colorSpace = SRGBColorSpace
      this.ownedTextures.push(tex)
      const mat = new MeshBasicMaterial({ map: tex, transparent: true, side: 2 })
      this.ownedMaterials.push(mat)
      const geo = new PlaneGeometry(0.82, 1.64)
      this.ownedGeometries.push(geo)
      const mesh = new Mesh(geo, mat)
      mesh.position.set(px, 2.35, pz)
      mesh.rotation.y = yaw
      this.root.add(mesh)
    }

    const addJunctionStopSign = (px: number, pz: number, yaw: number, title: string, sub: string) => {
      this.addPole(px, 0, pz, 1.55, true)
      this.makeSignBoard(title, sub, '#1652a8', '#ffffff', 1.75, 0.92, [px, 2.05, pz], yaw)
    }

    // East approach (Westbound from Bài 4B -> stop bar x = +5.8): stacked sign cluster + helper board
    makeStackedRoadSign(5.6, -2.6, Math.PI / 2, '↑')
    addJunctionStopSign(7.5, -2.6, Math.PI / 2, '↑ ĐI THẲNG', 'DỪNG TRƯỚC VẠCH TRẮNG')
    // North approach (Southbound from Bài 6B -> stop bar z = -3.8)
    makeStackedRoadSign(-4.6, -3.8, Math.PI, '↑')
    addJunctionStopSign(-4.6, -5.8, Math.PI, '↑ ĐI THẲNG', 'DỪNG TRƯỚC VẠCH TRẮNG')
    // West approach (Eastbound from Bài 7B exit -> LEFT SIGNAL & TURN LEFT Northbound to Bài 8 Railway!)
    makeStackedRoadSign(-5.6, 6.7, -Math.PI / 2, '↰')
    addJunctionStopSign(-7.8, 6.7, -Math.PI / 2, '↖ XI-NHAN TRÁI', 'RẼ TRÁI -> BÀI 8 ĐƯỜNG SẮT')
    // South approach
    makeStackedRoadSign(4.6, 7.8, 0, '↑')
    // Bài 10B final intersection (Ngã tư đèn tín hiệu cuối, z = +9.8): crosswalk, white stop bar & yellow guides;
    // stacked traffic sign & signal mast sit cleanly INSIDE the extended grass median (x = 18.9, z = 9.0..38.9 — zero clutter in the road!)
    for (let i = -2; i <= 2; i++) {
      this.addBox([12.2 + i * 1.15, 0.014, 8.35], [0.46, 0.012, 1.85], this.materials.white)
    }
    this.addBox([12.2, 0.015, 9.8], [6.4, 0.014, 0.34], this.materials.white)
    this.addLine(10.0, 11.4, 11.5, 11.4, 0.14, this.materials.yellow, 0.017)
    this.addLine(12.9, 11.4, 14.4, 11.4, 0.14, this.materials.yellow, 0.017)
    this.addGroundLetter('↱', 12.4, 13.8, 2.8, Math.PI)
    this.addRoadStencil('XI-NHAN PHẢI', 12.4, 16.6, 4.6, 1.4, Math.PI)
    makeStackedRoadSign(18.9, 10.6, 0, '↱')

    // Guide sign tucked cleanly INSIDE the SW grass island (x = -57.0, 1.5m inside the -58.5 curb — never poking into the lane!)
    // Note: No roadside D emergency spoilers on the map — authentic ECOTEK flashing "D" lives inside the speedometer HUD!
    addJunctionStopSign(-57.0, 37.2, Math.PI / 2, '↱ RA NGÃ TƯ', 'LÊN CÁNH TÂY RẼ TRÁI')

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

    const lampGeo = new CylinderGeometry(0.145, 0.145, 0.44, 16)
    lampGeo.rotateX(Math.PI / 2)
    const cdGeo = new BoxGeometry(0.54, 0.44, 0.38)
    const cdSideMats = [cdMat, cdMat, this.materials.curbBlack, this.materials.curbBlack, cdMat, cdMat]
    this.ownedGeometries.push(lampGeo, cdGeo)

    // Lowered horizontal double-sided traffic light bar (y = 2.55m, visible right through Cockpit windshield AND from all side/overview angles!)
    const addSignalPole = (px: number, pz: number, facingYaw: number) => {
      const g = new Group()
      g.position.set(px, 0, pz)
      g.rotation.y = facingYaw
      this.addCyl([px, 1.38, pz], 0.075, 2.76, this.materials.metal, true)
      const arm = new Mesh(new BoxGeometry(2.15, 0.08, 0.08), this.materials.metal)
      arm.position.set(-1.08, 2.72, 0)
      g.add(arm)
      // Horizontal housing holding [RED | YELLOW | GREEN | COUNTDOWN] side-by-side!
      const housing = new Mesh(new BoxGeometry(1.36, 0.44, 0.34), this.materials.curbBlack)
      housing.position.set(-1.50, 2.52, 0)
      g.add(housing)
      const rLamp = new Mesh(lampGeo, red); rLamp.position.set(-1.92, 2.52, 0)
      const yLamp = new Mesh(lampGeo, yellow); yLamp.position.set(-1.50, 2.52, 0)
      const gLamp = new Mesh(lampGeo, green); gLamp.position.set(-1.08, 2.52, 0)
      const cd = new Mesh(cdGeo, cdSideMats); cd.position.set(-0.52, 2.52, 0)
      g.add(rLamp, yLamp, gLamp, cd)
      this.root.add(g)
      this.ownedGeometries.push(arm.geometry, housing.geometry)
    }

    // 4 compact Crossroads corner signals + compact Bài 10B exit right-turn signal planted neatly on the extended grass median (x=18.2, z=9.8)!
    addSignalPole(4.4, -2.5, 0)
    addSignalPole(-4.4, 6.4, Math.PI)
    addSignalPole(4.8, 6.2, -Math.PI / 2)
    addSignalPole(-4.8, -2.2, Math.PI / 2)
    addSignalPole(18.2, 9.8, 0)

    this.updateSignals(0)
  }

  private buildGantriesSignsAndStencils() {
    // Bài 1 Start & Bài 11 Finish gantries + crisp road stencils
    this.addOverheadGantry(58.0, 36.0, 9.2, 0, 'XUẤT PHÁT · BÀI 1', 'XI-NHAN TRÁI (Q) · ĐI CHẬM', '#1754a8')
    this.addRoadStencil('XUẤT PHÁT', 58.0, 34.0, 5.4, 1.7, 0)

    // Extended Bài 11 Finish straight (z = +35.0, giving 27m of clear straight approach!)
    this.addOverheadGantry(28.5, 35.0, 9.2, 0, 'KẾT THÚC · BÀI 11', 'BẬT XI-NHAN PHẢI (R) VỀ ĐÍCH', '#187a44')
    this.addRoadStencil('KẾT THÚC', 28.5, 32.8, 5.4, 1.7, 0)

    // Bài 9 Speed Change on crisp 5.8m OUTER WEST single lane (x ∈ [-70.1, -64.3], center -67.2, heading +Z South):
    // Authentic Vietnamese roadside signs on red-white striped poles on right shoulder (x = -71.0) + yellow transverse sensor lines!
    const addStripedPole = (px: number, pz: number, segments = 5) => {
      for (let k = 0; k < segments; k++) {
        this.addCyl([px, 0.26 + k * 0.52, pz], 0.052, 0.52, k % 2 === 0 ? this.materials.curbRed : this.materials.white, true)
      }
    }
    const addRoundSpeedSign = (px: number, pz: number, kind: 'min20' | 'max20') => {
      addStripedPole(px, pz, 5)
      const c = document.createElement('canvas')
      c.width = 256; c.height = 256
      const ctx = c.getContext('2d')!
      ctx.clearRect(0, 0, 256, 256)
      ctx.beginPath()
      ctx.arc(128, 128, 114, 0, Math.PI * 2)
      if (kind === 'min20') {
        // Authentic blue round R.306 "Tốc độ tối thiểu 20" sign!
        ctx.fillStyle = '#1658b8'
        ctx.fill()
        ctx.lineWidth = 10
        ctx.strokeStyle = '#ffffff'
        ctx.stroke()
        ctx.fillStyle = '#ffffff'
      } else {
        // Authentic white round red-bordered P.127 "Tốc độ tối đa 20" sign!
        ctx.fillStyle = '#ffffff'
        ctx.fill()
        ctx.lineWidth = 24
        ctx.strokeStyle = '#d32920'
        ctx.stroke()
        ctx.fillStyle = '#15181f'
      }
      ctx.font = 'bold 116px Arial, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('20', 128, 134)

      const tex = new CanvasTexture(c)
      tex.colorSpace = SRGBColorSpace
      this.ownedTextures.push(tex)
      const mat = new MeshBasicMaterial({ map: tex, transparent: true, side: 2 })
      this.ownedMaterials.push(mat)
      const geo = new PlaneGeometry(1.05, 1.05)
      this.ownedGeometries.push(geo)
      const mesh = new Mesh(geo, mat)
      mesh.position.set(px, 2.75, pz)
      mesh.rotation.y = Math.PI
      this.root.add(mesh)
    }

    // 1. Start sign: Blue rectangular "BẮT ĐẦU TĂNG SỐ / TĂNG TỐC ĐỘ" + yellow transverse start line + white straight arrow
    addStripedPole(-69.6, -18.0, 5)
    this.makeSignBoard('BẮT ĐẦU TĂNG SỐ', 'TĂNG TỐC ĐỘ', '#1658b8', '#ffffff', 1.85, 0.92, [-69.6, 2.72, -18.0], Math.PI)
    this.addLine(-68.7, -18.0, -64.4, -18.0, 0.22, this.materials.yellow, 0.019)
    this.addGroundLetter('↑', -66.55, -23.0, 2.8, Math.PI)

    // 2. Middle sign: Authentic round BLUE "20" minimum-speed sign + yellow transverse line
    addRoundSpeedSign(-69.6, 8.0, 'min20')
    this.addLine(-68.7, 8.0, -64.4, 8.0, 0.22, this.materials.yellow, 0.019)

    // 3. End sign: Authentic round RED-BORDERED "20" maximum-speed limit sign + yellow transverse finish line
    addRoundSpeedSign(-69.6, 26.0, 'max20')
    this.addLine(-68.7, 26.0, -64.4, 26.0, 0.22, this.materials.yellow, 0.019)
  }

  /** Perimeter fences, CỘT CỜ & NHÀ ĐIỀU HÀNH (Admin Hall) with PA horn loudspeakers at Start & Finish! */
  private buildPerimeterAndAdminHall() {
    const buildBarrier = (x1: number, z1: number, x2: number, z2: number) => {
      const dx = x2 - x1, dz = z2 - z1
      const len = Math.hypot(dx, dz)
      const yaw = Math.atan2(dx, dz)
      const count = Math.max(1, Math.round(len / 2.2))
      const step = len / count
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count
        const mat = i % 2 === 0 ? this.materials.yellow : this.materials.curbBlack
        this.addBox([x1 + dx * t, 0.25, z1 + dz * t], [0.24, 0.50, step + 0.02], mat, yaw, true, false)
      }
      this.colliders.push({ half: [0.25, 0.8, len / 2], pos: [(x1 + x2) / 2, 0.7, (z1 + z2) / 2], yaw })
    }

    buildBarrier(-72.5, -48.5, 69, -48.5)
    buildBarrier(69, -48.5, 69, 52)
    buildBarrier(-72.5, 52, -72.5, -48.5)
    buildBarrier(-72.5, 52, -10, 52)

    // CỘT CỜ (Vietnamese Driving Center Flagpole at South edge x = -6, z = +52!)
    this.addBox([-6, 0.25, 52], [1.6, 0.5, 1.6], this.materials.concreteWall, 0, true)
    this.addCyl([-6, 4.7, 52], 0.07, 9.0, this.materials.white, true)
    this.addBox([-4.9, 8.4, 52], [2.1, 1.35, 0.06], this.materials.curbRed, 0, true)

    // Medium-sized Vietnamese Driving School Building — HỘI TRƯỜNG / NHÀ ĐIỀU HÀNH (South edge x = +26, z = +56.5!)
    const bx = 26, bz = 57.0
    this.addBox([bx, 0.14, bz - 5.2], [32.0, 0.28, 3.6], this.materials.concreteWall, 0, true)
    this.addBox([bx, 2.3, bz], [30.0, 4.4, 8.2], this.materials.wallCream, 0, true, true)
    this.addBox([bx, 4.72, bz - 0.8], [32.4, 0.45, 11.4], this.materials.roof, 0, true)
    for (const px of [bx - 14.5, bx - 5.0, bx + 5.0, bx + 14.5]) {
      this.addBox([px, 2.3, bz - 5.6], [0.36, 4.4, 0.36], this.materials.white, 0, true)
    }
    for (const wx of [bx - 10.5, bx - 4.0, bx + 4.0, bx + 10.5]) {
      this.addBox([wx, 2.55, bz - 4.14], [3.6, 1.55, 0.10], this.materials.glass)
    }
    this.addBox([bx, 1.35, bz - 4.14], [2.8, 2.6, 0.12], this.materials.glass)
    this.makeSignBoard('HỘI TRƯỜNG · NHÀ ĐIỀU HÀNH', 'TRUNG TÂM SÁT HẠCH LÁI XE HẠNG B', '#1754a8', '#ffffff', 12.5, 1.3, [bx, 5.55, bz - 5.85], 0)

    // 3 PA Horn Loudspeaker masts (Start line, Finish line, and Admin Hall porch!)
    this.addLoudspeakerPole(53.0, 38.5, Math.PI / 2)
    this.addLoudspeakerPole(21.5, 31.0, Math.PI / 2)
    this.addLoudspeakerPole(39.0, 50.2, Math.PI)

    // Designated post-exam Return/Park curbside box right in front of NHÀ ĐIỀU HÀNH (x = 43.0, z = 47.6)
    this.addLine(39.0, 46.2, 47.0, 46.2, 0.14, this.materials.white, 0.017)
    this.addLine(39.0, 46.2, 39.0, 49.2, 0.14, this.materials.white, 0.017)
    this.addLine(47.0, 46.2, 47.0, 49.2, 0.14, this.materials.white, 0.017)
    this.addRoadStencil('ĐỖ TRẢ XE', 43.0, 47.7, 5.2, 1.4, Math.PI / 2)
  }

  private flushBatches() {
    for (const { geometry, material, matrices, shadow, decorative } of this.batches.values()) {
      const mesh = new InstancedMesh(geometry, material, matrices.length)
      for (let i = 0; i < matrices.length; i++) mesh.setMatrixAt(i, matrices[i]!)
      mesh.instanceMatrix.needsUpdate = true
      mesh.castShadow = shadow
      mesh.receiveShadow = true
      if (decorative) this.decorativeMeshes.push(mesh)
      this.root.add(mesh)
    }
    this.batches.clear()
    // Freeze static world matrices once so Three.js skips redundant matrix multiplications every frame & mirror render!
    this.root.updateMatrixWorld(true)
    this.root.traverse(obj => {
      if (obj !== this.root) obj.matrixAutoUpdate = false
      if (obj instanceof Mesh && obj.castShadow) this.shadowCasters.push(obj)
    })
  }

  /**
   * Adapts Exam Grounds meshes & materials for weak driving-school PCs:
   * - Low/Ultra-Low disables real-time shadows.
   * - Ultra-Low hides decorative foliage (trees/shrubs) & strips environment reflection overhead
   *   while keeping 100% of road lines, stop lines, B-pillar poles, curbs, bays, traffic lights & signs!
   */
  applyGraphicsProfile(profile: GraphicsProfile) {
    for (const m of this.decorativeMeshes) {
      m.visible = !profile.hideDecorativeFoliage
    }
    for (const m of this.shadowCasters) {
      m.castShadow = profile.shadows
    }
    this.root.traverse(obj => {
      if (obj instanceof Mesh) obj.receiveShadow = profile.shadows
    })
    for (const mat of this.ownedMaterials) {
      if (mat instanceof MeshStandardMaterial) {
        mat.envMapIntensity = profile.simplifyMaterials ? 0 : 1
        mat.needsUpdate = true
      }
    }
  }

  private updateSignals(delta: number) {
    // Authentic Vietnam exam cycle: 7s GREEN · 3s YELLOW · 10s RED (20s total)
    this.signalTimer = (this.signalTimer + delta) % 20
    let phase: TrafficSignalPhase = 'G'
    let rem = 7
    if (this.signalTimer < 7) { phase = 'G'; rem = Math.ceil(7 - this.signalTimer) }
    else if (this.signalTimer < 10) { phase = 'Y'; rem = Math.ceil(10 - this.signalTimer) }
    else { phase = 'R'; rem = Math.ceil(20 - this.signalTimer) }

    this.signalPhase = phase
    this.signalRemaining = rem

    const key = `${phase}:${rem}`
    if (key === this.lastSignalKey) return
    this.lastSignalKey = key

    this.lightMats.green.emissiveIntensity = phase === 'G' ? 2.4 : 0.04
    this.lightMats.yellow.emissiveIntensity = phase === 'Y' ? 2.4 : 0.04
    this.lightMats.red.emissiveIntensity = phase === 'R' ? 2.6 : 0.04

    const ctx = this.signalCtx
    ctx.fillStyle = '#0d1015'
    ctx.fillRect(0, 0, 128, 128)
    ctx.strokeStyle = '#313944'
    ctx.lineWidth = 6
    ctx.strokeRect(4, 4, 120, 120)
    ctx.fillStyle = phase === 'G' ? '#24f07a' : phase === 'Y' ? '#ffcf38' : '#ff4034'
    ctx.font = 'bold 74px monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(rem).padStart(2, '0'), 64, 68)
    this.signalTexture.needsUpdate = true
  }

  installPhysics(physics: VehiclePhysics) {
    const pos = this.hillGeometry.getAttribute('position')
    const idx = this.hillGeometry.getIndex()!
    const hillDesc = RAPIER.ColliderDesc.trimesh(
      new Float32Array(pos.array as ArrayLike<number>),
      new Uint32Array(idx.array as ArrayLike<number>),
    ).setFriction(0.95)
    physics.world.createCollider(hillDesc)

    for (const c of this.colliders) {
      const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), c.yaw ?? 0)
      const desc = RAPIER.ColliderDesc.cuboid(c.half[0], c.half[1], c.half[2])
        .setTranslation(c.pos[0], c.pos[1], c.pos[2])
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setCollisionGroups((2 << 16) | 0xffff)
        .setFriction(0.4)
      physics.world.createCollider(desc)
    }
  }

  getStationPose(id: ExamStationId) {
    return getStationPose(id)
  }

  get stations() {
    return examStations
  }

  update(delta: number) {
    if (!Number.isFinite(delta) || delta <= 0) return
    this.updateSignals(delta)
    if (this.railLampLeft && this.railLampRight) {
      this.railBlinkClock = (this.railBlinkClock + delta) % 1.1
      const leftOn = this.railBlinkClock < 0.55
      this.railLampLeft.emissiveIntensity = leftOn ? 2.8 : 0.05
      this.railLampRight.emissiveIntensity = leftOn ? 0.05 : 2.8
    }
  }

  dispose() {
    for (const g of this.ownedGeometries) g.dispose()
    for (const m of this.ownedMaterials) m.dispose()
    for (const t of this.ownedTextures) t.dispose()
    this.root.clear()
  }
}
