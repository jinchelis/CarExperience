import { CanvasTexture, DoubleSide, MathUtils, Matrix4, Mesh, ShaderMaterial, Vector2, Vector3, type Object3D } from 'three'
import { analyzeIslands } from '../debug/GeometryIslands.ts'
import { getInspectionGeometry, subsetGeometry } from './SteeringAssembly.ts'
import type { WiperAssembly } from './WiperAssembly.ts'

const width = 192, height = 96
type BladeStroke = { previous: [Vector2, Vector2]; current: [Vector2, Vector2] }

/** Drops live on the fitted windshield island and clear only where the actual blades pass. */
export class WindshieldRain {
  readonly mesh
  private readonly mask = document.createElement('canvas')
  private readonly context
  private readonly texture
  private readonly worldToGlass = new Matrix4()
  private readonly point = new Vector3()
  private readonly strokes: BladeStroke[]
  private readonly min: Vector2
  private readonly span: Vector2
  private wetness = 0
  private visibleLastFrame = false

  private readonly glass: Mesh
  private readonly assembly: WiperAssembly

  constructor(glass: Mesh, assembly: WiperAssembly) {
    this.glass = glass
    this.assembly = assembly
    const original = getInspectionGeometry(glass)
    const island = analyzeIslands(original).islands[3]
    if (island?.triangles.length !== 267) throw Error('Windshield topology changed')
    const geometry = subsetGeometry(original, island.triangles)
    const bounds = geometry.boundingBox!
    this.min = new Vector2(bounds.min.x, bounds.min.z)
    this.span = new Vector2(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z)
    this.mask.width = width
    this.mask.height = height
    this.context = this.mask.getContext('2d')!
    this.context.fillStyle = '#fff'
    this.context.fillRect(0, 0, width, height)
    this.texture = new CanvasTexture(this.mask)
    this.texture.generateMipmaps = false
    this.strokes = assembly.wipers.map(() => ({
      previous: [new Vector2(), new Vector2()], current: [new Vector2(), new Vector2()],
    }))
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      side: DoubleSide,
      uniforms: {
        coverage: { value: this.texture },
        minXZ: { value: this.min },
        spanXZ: { value: this.span },
        intensity: { value: 0 },
        time: { value: 0 },
      },
      vertexShader: `
        varying vec2 pane;
        uniform vec2 minXZ, spanXZ;
        void main() {
          pane = (position.xz - minXZ) / spanXZ;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }
      `,
      fragmentShader: `
        varying vec2 pane;
        uniform sampler2D coverage;
        uniform float intensity, time;
        vec2 hash(vec2 p) {
          return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
        }
        void main() {
          vec2 grid = vec2(pane.x * 93., pane.y * 41.);
          float presence = texture2D(coverage, pane).r * intensity;
          vec2 seed = hash(floor(grid));
          vec2 center = .18 + seed * .64;
          vec2 p = (fract(grid) - center) * vec2(1., .78);
          float shape = 1. - smoothstep(.08 + seed.x * .09, .18 + seed.x * .09, length(p));
          float highlight = 1. - smoothstep(.04, .12, length(p + vec2(.04, .05)));
          float run = 1. - smoothstep(.025, .075, abs(p.x));
          run *= smoothstep(-.45, -.12, p.y) * (1. - smoothstep(-.08, .08, p.y));
          run *= step(.96, seed.y) * (.55 + .45 * sin(time * 2. + seed.x * 13.));
          float alpha = presence * step(.24, seed.x + seed.y * .22) * (.17 * shape + .29 * highlight + .27 * run);
          gl_FragColor = vec4(mix(vec3(.16, .23, .31), vec3(.78, .89, .98), highlight), alpha);
          #include <colorspace_fragment>
        }
      `,
    })
    this.mesh = new Mesh(geometry, material)
    this.mesh.name = 'Windshield rain / Object_9 island 3'
    this.mesh.renderOrder = 5
    this.mesh.visible = false
    glass.add(this.mesh)
  }

  static create(root: Object3D, assembly: WiperAssembly) {
    const glass = root.getObjectByName('Object_9')
    if (!(glass instanceof Mesh)) throw Error('Windshield source missing')
    return new WindshieldRain(glass, assembly)
  }

  update(delta: number, amount: number, cockpit: boolean) {
    const dt = MathUtils.clamp(delta, 0, .1)
    this.wetness = amount > 0 ? Math.min(1, this.wetness + dt * .75) : Math.max(0, this.wetness - dt * .8)
    const visible = cockpit && this.wetness > .005
    this.mesh.visible = visible
    const uniforms = this.mesh.material.uniforms
    uniforms.intensity!.value = this.wetness
    uniforms.time!.value += dt
    if (!visible) {
      this.visibleLastFrame = false
      return
    }

    const ctx = this.context
    if (!this.visibleLastFrame) {
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, width, height)
    }
    ctx.fillStyle = `rgba(255,255,255,${Math.min(.12, dt * amount * .6)})`
    ctx.fillRect(0, 0, width, height)
    this.glass.updateWorldMatrix(true, false)
    this.worldToGlass.copy(this.glass.matrixWorld).invert()
    ctx.fillStyle = ctx.strokeStyle = '#131313'
    ctx.lineWidth = 8
    ctx.lineJoin = ctx.lineCap = 'round'
    for (const [i, wiper] of this.assembly.wipers.entries()) {
      const { current, previous } = this.strokes[i]!
      wiper.group.updateWorldMatrix(true, false)
      wiper.blade.forEach((endpoint, j) => {
        this.point.copy(endpoint).applyMatrix4(wiper.group.matrixWorld).applyMatrix4(this.worldToGlass)
        current[j]!.set((this.point.x - this.min.x) / this.span.x * width,
          (1 - (this.point.z - this.min.y) / this.span.y) * height)
      })
      if (this.visibleLastFrame && current.some((end, j) => end.distanceToSquared(previous[j]!) > .015)) {
        ctx.beginPath()
        ctx.moveTo(previous[0].x, previous[0].y)
        for (const point of [previous[1], current[1], current[0]]) ctx.lineTo(point.x, point.y)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      }
      previous[0].copy(current[0])
      previous[1].copy(current[1])
    }
    this.visibleLastFrame = true
    this.texture.needsUpdate = true
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.texture.dispose()
  }
}
