import { installMountainCollision } from './WorldIntegrity.ts'
import { BufferGeometry, Float32BufferAttribute, MathUtils, PlaneGeometry, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import RAPIER from '@dimforge/rapier3d-compat'
import type { VehiclePhysics } from '../car/VehiclePhysics.ts'
import { riverDistance, worldBounds, type RoadLoop, type RoadRoute } from './RoadLoop.ts'
import type { RoadNetwork } from './RoadNetwork.ts'

export function createTerrainGeometry(network?: RoadNetwork) {
  const { minX, maxX, minZ, maxZ } = worldBounds
  const width = maxX - minX, depth = maxZ - minZ
  // Keep the original 2 m grid through the canal and add complete columns to the east.
  const geometry = new PlaneGeometry(width, depth, Math.ceil(width / 2), depth / 2)
  geometry.rotateX(-Math.PI / 2)
  geometry.translate((minX + maxX) / 2, 0, (minZ + maxZ) / 2)
  const pos=geometry.getAttribute('position')
  const hill = network?.hillside
  const probe = new Vector3()
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i)
    const distance = riverDistance(x, z)
    const base = distance < 4.5 ? -1.65 : distance < 8 ? -1.65 + (distance - 4.5) / 3.5 * 1.57 : -.08
    let height = base
    if (hill && x > 73 && x < 169 && z > 36 && z < 104) {
      const sample = hill.nearest(probe.set(x, 0, z))
      const radius = Math.hypot(x - sample.position.x, z - sample.position.z)
      const blend = 1 - MathUtils.smoothstep(radius, 6.3, 13)
      height = MathUtils.lerp(base, Math.max(base, sample.elevation - .26), blend)
    }
    pos.setY(i, height)
  }
  geometry.computeVertexNormals();return geometry
}

/** Sample the same triangle as the visible terrain and its Rapier mesh. */
export function terrainHeight(terrain: PlaneGeometry, x: number, z: number) {
  const { width, height, widthSegments, heightSegments } = terrain.parameters
  const gx = (x - worldBounds.minX) * widthSegments / width
  const gz = (z - worldBounds.minZ) * heightSegments / height
  if (gx < 0 || gz < 0 || gx >= widthSegments || gz >= heightSegments) return -.08
  const column = Math.floor(gx), row = Math.floor(gz), u = gx - column, v = gz - row
  const positions = terrain.getAttribute('position'), stride = widthSegments + 1, i = row * stride + column
  const a = positions.getY(i), b = positions.getY(i + 1), c = positions.getY(i + stride), d = positions.getY(i + stride + 1)
  return u + v <= 1 ? a + u * (b - a) + v * (c - a) : d + (1 - u) * (c - d) + (1 - v) * (b - d)
}

/** Walkable beveled shoulders join the raised road to terrain without a chassis-catching ledge. */
export function createVergeGeometry(road:RoadRoute,side:number,start=0,end=1){
  const width = road.closed ? 1.4 : 1.15
  const g=road.ribbon(width,side*(road.width/2+width/2),0,Math.max(1,Math.ceil((end-start)*road.length/.55)),start,end),p=g.getAttribute('position')
  for(let i=0;i<p.count;i++){const outer=i%2===(side>0?1:0);if(outer)p.setY(i,p.getY(i)>.15?p.getY(i)-.055:-.08)}
  g.computeVertexNormals();return g
}

export function createAsphalt(road: RoadLoop | RoadNetwork) {
  if (!('routes' in road)) return road.ribbon()
  const strips = road.routes.map(route => route.ribbon(route.width, 0, route.closed ? 0 : .001))
  for (const { parent, branch } of road.junctions) {
    // The convex apron joins three short cross-sections so a normal turn has
    // continuous support through the inside corners of each T junction.
    const sidePoints = [[parent, -6.1], [parent, 6.1], [branch, branch.progress === 0 ? 6.1 : -6.1]] as const
    const edges = sidePoints.flatMap(([location, distance]) => {
      const s = location.route.sample(location.progress + distance / location.route.length)
      const side = new Vector3(s.tangent.z, 0, -s.tangent.x).normalize()
      return [-1, 1].map(sign => s.position.clone().addScaledVector(side, sign * s.width / 2))
    }).sort((a, b) => a.x - b.x || a.z - b.z)
    const halfHull = (points: Vector3[]) => {
      const half: Vector3[] = []
      for (const p of points) {
        while (half.length > 1) {
          const a = half.at(-2)!, b = half.at(-1)!
          if ((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x) > 0) break
          half.pop()
        }
        half.push(p)
      }
      return half.slice(0, -1)
    }
    const hull = [...halfHull(edges), ...halfHull([...edges].reverse())]
    const height = parent.route.sample(parent.progress).elevation + .003
    const apron = new BufferGeometry()
    apron.setAttribute('position', new Float32BufferAttribute(hull.flatMap(p => [p.x, height, p.z]), 3))
    apron.setIndex(hull.slice(2).flatMap((_, i) => [0, i + 2, i + 1]))
    apron.computeVertexNormals()
    strips.push(apron)
  }
  // A paved parallel pull-off beside the west approach, tapered into the main road.
  const { start, end, offset: laneOffset, width } = road.turnout
  const steps = 36
  const turnout = road.main.ribbon(width, -laneOffset, .004, steps, start, end)
  const positions = turnout.getAttribute('position')
  for (let i = 0; i <= steps; i++) {
    const s = road.main.sample(start + (end - start) * i / steps)
    const taper = Math.min(1, i / 9, (steps - i) / 9)
    const offset = 3.6 + taper * (laneOffset - 3.6)
    for (let j = 0; j < 2; j++) {
      const side = offset + (j === 0 ? 1 : -1) * width / 2 * Math.max(.06, taper)
      positions.setX(i * 2 + j, s.position.x - s.tangent.z * side)
      positions.setZ(i * 2 + j, s.position.z + s.tangent.x * side)
    }
  }
  turnout.computeVertexNormals()
  strips.push(turnout)
  const bay = road.hillsideLookout
  const lookout = road.hillside.ribbon(bay.width, bay.offset, .006, steps, bay.start, bay.end)
  const bayPositions = lookout.getAttribute('position')
  for (let i = 0; i <= steps; i++) {
    const sample = road.hillside.sample(MathUtils.lerp(bay.start, bay.end, i / steps))
    const taper = Math.min(1, i / 9, (steps - i) / 9)
    const side = new Vector3(sample.tangent.z, 0, -sample.tangent.x).normalize()
    for (const edge of [0, 1]) {
      const lateral = MathUtils.lerp(road.hillside.width / 2 - .2, bay.offset + (edge ? 1 : -1) * bay.width / 2, taper)
      const point = sample.position.clone().addScaledVector(side, lateral)
      bayPositions.setX(i * 2 + edge, point.x)
      bayPositions.setZ(i * 2 + edge, point.z)
    }
  }
  lookout.computeVertexNormals()
  strips.push(lookout)
  const geometry = mergeGeometries(strips)!
  strips.forEach(strip => strip.dispose())
  return geometry
}

export function createVergeSections(road: RoadLoop | RoadNetwork) {
  const routes = 'routes' in road ? road.routes : [road]
  const strips = routes.flatMap(route => [-1, 1].flatMap(side => {
    const sections = 'routes' in road ? road.roadsideSections(route, side * (route.width / 2 + .7)) : [[0, 1] as const]
    return sections.map(([start, end]) => createVergeGeometry(route, side, start, end))
  }))
  const geometry = mergeGeometries(strips)!
  strips.forEach(strip => strip.dispose())
  return geometry
}

export function installWorldSurfaces(physics:VehiclePhysics,road:RoadLoop | RoadNetwork,terrain:PlaneGeometry) {
  const ribbon = createAsphalt(road), verges = createVergeSections(road)
  physics.world.removeCollider(physics.ground,false)
  for(const [geometry,group] of [[terrain,0x0008ffff],[ribbon,0x0001ffff],[verges,0x0004ffff]] as const)
    physics.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(geometry.getAttribute('position').array),new Uint32Array(geometry.index!.array)).setFriction(.9).setCollisionGroups(group))
  const mountains=installMountainCollision(physics)
  ribbon.dispose();verges.dispose();physics.setSpawn(('main' in road ? road.main : road).spawn())
  return {mountains}
}
