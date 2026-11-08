import { roadsideClear } from './WorldIntegrity.ts'
import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, MeshStandardMaterial, Object3D, Vector3 } from 'three'
import { riverDistance, riverPoints, type RoadLoop } from './RoadLoop.ts'
import type { Plot, Solid } from './NeighborhoodLayout.ts'
import type { RoadNetwork } from './RoadNetwork.ts'

/** Batched street furniture with separate obstacle bounds for utility poles. */
export class DioramaDetails {
  readonly root = new Group()
  readonly solids: Solid[] = []
  private box = new BoxGeometry(1, 1, 1)
  private cylinder = new CylinderGeometry(1, 1, 1, 12)
  private dummy = new Object3D()
  private batches = new Map<string, { geometry: BufferGeometry; material: MeshStandardMaterial; matrices: Matrix4[]; shadow: boolean }>()
  private palette = {
    stone: new MeshStandardMaterial({ color: 0x888f80, roughness: .95 }),
    dark: new MeshStandardMaterial({ color: 0x354447, roughness: .76 }),
    cream: new MeshStandardMaterial({ color: 0xe5ddc8, roughness: .85 }),
    teal: new MeshStandardMaterial({ color: 0x236b70, roughness: .65 }),
    coral: new MeshStandardMaterial({ color: 0xd78b63, roughness: .8 }),
    green: new MeshStandardMaterial({ color: 0x477e39, roughness: 1 }),
    lime: new MeshStandardMaterial({ color: 0x739c42, roughness: 1 }),
    glass: new MeshStandardMaterial({ color: 0x396571, roughness: .22, metalness: .32 }),
    yellow: new MeshStandardMaterial({ color: 0xe9be55, roughness: .7 }),
    marking: new MeshStandardMaterial({ color: 0xf4eacf, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    coping: new MeshStandardMaterial({ color: 0xa8aea3, roughness: .92 }),
    riverStone: new MeshStandardMaterial({ color: 0x5e6358, roughness: .94 }),
    reeds: new MeshStandardMaterial({ color: 0x486b36, roughness: .98 }),
    canalRail: new MeshStandardMaterial({ color: 0x2d4837, roughness: .65 }),
  }
  constructor(road: RoadLoop, plots:readonly Plot[], network?: RoadNetwork) {
    this.root.name = 'Japanese streets / shared visual details'
    this.streets(road,plots,network); this.banks(road); this.flush()
  }
  private add(geometry: BufferGeometry, material: MeshStandardMaterial, p: number[], scale: number[], yaw = 0, shadow = false, tilt = 0) {
    const key = geometry.uuid + material.uuid + shadow
    let batch = this.batches.get(key)
    if (!batch) { batch = { geometry, material, matrices: [], shadow }; this.batches.set(key, batch) }
    this.dummy.position.set(p[0]!, p[1]!, p[2]!); this.dummy.scale.set(scale[0]!, scale[1]!, scale[2]!)
    this.dummy.rotation.set(tilt, yaw, 0); this.dummy.updateMatrix(); batch.matrices.push(this.dummy.matrix.clone())
  }
  private block(p: number[], scale: number[], material = this.palette.stone, yaw = 0, shadow = false) { this.add(this.box, material, p, scale, yaw, shadow) }
  private streets(road: RoadLoop, plots:readonly Plot[], network?: RoadNetwork) {
    const occupied=(x:number,y:number,z:number)=>plots.some(p=>{const dx=x-p.x,dz=z-p.z;return y<p.height+1.3&&Math.abs(dx*Math.cos(p.yaw)-dz*Math.sin(p.yaw))<p.width/2+.8&&Math.abs(dx*Math.sin(p.yaw)+dz*Math.cos(p.yaw))<p.depth/2+1.3})
    const polePositions: Vector3[] = [], wireVertices: number[] = []
    // A single coherent utility circuit, interrupted at the bridge instead of crossing its deck.
    for (let d = 8; d < road.length; d += 21) {
      const s = road.sample(d / road.length)
      if (Math.abs(d - road.bridgeProgress * road.length) < 28) continue
      const side = new Vector3(s.tangent.z, 0, -s.tangent.x).normalize(), p = s.position.clone().addScaledVector(side, -6.5)
      if (!roadsideClear(network ?? road,p.x,p.z,1.4) || riverDistance(p.x, p.z) < 8 || [-1.4,0,1.4].some(dx=>occupied(p.x+dx,0,p.z))) continue
      p.y = -.08
      polePositions.push(p)
      this.solids.push({ name: 'Main street utility pole', kind: 'trunk', x: p.x, y: p.y + 3.9, z: p.z,
        width: .21, height: 7.8, depth: .21, yaw: 0 })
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
      if(Array.from({length:33},(_,j)=>j/32).some(t=>[-.7,0,.7].some(offset=>occupied(a.x+(b.x-a.x)*t+offset,a.y+(b.y-a.y)*t+7.3-Math.sin(t*Math.PI)*.55,a.z+(b.z-a.z)*t))))continue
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
        if (network && (network.nearJunction(road, s.progress, 9) ||
          sign === -1 && s.progress > network.turnout.start && s.progress < network.turnout.end)) continue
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
  private banks(road: RoadLoop) {
    // Tiered Japanese canal revetments: lower water wall with drainage weep holes,
    // upper stone block revetment, and top coping rim.
    const normal = (a: readonly number[], b: readonly number[]) => new Vector3(b[1]! - a[1]!, 0, a[0]! - b[0]!).normalize()
    for (const side of [-1, 1]) {
      const bank = riverPoints.map((p, i) => {
        const before = normal(riverPoints[Math.max(0, i - 1)]!, riverPoints[i === 0 ? 1 : i]!)
        const after = normal(riverPoints[i === riverPoints.length - 1 ? i - 1 : i]!, riverPoints[Math.min(riverPoints.length - 1, i + 1)]!)
        const bisector = before.clone().add(after).normalize()
        const offset = 5.2 / bisector.dot(before)
        return new Vector3(p[0], 0, p[1]).addScaledVector(bisector, side * offset)
      })
      for (let i = 1; i < bank.length; i++) {
        const a = bank[i - 1]!, b = bank[i]!, delta = b.clone().sub(a)
        const length = delta.length(), count = Math.ceil(length / 2.8), yaw = Math.atan2(delta.x, delta.z)
        const step = length / count
        for (let j = 0; j < count; j++) {
          const t = (j + .5) / count
          const p = a.clone().lerp(b, t)
          // Lower revetment wall rising from canal bed
          this.block([p.x, -0.88, p.z], [.68, .65, step + .02], this.palette.stone, yaw)
          // Upper stone revetment terrace
          this.block([p.x, -0.32, p.z], [.76, .55, step + .02], this.palette.coping, yaw)
          // Top stone coping rim
          this.block([p.x, -0.02, p.z], [.54, .14, step + .02], this.palette.coping, yaw)
          // Drainage weeping hole (suinuki-ana) every 3 segments
          if (j % 3 === 1) {
            const out = new Vector3(-delta.z, 0, delta.x).normalize().multiplyScalar(side * 0.36)
            this.block([p.x + out.x, -0.72, p.z + out.z], [.12, .12, .18], this.palette.dark, yaw)
          }
          // Inset service rail follows the same miter points as the coping.
          // The continuous outer safety fence remains the physical boundary.
          if (roadsideClear(road,p.x,p.z,step / 2,.1)) {
            if (j % 2 === 0) this.block([p.x, .45, p.z], [.08, .9, .08], this.palette.canalRail, yaw)
            for (const ry of [.35, .82]) {
              this.block([p.x, ry, p.z], [.05, .05, step + .025], this.palette.canalRail, yaw)
            }
          }
        }
        // Traditional stone water access steps (gangi) at scenic canal locations
        if ((i === 2 || i === 4) && side === -1) {
          const mid = a.clone().lerp(b, 0.5)
          const inDir = new Vector3(delta.z, 0, -delta.x).normalize()
          for (let s = 0; s < 5; s++) {
            const stepPos = mid.clone().addScaledVector(inDir, s * 0.42)
            this.block([stepPos.x, -0.15 - s * 0.22, stepPos.z], [1.4, .2, .45], this.palette.stone, yaw)
          }
        }
      }
    }
    // Riverbed natural stones and boulder clusters emerging from the shallow canal water
    const riverStones: [number, number, number, number, number][] = [
      [52, -1.05, 14, 1.2, 0.8],
      [56, -1.02, 28, 1.4, 0.9],
      [54, -0.98, 45, 1.1, 0.7],
      [55, -1.04, 62, 1.3, 1.0],
      [59, -1.02, 85, 1.5, 0.9],
      [64, -1.06, 98, 1.2, 0.8],
    ]
    for (const [sx, sy, sz, scale, yaw] of riverStones) {
      this.block([sx, sy, sz], [scale * 1.1, 0.45, scale * 0.85], this.palette.riverStone, yaw)
      this.block([sx + 0.5, sy - 0.08, sz + 0.3], [scale * 0.6, 0.3, scale * 0.5], this.palette.riverStone, yaw + 1.2)
      // Water reeds cluster beside river stones
      this.block([sx - 0.4, sy + 0.25, sz - 0.3], [0.35, 0.7, 0.35], this.palette.reeds, yaw)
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
