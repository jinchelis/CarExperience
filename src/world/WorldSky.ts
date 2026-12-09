import { BackSide, BoxGeometry, CanvasTexture, Color, Mesh, ShaderMaterial, SRGBColorSpace } from 'three'
import { createBrightDaySky } from './BrightDay.ts'

function createDuskSky() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const context = canvas.getContext('2d')!
  const gradient = context.createLinearGradient(0, 0, 0, canvas.height)
  gradient.addColorStop(0, '#182545')
  gradient.addColorStop(.26, '#36416c')
  gradient.addColorStop(.43, '#7b5a78')
  gradient.addColorStop(.52, '#cc7f63')
  gradient.addColorStop(.57, '#e6a96f')
  gradient.addColorStop(.64, '#5a4e5e')
  gradient.addColorStop(.82, '#2d2c3a')
  gradient.addColorStop(1, '#1a1c26')
  context.fillStyle = gradient
  context.fillRect(0, 0, canvas.width, canvas.height)
  // Soft warm horizon glow in the low sun azimuth direction
  const glow = context.createRadialGradient(canvas.width * .68, canvas.height * .53, 8, canvas.width * .68, canvas.height * .53, canvas.width * .28)
  glow.addColorStop(0, 'rgba(255, 212, 146, 0.55)')
  glow.addColorStop(.45, 'rgba(235, 142, 92, 0.24)')
  glow.addColorStop(1, 'rgba(235, 142, 92, 0)')
  context.fillStyle = glow
  context.fillRect(0, 0, canvas.width, canvas.height)
  // Subtle first twilight stars high in the zenith
  for (let i = 0; i < 48; i++) {
    const x = (i * 293 + 41) % canvas.width
    const y = 18 + (i * 53) % 105
    context.fillStyle = 'rgba(220, 230, 250, 0.45)'
    context.fillRect(x, y, 1, 1)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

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
  private readonly dusk = createDuskSky()
  private readonly night = createNightSky()
  private readonly uniforms = {
    daySky: { value: this.day },
    duskSky: { value: this.dusk },
    nightSky: { value: this.night },
    duskAmount: { value: 0 },
    nightAmount: { value: 0 },
    cloudAmount: { value: 0 },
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
      uniform sampler2D duskSky;
      uniform sampler2D nightSky;
      uniform float duskAmount, nightAmount, cloudAmount, rainAmount;
      uniform bool duskPreview;
      uniform vec3 duskColor;
      void main() {
        vec3 dir = normalize(skyDirection);
        vec2 uv = equirectUv(dir);
        vec3 day = texture2D(daySky, uv).rgb;
        float luma = dot(day, vec3(.21, .72, .07));
        // Subtle procedural cloud veil when cloudy or rainy
        float cloudBand = .5 + .5 * sin(dir.x * 5.2 + dir.z * 3.7) * cos(dir.z * 4.4 - dir.x * 2.1);
        vec3 cloudyDay = mix(vec3(.50, .57, .64), vec3(.66, .71, .76), cloudBand * .45 + clamp(dir.y, 0., 1.) * .35);
        vec3 rainyDay = vec3(.17, .22, .27) + luma * .16;
        vec3 dayWeather = mix(mix(day, cloudyDay, cloudAmount * .72), rainyDay, rainAmount);

        vec3 duskRaw = texture2D(duskSky, uv).rgb;
        vec3 duskOvercast = mix(vec3(.24, .23, .30), vec3(.36, .31, .35), cloudBand * .4);
        vec3 duskWeather = mix(mix(duskRaw, duskOvercast, cloudAmount * .58), vec3(.11, .13, .19), rainAmount * .62);

        vec3 nightRaw = texture2D(nightSky, uv).rgb;
        vec3 nightCloudy = mix(nightRaw, vec3(.045, .062, .092), cloudAmount * .45);
        vec3 nightWeather = mix(nightCloudy, vec3(.017, .027, .043), rainAmount * .72);

        float dayWeight = max(0., 1. - duskAmount - nightAmount);
        float total = max(.0001, dayWeight + duskAmount + nightAmount);
        vec3 sky = (dayWeather * dayWeight + duskWeather * duskAmount + nightWeather * nightAmount) / total;
        gl_FragColor = vec4(duskPreview ? duskColor : sky, 1.0);
        #include <colorspace_fragment>
      }
    `,
  }))

  constructor() {
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = -1000
    this.mesh.name = 'Day, dusk and night sky'
  }

  update(nightAmount: number, rainAmount: number, duskPreview: boolean, duskAmount = 0, cloudAmount = 0) {
    this.uniforms.nightAmount.value = nightAmount
    this.uniforms.duskAmount.value = duskAmount
    this.uniforms.cloudAmount.value = cloudAmount
    this.uniforms.rainAmount.value = rainAmount
    this.uniforms.duskPreview.value = duskPreview
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.day.dispose()
    this.dusk.dispose()
    this.night.dispose()
  }
}
