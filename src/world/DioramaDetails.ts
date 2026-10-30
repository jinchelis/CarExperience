import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, MeshStandardMaterial, Object3D, SphereGeometry, TorusGeometry, Vector3 } from 'three'
import { riverDistance, riverPoints, type RoadLoop } from './RoadLoop.ts'

/** Visual-only street furniture. Shared instances never enter the suspension collision world. */
export class DioramaDetails {
  readonly root = new Group()
  private box = new BoxGeometry(1, 1, 1)
  private sphere = new SphereGeometry(1, 12, 8)
  private cylinder = new CylinderGeometry(1, 1, 1, 12)
  private wheel = new TorusGeometry(.32, .035, 6, 20)
  private dummy = new Object3D()
  private batches = new Map<string, { geometry: BufferGeometry; material: MeshStandardMaterial; matrices: Matrix4[]; shadow: boolean }>()
  private palette = {
    stone: new MeshStandardMaterial({ color: 0xb4b8ad, roughness: .95 }),
    dark: new MeshStandardMaterial({ color: 0x354447, roughness: .76 }),
    cream: new MeshStandardMaterial({ color: 0xe5ddc8, roughness: .85 }),
    teal: new MeshStandardMaterial({ color: 0x236b70, roughness: .65 }),
    coral: new MeshStandardMaterial({ color: 0xd78b63, roughness: .8 }),
    green: new MeshStandardMaterial({ color: 0x477e39, roughness: 1 }),
    lime: new MeshStandardMaterial({ color: 0x739c42, roughness: 1 }),
    glass: new MeshStandardMaterial({ color: 0x396571, roughness: .22, metalness: .32 }),
    yellow: new MeshStandardMaterial({ color: 0xe9be55, roughness: .7 }),
    marking: new MeshStandardMaterial({ color: 0xf4eacf, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
  }
  constructor(road: RoadLoop) {
    this.root.name = 'Japanese streets / shared visual details'
    this.streets(road); this.store(); this.banks(road); this.gardens(); this.flush()
  }
  private add(geometry: BufferGeometry, material: MeshStandardMaterial, p: number[], scale: number[], yaw = 0, shadow = false, tilt = 0) {
    const key = geometry.uuid + material.uuid + shadow
    let batch = this.batches.get(key)
    if (!batch) { batch = { geometry, material, matrices: [], shadow }; this.batches.set(key, batch) }
    this.dummy.position.set(p[0]!, p[1]!, p[2]!); this.dummy.scale.set(scale[0]!, scale[1]!, scale[2]!)
    this.dummy.rotation.set(tilt, yaw, 0); this.dummy.updateMatrix(); batch.matrices.push(this.dummy.matrix.clone())
  }
  private block(p: number[], scale: number[], material = this.palette.stone, yaw = 0, shadow = false) { this.add(this.box, material, p, scale, yaw, shadow) }
  private shrub(x: number, z: number, size = .7) {
    this.add(this.sphere, this.palette.green, [x, size * .65, z], [size, size * .8, size * .8])
    this.add(this.sphere, this.palette.lime, [x + size * .3, size * .8, z + .1], [size * .65, size * .6, size * .65])
  }
  private planter(x: number, z: number) {
    this.block([x, .22, z], [1.1, .5, .65], this.palette.coral)
    this.shrub(x, z, .55)
  }
  private gardens() {
    // A pocket garden fills the interior block without crowding the river habitat reservation.
    this.block([31, -.025, -1], [13, .04, 1.25], this.palette.stone)
    this.block([31, -.025, -1], [1.25, .04, 14], this.palette.stone)
    for (const z of [-5, 3]) {
      this.block([28, .5, z], [2.4, .12, .65], this.palette.coral)
      this.block([28, .85, z + .32], [2.4, .55, .09], this.palette.coral)
      for (const x of [27.1, 28.9]) this.block([x, .24, z], [.12, .48, .52], this.palette.dark)
      this.planter(34, z)
    }
    // Low clipped hedges frame plots and protect clear views of the road.
    for (const [x, z, count, alongZ] of [[-18, 7, 8, 1], [-18, 23, 8, 1], [18, 3, 8, 1], [18, 23, 7, 1], [35, 21, 10, 0], [83, 6, 7, 0], [28, -39, 10, 0]]) {
      for (let i = 0; i < count!; i++) this.shrub(x! + (alongZ ? 0 : i * .8), z! + (alongZ ? i * .8 : 0), .65)
    }
  }
  private streets(road: RoadLoop) {
    const polePositions: Vector3[] = [], wireVertices: number[] = []
    // A single coherent utility circuit, interrupted at the bridge instead of crossing its deck.
    for (let d = 8; d < road.length; d += 21) {
      const s = road.sample(d / road.length)
      if (s.bridge) continue
      const side = new Vector3(s.tangent.z, 0, -s.tangent.x).normalize(), p = s.position.clone().addScaledVector(side, -6.1)
      if (riverDistance(p.x, p.z) < 8) continue
      polePositions.push(p)
      this.add(this.cylinder, this.palette.stone, [p.x, p.y + 3.9, p.z], [.105, 7.8, .105])
      this.block([p.x, p.y + 7.05, p.z], [1.8, .12, .12], this.palette.dark)
      this.block([p.x, p.y + 6.1, p.z], [.35, .65, .3], this.palette.dark)
      for (const dx of [-.7, 0, .7]) this.add(this.cylinder, this.palette.cream, [p.x + dx, p.y + 7.2, p.z], [.065, .22, .065])
      // Small lamp arm; the fixture is unlit in canonical Bright Day.
      this.block([p.x + .6, p.y + 5.8, p.z], [1.2, .08, .09], this.palette.dark)
      this.block([p.x + 1.1, p.y + 5.75, p.z], [.45, .1, .23], this.palette.cream)
    }
    for (let i = 1; i < polePositions.length; i++) {
      const a = polePositions[i - 1]!, b = polePositions[i]!
      if (a.distanceTo(b) > 32) continue
      for (const offset of [-.7, 0, .7]) for (let j = 0; j < 16; j++) for (const t of [j / 16, (j + 1) / 16]) {
        wireVertices.push(a.x + (b.x - a.x) * t + offset, a.y + (b.y - a.y) * t + 7.3 - Math.sin(t * Math.PI) * .55, a.z + (b.z - a.z) * t)
      }
    }
    const wires = new BufferGeometry(); wires.setAttribute('position', new Float32BufferAttribute(wireVertices, 3))
    const lines = new LineSegments(wires, new LineBasicMaterial({ color: 0x394950 })); lines.name = 'Connected sagging utility wires'; this.root.add(lines)
    // Narrow curb joints, drains and delineators follow the authored road elevation exactly.
    for (let d = 0; d < road.length; d += 4) {
      const s = road.sample(d / road.length), yaw = Math.atan2(s.tangent.x, s.tangent.z)
      const side = new Vector3(s.tangent.z, 0, -s.tangent.x).normalize()
      for (const sign of [-1, 1]) {
        const p = s.position.clone().addScaledVector(side, sign * 4.12)
        this.block([p.x, p.y + .025, p.z], [.19, .07, 1.1], this.palette.stone, yaw)
        if (d % 16 === 0) this.block([p.x, p.y + .065, p.z], [.24, .02, .5], this.palette.dark, yaw)
      }
    }
    // Two understated zebra crossings near the store and the residential return.
    for (const progress of [.065, .88]) {
      const s = road.sample(progress), side = new Vector3(s.tangent.z, 0, -s.tangent.x).normalize()
      for (let x = -3.2; x <= 3.2; x += .95) {
        const p = s.position.clone().addScaledVector(side, x)
        this.block([p.x, p.y + .017, p.z], [.52, .014, 2.2], this.palette.marking, Math.atan2(s.tangent.x, s.tangent.z))
      }
    }
  }
  /** Local frontage coordinates: front normal points toward the street. */
  frontage(x: number, z: number, yaw: number, index: number) {
    const place = (px: number, y: number, pz: number, sx: number, sy: number, sz: number, mat = this.palette.cream) => {
      this.block([x + px * Math.cos(yaw) + pz * Math.sin(yaw), y, z - px * Math.sin(yaw) + pz * Math.cos(yaw)], [sx, sy, sz], mat, yaw)
    }
    // Balcony rail, slim slats, air-conditioning unit and a compact property wall.
    place(0, 2.65, 3.65, 3.2, .16, .95, this.palette.dark)
    place(0, 3.25, 4.04, 3.2, .09, .09, this.palette.dark)
    for (let i = -1.5; i <= 1.5; i += .3) place(i, 2.96, 4.04, .045, .55, .045, this.palette.dark)
    place(2.3, 1.1, 3.4, .8, .55, .35)
    for (let i = 0; i < 4; i++) place(2.3, .96 + i * .09, 3.59, .62, .025, .02, this.palette.dark)
    place(-4.25, .48, .3, .16, .95, 6.6, this.palette.stone)
    place(4.25, .48, .3, .16, .95, 6.6, this.palette.stone)
    place(-2.4, .45, 4.6, 3.5, .9, .16, this.palette.stone)
    place(-2.4, 1.05, 4.6, 3.5, .18, .24, this.palette.dark)
    const px = x - 3 * Math.cos(yaw) + 4 * Math.sin(yaw), pz = z + 3 * Math.sin(yaw) + 4 * Math.cos(yaw)
    this.planter(px, pz)
    if (index % 3 === 0) { place(-1.3, 1.95, 3.7, 2.2, .2, 1.1, this.palette.coral) }
  }
  private store() {
    // Recessed glazing overlays the existing shell; the interior remains a simple dark panel.
    this.block([-5.9, 1.55, 25], [.08, 2.1, 6.3], this.palette.glass)
    for (const z of [22, 24, 26, 28]) this.block([-5.82, 1.55, z], [.08, 2.1, .065], this.palette.cream)
    this.block([-5.75, .52, 25], [.18, .32, 6.4], this.palette.teal)
    this.block([-5.55, 2.65, 25], [1.3, .15, 7.7], this.palette.teal, 0, true)
    for (const z of [21.35, 28.65]) this.block([-4.95, 1.35, z], [.09, 2.6, .09], this.palette.dark)
    this.planter(-4.6, 20.7); this.planter(-4.6, 28.9)
    // Vending machine display and individual bright cans, with shared materials.
    this.block([-5.06, 1.2, 30], [.025, 1.15, .75], this.palette.glass)
    for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) this.block([-5.03, .82 + row * .32, 29.72 + col * .18], [.035, .19, .09], col % 2 ? this.palette.cream : this.palette.yellow)
    this.block([-5.02, .43, 30], [.03, .12, .6], this.palette.dark)
    // Compact bicycle beside the shop, two shared torus wheels and simple frame bars.
    for (const z of [18.9, 20]) this.add(this.wheel, this.palette.dark, [-5.4, .35, z], [1, 1, 1], Math.PI / 2)
    this.block([-5.4, .62, 19.45], [.045, .045, .95], this.palette.teal)
    this.block([-5.4, .7, 19.35], [.045, .65, .045], this.palette.teal)
    this.block([-5.4, 1.02, 19.35], [.2, .07, .25], this.palette.dark)
    this.block([-5.4, .75, 20], [.045, .85, .045], this.palette.dark)
    this.block([-5.4, 1.15, 20], [.48, .04, .04], this.palette.dark)
    for (const z of [22, 27.7]) { this.add(this.cylinder, this.palette.dark, [-3.95, .4, z], [.055, .8, .055]); this.add(this.cylinder, this.palette.yellow, [-3.95, .7, z], [.06, .12, .06]) }
  }
  private banks(road: RoadLoop) {
    for (let i = 1; i < riverPoints.length; i++) {
      const a = riverPoints[i - 1]!, b = riverPoints[i]!, dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz)
      const yaw = Math.atan2(dx, dz)
      for (let d = 0; d < length; d += 1.8) for (const side of [-1, 1]) {
        const x = a[0] + dx * d / length + dz / length * side * 5.2, z = a[1] + dz * d / length - dx / length * side * 5.2
        this.block([x, -1.03, z], [.7, .6, 1.65], this.palette.stone, yaw)
        const bx = x + dz / length * side * 3, bz = z - dx / length * side * 3
        if (road.nearest(new Vector3(bx, 0, bz)).position.distanceTo(new Vector3(bx, 0, bz)) > 7) this.shrub(bx, bz, .55 + .2 * Math.sin(d))
      }
    }
    // Small bridge end posts, retaining walls and reflectors, outside the drivable ribbon.
    for (const d of [-14, 14]) {
      const s = road.sample(road.bridgeProgress + d / road.length), side = new Vector3(s.tangent.z, 0, -s.tangent.x).normalize()
      for (const sign of [-1, 1]) {
        const p = s.position.clone().addScaledVector(side, sign * 5.15)
        this.block([p.x, p.y + .55, p.z], [.55, 1.1, .55], this.palette.stone, 0, true)
        this.block([p.x, p.y + 1.14, p.z], [.65, .12, .65], this.palette.dark)
      }
    }
  }
  /** Flush once more after imported building frontages have been added. */
  flush() {
    for (const batch of this.batches.values()) {
      const mesh = new InstancedMesh(batch.geometry, batch.material, batch.matrices.length)
      batch.matrices.forEach((m, i) => mesh.setMatrixAt(i, m)); mesh.computeBoundingSphere()
      mesh.castShadow = batch.shadow; mesh.receiveShadow = true; mesh.name = 'Instanced street details'; this.root.add(mesh)
    }
    this.batches.clear()
  }
}
