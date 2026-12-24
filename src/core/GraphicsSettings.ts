export type GraphicsPreset = 'default' | 'low' | 'ultra-low'

export interface GraphicsProfile {
  preset: GraphicsPreset
  /** Requires gentle page reload when changed because WebGL context antialias cannot hot-swap. */
  antialias: boolean
  /** Real-time directional shadow mapping. */
  shadows: boolean
  /** Maximum device pixel ratio cap in Exam Mode. */
  maxPixelRatioExam: number
  /** Maximum device pixel ratio cap in Scenic Mode. */
  maxPixelRatioScenic: number
  /** Wing mirror render target size [width, height] — NEVER disabled so learner always sees rear wheels & bay lines! */
  mirrorRes: [number, number]
  /** Interior rearview mirror render target size [width, height]. */
  centerMirrorRes: [number, number]
  /** Mirror refresh cadence: update 1 mirror every N frames (2 = default, 3 = low, 4 = ultra-low). */
  mirrorFrameSkip: number
  /** Target render FPS cap (0 = uncapped; 32 = smooth pacing for old driving-school iGPU PCs). */
  targetFps: number
  /** Hide non-essential decorative trees/bushes while keeping 100% of road lines, curbs, signs, poles, signals & bays. */
  hideDecorativeFoliage: boolean
  /** Simplify environment reflections & secondary lights for integrated/legacy GPUs. */
  simplifyMaterials: boolean
}

export interface GraphicsResolutionResult {
  profile: GraphicsProfile
  autoDetected: boolean
  autoOptimized: boolean
  gpuLabel: string
}

const STORAGE_KEY = 'car-exp-graphics-preset-v1'

export const GRAPHICS_PROFILES: Record<GraphicsPreset, GraphicsProfile> = {
  default: {
    preset: 'default',
    antialias: true,
    shadows: true,
    maxPixelRatioExam: 1.5,
    maxPixelRatioScenic: 2.0,
    mirrorRes: [512, 320],
    centerMirrorRes: [384, 108],
    mirrorFrameSkip: 1,
    targetFps: 0,
    hideDecorativeFoliage: false,
    simplifyMaterials: false,
  },
  low: {
    preset: 'low',
    antialias: true,
    shadows: false,
    maxPixelRatioExam: 0.85,
    maxPixelRatioScenic: 0.90,
    mirrorRes: [256, 160],
    centerMirrorRes: [224, 64],
    mirrorFrameSkip: 2,
    targetFps: 0,
    hideDecorativeFoliage: false,
    simplifyMaterials: false,
  },
  'ultra-low': {
    preset: 'ultra-low',
    antialias: false,
    shadows: false,
    maxPixelRatioExam: 0.72,
    maxPixelRatioScenic: 0.75,
    mirrorRes: [160, 100],
    centerMirrorRes: [144, 42],
    mirrorFrameSkip: 3,
    targetFps: 32,
    hideDecorativeFoliage: true,
    simplifyMaterials: true,
  },
}

function isValidPreset(v: unknown): v is GraphicsPreset {
  return v === 'default' || v === 'low' || v === 'ultra-low'
}

interface StoredPref {
  preset: GraphicsPreset
  manual: boolean
}

export function loadSavedGraphicsPreset(): StoredPref | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    if (isValidPreset(raw)) return { preset: raw, manual: true }
    const parsed = JSON.parse(raw) as { preset?: unknown; manual?: unknown }
    if (isValidPreset(parsed?.preset)) {
      return { preset: parsed.preset, manual: Boolean(parsed.manual) }
    }
  } catch { /* ignore storage errors */ }
  return null
}

export function saveGraphicsPreset(preset: GraphicsPreset, manual = true): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ preset, manual }))
  } catch { /* ignore storage errors */ }
}

/**
 * Classifies a WebGL renderer string + hardware hints into the best preset for smooth driving sightlines.
 * Pure helper exported for unit testing.
 */
export function classifyGpuPreset(
  rendererStr: string,
  maxTextureSize = 8192,
  hardwareConcurrency = 8,
  deviceMemoryGb = 8,
): GraphicsPreset {
  const r = rendererStr.toLowerCase()

  // 1. Software / Basic / Legacy Driving-School PCs -> Ultra-Low
  const ultraLowRegex = /(swiftshader|llvmpipe|software|microsoft basic render|mesa offscreen|intel.*hd graphics\s*([2-5]000|[4-5]\d\d)|intel.*gma|intel.*uhd graphics\s*6[012]0|intel\(r\) hd graphics(?!.*iris)|celeron|pentium|radeon\s+r[2-5]\b|geforce\s+(gt\s*[2-7]|8[0-9]{3}|9[0-9]{3}|210|310|610|710|730)|mali-4|mali-t[678]|adreno.*(3\d\d|4\d\d|50\d)|powervr)/i
  if (ultraLowRegex.test(r)) return 'ultra-low'
  if (maxTextureSize > 0 && maxTextureSize <= 4096) return 'ultra-low'
  if (hardwareConcurrency > 0 && hardwareConcurrency <= 2) return 'ultra-low'
  if (deviceMemoryGb > 0 && deviceMemoryGb <= 2) return 'ultra-low'

  // 2. Modern Integrated GPUs / Mid-range Mobile -> Low (keeps smooth 60fps & crisp mirrors, disables heavy shadows)
  const lowRegex = /(intel.*(uhd|iris|arc\s*graphics)|amd radeon\(tm\) graphics|radeon.*vega\s*[3678]\b|adreno.*(5[1-4]\d|6[0-3]\d)|mali-g[56]\d|apple a1[0-3])/i
  if (lowRegex.test(r)) return 'low'
  if (hardwareConcurrency > 0 && hardwareConcurrency <= 4 && deviceMemoryGb > 0 && deviceMemoryGb <= 4) return 'low'

  return 'default'
}

/**
 * Probes the device GPU via a temporary offscreen WebGL context (released immediately) and returns
 * the recommended GraphicsPreset plus a clean human-readable GPU label.
 */
export function probeDeviceGpu(): { preset: GraphicsPreset; gpuLabel: string } {
  let gpuLabel = 'WebGL GPU'
  let maxTex = 8192
  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas')
      const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl')) as WebGLRenderingContext | null
      if (gl) {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info')
        const unmasked = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null
        const fallback = gl.getParameter(gl.RENDERER)
        gpuLabel = String(unmasked || fallback || 'WebGL GPU').trim()
        maxTex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 8192
        gl.getExtension('WEBGL_lose_context')?.loseContext()
      }
    } catch { /* fallback to hardware hints */ }
  }
  const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency || 8) : 8
  const mem = typeof navigator !== 'undefined' ? Number((navigator as unknown as { deviceMemory?: number }).deviceMemory || 8) : 8
  const preset = classifyGpuPreset(gpuLabel, maxTex, cores, mem)
  return { preset, gpuLabel }
}

/**
 * Resolves the active graphics profile at startup:
 * - Honors URL override (`?graphics=default|low|ultra-low`) for quick testing.
 * - Honors saved user preference in `localStorage`.
 * - Otherwise auto-detects weak GPU via WebGL, saves it, and flags `autoOptimized = true` when downgraded!
 */
export function resolveInitialGraphics(): GraphicsResolutionResult {
  const probed = probeDeviceGpu()

  if (typeof window !== 'undefined') {
    const param = new URLSearchParams(window.location.search).get('graphics')
    if (isValidPreset(param)) {
      return {
        profile: GRAPHICS_PROFILES[param],
        autoDetected: false,
        autoOptimized: false,
        gpuLabel: probed.gpuLabel,
      }
    }
  }

  const saved = loadSavedGraphicsPreset()
  if (saved) {
    return {
      profile: GRAPHICS_PROFILES[saved.preset],
      autoDetected: !saved.manual,
      autoOptimized: false,
      gpuLabel: probed.gpuLabel,
    }
  }

  saveGraphicsPreset(probed.preset, false)
  return {
    profile: GRAPHICS_PROFILES[probed.preset],
    autoDetected: true,
    autoOptimized: probed.preset !== 'default',
    gpuLabel: probed.gpuLabel,
  }
}

export function requiresReloadForPresetChange(current: GraphicsProfile, nextPreset: GraphicsPreset): boolean {
  const next = GRAPHICS_PROFILES[nextPreset]
  return current.antialias !== next.antialias
}
