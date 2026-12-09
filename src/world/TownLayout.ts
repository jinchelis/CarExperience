import { Vector3 } from 'three'
import { localPoint, type Solid } from './NeighborhoodLayout.ts'
import type { RoadNetwork } from './RoadNetwork.ts'
import { roadsideClear } from './WorldIntegrity.ts'

export interface TownBuilding {
  name: string
  x: number
  z: number
  yaw: number
  width: number
  depth: number
  floors: number
  style: 'gable' | 'shed' | 'terrace' | 'shop'
  color: number
  sign?: string
}
type Footprint = Pick<Solid, 'x' | 'z' | 'yaw' | 'width' | 'depth'>

export const floorHeight = 2.63
const pavingTop = -.073
const pavingDepth = .045
const pavingCenter = pavingTop - pavingDepth / 2
export const inFootprint = (object: Footprint, x: number, z: number, pad = 0) => {
  const dx = x - object.x, dz = z - object.z
  return Math.abs(dx * Math.cos(object.yaw) - dz * Math.sin(object.yaw)) <= object.width / 2 + pad &&
    Math.abs(dx * Math.sin(object.yaw) + dz * Math.cos(object.yaw)) <= object.depth / 2 + pad
}

export function createTownLayout(network: RoadNetwork) {
  const addresses = [
    ['Hana Coffee', -9, 34.5, 7.4, 5.6, 2, 'shop', 0xe0c4a6, 'HANA COFFEE  /  花珈琲'],
    ['Kome Pantry', -10, 44, 7.2, 5.6, 2, 'shop', 0xbcc5af, 'KOME PANTRY  /  米穀店'],
    ['Mugi Cycle Repair', 122.5, -10, 7.1, 5.4, 2, 'shop', 0xc8bdab, 'MUGI CYCLE  /  麦輪店'],
    ['Aoba Court', 128, 13, 9, 7.5, 4, 'terrace', 0xc9cbc1],
    ['Market Lane residence', 127, 1, 6.6, 6.1, 2, 'gable', 0xe0d1b5],
    ['North lane townhome', 129, 26, 7.2, 6.3, 3, 'shed', 0xb9c3bf],
    ['East corner house', 140, 15, 6.6, 6, 2, 'shed', 0xd5c2b0],
    ['Stone garden house', 140, 1, 6.4, 6.2, 2, 'gable', 0xc0c4b5],
    ['South gate townhome', 129, -14, 6.6, 6.4, 3, 'terrace', 0xc5b7a9],
    ['Lane 3 residence', 99, 12, 6.6, 5.8, 2, 'shed', 0xd8c7ab],
    ['Lane 5 residence', 100, 1, 7.2, 6.2, 2, 'gable', 0xd4d2c0],
    ['Canal east terrace', 98, 29, 6.4, 5.8, 3, 'terrace', 0xb5bfb5],
    ['North garden house', 118, 55, 6.6, 5.9, 2, 'gable', 0xe0d0bb],
    ['Hillward residence', 132, 53, 7.1, 5.7, 2, 'shed', 0xd1bfb2],
    ['Pine Street residence', 146, 47, 7.4, 6.5, 3, 'terrace', 0xc1c8ba],
  ] as const
  const buildings: TownBuilding[] = addresses.map(([name, x, z, width, depth, floors, style, color, sign]) => {
    const nearest = network.nearest(new Vector3(x, 0, z))
    const yaw = Math.atan2(nearest.position.x - x, nearest.position.z - z)
    return { name, x, z, yaw, width, depth, floors, style, color, sign }
  })
  const solids: Solid[] = [], secondary: Solid[] = []
  for (const building of buildings) {
    const { name, width, depth, floors, style, yaw } = building
    const height = floors * floorHeight
    solids.push({ ...building, name, y: height / 2, height, kind: 'architecture' })
    const paved = localPoint(building, 0, depth / 2 + .9)
    secondary.push({ ...paved, name: name + ' forecourt', kind: 'secondary', width: width + .5, depth: 2.4,
      yaw, y: pavingCenter, height: pavingDepth })
    if (style === 'shop') continue
    const gate = localPoint(building, width / 4, depth / 2 + 2.2)
    const wall = localPoint(building, -width / 4, depth / 2 + 2.2)
    solids.push({ ...wall, name: name + ' garden wall', kind: 'wall', width: width / 2, depth: .2, yaw, y: .41, height: .94 })
    secondary.push({ ...gate, name: name + ' drive apron', kind: 'secondary', width: width / 2 - .15,
      depth: 2.2, yaw, y: pavingCenter, height: pavingDepth })
    const exit = localPoint(building, width / 4, depth / 2 + 3.18)
    const road = network.nearest(new Vector3(exit.x, 0, exit.z))
    const dx = exit.x - road.position.x, dz = exit.z - road.position.z
    const distance = Math.hypot(dx, dz), length = distance - road.width / 2 - .12
    if (length > .25 && road.elevation < .3) {
      const rise = road.elevation - pavingTop
      const ramp = { x: exit.x - dx / distance * length / 2, z: exit.z - dz / distance * length / 2,
        yaw: Math.atan2(dx, dz), width: Math.min(3, width / 2 - .25), depth: Math.hypot(length, rise), pitch: Math.atan2(rise, length) }
      const clear = [-1, 0, 1].every(side => [0, .25, .5, .75, 1].every(t => {
        const p = localPoint(ramp, side * ramp.width / 2, (t - .5) * length)
        return !buildings.some(other => inFootprint(other, p.x, p.z, .2))
      }))
      if (clear) secondary.push({ ...ramp, name: name + ' curb connection', kind: 'secondary', y: pavingCenter + rise / 2, height: pavingDepth })
    }
  }

  const parks = [
    { name: 'Sakura Canal Walk', points: [[71.6, 60], [69.2, 65.8], [69.8, 73.6], [72.4, 81], [75, 83.5]], width: 2.35 },
    { name: 'JINDEV footpath', points: [[29.4, 49.7], [29.6, 51], [30.8, 55.7], [28.5, 61], [34.4, 63]], width: 2.1 },
    { name: 'Shop promenade', points: [[-6.1, 27.9], [-5.5, 33.6], [-5.9, 38.7], [-6.5, 44.3]], width: 1.85 },
  ] as const
  for (const { name, points, width } of parks) for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i - 1]!, [endX, endZ] = points[i]!
    secondary.push({ name: `${name} ${i}`, kind: 'secondary', x: (x + endX) / 2, z: (z + endZ) / 2,
      y: pavingCenter + i * .001, width, depth: Math.hypot(endX - x, endZ - z) + .9, height: pavingDepth, yaw: Math.atan2(endX - x, endZ - z) })
  }
  for (const [x, width] of [[25.9, 4.6], [32.7, 3.3]] as const) {
    solids.push({ name: 'JINDEV turnout guardrail', kind: 'wall', x, z: 51.1, y: .47, yaw: 0, width, depth: .17, height: 1 })
  }
  const poles = [[116, 34], [116, 22], [119, 5], [105.7, -6], [122, -34], [139, -32]] as const
  for (const [x, z] of poles) {
    if (!roadsideClear(network, x, z, .22, .7)) throw Error(`Utility pole crosses a road at ${x},${z}`)
    solids.push({ name: 'East utility pole', kind: 'trunk', x, z, y: 3.1, yaw: 0, width: .23, depth: .23, height: 6.4 })
  }
  const mirror = { x: 88.6, z: 46.6, yaw: -.48 }
  solids.push({ ...mirror, name: 'Canal east street mirror', kind: 'trunk', y: 1.32, width: .15, depth: .15, height: 2.8 })
  const benches = [[72.1, 66.8, Math.PI / 2], [67.1, 73.2, -Math.PI / 2], [75.7, 82.2, Math.PI], [32.9, 56.8, Math.PI / 2]] as const
  const trees = [
    [73.7, 63.6, 3], [66.3, 68.4, 3], [74.6, 74.3, 3], [70.6, 80.7, 3], [78.3, 86.3, 0],
    [24.1, 56.6, 0], [36.3, 55.9, 3], [24.3, 62.8, 3], [38.1, 65, 0],
    [165, 15, 1], [161.7, 6, 1], [161.3, -7, 0], [147.2, -38.5, 0], [137.5, -42.2, 0],
    [151, 55, 1], [147, 65, 0], [140.7, 73.5, 3], [122, 69.3, 1], [131.2, 64.4, 0],
    [119, 78, 1], [137, 93, 0], [112, 96, 0], [138, 74, 1],
    [88, 81, 1], [89, 89, 0], [99, 96, 1], [104, 98, 2], [120, 96, 2], [125, 97, 0],
    [134, 73, 1], [107, 72, 0], [153, 85, 0], [158, 81, 1],
    [122, -38.7, 1], [113, -38.2, 3], [98, -28.2, 0],
  ] as const
  const busShelter = { x: 119.4, z: 33.1, yaw: -Math.PI / 2 }
  const bicycleShelter = { x: 118.1, z: 28, yaw: -Math.PI / 2 }
  for (const [name, site, halfWidth, height] of [['Market bus shelter', busShelter, 2.24, 2.46], ['Market bicycle shelter', bicycleShelter, 1.78, 2.28]] as const) {
    for (const x of [-halfWidth, halfWidth]) for (const z of [-.62, .62]) {
      const foot = localPoint(site, x, z)
      if (!roadsideClear(network, foot.x, foot.z, .14, .7)) throw Error(name + ' conflicts with a road')
      solids.push({ ...foot, name, kind: 'trunk', width: .12, depth: .12, height, y: height / 2, yaw: site.yaw })
    }
  }
  const hillsideGuardrail: Solid[] = []
  const hill = network.hillside, bay = network.hillsideLookout
  // Set the guardrail outside the parking edge and leave both ends of the tapered bay open.
  for (let i = 0; i < 6; i++) {
    const u = bay.start + (bay.end - bay.start) * (.28 + i * .088)
    const s = hill.sample(u)
    const side = new Vector3(s.tangent.z, 0, -s.tangent.x).normalize()
    const p = s.position.clone().addScaledVector(side, bay.offset + bay.width / 2 + .18)
    hillsideGuardrail.push({ name: 'Canal lookout rail ' + (i + 1), kind: 'wall', x: p.x, y: p.y + .48, z: p.z,
      yaw: Math.atan2(s.tangent.x, s.tangent.z), width: .14, height: .94, depth: 1.95,
      pitch: -Math.asin(s.tangent.y) })
  }
  solids.push(...hillsideGuardrail)
  const bicycleParking = [...buildings.filter(p => p.name !== 'Kome Pantry' && p.sign).flatMap(shop =>
    [-shop.width * .27, -shop.width * .10].map(x => ({ ...localPoint(shop, x, shop.depth / 2 + 1.33), yaw: shop.yaw }))),
    { x: 71.8, z: 62.3, yaw: .2 },
    ...[-1, 0, 1].map(x => ({ ...localPoint(bicycleShelter, x, -.15), yaw: bicycleShelter.yaw + Math.PI / 2 }))]
  const destinations = [
    { name: 'JINCHELIS shopping street', route: network.main, progress: .11 },
    { name: 'Sakura Canal Walk', route: network.main, progress: .383 },
    { name: 'JINDEV turnout', route: network.main, progress: .203 },
    { name: 'Aoba east neighborhood', route: network.routes[1]!, progress: .36 },
    { name: 'Market Lane', route: network.routes[2]!, progress: .69 },
    { name: 'Canal hillside', route: network.hillside, progress: .43 },
  ]
  return { buildings, solids, secondary, benches, trees, bicycleParking, destinations, mirror, busShelter, bicycleShelter, hillsideGuardrail }
}

export type TownLayout = ReturnType<typeof createTownLayout>
