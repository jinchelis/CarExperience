import { ACESFilmicToneMapping, PCFShadowMap, SRGBColorSpace, WebGLRenderer } from 'three'
import type { GraphicsProfile } from './GraphicsSettings'

export function createRenderer(container: HTMLElement, profile?: GraphicsProfile) {
  const antialias = profile ? profile.antialias : true
  const shadows = profile ? profile.shadows : true
  const powerPreference: WebGLPowerPreference = profile?.preset === 'ultra-low' ? 'default' : 'high-performance'
  const renderer = new WebGLRenderer({ antialias, powerPreference })
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.shadowMap.enabled = shadows
  renderer.shadowMap.type = PCFShadowMap
  renderer.domElement.setAttribute('aria-label', 'Car Experience 3D Driving Simulator. C switches camera; W/S drive and brake, A/D steer.')
  container.append(renderer.domElement)
  return renderer
}

