import type { CameraManager } from '../camera/CameraManager'

export class MiniatureCalibration {
  private element = document.createElement('details')
  constructor(panel: HTMLElement, manager: CameraManager) {
    this.element.className = 'cockpit-calibration'
    const title = document.createElement('summary'); title.textContent = 'Miniature camera / DEV Orbit'
    this.element.append(title)
    const orbit = document.createElement('button'); orbit.textContent = 'Enter / leave DEV Orbit'
    orbit.onclick = () => manager.setDevelopmentOrbit(manager.mode !== 'orbit')
    this.element.append(orbit)
    const camera = manager.miniature
    const select = (label: string, values: string[], initial: string, changed: (v: string) => void) => {
      const row = document.createElement('label'); row.textContent = label
      const input = document.createElement('select')
      values.forEach(v => { const option = document.createElement('option'); option.value = option.textContent = v; input.append(option) })
      input.value = initial; input.onchange = () => { changed(input.value); manager.reseed() }
      row.append(input); this.element.append(row)
    }
    select('Projection ', ['perspective', 'orthographic'], camera.projection, v => camera.projection = v as typeof camera.projection)
    select('Heading ', ['fixed', 'slow', 'direct'], camera.settings.heading, v => camera.settings.heading = v as typeof camera.settings.heading)
    const ranges = { distance: [12, 60, 1], angle: [35, 55, 1], azimuth: [-180, 180, 5], lookAhead: [0, 6, .25], positionDamping: [2, 20, .5], verticalDamping: [.5, 10, .25], headingDamping: [.1, 3, .1], maxHeadingRate: [3, 45, 1], speedAdaptation: [0, .25, .01], fov: [25, 55, 1], scale: [10, 40, 1] }
    for (const key of Object.keys(ranges) as (keyof typeof ranges)[]) {
      const row = document.createElement('label'); row.textContent = `${key} `
      const input = document.createElement('input'), [min, max, step] = ranges[key]
      input.type = 'number'; input.min = String(min); input.max = String(max); input.step = String(step); input.value = String(camera.settings[key])
      input.oninput = () => { const v = input.valueAsNumber; if (Number.isFinite(v) && v >= min! && v <= max!) camera.settings[key] = v }
      row.append(input); this.element.append(row)
    }
    const note = document.createElement('p'); note.textContent = 'Elevation = distance × sin(angle). Projection/heading changes reseed; tuning is temporary.'
    this.element.append(note); panel.append(this.element)
  }
  dispose() { this.element.remove() }
}
