import { CanvasTexture, EquirectangularReflectionMapping, SRGBColorSpace } from 'three'

/** Project-authored sky: one opaque texture, no cloud meshes or extra render pass. */
export function createBrightDaySky() {
  const canvas = document.createElement('canvas')
  canvas.width = 2048; canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  const sky = ctx.createLinearGradient(0, 0, 0, 1024)
  sky.addColorStop(0, '#2379cf'); sky.addColorStop(.36, '#459fe0')
  sky.addColorStop(.52, '#72b9e9'); sky.addColorStop(.7, '#a1cbd8'); sky.addColorStop(1, '#648469')
  ctx.fillStyle = sky; ctx.fillRect(0, 0, 2048, 1024)
  // Deterministic soft cumulus clusters, kept below the zenith to avoid pole stretching.
  for (let cloud = 0; cloud < 18; cloud++) {
    const x = (cloud * 347 + 90) % 2048, y = 460 + Math.sin(cloud * 2.7) * 18
    for (let puff = 0; puff < 7; puff++) {
      const px = x + (puff - 3) * 23, py = y + Math.sin(puff * 2 + cloud) * 12
      ctx.save(); ctx.translate(px, py); ctx.scale(1.9, .7)
      const gradient = ctx.createRadialGradient(0, 0, 4, 0, 0, 35)
      gradient.addColorStop(0, 'rgba(255,255,252,.94)'); gradient.addColorStop(.55, 'rgba(250,253,255,.8)'); gradient.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = gradient; ctx.fillRect(-36, -36, 72, 72); ctx.restore()
    }
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace; texture.mapping = EquirectangularReflectionMapping
  return texture
}
