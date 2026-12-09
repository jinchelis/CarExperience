import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling'],
})
const output = process.env.WORLD_REPORT_DIR
if (output) mkdirSync(output, { recursive: true })

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'en-US' })
  const errors = []
  const musicRequests = []
  page.on('request', request => {
    if (/\/audio\/radio\/[^/]+\.mp3$/.test(request.url())) musicRequests.push(request.url().split('/').at(-1))
  })
  page.on('pageerror', error => errors.push(String(error)))
  page.on('console', message => {
    if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text())
  })
  await page.goto(process.env.WORLD_URL ?? 'http://127.0.0.1:5173')
  await page.waitForFunction(() => window.experience?.cameras, null, { timeout: 120000 })
  const options = page.locator('.driving-options summary')
  const night = page.getByRole('button', { name: 'Night mode' })
  const lights = page.getByRole('combobox', { name: 'Headlights' })
  const atBlend = value => page.waitForFunction(value => window.experience.studio.nightBlend === value, value, { timeout: 30000 })
  const expectHeadlights = (mode, enabled) => page.waitForFunction(({ mode, enabled }) => {
    const { carState, exteriorLights } = window.experience
    const beams = exteriorLights.lamps.filter(lamp => lamp.beam)
    return carState.headlightMode === mode && carState.headlights === enabled &&
      beams.length === 2 && beams.every(lamp => (lamp.beam.intensity > 0) === enabled)
  }, { mode, enabled })
  const profile = name => page.evaluate(async name => {
    const e = window.experience
    const { renderer, cameras, studio } = e
    const camera = cameras.camera
    const position = camera.position.toArray()
    const samples = []
    renderer.setAnimationLoop(null)
    let last, capture
    try {
      await new Promise(resolve => {
        function frame(now) {
          const start = performance.now()
          renderer.render(studio.scene, camera)
          if (last !== undefined) samples.push([performance.now() - start, now - last])
          last = now
          if (samples.length < 18) { requestAnimationFrame(frame); return }
          const canvas = document.createElement('canvas')
          canvas.width = 100
          canvas.height = 70
          const context = canvas.getContext('2d', { willReadFrequently: true })
          context.drawImage(renderer.domElement, 0, 0, canvas.width, canvas.height)
          const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
          const region = (left, top, right, bottom) => {
            const values = []
            let sum = 0
            for (let y = top; y < bottom; y++) {
              for (let x = left; x < right; x++) {
                const i = (y * canvas.width + x) * 4
                const luma = .2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2]
                values.push(luma)
                sum += luma
              }
            }
            values.sort((a, b) => a - b)
            const percentile = p => values[Math.floor(values.length * p)]
            return { mean: sum / values.length, contrast: percentile(.90) - percentile(.10) }
          }
          const cockpit = name.startsWith('cockpit')
          const road = cockpit ? region(34, 29, 66, 35) : region(31, 24, 60, 44)
          const dashboard = cockpit ? region(39, 41, 61, 48) : undefined
          capture = { meanLuma: region(0, 0, 100, 70).mean, road, dashboard }
          resolve()
        }
        requestAnimationFrame(frame)
      })
      const median = index => samples.slice(3).map(sample => sample[index]).sort((a, b) => a - b)[7]
      return { name, position, rotation: camera.quaternion.toArray(), ...capture, medianSubmitMs: median(0),
        medianFrameMs: median(1), draws: renderer.info.render.calls, triangles: renderer.info.render.triangles,
        fogColor: studio.scene.fog.color.getHexString(), fogNear: studio.scene.fog.near,
        key: studio.key.intensity, reflection: studio.scene.environmentIntensity }
    } finally {
      e.previousTime = 0
      renderer.setAnimationLoop(e.animate)
    }
  }, name)
  const shot = name => output && page.screenshot({ path: output + '/' + name + '.png' })
  const select = async mode => {
    await lights.selectOption(mode)
    await lights.evaluate(element => element.blur())
  }

  await options.waitFor()
  assert.equal(await night.isVisible(), false)
  assert.equal(await lights.isVisible(), false)
  assert.equal(await page.getByRole('button', { name: 'Recover Car' }).isVisible(), true)
  assert.equal(await page.getByRole('combobox', { name: 'Cruise route' }).isVisible(), true)
  assert.equal(await page.getByRole('button', { name: 'Toggle Auto Cruise' }).isVisible(), true)
  assert.equal(await page.getByRole('region', { name: 'Route map' }).isVisible(), true)
  await options.focus()
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(() => !!document.activeElement?.closest('.environment-controls')), false)
  await page.keyboard.press('KeyL')
  await expectHeadlights('ON', true)
  await page.keyboard.press('KeyX')
  await page.waitForFunction(() => window.experience.carState.wiperMode === 'LOW')
  await options.press('Enter')
  await night.waitFor()
  const wipers = page.getByRole('combobox', { name: 'Wipers' })
  assert.equal(await wipers.inputValue(), 'LOW')
  await wipers.selectOption('AUTO')
  await select('AUTO')
  await page.keyboard.press('KeyE')
  await page.waitForFunction(() => window.experience.carState.engineRunning)
  await expectHeadlights('AUTO', false)
  await page.waitForFunction(() => window.experience.audioVoice.diagnostics.syntheticIdleGain > .5)
  assert.equal(musicRequests.length, 0, 'the soundtrack stays lazy while off')
  const samples = [await profile('miniature-day')]
  await shot('miniature-day')
  await night.click()
  await page.waitForFunction(() => {
    const { studio } = window.experience
    return studio.nightBlend > .12 && studio.nightBlend < .85 && studio.key.intensity < 2.5 && studio.key.intensity > .48
  })
  await atBlend(1)
  assert.equal(await night.getAttribute('aria-pressed'), 'true')
  await expectHeadlights('AUTO', true)
  await page.waitForFunction(() => {
    const { world } = window.experience
    return world.roadLighting.deck.visible && world.roadLighting.bulb.emissiveIntensity > 1 &&
      world.neighborhood.litGlass.emissiveIntensity > .7 && world.districts.finishes.litGlass.emissiveIntensity > .7
  })
  samples.push(await profile('miniature-night'))
  await shot('miniature-night')

  await page.keyboard.press('KeyL')
  await expectHeadlights('OFF', false)
  await night.click()
  await atBlend(0)
  await night.click()
  await atBlend(1)
  await expectHeadlights('OFF', false)
  await select('AUTO')
  await expectHeadlights('AUTO', true)
  await select('ON')
  await night.click()
  await atBlend(0)
  await expectHeadlights('ON', true)
  await select('AUTO')
  await expectHeadlights('AUTO', false)

  await page.keyboard.press('KeyC')
  await page.waitForFunction(() => window.experience.cameras.mode === 'cockpit' && window.experience.cameras.fadeOpacity === 0)
  samples.push(await profile('cockpit-day'))
  await shot('cockpit-day')
  await night.click()
  await atBlend(1)
  await expectHeadlights('AUTO', true)
  samples.push(await profile('cockpit-night'))
  await shot('cockpit-night')
  await night.click()
  await atBlend(0)
  await expectHeadlights('AUTO', false)

  for (let i = 0; i < samples.length; i += 2) {
    const [day, dark] = samples.slice(i, i + 2)
    assert.ok(day.position.every((value, index) => Math.abs(value - dark.position[index]) < .03), JSON.stringify({ day, dark }))
    assert.ok(day.rotation.every((value, index) => Math.abs(value - dark.rotation[index]) < .003))
    assert.equal(dark.draws - day.draws, 1, 'night adds one batched road-light draw')
    assert.ok(dark.triangles > day.triangles && dark.triangles - day.triangles < 1500)
    assert.ok(dark.meanLuma < day.meanLuma * .8, 'night appears darker in the same view')
    assert.ok(dark.road.mean > 13 && dark.road.contrast > 18, JSON.stringify(dark))
    if (dark.dashboard) assert.ok(dark.dashboard.mean > 23 && dark.dashboard.contrast > 32, JSON.stringify(dark))
    assert.ok(dark.fogNear < day.fogNear && dark.key < day.key && dark.reflection < day.reflection)
    assert.notEqual(day.fogColor, dark.fogColor)
  }
  const music = page.getByRole('button', { name: 'Music', exact: true })
  const track = page.getByRole('combobox', { name: 'Track', exact: true })
  await track.selectOption('clear-air')
  await track.selectOption('sincerely')
  assert.equal(musicRequests.length, 0, 'selecting a track while paused stays lazy')
  await music.click()
  await page.waitForFunction(() => {
    const { radio } = window.experience
    return radio.playing && radio.audio.currentTime > .08 && radio.audio.duration > 360
  })
  assert.equal(await music.getAttribute('aria-pressed'), 'true')
  assert.deepEqual([...new Set(musicRequests)], ['sincerely.mp3'])
  await page.keyboard.down('KeyW')
  await page.waitForFunction(() => window.experience.radio.audio.volume < .17)
  await page.keyboard.up('KeyW')
  const playingTrack = (track, min, max) => page.waitForFunction(({ track, min, max }) => {
    const { radio } = window.experience
    return radio.playing && radio.track === track && radio.audio.currentSrc.endsWith('/' + track + '.mp3') &&
      radio.audio.currentTime > .08 && radio.audio.duration > min && radio.audio.duration < max
  }, { track, min, max })
  await track.selectOption('chill-wave')
  await playingTrack('chill-wave', 230, 250)
  await page.evaluate(() => {
    const audio = window.experience.radio.audio
    audio.currentTime = audio.duration - .14
  })
  await playingTrack('clear-air', 173, 193)
  assert.equal(await track.inputValue(), 'clear-air')
  assert.deepEqual([...new Set(musicRequests)], ['sincerely.mp3', 'chill-wave.mp3', 'clear-air.mp3'])
  await options.click()
  assert.equal(await music.isVisible(), false)
  await page.waitForFunction(() => window.experience.radio.playing && window.experience.radio.track === 'clear-air')
  await options.click()
  assert.equal(await track.inputValue(), 'clear-air')
  await music.click()
  await page.waitForFunction(() => !window.experience.radio.playing)
  assert.equal(await music.getAttribute('aria-pressed'), 'false')

  await page.keyboard.press('KeyC')
  await page.waitForFunction(() => window.experience.cameras.mode === 'miniature' && window.experience.cameras.fadeOpacity === 0)
  await page.evaluate(() => {
    const { physics, world, carState, cameras } = window.experience
    physics.reset(carState, world.road.spawn(world.road.bridgeProgress))
    cameras.miniature.settings.distance = 28
    cameras.reseed()
  })
  await night.click()
  await atBlend(1)
  await shot('bridge-night')
  await night.click()
  await atBlend(0)
  await page.waitForFunction(() => {
    const { world } = window.experience
    return !world.roadLighting.deck.visible && world.neighborhood.litGlass.emissiveIntensity === 0
  })
  await options.click()
  assert.equal(await night.isVisible(), false)
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 780 }]) {
    await page.setViewportSize(viewport)
    const cameraButton = await page.locator('.camera-toggle').boundingBox()
    const credits = await page.locator('footer').boundingBox()
    assert.ok(cameraButton && credits && cameraButton.y + cameraButton.height < credits.y,
      'soundtrack credits leave room for the camera control')
  }
  assert.deepEqual(errors, [])
  if (output) writeFileSync(output + '/day-night.json', JSON.stringify(samples, null, 2))
  console.log(JSON.stringify(samples, null, 2))
} finally {
  await browser.close()
}
