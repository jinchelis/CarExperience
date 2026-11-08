import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'

// Run against Vite using the existing optional Playwright setup.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  headless: true,
  args: ['--disable-background-timer-throttling', '--enable-unsafe-swiftshader'],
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
  const read = () => page.evaluate(() => {
    const { miniature, mode, fadeOpacity } = window.experience.cameras
    const { distance, azimuth, angle } = miniature.settings
    return { mode, fadeOpacity, distance, azimuth, angle, min: miniature.minimumDistance,
      max: miniature.maximumDistance, actual: miniature.camera.position.distanceTo(miniature.target),
      fov: miniature.perspective.fov }
  })
  const waitMode = mode => page.waitForFunction(mode => {
    const camera = window.experience.cameras
    return camera.mode === mode && camera.fadeOpacity === 0
  }, mode)
  const zoom = async (amount, count = 1) => {
    await page.mouse.move(600, 430)
    for (let i = 0; i < count; i++) await page.mouse.wheel(0, amount)
  }
  const measure = async name => {
    if (output) await page.screenshot({ path: output + '/' + name + '.png' })
    return page.evaluate(async name => {
      const { renderer, cameras } = window.experience
      const samples = [], costs = [], update = cameras.update
      cameras.update = function (delta) {
        const start = performance.now()
        update.call(this, delta)
        costs.push(performance.now() - start)
      }
      let last
      try {
        await new Promise(resolve => {
          function sample(time) {
            if (last !== undefined) samples.push(time - last)
            last = time
            if (samples.length < 55) requestAnimationFrame(sample)
            else resolve()
          }
          requestAnimationFrame(sample)
        })
      } finally { cameras.update = update }
      const sorted = samples.slice(5).sort((a, b) => a - b)
      return { name, medianMs: sorted[25], p95Ms: sorted[47], draws: renderer.info.render.calls,
        meanCameraMs: costs.reduce((sum, value) => sum + value, 0) / costs.length }
    }, name)
  }

  const initial = await read()
  assert.equal(initial.mode, 'miniature')
  const profiles = [await measure('neighborhood')]
  const wheelCanceled = await page.locator('canvas').evaluate(canvas => {
    const event = new WheelEvent('wheel', { deltaY: -100, cancelable: true })
    return !canvas.dispatchEvent(event)
  })
  assert.equal(wheelCanceled, true)
  await zoom(-900, 3)
  await page.waitForFunction(() => {
    const { miniature } = window.experience.cameras
    return miniature.settings.distance === miniature.minimumDistance &&
      miniature.camera.position.distanceTo(miniature.target) < miniature.minimumDistance + .3
  })
  const close = await read()
  assert.equal(close.fov, initial.fov)
  profiles.push(await measure('close'))

  await page.mouse.move(600, 430)
  await page.mouse.down({ button: 'left' })
  await page.mouse.move(800, 525, { steps: 6 })
  await page.mouse.up()
  const dragged = await read()
  assert.ok(dragged.azimuth < close.azimuth - 40 && dragged.angle > close.angle + 15)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(600, 430)
  await page.mouse.up({ button: 'right' })
  assert.equal((await read()).azimuth, dragged.azimuth)
  await page.mouse.down()
  await page.mouse.move(600, 850, { steps: 4 })
  assert.equal((await read()).angle, 82)
  await page.mouse.move(600, 50, { steps: 4 })
  assert.equal((await read()).angle, 15)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  const blurred = await read()
  await page.mouse.move(750, 350)
  await page.mouse.up()
  assert.equal((await read()).azimuth, blurred.azimuth)
  await page.mouse.down()
  await page.mouse.move(1290, 350, { steps: 5 })
  await page.waitForFunction(() => !window.experience.cameras.drag)
  await page.mouse.move(600, 400)
  assert.equal(await page.evaluate(() => window.experience.cameras.drag), null)
  await page.mouse.up()
  await page.mouse.move(600, 430)
  await page.mouse.down()
  await page.mouse.move(600, 540)
  await page.mouse.up()
  const beforeSwitch = await read()
  await page.locator('.camera-toggle').click()
  await waitMode('cockpit')
  await page.locator('.cockpit-interact-toggle').click()
  assert.equal(await page.locator('.cockpit-interact-toggle').getAttribute('aria-pressed'), 'true')
  await page.mouse.move(600, 430)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(680, 400, { steps: 5 })
  await page.mouse.up({ button: 'right' })
  assert.ok(await page.evaluate(() => Math.abs(window.experience.cameras.targetYaw) > .12))
  profiles.push(await measure('cockpit'))
  await page.keyboard.press('KeyC')
  await waitMode('miniature')
  const returned = await read()
  assert.deepEqual([returned.distance, returned.azimuth, returned.angle],
    [beforeSwitch.distance, beforeSwitch.azimuth, beforeSwitch.angle])

  await zoom(900, 5)
  await page.waitForFunction(() => {
    const { miniature } = window.experience.cameras
    return miniature.settings.distance === miniature.maximumDistance &&
      miniature.camera.position.distanceTo(miniature.target) > miniature.maximumDistance * .99
  })
  const wide = await read()
  assert.equal(wide.fov, close.fov)
  profiles.push(await measure('wide'))
  const framing = await page.evaluate(() => {
    const { cameras, world } = window.experience
    const bounds = world.dioramaBounds, camera = cameras.camera
    const point = world.root.position.clone()
    const corners = []
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
      corners.push(point.set(x, y, z).project(camera).toArray())
    }
    const xs = corners.map(corner => corner[0])
    return corners.every(corner => corner.every(value => Math.abs(value) < 1)) &&
      Math.max(...xs) - Math.min(...xs) > .35
  })
  assert.equal(framing, true)

  const recoverCar = page.getByRole('button', { name: 'Recover Car' })
  assert.equal(await recoverCar.getAttribute('aria-keyshortcuts'), 'T')
  const beforeRecovery = await page.evaluate(() => {
    const { world, physics, carState } = window.experience
    const tree = world.neighborhood.layout.solids.find(s => s.kind === 'trunk' && s.y < 1.3 && s.x > 15 && s.x < 25 && Math.abs(s.z) < 2)
    assertTree(tree)
    const pose = world.road.spawn()
    pose.position.set(tree.x, .25, tree.z)
    physics.reset(carState, pose)
    return { position: pose.position.toArray(), revision: physics.poseRevision }
    function assertTree(tree) { if (!tree) throw Error('Expected a real roadside trunk') }
  })
  await page.keyboard.down('KeyA')
  await recoverCar.click()
  // A key held through recovery must stay cleared when its repeat arrives.
  await page.keyboard.down('KeyA')
  assert.equal(await page.evaluate(() => window.experience.carState.steeringInput), 0)
  await page.keyboard.up('KeyA')
  await page.locator('.recovery-status').getByText('Recovered nearby', { exact: true }).waitFor()
  await page.waitForFunction(revision => {
    const { physics } = window.experience
    return physics.poseRevision === revision + 1 && physics.wheelState.every(wheel => wheel.contact)
  }, beforeRecovery.revision)
  assert.ok(await page.evaluate(([x, , z]) => {
    const position = window.experience.physics.body.translation()
    const distance = Math.hypot(x - position.x, z - position.z)
    return distance > 1 && distance < 20
  }, beforeRecovery.position))
  await page.evaluate(() => {
    const { physics, carState, world } = window.experience
    const pose = world.road.spawn(world.road.bridgeProgress)
    physics.reset(carState, pose)
  })
  await page.keyboard.press('KeyT')
  await page.waitForFunction(() => {
    const { physics } = window.experience
    return physics.body.translation().y > 2 && physics.wheelState.every(wheel => wheel.contact)
  })
  await zoom(-900, 5)
  await page.waitForFunction(() => window.experience.cameras.miniature.distance < 10)
  if (output) await page.screenshot({ path: output + '/bridge.png' })
  await page.keyboard.press('KeyC')
  await waitMode('cockpit')
  const beforeFallback = await page.evaluate(() => {
    const { physics, carState, world } = window.experience
    const pose = world.road.spawn()
    pose.position.set(400, .25, 400)
    physics.reset(carState, pose)
    return physics.poseRevision
  })
  await recoverCar.click()
  await page.locator('.recovery-status').getByText('Recovered at safe spawn', { exact: true }).waitFor()
  await page.waitForFunction(revision => {
    const { physics, world } = window.experience
    const { x, z } = physics.body.translation()
    const spawn = world.road.spawn().position
    return physics.poseRevision === revision + 1 && Math.hypot(x - spawn.x, z - spawn.z) < .5 &&
      physics.wheelState.every(wheel => wheel.contact)
  }, beforeFallback)
  await page.keyboard.press('KeyC')
  await waitMode('miniature')
  await page.keyboard.press('KeyE')
  await page.waitForFunction(() => window.experience.carState.engineRunning)
  await page.keyboard.down('KeyS')
  await page.waitForFunction(() => window.experience.carState.speed < -.8)
  await page.keyboard.up('KeyS')
  assert.equal((await read()).azimuth, beforeSwitch.azimuth)

  const gpu = await page.evaluate(() => {
    const context = window.experience.renderer.getContext()
    const extension = context.getExtension('WEBGL_debug_renderer_info')
    return context.getParameter(extension?.UNMASKED_RENDERER_WEBGL ?? context.RENDERER)
  })
  await page.evaluate(() => window.experience.dispose())
  assert.deepEqual(errors, [])
  console.log('PASS native camera controls, cockpit right-look, Recover Car in both views, T bridge recovery, reverse and disposal')
  console.log(JSON.stringify({ close, wide, profiles, gpu }, null, 2))
} finally {
  await browser.close()
}
