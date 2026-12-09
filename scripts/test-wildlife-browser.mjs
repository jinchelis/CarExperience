import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
  args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling'] })
const output = process.env.WORLD_REPORT_DIR
if (output) mkdirSync(output, { recursive: true })

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'en-US' })
  const url = process.env.WORLD_URL ?? 'http://127.0.0.1:5173'
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  page.on('console', message => {
    if (message.type() === 'error' && message.location().url !== new URL('/favicon.ico', url).href)
      errors.push(message.text())
  })
  await page.goto(url)
  await page.waitForFunction(() => window.experience?.cameras && window.experience?.world.wildlife, null, { timeout: 120000 })
  const shot = name => output && page.screenshot({ path: `${output}/${name}.png` })
  const press = code => page.keyboard.press(code)
  await press('KeyE')
  await page.waitForFunction(() => window.experience.carState.engineRunning)
  await page.evaluate(() => {
    const { world, physics, carState } = window.experience
    world.wildlife.automatic = false
    physics.reset(carState, world.road.spawn(.32))
  })
  await page.waitForFunction(() => window.experience.physics.wheelState.every(wheel => wheel.contact))
  await page.evaluate(() => {
    const { cameras, camera, controls } = window.experience
    cameras.setDevelopmentOrbit(true)
    camera.position.set(58.5, 1.25, 77.8)
    controls.target.set(56.3, -1.03, 70.9)
    controls.update()
  })
  await shot('wildlife-01-swimming')
  await page.evaluate(() => {
    const { cameras, world } = window.experience
    cameras.setDevelopmentOrbit(false)
    cameras.miniature.settings.distance = 22
    cameras.miniature.settings.angle = 54
    cameras.reseed()
    world.wildlife.request('sakura-canal')
  })
  await press('KeyP')
  await page.waitForFunction(() => window.experience.cruise.mode === 'on')

  // Use the normal fixed-step Rapier callback between visible checkpoints.
  const advance = (checkpoint, frames = 1600) => page.evaluate(({ checkpoint, frames }) => {
    const e = window.experience
    const { physics, carState, world, cruise, renderer } = e
    const zone = world.wildlife.zones[0]
    renderer.setAnimationLoop(null)
    const costs = {}
    const undo = []
    const instrument = (name, object, method) => {
      const original = object[method]
      costs[name] = { ms: 0, calls: 0 }
      object[method] = function (...args) {
        const start = performance.now()
        const result = original.apply(this, args)
        costs[name].ms += performance.now() - start
        costs[name].calls++
        return result
      }
      undo.push(() => { object[method] = original })
    }
    instrument('cruise', cruise, 'update')
    instrument('wildlife', world.wildlife, 'update')
    instrument('crossingScan', world.wildlife, 'distance')
    instrument('solidScan', cruise.obstacle, 'distance')
    const match = {
      reserved: () => zone.phase === 'reserved' && cruise.yieldingToWildlife,
      braking: () => cruise.yieldingToWildlife && carState.brake > .08 && carState.speed > 1.5,
      crossing: () => zone.phase === 'crossing' && zone.occupying === 2 && zone.elapsed > 4.25,
      cockpit: () => zone.phase === 'crossing' && zone.occupying === 2 && zone.elapsed > 5 && frame % 30 === 0,
      follower: () => zone.phase === 'crossing' && zone.occupying === 1 && zone.elapsed > 6,
      cleared: () => zone.phase === 'returning',
      resumed: () => cruise.mode === 'on' && carState.speed > 1.2,
    }
    let frame = 0
    try {
      for (; frame < frames; frame++) {
        physics.update(1 / 60, carState, cruise.update)
        if (cruise.mode === 'lost') throw Error('Auto Cruise lost its route')
        if (!match[checkpoint]()) continue
        const p = physics.body.translation()
        physics.render(e.studio.vehicle)
        e.cameras.reseed(false)
        if (checkpoint === 'cockpit') {
          // Use the normal cockpit look range to glance at the moving flock.
          const forward = zone.center.clone().set(0, 0, 1).applyQuaternion(e.studio.vehicle.quaternion)
          const look = zone.birds[1].root.position.clone()
          look.y += .42
          look.sub(e.cameras.cockpit.position)
          e.cameras.yaw = e.cameras.targetYaw = Math.atan2(forward.z * look.x - forward.x * look.z, forward.x * look.x + forward.z * look.z)
          e.cameras.pitch = e.cameras.targetPitch = Math.atan2(look.y, Math.hypot(look.x, look.z))
        }
        e.previousTime = 0
        e.animate(performance.now())
        let birdPixels
        if (checkpoint === 'cockpit') {
          const raster = document.createElement('canvas')
          raster.width = 640
          raster.height = 450
          const context = raster.getContext('2d', { willReadFrequently: true })
          const read = () => {
            renderer.render(e.studio.scene, e.cameras.camera)
            context.drawImage(renderer.domElement, 0, 0, raster.width, raster.height)
            return context.getImageData(0, 0, raster.width, raster.height).data
          }
          const visible = read()
          zone.birds.forEach(({ root }) => { root.visible = false })
          const hidden = read()
          zone.birds.forEach(({ root }) => { root.visible = true })
          birdPixels = 0
          for (let i = 0; i < visible.length; i += 4) {
            if (Math.max(Math.abs(visible[i] - hidden[i]), Math.abs(visible[i + 1] - hidden[i + 1]),
              Math.abs(visible[i + 2] - hidden[i + 2])) > 8) birdPixels++
          }
          if (birdPixels < 20) continue
          renderer.render(e.studio.scene, e.cameras.camera)
        }
        const visibleBirds = zone.birds.filter(({ root }) => {
          const ndc = root.position.clone().addScaledVector(e.cameras.camera.up, .32).project(e.cameras.camera)
          return Math.abs(ndc.x) < .99 && Math.abs(ndc.y) < .99 && Math.abs(ndc.z) < 1
        }).length
        return { checkpoint, time: world.wildlife.elapsed, speed: carState.speed * 3.6, brake: carState.brake, visibleBirds, birdPixels,
          gap: -(p.x - zone.center.x) * zone.tangent.x - (p.z - zone.center.z) * zone.tangent.z - zone.halfLength - 2.25,
          phase: zone.phase, occupying: zone.occupying, cruise: cruise.mode, costs }
      }
      throw Error(JSON.stringify({ checkpoint, phase: zone.phase, mode: cruise.mode, speed: carState.speed }))
    } finally {
      undo.forEach(restore => restore())
    }
  }, { checkpoint, frames })

  const samples = []
  samples.push(await advance('reserved'))
  const status = page.locator('.cruise-status')
  await status.getByText('AUTO CRUISE — YIELDING TO WILDLIFE', { exact: true }).waitFor()
  samples.push(await advance('braking'))
  await shot('wildlife-02-braking')
  const crossing = await advance('crossing')
  samples.push(crossing)
  assert.ok(crossing.speed < .36 && crossing.gap > 1 && crossing.occupying === 2 && crossing.visibleBirds === 2)
  await shot('wildlife-03-stopped-miniature')
  await page.evaluate(() => {
    const e = window.experience
    e.previousTime = 0
    e.renderer.setAnimationLoop(e.animate)
  })
  await press('KeyC')
  await page.waitForFunction(() => window.experience.cameras.mode === 'cockpit' && window.experience.cameras.fadeOpacity === 0)
  await status.getByText('AUTO CRUISE — YIELDING TO WILDLIFE').waitFor()
  const cockpit = await advance('cockpit')
  assert.ok(cockpit.visibleBirds > 0, JSON.stringify(cockpit))
  samples.push(cockpit)
  await shot('wildlife-04-crossing-cockpit')
  const follower = await advance('follower')
  assert.equal(follower.cruise, 'obstacle')
  assert.ok(follower.speed < .36)
  samples.push(follower)
  samples.push(await advance('cleared'))
  const resumed = await advance('resumed')
  assert.equal(resumed.occupying, 0)
  samples.push(resumed)
  await shot('wildlife-05-resumed')

  await press('KeyT')
  await page.evaluate(() => {
    const e = window.experience
    e.previousTime = 0
    e.renderer.setAnimationLoop(e.animate)
  })
  await status.getByText('AUTO CRUISE OFF', { exact: true }).waitFor()
  await page.locator('.recovery-status').getByText('Recovered nearby').waitFor()
  await page.waitForFunction(() => window.experience.physics.wheelState.every(wheel => wheel.contact))
  await press('KeyP')
  await status.getByText('AUTO CRUISE ON', { exact: true }).waitFor()
  // Recreate the yield, then exercise the actual button with a blocked nearest landing.
  await page.evaluate(() => {
    const { world, physics, carState, cruise } = window.experience
    cruise.stop()
    const zone = world.wildlife.zones[0]
    for (let frame = 0; frame < 300 && zone.phase !== 'idle'; frame++) physics.update(1 / 60, carState, cruise.update)
    if (!world.wildlife.request(zone.id)) throw Error('Sakura crossing did not reset')
    physics.reset(carState, world.network.spawn(world.road, .32))
  })
  await page.waitForFunction(() => window.experience.physics.wheelState.every(wheel => wheel.contact))
  await press('KeyP')
  await status.getByText('AUTO CRUISE ON', { exact: true }).waitFor()
  await advance('crossing')
  await status.getByText('AUTO CRUISE — YIELDING TO WILDLIFE', { exact: true }).waitFor()
  const before = await page.evaluate(() => {
    const { world, physics, carState } = window.experience
    physics.reset(carState, world.network.spawn(world.road, .515))
    return { revision: physics.poseRevision, origin: physics.body.translation() }
  })
  await page.getByRole('button', { name: 'Recover Car', exact: true }).click()
  await page.locator('.recovery-status').getByText('Recovered nearby').waitFor()
  const recovery = await page.evaluate(({ revision, origin }) => {
    const { world, physics, cruise } = window.experience
    const zone = world.wildlife.zones[0]
    const landing = physics.body.translation()
    const gap = Math.abs(zone.center.clone().copy(landing).sub(zone.center).dot(zone.tangent)) - zone.halfLength
    return { relocated: physics.poseRevision > revision, gap, distance: zone.center.clone().copy(landing).distanceTo(origin),
      occupying: zone.occupying, cruise: cruise.mode }
  }, before)
  assert.ok(recovery.relocated && recovery.occupying > 0 && recovery.cruise === 'off', JSON.stringify(recovery))
  assert.ok(recovery.gap > 2.25 && recovery.distance < 5, 'the button finds a nearby landing clear of the crossing')
  const sums = {}
  for (const { costs } of samples) for (const [name, sample] of Object.entries(costs)) {
    const sum = sums[name] ??= { ms: 0, calls: 0 }
    sum.ms += sample.ms
    sum.calls += sample.calls
  }
  const costs = Object.fromEntries(Object.entries(sums).map(([name, { ms, calls }]) => [name, ms / calls]))
  costs.navigation = (sums.cruise.ms - sums.wildlife.ms - sums.crossingScan.ms - sums.solidScan.ms) / sums.cruise.calls
  const report = { samples: samples.map(({ costs, ...sample }) => sample), recovery, msPerCall: costs }
  assert.deepEqual(errors, [])
  if (output) writeFileSync(`${output}/wildlife.json`, JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}
