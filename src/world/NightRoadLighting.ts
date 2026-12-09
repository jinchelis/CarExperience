import { AdditiveBlending, BoxGeometry, Float32BufferAttribute, Group, InstancedMesh, MathUtils, Mesh, MeshStandardMaterial, Object3D, ShaderMaterial, type Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { roadRibbon, type RoadRoute } from './RoadLoop.ts'

export interface RoadLamp {
  position: Vector3
  route: RoadRoute
  progress: number
  bridge?: boolean
}

/** One batch of fixtures and one road-conforming pool mesh replace per-fixture realtime lights. */
export class NightRoadLighting {
  readonly root = new Group()
  private readonly amount = { value: 0 }
  private readonly bulb = new MeshStandardMaterial({ color: 0xbab8a5, emissive: 0xffc37a, emissiveIntensity: 0 })
  private readonly deck

  constructor(lamps: readonly RoadLamp[]) {
    this.root.name = 'Road lighting / warm lamp pools'
    const geometry = new BoxGeometry(1, 1, 1)
    const fixtures = new InstancedMesh(geometry, this.bulb, lamps.length)
    const dummy = new Object3D()
    const patches = []
    for (const [index, lamp] of lamps.entries()) {
      const { position, route, progress, bridge } = lamp
      const sample = route.sample(progress)
      dummy.position.copy(position)
      dummy.rotation.y = Math.atan2(sample.tangent.x, sample.tangent.z)
      dummy.scale.set(bridge ? .21 : .43, bridge ? .14 : .07, bridge ? .42 : .24)
      dummy.updateMatrix()
      fixtures.setMatrixAt(index, dummy.matrix)
      const spread = (bridge ? 4.9 : 8.7) / route.length
      const count = 24
      const area = roadRibbon(route, route.width - .16, 0, .026, count, progress - spread, progress + spread)
      const uvs = []
      const side = sample.position.clone().sub(position)
      const lateral = (side.x * sample.tangent.z - side.z * sample.tangent.x) / route.width
      const center = MathUtils.clamp(.5 - lateral, .23, .77)
      for (let row = 0; row <= count; row++) {
        uvs.push(-center, row / count * 2 - 1, 1 - center, row / count * 2 - 1)
      }
      area.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
      patches.push(area)
    }
    fixtures.computeBoundingSphere()
    this.root.add(fixtures)
    const merged = mergeGeometries(patches)!
    patches.forEach(geometry => geometry.dispose())
    this.deck = new Mesh(merged, new ShaderMaterial({
      uniforms: { amount: this.amount },
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -3,
      vertexShader: `
        varying vec2 offsetFromLight;
        void main() {
          offsetFromLight = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }
      `,
      fragmentShader: `
        varying vec2 offsetFromLight;
        uniform float amount;
        void main() {
          vec2 p = offsetFromLight * vec2(1.4, 1.);
          float edge = (1. - smoothstep(.1, .99, dot(p,p)));
          gl_FragColor = vec4(1., .55, .22, edge * edge * amount * .24);
        }
      `,
    }))
    this.deck.name = 'Road and bridge light pools'
    this.deck.visible = false
    this.root.add(this.deck)
  }

  setNight(amount: number) {
    this.amount.value = amount
    this.bulb.emissiveIntensity = amount * 2.1
    this.deck.visible = amount > .001
  }
}
