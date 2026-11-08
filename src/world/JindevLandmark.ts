import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  type Material,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { hillHeight } from './WorldIntegrity.ts'

interface Batch {
  geometry: BufferGeometry
  material: Material
  matrices: Matrix4[]
  shadow: boolean
}

/**
 * Creates a faceted, craggy low-poly rock geometry with natural angular fractures.
 */
/**
 * Creates an authentic weathered mountain boulder geometry with clean faceted planes.
 */
function createWeatheredRockGeometry(rx: number, ry: number, rz: number): BufferGeometry {
  const geo = new DodecahedronGeometry(1, 0)
  geo.scale(rx, ry, rz)
  geo.computeVertexNormals()
  return geo
}

/**
 * Creates an authentic tiered alpine conifer (Sugi / Hinoki) geometry for Japanese mountain slopes.
 */
function createConiferGeometry(): { trunk: BufferGeometry; crown: BufferGeometry } {
  const trunk = new CylinderGeometry(0.12, 0.28, 4.2, 7)
  trunk.translate(0, 2.1, 0)

  const tiers: BufferGeometry[] = []
  const tierCount = 5
  for (let i = 0; i < tierCount; i++) {
    const t = i / (tierCount - 1)
    const yBase = 1.6 + t * 2.8
    const radius = 1.6 * (1 - t * 0.68)
    const height = 1.35 * (1 - t * 0.35)
    const cone = new CylinderGeometry(0.04, radius, height, 7)
    cone.translate(0, yBase + height * 0.5, 0)
    tiers.push(cone)
  }

  const crown = mergeGeometries(tiers)!
  tiers.forEach(g => g.dispose())
  return { trunk, crown }
}

/**
 * JINDEV Mountain and Turnout redesign:
 * Authored stratified crags, mountain rocks, alpine conifers,
 * traditional touge viewpoint monument, timber lookout deck, and scenic turnout amenities.
 */
export class JindevLandmark {
  readonly root = new Group()
  private batches = new Map<string, Batch>()
  private dummy = new Object3D()
  private textures = new Set<CanvasTexture>()

  readonly materials = {
    graniteDark: new MeshStandardMaterial({ color: 0x3d4340, roughness: 0.94, flatShading: true }),
    graniteLight: new MeshStandardMaterial({ color: 0x585e58, roughness: 0.90, flatShading: true }),
    graniteMoss: new MeshStandardMaterial({ color: 0x3e493b, roughness: 0.96, flatShading: true }),
    timberDark: new MeshStandardMaterial({ color: 0x362c25, roughness: 0.88 }),
    timberWarm: new MeshStandardMaterial({ color: 0x6e523b, roughness: 0.84 }),
    stoneBase: new MeshStandardMaterial({ color: 0x7c807b, roughness: 0.95, flatShading: true }),
    coniferFoliage: new MeshStandardMaterial({ color: 0x223d29, roughness: 0.95 }),
    coniferLight: new MeshStandardMaterial({ color: 0x315234, roughness: 0.95 }),
    shrubFoliage: new MeshStandardMaterial({ color: 0x4a673c, roughness: 0.98 }),
    metalDark: new MeshStandardMaterial({ color: 0x3e4545, roughness: 0.65 }),
    brassSign: new MeshStandardMaterial({ color: 0xd9b362, roughness: 0.45, metalness: 0.55 }),
  }

  constructor() {
    this.root.name = 'JINDEV Mountain & Touge Turnout Art Pass'
    this.buildRockFormations()
    this.buildMountainVegetation()
    this.buildTougeMonumentAndTurnout()
    this.flush()
  }

  private add(geometry: BufferGeometry, material: Material, matrix: Matrix4, shadow = true) {
    const key = geometry.uuid + material.uuid + shadow
    let b = this.batches.get(key)
    if (!b) {
      b = { geometry, material, matrices: [], shadow }
      this.batches.set(key, b)
    }
    b.matrices.push(matrix.clone())
  }

  private instance(
    geometry: BufferGeometry,
    material: Material,
    pos: [number, number, number],
    scale: [number, number, number],
    rot: [number, number, number] = [0, 0, 0],
    shadow = true
  ) {
    this.dummy.position.set(...pos)
    this.dummy.rotation.set(...rot)
    this.dummy.scale.set(...scale)
    this.dummy.updateMatrix()
    this.add(geometry, material, this.dummy.matrix, shadow)
  }

  /**
   * Generates stratified crags, cliff outcroppings and rugged boulder clusters
   * along the JINDEV mountain face and foothill base.
   */
  private buildRockFormations() {
    const rockSmall = createWeatheredRockGeometry(1.2, 0.9, 1.1)
    const rockMedium = createWeatheredRockGeometry(2.2, 1.4, 2.0)
    const rockCliff = createWeatheredRockGeometry(3.6, 2.4, 3.2)

    // Stratified cliff outcroppings along the upper mountain ridges and skyline
    const ridgeCrags: [number, number, number, number, number, number, number][] = [
      // x, y, z, sx, sy, sz, yaw
      [36, 12.5, 92, 1.6, 1.8, 1.4, 0.4],
      [18, 11.2, 88, 1.5, 1.6, 1.3, -0.6],
      [44, 13.8, 98, 1.8, 2.0, 1.5, 0.8],
      [28, 14.5, 102, 2.0, 2.2, 1.7, 1.1],
      [10, 10.5, 96, 1.6, 1.7, 1.4, -0.3],
      [-2, 12.0, 108, 2.1, 2.3, 1.8, 0.5],
      [58, 15.0, 112, 2.4, 2.5, 2.0, 0.2],
      [72, 16.5, 120, 2.6, 2.8, 2.2, -0.7],
      [-16, 13.5, 114, 2.3, 2.4, 1.9, 0.9],
    ]

    for (const [x, y, z, sx, sy, sz, yaw] of ridgeCrags) {
      this.instance(rockCliff, this.materials.graniteDark, [x, y, z], [sx, sy, sz], [0.12, yaw, -0.08], true)
      this.instance(
        rockMedium,
        this.materials.graniteMoss,
        [x + Math.sin(yaw) * 2.5, y - 0.8, z + Math.cos(yaw) * 2.5],
        [sx * 0.7, sy * 0.65, sz * 0.7],
        [0.15, yaw + 1.2, 0],
        false
      )
    }

    // Mid-slope rock terraces flanking behind the JINDEV monument (clear of foreground)
    const slopeTerraces: [number, number, number, number, number, number, number][] = [
      [20, 8.2, 78, 1.2, 1.1, 1.1, 0.5],
      [36, 8.8, 78, 1.3, 1.2, 1.2, -0.4],
      [14, 7.1, 74, 1.1, 1.0, 1.0, 0.8],
      [42, 7.6, 75, 1.2, 1.1, 1.1, -0.6],
      [28, 10.5, 84, 1.5, 1.3, 1.4, 0.2],
    ]

    for (const [x, y, z, sx, sy, sz, yaw] of slopeTerraces) {
      this.instance(rockMedium, this.materials.graniteLight, [x, y, z], [sx, sy, sz], [0.06, yaw, 0.04], true)
      this.instance(
        rockSmall,
        this.materials.graniteMoss,
        [x + 1.2, y - 0.3, z + 0.8],
        [sx * 0.65, sy * 0.6, sz * 0.65],
        [0.1, yaw + 1.4, 0],
        false
      )
    }

    // Small garden stones nestled along the edge of the turnout terrace (away from road lanes)
    const gardenStones: [number, number, number, number, number][] = [
      [36.8, 0.35, 53.5, 0.7, 0.3],
      [38.2, 0.38, 55.2, 0.65, -0.5],
      [23.2, 0.32, 53.0, 0.6, 0.7],
    ]
    for (const [gx, gy, gz, gs, gyaw] of gardenStones) {
      this.instance(rockSmall, this.materials.graniteLight, [gx, gy, gz], [gs, gs * 0.7, gs], [0.05, gyaw, 0], false)
    }
  }

  /**
   * Conifer forest tiers and subalpine shrubs climbing up the JINDEV mountain slopes.
   */
  private buildMountainVegetation() {
    const { trunk, crown } = createConiferGeometry()
    const shrubGeo = createWeatheredRockGeometry(0.7, 0.5, 0.7)

    // Clustered pine / sugi stands along the mountainside (x: -5 to 55, z: 62 to 110)
    let seed = 919
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296
    }

    // Dense hillside tree belt
    for (let i = 0; i < 48; i++) {
      const x = 5 + rand() * 52
      const z = 62 + rand() * 42
      const h = hillHeight(x, z)
      if (h < 1.8) continue // Keep above flat ground / turnout floor

      const scale = 0.85 + rand() * 0.45
      const yaw = rand() * Math.PI * 2
      const mat = i % 3 === 0 ? this.materials.coniferLight : this.materials.coniferFoliage

      this.instance(trunk, this.materials.timberDark, [x, h - 0.2, z], [scale, scale, scale], [0, yaw, 0], true)
      this.instance(crown, mat, [x, h - 0.2, z], [scale, scale, scale], [0, yaw, 0], true)

      // Base mountain shrub
      if (i % 2 === 0) {
        this.instance(
          shrubGeo,
          this.materials.shrubFoliage,
          [x + (rand() - 0.5) * 1.4, h + 0.1, z + (rand() - 0.5) * 1.4],
          [scale * 0.9, scale * 0.65, scale * 0.9],
          [0, yaw, 0],
          false
        )
      }
    }
  }

  /**
   * Replaces the flat white billboard with an authentic Japanese touge viewpoint:
   * Chiseled timber/stone monument ("JINDEV 展望台" / "JINDEV PASS VIEWPOINT"),
   * scenic lookout platform, rustic wooden benches, binoculars, stone retaining wall.
   */
  private buildTougeMonumentAndTurnout() {
    const box = new BoxGeometry(1, 1, 1)
    const cyl = new CylinderGeometry(1, 1, 1, 14)

    // 1. Chiseled Stone & Timber Monument Base (grounded on foothill slope at x: 28, z: 69.2)
    // Tiered natural stone plinth
    this.instance(box, this.materials.stoneBase, [28, 5.8, 69.4], [10.2, 0.45, 2.0], [0, 0, 0], true)
    this.instance(box, this.materials.graniteDark, [28, 6.25, 69.4], [9.2, 0.48, 1.6], [0, 0, 0], true)

    // Heavy Yakisugi (charred cedar) timber post-and-beam frame
    const postHeight = 2.6
    for (const x of [23.9, 32.1]) {
      this.instance(box, this.materials.timberDark, [x, 6.5 + postHeight * 0.5, 69.4], [0.42, postHeight, 0.42], [0, 0, 0], true)
      // Decorative copper post top cap
      this.instance(box, this.materials.metalDark, [x, 6.5 + postHeight + 0.06, 69.4], [0.5, 0.12, 0.5], [0, 0, 0], false)
    }
    // Cross beams (top and bottom)
    this.instance(box, this.materials.timberDark, [28, 6.5 + postHeight + 0.05, 69.4], [9.0, 0.36, 0.38], [0, 0, 0], true)
    this.instance(box, this.materials.timberDark, [28, 6.85, 69.4], [8.8, 0.28, 0.34], [0, 0, 0], true)

    // Japanese tiled mini-eave roof on top of the monument
    this.instance(box, this.materials.timberWarm, [28, 6.5 + postHeight + 0.28, 69.4], [9.6, 0.12, 1.1], [0, 0, 0], true)
    this.instance(box, this.materials.timberDark, [28, 6.5 + postHeight + 0.36, 69.4], [9.7, 0.08, 0.18], [0, 0, 0], false)

    // 2. High-resolution canvas sign plate: Authentic Touge Monument typography
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 320
    const ctx = canvas.getContext('2d')!

    // Dark cedar woodgrain background
    ctx.fillStyle = '#221a15'
    ctx.fillRect(0, 0, 1024, 320)
    ctx.strokeStyle = '#3d2f24'
    ctx.lineWidth = 12
    ctx.strokeRect(16, 16, 992, 288)

    // Inner gold border
    ctx.strokeStyle = '#c8a855'
    ctx.lineWidth = 4
    ctx.strokeRect(32, 32, 960, 256)

    // Japanese kanji header & English subtitle
    ctx.fillStyle = '#f4eedb'
    ctx.font = 'bold 118px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('JINDEV  峠  展望台', 512, 128, 920)

    ctx.fillStyle = '#c8a855'
    ctx.font = 'bold 42px sans-serif'
    ctx.fillText('JINDEV PASS  •  ELEVATION 420m', 512, 222, 900)

    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    this.textures.add(texture)

    const signMat = new MeshStandardMaterial({
      map: texture,
      roughness: 0.72,
      metalness: 0.1,
    })
    const signMesh = new Mesh(new PlaneGeometry(8.1, 2.25), signMat)
    signMesh.name = 'JINDEV touge monument sign'
    signMesh.position.set(28, 7.85, 69.2)
    signMesh.rotation.y = Math.PI
    this.root.add(signMesh)

    // 3. Turnout Scenic Lookout Deck Amenities (at the car turnout level: y ~ 0.15 - 0.5, z: 51 - 56)
    // Timber look-out rest benches facing the town and mountain
    const lookoutBenches: [number, number, number, number][] = [
      [27.5, 0.22, 53.8, Math.PI],
      [31.2, 0.22, 53.8, Math.PI],
      [24.5, 0.22, 57.5, Math.PI * 0.75],
    ]
    for (const [bx, by, bz, byaw] of lookoutBenches) {
      // Concrete plinth
      this.instance(box, this.materials.stoneBase, [bx, by + 0.08, bz], [1.9, 0.16, 0.65], [0, byaw, 0], false)
      // Timber bench slats
      this.instance(box, this.materials.timberWarm, [bx, by + 0.38, bz], [1.75, 0.08, 0.5], [0, byaw, 0], false)
      this.instance(box, this.materials.timberDark, [bx, by + 0.2, bz], [1.5, 0.24, 0.35], [0, byaw, 0], false)
      // Timber bench backrest
      this.instance(box, this.materials.timberWarm, [bx, by + 0.72, bz - 0.22 * Math.cos(byaw)], [1.75, 0.28, 0.08], [0, byaw, 0], false)
    }

    // Scenic viewpoint tourist binoculars (Kankou bouenkyou)
    for (const [tx, tz, tyaw] of [[29.3, 52.4, Math.PI * 0.95], [33.5, 52.6, Math.PI * 0.92]] as const) {
      // Base post
      this.instance(cyl, this.materials.metalDark, [tx, 0.65, tz], [0.1, 1.1, 0.1], [0, 0, 0], false)
      // Mount head & binocular barrels
      this.instance(box, this.materials.metalDark, [tx, 1.25, tz], [0.28, 0.22, 0.32], [-0.15, tyaw, 0], false)
      for (const sign of [-1, 1]) {
        this.instance(cyl, this.materials.metalDark, [tx + sign * 0.09, 1.28, tz - 0.08], [0.065, 0.42, 0.065], [Math.PI * 0.45, tyaw, 0], false)
      }
    }

    // Rustic stone retaining wall terracing the hillside just above the turnout
    for (let seg = 0; seg < 10; seg++) {
      const rx = 22 + seg * 1.5
      const rz = 52.5 + seg * 0.35
      const ry = 0.45 + (seg % 3) * 0.06
      this.instance(box, this.materials.stoneBase, [rx, ry, rz], [1.55, 0.85, 0.45], [0, 0.22, 0], true)
      this.instance(box, this.materials.graniteMoss, [rx, ry + 0.45, rz], [1.6, 0.14, 0.52], [0, 0.22, 0], false)
    }
  }

  private flush() {
    for (const batch of this.batches.values()) {
      const mesh = new InstancedMesh(batch.geometry, batch.material, batch.matrices.length)
      batch.matrices.forEach((m, i) => mesh.setMatrixAt(i, m))
      mesh.computeBoundingSphere()
      mesh.castShadow = batch.shadow
      mesh.receiveShadow = true
      mesh.name = 'JindevLandmark / shared geometry'
      this.root.add(mesh)
    }
    this.batches.clear()
  }

  dispose() {
    this.root.removeFromParent()
    this.textures.forEach(t => t.dispose())
    for (const mat of Object.values(this.materials)) {
      mat.dispose()
    }
  }
}
