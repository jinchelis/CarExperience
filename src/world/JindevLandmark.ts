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
import { hillHeight } from './JindevTerrain.ts'
import type { Solid } from './NeighborhoodLayout.ts'

interface Batch {
  geometry: BufferGeometry
  material: Material
  matrices: Matrix4[]
  shadow: boolean
}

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
  readonly solids: Solid[] = []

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
    const rock = createWeatheredRockGeometry(1, 1, 1)
    const clusters = [
      [13.3, 80.5, 2.9, 1.5, 2.2, -.55],
      [19.2, 85.3, 2.5, 1.8, 1.7, -.25],
      [34.2, 83.7, 2.8, 1.55, 1.65, .55],
      [40.8, 87.3, 2.25, 1.3, 2.1, .45],
      [25.4, 94.6, 2.7, 1.6, 1.9, .83],
      [-12, 104.8, 2.6, 1.2, 1.8, .27],
      [66.5, 117.8, 3.3, 1.7, 2.4, -.72],
      [78.2, 122, 2.55, 1.35, 1.9, -.45],
      [38.6, 64, 1.5, .72, 1.1, .38],
      [16.2, 68.3, 1.2, .55, .92, -.3],
    ] as const
    for (const [x, z, sx, sy, sz, yaw] of clusters) {
      const foot = (px: number, pz: number) => Math.max(-.08, hillHeight(px, pz))
      const y = Math.min(foot(x, z) - sy * .32, ...[-1, 1].flatMap(side =>
        [foot(x + sx * .4 * side, z), foot(x, z + sz * .4 * side)]).map(height => height + sy * .27))
      this.instance(rock, this.materials.graniteDark, [x, y, z], [sx, sy, sz], [0, yaw, -.12], false)
      // An inscribed footprint for large obstacles, with the adjoining rock chips decorative.
      this.solids.push({ name: 'JINDEV outcrop', kind: 'wall', x, z, yaw, y, width: sx * 1.16, height: sy * 1.28, depth: sz * 1.16 })
      for (const side of [-1, 1]) {
        const px = x + side * sx * .81, pz = z - sz * .58
        const py = Math.max(-.08, hillHeight(px, pz)) - sy * .12
        this.instance(rock, side < 0 ? this.materials.graniteMoss : this.materials.graniteLight,
          [px, py, pz], [sx * .56, sy * .55, sz * .63], [0, yaw + side * .6, .09], false)
      }
    }
  }

  private buildMountainVegetation() {
    const { trunk, crown } = createConiferGeometry()
    const stands = [[4, 87, 8, 7], [-18, 113, 13, 8], [16, 109, 12, 9], [43, 94, 7, 9], [73, 123, 10, 11],
      [85, 109, 7, 10], [7, 76, 7, 4], [41, 76, 6, 4]] as const
    const planted: [number, number][] = []
    let seed = 919
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296
    }
    for (const [cx, cz, sx, sz] of stands) {
      let trees = 0
      for (let i = 0; i < 23 && trees < 8; i++) {
        const angle = random() * Math.PI * 2, radius = Math.sqrt(random())
        const x = cx + Math.cos(angle) * sx * radius, z = cz + Math.sin(angle) * sz * radius
        const y = hillHeight(x, z)
        const slope = Math.hypot(hillHeight(x + 1, z) - hillHeight(x - 1, z), hillHeight(x, z + 1) - hillHeight(x, z - 1)) / 2
        if (y < .65 || slope > 1.12 || planted.some(([px, pz]) => Math.hypot(px - x, pz - z) < 3) ||
          this.solids.some(rock => Math.hypot(rock.x - x, rock.z - z) < rock.width / 2 + 1.5)) continue
        const scale = .62 + random() * .38, yaw = random() * Math.PI * 2
        const position: [number, number, number] = [x, y - .13, z]
        const dimensions: [number, number, number] = [scale, scale, scale]
        this.instance(trunk, this.materials.timberDark, position, dimensions, [0, yaw, 0], false)
        this.instance(crown, i % 3 ? this.materials.coniferFoliage : this.materials.coniferLight, position, dimensions, [0, yaw, 0], false)
        this.solids.push({ name: 'JINDEV cedar trunk', kind: 'trunk', x, z, yaw, y: y + 1.95 * scale,
          width: .48 * scale, height: 4.2 * scale, depth: .48 * scale })
        planted.push([x, z]); trees++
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

    // A stepped footing follows the exposed face and holds a level timber frame.
    const siteZ = 69.4
    const top = Math.max(...[23.4, 25.7, 28, 30.3, 32.6].flatMap(x =>
      [siteZ - .75, siteZ + .75].map(z => hillHeight(x, z)))) + .18
    for (let i = 0; i < 6; i++) {
      const x = 24 + i * 1.6
      const bottom = Math.min(hillHeight(x - .8, siteZ - .86), hillHeight(x + .8, siteZ - .86)) - .24
      const height = top - bottom
      this.instance(box, this.materials.graniteLight, [x, bottom + height / 2, siteZ], [1.59, height, 1.65], [0, 0, 0], false)
      for (let level = top - .53; level > bottom + .17; level -= .56)
        this.instance(box, this.materials.graniteDark, [x, level, siteZ - .829], [1.58, .028, .017], [0, 0, 0], false)
      this.solids.push({ name: 'JINDEV monument footing', kind: 'wall', x, z: siteZ, y: bottom + height / 2,
        yaw: 0, width: 1.59, depth: 1.65, height })
    }
    this.instance(box, this.materials.graniteDark, [28, top + .05, siteZ], [9.85, .22, 1.83], [0, 0, 0], false)
    for (const x of [23.9, 32.1]) {
      this.instance(box, this.materials.timberDark, [x, top + 1.4, siteZ], [.42, 2.7, .42], [0, 0, 0], false)
      this.instance(box, this.materials.metalDark, [x, top + 2.76, siteZ], [.5, .12, .5], [0, 0, 0], false)
    }
    this.instance(box, this.materials.timberDark, [28, top + 2.65, siteZ], [9, .36, .38], [0, 0, 0], false)
    this.instance(box, this.materials.timberDark, [28, top + .24, siteZ], [8.8, .28, .34], [0, 0, 0], false)
    this.instance(box, this.materials.timberWarm, [28, top + 2.87, siteZ], [9.6, .12, 1.1], [0, 0, 0], false)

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

    const signMat = new MeshStandardMaterial({
      map: texture,
      roughness: 0.72,
      metalness: 0.1,
    })
    const signMesh = new Mesh(new PlaneGeometry(8.1, 2.25), signMat)
    signMesh.name = 'JINDEV touge monument sign'
    signMesh.position.set(28, top + 1.45, siteZ - .22)
    signMesh.rotation.y = Math.PI
    this.root.add(signMesh)

    // A small timber terrace off the footpath, with the path itself kept open.
    this.instance(box, this.materials.stoneBase, [24.5, -.007, 57.55], [4.1, .146, 2.8], [0, 0, 0], false)
    for (let i = 0; i < 11; i++) {
      this.instance(box, this.materials.timberWarm, [24.5, .105, 56.32 + i * .247],
        [4.06, .082, .24], [0, 0, 0], false)
    }
    this.solids.push({ name: 'JINDEV timber terrace', kind: 'secondary', x: 24.5, z: 57.55, y: .03,
      width: 4.1, depth: 2.8, height: .23, yaw: 0 })
    const lookoutBenches: [number, number, number, number][] = [
      [27.5, -.08, 55.5, Math.PI],
      [33.7, -.08, 55.8, Math.PI],
      [24.5, .146, 57.5, Math.PI * .75],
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
    for (const [tx, tz, tyaw] of [[27.15, 52.5, Math.PI * 0.95], [33.5, 52.6, Math.PI * 0.92]] as const) {
      // Base post
      this.instance(cyl, this.materials.metalDark, [tx, .47, tz], [0.1, 1.1, 0.1], [0, 0, 0], false)
      // Mount head & binocular barrels
      this.instance(box, this.materials.metalDark, [tx, 1.04, tz], [0.28, 0.22, 0.32], [-0.15, tyaw, 0], false)
      for (const sign of [-1, 1]) {
        this.instance(cyl, this.materials.metalDark, [tx + sign * 0.09, 1.07, tz - 0.08], [0.065, 0.42, 0.065], [Math.PI * 0.45, tyaw, 0], false)
      }
    }

    // Keep a clear entrance between the retaining runs and the path.
    for (const [x, z, width, yaw] of [[24.6, 53.9, 5.2, -.13], [34.5, 54.4, 3.6, .19]] as const) {
      this.instance(box, this.materials.stoneBase, [x, .29, z], [width, .74, .43], [0, yaw, 0], false)
      this.instance(box, this.materials.graniteMoss, [x, .68, z], [width + .08, .12, .5], [0, yaw, 0], false)
      this.solids.push({ name: 'JINDEV lookout retaining wall', kind: 'wall', x, z, y: .32, width, depth: .43, height: .8, yaw })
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

}
