import { BackSide, BoxGeometry, CanvasTexture, Color, Mesh, ShaderMaterial, SRGBColorSpace } from 'three'
import { createBrightDaySky } from './BrightDay.ts'

function createNightSky() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const context = canvas.getContext('2d')!
  const gradient = context.createLinearGradient(0, 0, 0, canvas.height)
  gradient.addColorStop(0, '#081124')
  gradient.addColorStop(.38, '#142747')
  gradient.addColorStop(.52, '#293f58')
  gradient.addColorStop(.72, '#202c37')
  gradient.addColorStop(1, '#101b22')
  context.fillStyle = gradient
  context.fillRect(0, 0, canvas.width, canvas.height)
  for (let i = 0; i < 140; i++) {
    const x = (i * 227 + 73) % canvas.width
    const y = 31 + (i * 71) % 167
    const size = i % 13 === 0 ? 1.5 : 1
    context.fillStyle = i % 13 === 0 ? '#9aafd0' : '#546b89'
    context.fillRect(x, y, size, size)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

export class WorldSky {
  readonly day = createBrightDaySky()
  private readonly night = createNightSky()
  private readonly uniforms = {
    daySky: { value: this.day },
    nightSky: { value: this.night },
    nightAmount: { value: 0 },
    rainAmount: { value: 0 },
    duskPreview: { value: false },
    duskColor: { value: new Color(0x111824) },
  }
  readonly mesh = new Mesh(new BoxGeometry(1, 1, 1), new ShaderMaterial({
    uniforms: this.uniforms,
    side: BackSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      varying vec3 skyDirection;
      void main() {
        skyDirection = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: `
      #include <common>
      varying vec3 skyDirection;
      uniform sampler2D daySky;
      uniform sampler2D nightSky;
      uniform float nightAmount, rainAmount;
      uniform bool duskPreview;
      uniform vec3 duskColor;
      void main() {
        vec2 uv = equirectUv(normalize(skyDirection));
        vec3 day = texture2D(daySky, uv).rgb;
        float luma = dot(day, vec3(.21, .72, .07));
        vec3 overcast = vec3(.17, .22, .27) + luma * .16;
        vec3 night = mix(texture2D(nightSky, uv).rgb, vec3(.017, .027, .043), rainAmount * .72);
        gl_FragColor = vec4(duskPreview ? duskColor : mix(mix(day, overcast, rainAmount), night, nightAmount), 1.0);
        #include <colorspace_fragment>
      }
    `,
  }))

  constructor() {
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = -1000
    this.mesh.name = 'Day and night sky'
  }

  update(nightAmount: number, rainAmount: number, duskPreview: boolean) {
    this.uniforms.nightAmount.value = nightAmount
    this.uniforms.rainAmount.value = rainAmount
    this.uniforms.duskPreview.value = duskPreview
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.day.dispose()
    this.night.dispose()
  }
}
