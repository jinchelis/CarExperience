import { BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Quaternion, Vector3 } from 'three'

export const worldBounds = { minX: -50, maxX: 172, minZ: -64, maxZ: 152 }
export const zones = ['residential', 'jinchelis', 'green-transition', 'bridge', 'riverside', 'mountain-return', 'south-neighborhood', 'east-residential', 'market-lane', 'hillside'] as const
export type RoadZone = typeof zones[number]
export interface RoadSample { progress: number; position: Vector3; tangent: Vector3; curvature: number; elevation: number; width: number; recommendedSpeed: number; bridge: boolean; zone: RoadZone }
export interface RoadRoute {
  readonly id: string
  readonly closed: boolean
  readonly width: number
  readonly length: number
  sample(progress: number): RoadSample
  nearest(position: Vector3): RoadSample
  ribbon(width?: number, offset?: number, lift?: number, steps?: number, start?: number, end?: number): BufferGeometry
}

/** +Z is the car's forward axis, so its right is travel tangent × world up. */
export function rightLanePosition(sample: RoadSample, direction = 1, laneScale = 1) {
  const offset = Math.max(0, Math.min(sample.width * .22, sample.width / 2 - 1.65))
  const right = new Vector3(-sample.tangent.z, 0, sample.tangent.x).normalize()
  return sample.position.clone().addScaledVector(right, direction * offset * laneScale)
}

/** Authored finite route. Arc-length progress is independent of render tessellation. */
export class RoadLoop implements RoadRoute {
  readonly id = 'main'
  readonly closed = true
  readonly width = 8
  private curve = new CatmullRomCurve3([[0,0],[0,22],[8,38],[28,42],[46,48],[62,58],[78,50],[80,30],[64,18],[55,-4],[38,-15],[24,-28],[4,-34],[-12,-27],[-10,-10]].map(([x,z]) => new Vector3(x,0,z)), true, 'centripetal')
  readonly length: number
  readonly bridgeProgress: number
  constructor() {
    this.curve.arcLengthDivisions = 2048; this.curve.updateArcLengths(); this.length = this.curve.getLength()
    let best = Infinity, progress = 0
    for (let i = 0; i < 2048; i++) { const p = this.curve.getPointAt(i/2048), d = p.distanceToSquared(new Vector3(54,0,53)); if(d<best){best=d;progress=i/2048} }
    this.bridgeProgress = progress
  }
  private point(progress: number) {
    const u = ((progress % 1) + 1) % 1, p = this.curve.getPointAt(u)
    const distance = Math.abs(u - this.bridgeProgress) * this.length
    // 54 m smooth approach/crest/exit, no slope discontinuities at ramp ends.
    p.y = .12 + (distance < 27 ? 2.1 * Math.pow(Math.cos(distance / 27 * Math.PI / 2), 2) : 0)
    return p
  }
  sample(progress: number): RoadSample {
    const u = ((progress % 1) + 1) % 1, position = this.point(u), before = this.point(u-.5/this.length), after = this.point(u+.5/this.length)
    const tangent = after.clone().sub(before).normalize(), a = position.clone().sub(before).normalize(), b = after.clone().sub(position).normalize()
    const curvature = Math.atan2(a.z*b.x-a.x*b.z, a.x*b.x+a.z*b.z) / .5
    const bridge = Math.abs(u-this.bridgeProgress)*this.length < 14
    const zone: RoadZone = bridge ? 'bridge' : u<.075 ? 'residential' : u<.15 ? 'jinchelis' : u<.33 ? 'green-transition' : u<.58 ? 'riverside' : u<.72 ? 'mountain-return' : 'south-neighborhood'
    return { progress:u,position,tangent,curvature,elevation:position.y,width:this.width,recommendedSpeed:Math.min(bridge?6:9,Math.sqrt(2.5/Math.max(.02,Math.abs(curvature)))),bridge,zone }
  }
  nearest(position: Vector3) {
    let best = Infinity, u = 0
    for(let i=0;i<512;i++){const p=this.point(i/512),d=(p.x-position.x)**2+(p.z-position.z)**2;if(d<best){best=d;u=i/512}}
    return this.sample(u)
  }
  spawn(progress = .015) {
    const s=this.sample(progress)
    return { position:rightLanePosition(s).add(new Vector3(0,.08,0)), rotation:new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.atan2(s.tangent.x,s.tangent.z)) }
  }
  ribbon(width = this.width, offset = 0, lift = 0, steps = 512, start = 0, end = 1) {
    return roadRibbon(this, width, offset, lift, steps, start, end)
  }
}

export function roadRibbon(route: Pick<RoadRoute, 'sample'>, width: number, offset: number, lift: number, steps: number, start: number, end: number) {
  const vertices: number[] = [], indices: number[] = []
  for (let i = 0; i <= steps; i++) {
    const s = route.sample(start + (end - start) * i / steps)
    const side = new Vector3(s.tangent.z, 0, -s.tangent.x).normalize()
    for (const sign of [-1, 1]) {
      const p = s.position.clone().addScaledVector(side, offset + sign * width / 2)
      vertices.push(p.x, p.y + lift, p.z)
    }
    if (i < steps) { const k = i * 2; indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3) }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export const riverPoints = [[50,5],[58,22],[55,39],[54,54],[57,75],[67,106]] as const
export function riverDistance(x:number,z:number) {
  let closest=Infinity
  for(let i=1;i<riverPoints.length;i++){const a=riverPoints[i-1]!,b=riverPoints[i]!,dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));closest=Math.min(closest,Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz))}
  return closest
}
export const scenicCandidates = [
 {name:'JINCHELIS across street',position:[13,5,17],target:[-9,3,25]},
 {name:'Riverbank toward bridge',position:[73,7,42],target:[54,2,53]},
 {name:'Bridge three-quarter',position:[67,11,35],target:[54,2,53]},
 {name:'Town and JINDEV',position:[63,35,23],target:[28,10,66]},
 {name:'Residential roadside',position:[8,1.3,10],target:[0,1,23]},
 {name:'Neighborhood overview',position:[22,32,-35],target:[0,0,12]},
]
export const futureAnimalArea = { habitat:[50,0,7], crossingProgress:.57, note:'Reserved only. Future autonomy may yield; manual input must not auto-brake.' }
