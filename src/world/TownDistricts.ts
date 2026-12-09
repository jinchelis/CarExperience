import { Box3, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, ExtrudeGeometry, Group, IcosahedronGeometry, InstancedMesh, LineBasicMaterial, LineSegments, LOD, Matrix4, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, Shape, SRGBColorSpace, Float32BufferAttribute, Vector3 } from 'three'
import { localPoint } from './NeighborhoodLayout.ts'
import { floorHeight, inFootprint, type TownBuilding, type TownLayout } from './TownLayout.ts'

type Site = { x: number; z: number; yaw: number }
type Finish = 'plaster' | 'glass' | 'litGlass' | 'metal' | 'ground' | 'plant'
interface TownBatch { geometry: BufferGeometry; material: MeshStandardMaterial; shadow: boolean; matrices: Matrix4[]; colors: number[] }

function profile(points: readonly (readonly [number, number])[]) {
  const shape = new Shape()
  points.forEach(([x, y], i) => i ? shape.lineTo(x, y) : shape.moveTo(x, y))
  shape.closePath()
  return new ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).translate(0, 0, -.5)
}

/** Original modular architecture and street furniture. Batches are culled by block. */
export class TownDistricts {
  readonly root = new Group()
  private box = new BoxGeometry(1, 1, 1)
  private pole = new CylinderGeometry(.5, .5, 1, 10)
  private shrub = new IcosahedronGeometry(1, 1)
  private gable = profile([[-.5, 0], [.5, 0], [0, 1]])
  private shed = profile([[-.5, 0], [.5, 0], [.5, 1], [-.5, .15]])
  private finishes: Record<Finish, MeshStandardMaterial> = {
    plaster: new MeshStandardMaterial({ roughness: .87 }),
    glass: new MeshStandardMaterial({ roughness: .32, metalness: .2 }),
    litGlass: new MeshStandardMaterial({ roughness: .32, metalness: .2, emissive: 0xffc47c, emissiveIntensity: 0 }),
    metal: new MeshStandardMaterial({ roughness: .67 }),
    ground: new MeshStandardMaterial({ roughness: 1 }),
    plant: new MeshStandardMaterial({ roughness: 1 }),
  }
  private batches = new Map<string, TownBatch>()
  private dummy = new Object3D()

  constructor(layout: TownLayout) {
    this.root.name = 'Aoba, Market Lane, Sakura Canal and JINDEV turnout'
    layout.buildings.forEach(building => this.building(building))
    this.street(layout)
    this.marketShelters(layout)
    this.flush()
  }

  setNight(amount: number) { this.finishes.litGlass.emissiveIntensity = amount * .94 }

  private shape(site: Site, x: number, y: number, z: number, width: number, height: number, depth: number,
    color: number, finish: Finish = 'plaster', shadow = false, geometry: BufferGeometry = this.box, tilt = 0, pitch = 0) {
    const p = localPoint(site, x, z)
    const key = [Math.floor(site.x / 42), Math.floor(site.z / 42), geometry.id, finish, shadow].join('/')
    let batch = this.batches.get(key)
    if (!batch) {
      batch = { geometry, material: this.finishes[finish], shadow, matrices: [], colors: [] }
      this.batches.set(key, batch)
    }
    this.dummy.position.set(p.x, y, p.z)
    this.dummy.rotation.set(pitch, site.yaw, tilt, 'YXZ')
    this.dummy.scale.set(width, height, depth)
    this.dummy.updateMatrix()
    batch.matrices.push(this.dummy.matrix.clone())
    batch.colors.push(color)
  }

  private window(site: Site, x: number, y: number, z: number, width: number, height: number) {
    this.shape(site, x, y, z, width + .14, height + .13, .12, 0x434c4b)
    const occupied = Math.sin(site.x * 11.7 + site.z * 3.1 + x * 7.3 + y * 5.9 + site.yaw * 15) > -.32
    this.shape(site, x, y, z + .067, width, height, .03, 0x66858e, occupied ? 'litGlass' : 'glass')
    this.shape(site, x, y, z + .094, .035, height, .03, 0xb5bbb1, 'metal')
  }

  private building(site: TownBuilding) {
    const { width: w, depth: d, floors, style, color, name } = site
    const h = floors * floorHeight
    const wood = style === 'shed' ? 0x594438 : 0x735b48
    // Varied authentic Japanese roof materials: charcoal kuro-kawara, sekishu terracotta, bronze metal seam
    const roofColors = [0x25282c, 0x76392a, 0x384136, 0x484d52, 0x323538]
    const hash = name.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0)
    const roof = roofColors[hash % roofColors.length]!
    this.shape(site, 0, h / 2, 0, w, h, d, color, 'plaster', true)
    this.shape(site, 0, .18, 0, w + .08, .36, d + .08, 0x9f9f91)
    for (const turn of [0, 1, 2, 3]) {
      const wall = { ...site, yaw: site.yaw + turn * Math.PI / 2 }
      const span = turn % 2 ? d : w, face = (turn % 2 ? w : d) / 2
      for (let floor = turn === 0 ? 1 : 0; floor < floors; floor++) {
        const y = floor * floorHeight + 1.55
        for (const sign of [-1, 1]) this.window(wall, sign * span * .23, y, face, span * (style === 'terrace' ? .35 : .27), 1.18)
        if (turn === 0 && (style === 'terrace' || floor === 1 && style !== 'shop')) {
          this.shape(wall, 0, y - .83, face + .48, w * .84, .14, 1.1, 0xc7c7bc)
          this.shape(wall, 0, y - .34, face + .99, w * .84, .81, .05, 0x485b5c, 'metal')
          this.shape(wall, 0, y + .08, face + 1.02, w * .87, .06, .09, 0xbcc4b9, 'metal')
          for (const sign of [-1, 1]) this.shape(wall, sign * w * .42, y - .35, face + .5, .06, .79, 1, 0x485b5c, 'metal')
        }
      }
      this.shape(wall, -span / 2 + .15, h / 2, face + .065, .12, h, .09, wood)
    }
    if (style === 'shop') this.shop(site)
    else {
      this.shape(site, -w * .27, 1.11, d / 2 + .05, 1.03, 2.14, .16, wood)
      this.shape(site, -w * .27, 2.34, d / 2 + .35, 1.65, .1, .82, roof)
      this.shape(site, w * .23, 1.05, d / 2 + .03, w * .43, 2.1, .13, 0x697c78, 'metal')
      for (let y = .24; y < 2; y += .22) this.shape(site, w * .23, y, d / 2 + .105, w * .425, .025, .027, 0xb0b6a7, 'metal')
      this.shape(site, -w * .23, .65, d / 2 + 1.95, w * .45, .055, .23, 0xc4b9a1)
      for (const z of [-.3, .4, 1.12]) this.shape(site, -w / 2 - .38, .31, z, .37, .43, .36, 0x70894e, 'plant', false, this.shrub)
    }
    if (style === 'gable') {
      const run = (w + .65) / 2, rise = 1.2, angle = Math.atan2(rise, run)
      this.shape(site, 0, h, 0, w, rise, d, color, 'plaster', false, this.gable)
      for (const side of [-1, 1]) {
        this.shape(site, side * run / 2, h + rise / 2 + .09, 0, Math.hypot(run, rise), .17, d + .85, roof, 'metal', true, this.box, -side * angle)
        for (let z = -d / 2; z <= d / 2; z += .42) this.shape(site, side * run / 2, h + rise / 2 + .19, z, Math.hypot(run, rise), .03, .055, 0x24282c, 'metal', false, this.box, -side * angle)
        this.shape(site, side * run, h + .04, 0, .13, .11, d + .94, 0x222629, 'metal')
      }
      this.shape(site, 0, h + rise + .18, 0, .18, .13, d + .88, roof)
    } else if (style === 'shed') {
      const rise = 1.08
      this.shape(site, 0, h, 0, w, rise, d, color, 'plaster', false, this.shed)
      this.shape(site, 0, h + rise * .575 + .09, 0, w + .83, .18, d + .88, roof, 'metal', true, this.box, Math.atan2(rise * .85, w))
      this.shape(site, -w / 2, h + .16, 0, .14, .12, d + .9, 0x252a2c, 'metal')
    } else {
      this.shape(site, 0, h + .08, 0, w + .45, .21, d + .45, roof, 'metal', true)
      for (const side of [-1, 1]) {
        this.shape(site, 0, h + .36, side * d / 2, w + .34, .36, .16, color)
        this.shape(site, side * w / 2, h + .36, 0, .16, .36, d + .34, color)
      }
      this.shape(site, w * .2, h + .51, -d * .26, 1.42, .77, 1.32, 0x9aa7a1, 'metal')
    }
  }

  private shop(site: TownBuilding) {
    const w = site.width, face = site.depth / 2
    const accent = site.name === 'Hana Coffee' ? 0x8a4533 : site.name === 'Kome Pantry' ? 0x486445 : 0x2d5a6b
    for (const x of [-w * .3, 0, w * .3]) this.window(site, x, 1.45, face, w * .25, 1.98)
    this.shape(site, 0, 2.64, face + .07, w + .05, .64, .15, accent)
    this.label(site, 0, 2.67, face + .156, w * .92, .53, site.sign!, '#eee4cb', `#${accent.toString(16)}`)
    // Japanese hanging Noren fabric curtain above shop doorway
    this.shape(site, 0, 1.92, face + .12, w * .48, .42, .04, accent)
    for (let i = 0; i < 12; i++) {
      const x = (i - 5.5) * w / 12
      this.shape(site, x, 2.25, face + .61, w / 12 + .012, .12, 1.04, i % 2 ? accent : 0xded1ac)
      this.shape(site, x, 2.15, face + 1.12, w / 12 + .012, .18, .06, i % 2 ? accent : 0xded1ac)
    }
    for (const side of [-1, 1]) this.planter(site, side * w * .41, face + 1.62)
    this.shape(site, 0, .65, face + 1.95, .65, 1.3, .1, 0x52423b, 'metal')
    this.label(site, 0, .83, face + 2.01, .55, .66, '営業中 OPEN', '#e8dabc', '#514434')
  }

  private label(site: Site, x: number, y: number, z: number, width: number, height: number, title: string, ink: string, color: string) {
    const canvas = document.createElement('canvas')
    canvas.width = 384; canvas.height = 96
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = color; ctx.fillRect(0, 0, 384, 96)
    ctx.fillStyle = ink; ctx.font = 'bold 38px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText(title, 192, 48, 354)
    const map = new CanvasTexture(canvas)
    map.colorSpace = SRGBColorSpace
    const mesh = new Mesh(new PlaneGeometry(width, height), new MeshStandardMaterial({ map, roughness: .86 }))
    const p = localPoint(site, x, z)
    mesh.name = title
    mesh.position.set(p.x, y, p.z); mesh.rotation.y = site.yaw
    this.root.add(mesh)
  }

  private planter(site: Site, x: number, z: number) {
    this.shape(site, x, .055, z, .95, .28, .53, 0x987968, 'ground')
    for (const t of [-.29, 0, .3]) this.shape(site, x + t, .255, z, .23, .25, .23, t ? 0x6d924d : 0x8ca353, 'plant', false, this.shrub)
  }

  private marketShelters(layout: TownLayout) {
    const bus = layout.busShelter, bicycle = layout.bicycleShelter
    for (const [site, span, ceiling] of [[bus, 4.48, 2.46], [bicycle, 3.56, 2.28]] as const) {
      this.shape(site, 0, -.015, .16, span + .8, .12, 2.45, 0xa29b87, 'ground')
      this.shape(site, 0, ceiling + .03, 0, span + .38, .13, 1.76, 0x435851, 'metal')
      for (const x of [-span / 2, span / 2]) for (const z of [-.62, .62]) {
        this.shape(site, x, ceiling / 2, z, .12, ceiling, .12, 0x405b56, 'metal')
      }
      this.shape(site, 0, ceiling - .083, .19, span * .57, .065, .12, 0xd9d7bd, 'litGlass')
    }
    this.shape(bus, 0, .52, -.28, 3.6, .09, .38, 0x8e684c)
    this.shape(bus, 0, 1.3, -.67, 4.14, 1.75, .05, 0x7e9ca4, 'glass')
    this.shape(bus, 0, 2.27, .67, 4.25, .29, .08, 0x3d6367, 'metal')
    this.label(bus, 0, 2.27, .718, 4.14, .25, 'MARKET LANE  /  市場通り', '#f5edd3', '#345e63')
    this.shape(bus, -1.33, 1.37, -.632, .52, .61, .04, 0xd5c5a3)
    for (const x of [-1.16, -.58, 0, .58, 1.16]) {
      for (const z of [-.34, .18]) this.shape(bicycle, x, .20, z, .07, .43, .08, 0x6d7970, 'metal')
      this.shape(bicycle, x, .41, -.08, .07, .07, .6, 0x6d7970, 'metal')
    }
    for (const rail of layout.hillsideGuardrail) {
      this.shape(rail, 0, rail.y - .19, -.81, .12, 1.22, .12, 0x4e5650, 'metal')
      this.shape(rail, 0, rail.y + .26, 0, .15, .18, rail.depth + .03, 0xb3b7a5, 'metal', false, this.box, 0, rail.pitch)
    }
  }

  private street(layout: TownLayout) {
    for (const p of layout.secondary) {
      const path = p.name.startsWith('Sakura') || p.name.startsWith('JINDEV') || p.name.startsWith('Shop promenade')
      this.shape(p, 0, p.y, 0, p.width, p.height, p.depth, path ? 0xbfb49a : 0xb4b5a6, 'ground', false, this.box, 0, p.pitch ?? 0)
    }
    const poles = layout.solids.filter(s => s.name === 'East utility pole')
    for (const p of poles) {
      this.shape(p, 0, p.y, 0, p.width, p.height, p.depth, 0x878c7e, 'ground', false, this.pole)
      this.shape(p, 0, 5.93, 0, 1.35, .11, .13, 0x425152, 'metal')
      this.shape(p, 0, 5.44, 0, .34, .58, .35, 0x666e67, 'metal')
    }
    const wire = []
    for (let i = 1; i < poles.length; i++) {
      const a = poles[i - 1]!, b = poles[i]!
      if (Math.hypot(b.x - a.x, b.z - a.z) > 25) continue
      for (const offset of [-.5, 0, .5]) for (let j = 0; j < 12; j++) for (const t of [j / 12, (j + 1) / 12]) {
        wire.push(a.x + (b.x - a.x) * t + offset, 6.03 - .42 * Math.sin(t * Math.PI), a.z + (b.z - a.z) * t)
      }
    }
    const lines = new LineSegments(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(wire, 3)),
      new LineBasicMaterial({ color: 0x40504e }))
    this.root.add(lines)
    const mirror = layout.mirror
    this.shape(mirror, 0, 1.32, 0, .15, 2.8, .15, 0x555e57, 'metal', false, this.pole)
    this.shape(mirror, 0, 2.85, .08, .72, .11, .72, 0xb86b45, 'metal', false, this.pole, 0, Math.PI / 2)
    this.shape(mirror, 0, 2.85, .15, .63, .065, .63, 0xc5d5d7, 'glass', false, this.pole, 0, Math.PI / 2)
    for (const wall of layout.solids.filter(s => s.kind === 'wall' && !s.name.startsWith('Canal lookout rail'))) {
      const guard = wall.name.startsWith('JINDEV')
      if (guard) {
        for (const x of [-wall.width / 2, 0, wall.width / 2]) this.shape(wall, x, .46, 0, .11, .98, .13, 0x5d6259, 'metal')
        this.shape(wall, 0, .82, 0, wall.width, .24, .17, 0xabb4a4, 'metal')
      } else {
        this.shape(wall, 0, wall.y, 0, wall.width, wall.height, wall.depth, 0xa6aa99, 'ground')
        this.shape(wall, 0, .93, 0, wall.width + .11, .11, .26, 0x536561, 'metal')
      }
    }
    for (const [x, z, yaw] of layout.benches) {
      const site = { x, z, yaw }
      for (const side of [-1, 1]) this.shape(site, side * .67, .22, 0, .1, .51, .48, 0x4e5b57, 'metal')
      this.shape(site, 0, .48, 0, 1.72, .11, .57, 0x8e674b)
      this.shape(site, 0, .75, -.27, 1.72, .39, .08, 0x8e674b)
    }
    for (const [x, z, title, yaw] of [[72, 64.6, 'SAKURA CANAL', .3], [32.7, 53, 'JINDEV  ↑', Math.PI], [119, 22.4, 'AOBA  /  青葉', -Math.PI / 2]] as const) {
      const site = { x, z, yaw }
      this.shape(site, 0, .7, 0, .11, 1.5, .13, 0x596456, 'metal')
      this.shape(site, 0, 1.4, 0, 2.25, .43, .15, 0x4e6661, 'metal')
      this.label(site, 0, 1.4, .08, 2.18, .4, title, '#f1e5ca', '#4e6661')
    }
    for (const [x, z] of [[72.9, 63.9], [67.3, 72.8], [74.2, 80.8], [33.8, 55.9]] as const) {
      const site = { x, z, yaw: 0 }
      this.shape(site, 0, 1.5, 0, .16, 3.1, .16, 0x566964, 'metal', false, this.pole)
      this.shape(site, 0, 3.05, 0, .38, .42, .38, 0xd6d4ad, 'litGlass')
      this.shape(site, 0, 3.3, 0, .47, .13, .47, 0x465c55, 'metal')
    }
    // Low planting preserves sight lines from cockpit and close Miniature.
    for (const [cx, cz] of [[72, 68], [66.8, 76], [76, 84], [33, 60], [38, 63], [159, 17], [160, 32], [154, 54], [137, 58], [111, -33], [140, -35]] as const)
      for (let i = 0; i < 11; i++) {
        const angle = i * 2.4, radius = .35 * i, x = cx + Math.cos(angle) * radius, z = cz + Math.sin(angle) * radius
        if (layout.secondary.some(path => inFootprint(path, x, z, .35))) continue
        this.shape({ x, z, yaw: angle }, 0, .21 + i % 3 * .045, 0, .54, .39, .39,
          [0x759951, 0x628248, 0x9ca46d, 0xbb897d][i % 4]!, 'plant', false, this.shrub)
      }
  }

  private flush() {
    const color = new Color()
    const near = new Group(), far = new Group()
    const combined = new Map<string, TownBatch>()
    const add = (batch: TownBatch, group: Group) => {
      const mesh = new InstancedMesh(batch.geometry, batch.material, batch.matrices.length)
      batch.matrices.forEach((matrix, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, color.setHex(batch.colors[i]!)) })
      mesh.computeBoundingSphere()
      mesh.castShadow = batch.shadow; mesh.receiveShadow = true
      mesh.name = 'Town block / shared geometry'
      group.add(mesh)
    }
    for (const batch of this.batches.values()) {
      add(batch, near)
      const key = `${batch.geometry.id}/${batch.material.uuid}/${batch.shadow}`
      let wide = combined.get(key)
      if (!wide) { wide = { ...batch, matrices: [], colors: [] }; combined.set(key, wide) }
      wide.matrices.push(...batch.matrices)
      wide.colors.push(...batch.colors)
    }
    for (const batch of combined.values()) add(batch, far)
    const lod = new LOD()
    lod.position.copy(new Box3().setFromObject(near).getCenter(new Vector3()))
    near.position.copy(lod.position).negate(); far.position.copy(near.position)
    lod.addLevel(near, 0); lod.addLevel(far, 205, .1); far.visible = false
    this.root.add(lod)
    this.batches.clear()
  }
}
