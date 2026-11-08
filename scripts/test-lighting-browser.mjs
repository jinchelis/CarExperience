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
  page.on('pageerror', error => errors.push(String(error)))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await page.route('**/src/main.ts*', async route => {
    const response = await route.fetch()
    await route.fulfill({ response, body: (await response.text()).replace('void experience.start()', 'window.experience = experience; void experience.start()') })
  })
  await page.goto(process.env.WORLD_URL ?? 'http://127.0.0.1:5173')
  await page.waitForFunction(() => window.experience?.cameras, null, { timeout: 120000 })
  const evaluate = (fn, arg) => page.evaluate(fn, arg)
  const wait = (fn, arg) => page.waitForFunction(fn, arg)
  const press = code => page.keyboard.press(code)
  const frames = (count = 4) => evaluate(count => new Promise(resolve => {
    function frame() { if (--count) requestAnimationFrame(frame); else resolve() }
    requestAnimationFrame(frame)
  }), count)
  const view = async (offset, target = [0, .55, 0]) => {
    await evaluate(({ offset, target }) => {
      const { studio, cameras, controls, camera } = window.experience
      cameras.setDevelopmentOrbit(true)
      const car = studio.vehicle
      const place = (point, values) => point.set(...values).applyQuaternion(car.quaternion).add(car.position)
      place(controls.target, target)
      place(camera.position, offset)
      controls.update()
    }, { offset, target })
    await frames()
  }
  const shot = async name => {
    if (!output) return
    // Freeze the shared phase for a consistent diagnostic exposure.
    await evaluate(() => {
      const state = window.experience.carState
      const update = state.update
      state.update = function (delta) { update.call(this, delta); this.blinkElapsed = 0 }
      window.restoreBlink = () => { state.update = update }
    })
    try {
      await frames(2)
      await page.screenshot({ path: output + '/' + name + '.png' })
    } finally { await evaluate(() => window.restoreBlink()) }
  }
  const profile = name => evaluate(async name => {
    const { renderer } = window.experience
    const samples = []
    let last
    await new Promise(resolve => {
      function frame(time) {
        if (last !== undefined) samples.push(time - last)
        last = time
        if (samples.length < 65) requestAnimationFrame(frame)
        else resolve()
      }
      requestAnimationFrame(frame)
    })
    const sorted = samples.slice(5).sort((a, b) => a - b)
    return { name, medianMs: sorted[30], p95Ms: sorted[56], draws: renderer.info.render.calls }
  }, name)

  await evaluate(() => {
    const { world, physics, carState } = window.experience
    physics.reset(carState, world.road.spawn(.045))
  })
  await view([5, 5, 13], [0, .2, 4])
  const profiles = [await profile('day · headlights off')]
  await shot('day-off')
  await evaluate(() => {
    const e = window.experience, r = e.renderer, draw = r.render
    let pending
    window.lightTraces = []
    window.addEventListener('keydown', event => {
      if (event.code === 'KeyL') pending = { at: performance.now(), beforePrograms: r.info.programs.length, before: e.carState.headlights }
    }, true)
    window.addEventListener('keydown', event => { if (event.code === 'KeyL') pending.after = e.carState.headlights })
    r.render = function (...args) {
      if (!pending) return draw.apply(this, args)
      const trace = pending
      pending = undefined
      const start = performance.now()
      const heads = e.exteriorLights.lamps.filter(l => l.kind === 'head')
      trace.toRenderMs = start - trace.at
      trace.heads = heads.map(l => ({ lens: l.material.emissiveIntensity, beam: l.beam.intensity }))
      draw.apply(this, args)
      trace.renderMs = performance.now() - start
      trace.afterPrograms = r.info.programs.length
      requestAnimationFrame(() => {
        trace.toNextFrameMs = performance.now() - trace.at
        window.lightTraces.push(trace)
      })
    }
  })
  await press('KeyL')
  await wait(() => window.lightTraces.length === 1)
  profiles.push(await profile('day · headlights on'))
  await shot('day-beams')
  await press('KeyL')
  await wait(() => window.lightTraces.length === 2)
  const traces = await evaluate(() => window.lightTraces)
  for (const [i, trace] of traces.entries()) {
    assert.equal(trace.before, i === 1)
    assert.equal(trace.after, i === 0)
    assert.equal(trace.heads.length, 2)
    assert.ok(trace.heads.every(head => (head.lens > 0) === trace.after && (head.beam > 0) === trace.after))
    assert.equal(trace.afterPrograms, trace.beforePrograms, 'L must reuse the rendered shader variants')
  }

  // Sample rendered material values in both halves of the shared flash cycle.
  const signals = (left, right, phase = true) => wait(({ left, right, phase }) => {
    const { exteriorLights, carState } = window.experience
    if (phase !== carState.blinkOn) return false
    const lamps = exteriorLights.lamps.filter(l => ['frontSignal', 'rearSignal', 'mirrorSignal', 'coverSignal'].includes(l.kind))
    return lamps.length === 10 && lamps.every(l => (l.material.emissiveIntensity > 0) === (l.side === 'left' ? left : right))
  }, { left, right, phase })
  await view([5, 2.7, 5.6])
  await press('KeyQ'); await signals(true, false); await shot('day-left-front-mirror')
  await signals(false, false, false)
  profiles.push(await profile('day · left turn'))
  await view([-5, 2.7, 5.6])
  await press('KeyR'); await signals(false, true); await shot('day-right-front-mirror')
  profiles.push(await profile('day · right turn'))
  await press('KeyH'); await signals(true, true)
  await view([3.7, 2.5, -6])
  await shot('day-rear-hazards')
  await signals(false, false, false)
  profiles.push(await profile('day · hazards'))
  await press('KeyH'); await signals(false, false, false)

  await press('KeyE')
  await wait(() => window.experience.carState.engineRunning)
  await page.keyboard.down('KeyS')
  await wait(() => window.experience.carState.speed < -.8)
  await page.keyboard.up('KeyS')
  await wait(() => window.experience.exteriorLights.lamps.filter(l => l.kind === 'reverse').every(l => l.material.emissiveIntensity > 0))
  await page.keyboard.down('KeyW')
  await wait(() => window.experience.exteriorLights.lamps.find(l => l.kind === 'brake').material.emissiveIntensity > 0)
  await shot('day-brake-reverse')
  profiles.push(await profile('day · braking in reverse'))
  await page.keyboard.up('KeyW')
  await wait(() => window.experience.exteriorLights.lamps.find(l => l.kind === 'brake').material.emissiveIntensity === 0)
  await press('KeyT')
  await page.getByText('Recovered nearby', { exact: true }).waitFor()
  await wait(() => window.experience.exteriorLights.lamps.filter(l => l.kind === 'brake' || l.kind === 'reverse').every(l => l.material.emissiveIntensity === 0))

  await evaluate(() => window.experience.studio.previewDusk(true))
  await view([5, 5, 13], [0, .2, 4])
  await shot('dark-off')
  await press('KeyL')
  await shot('dark-beams')
  await press('KeyH')
  await view([5, 2.7, 5.6])
  await shot('dark-front-hazards')
  await view([-3.7, 2.5, -6])
  await shot('dark-rear-hazards')
  await evaluate(() => {
    const { studio, cameras } = window.experience
    studio.previewDusk(false)
    cameras.setDevelopmentOrbit(false)
    cameras.miniature.settings.distance = cameras.miniature.minimumDistance
    cameras.reseed()
  })
  profiles.push(await profile('close Miniature · headlights and hazards'))
  await press('KeyC')
  await wait(() => window.experience.cameras.mode === 'cockpit' && window.experience.cameras.fadeOpacity === 0)
  profiles.push(await profile('cockpit · headlights and hazards'))
  await press('KeyT')
  await wait(() => {
    const { carState, exteriorLights, studio } = window.experience
    const nose = studio.vehicle.position.clone().set(0, 0, 1).applyQuaternion(studio.vehicle.quaternion)
    return carState.headlights && carState.hazardLights && exteriorLights.lamps.filter(l => l.beam).every(l => {
      const from = l.beam.getWorldPosition(nose.clone()), to = l.beam.target.getWorldPosition(nose.clone())
      return l.beam.intensity > 0 && to.sub(from).normalize().dot(nose) > .98
    })
  })
  await press('KeyC')
  await wait(() => window.experience.cameras.mode === 'miniature' && window.experience.cameras.fadeOpacity === 0)
  await evaluate(() => {
    const { cameras } = window.experience
    cameras.miniature.settings.distance = 60
    cameras.reseed()
  })
  profiles.push(await profile('wide Miniature · headlights and hazards'))
  const gpu = await evaluate(() => {
    const gl = window.experience.renderer.getContext()
    const extension = gl.getExtension('WEBGL_debug_renderer_info')
    return gl.getParameter(extension?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
  })
  await evaluate(() => window.experience.dispose())
  assert.deepEqual(errors, [])
  const result = { traces, profiles, gpu }
  if (output) writeFileSync(output + '/lighting.json', JSON.stringify(result, null, 2))
  console.log('PASS native lighting keys, first-render lens and beam sync, stable shader counts, shared flash phases, brake/reverse, camera modes, Recover Here, and disposal')
  console.log(JSON.stringify(result, null, 2))
} finally {
  await browser.close()
}
