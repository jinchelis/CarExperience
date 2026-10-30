import type { Vector3 } from 'three'
export class Overlay {
  private status: HTMLElement
  private debug: HTMLElement
  private elapsed = 0
  private frames = 0
  private details = 'Model: not loaded'
  constructor(container: HTMLElement) {
    container.insertAdjacentHTML('beforeend', `
      <header><span>STUDIO / 001</span><h1>Mercedes-Benz <strong>SLS AMG</strong></h1><p>2010 · Model exploration</p><p class="vehicle-hints">W throttle · S brake/reverse · A/D steer · L lights · Q/R signals · H hazards · X wipers · Z/V doors · B hood · N trunk</p></header>
      <div class="loading" role="status" aria-live="polite">Loading SLS AMG…</div>
      <pre class="debug" aria-label="Development statistics"></pre>
      <footer>Drag to orbit <span>·</span> Scroll to zoom <span>·</span> Right-drag to pan<br><a class="audio-credit" href="${import.meta.env.BASE_URL}audio/sls/ATTRIBUTION.md" target="_blank" rel="noopener">Engine recording: Edvvc · CC BY-SA 3.0 · edited</a></footer>`)
    this.status = container.querySelector('.loading')!
    this.debug = container.querySelector('.debug')!
    this.debug.textContent = this.details
  }
  progress(event: ProgressEvent) {
    this.status.textContent = event.lengthComputable
      ? `Loading SLS AMG… ${Math.round(event.loaded / event.total * 100)}%`
      : `Loading SLS AMG… ${(event.loaded / 1e6).toFixed(1)} MB`
  }
  ready(size: Vector3, nodes: number, meshes: number) {
    this.status.hidden = true
    this.details = `Model: loaded\nX / Y / Z: ${size.toArray().map(n => n.toFixed(3)).join(' / ')} units\nNodes: ${nodes} · Meshes: ${meshes}`
    this.debug.textContent = this.details
  }
  error() {
    this.status.hidden = false
    this.status.classList.add('error')
    this.status.textContent = 'Could not load the car. Place a valid GLB at public/models/cars/2010_mercedes-benz_sls_amg.glb, then reload. See the browser console for details.'
    this.details = 'Model: not loaded (error)'
    this.debug.textContent = this.details
  }
  update(delta: number) {
    this.elapsed += delta
    this.frames++
    if (this.elapsed >= 0.5) {
      this.debug.textContent = `${this.details}\n${Math.round(this.frames / this.elapsed)} FPS · ${(this.elapsed / this.frames * 1000).toFixed(1)} ms`
      this.elapsed = this.frames = 0
    }
  }
}
