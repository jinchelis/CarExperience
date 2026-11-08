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
  const favicon = new URL('/favicon.ico', url).href
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  page.on('console', message => {
    const { url } = message.location()
    // Chrome requests an implicit favicon from this project, which has none.
    if (url === favicon && message.text().includes('404 (Not Found)')) return
    if (message.type() === 'error') errors.push(`${url}: ${message.text()}`)
  })
  const press = code => page.keyboard.press(code)
  const status = page.locator('.cruise-status')
  const mode = value => page.waitForFunction(value => window.experience.cruise.mode === value, value)
  const ready = () => page.waitForFunction(() => window.experience.physics.wheelState.every(wheel => wheel.contact))
  const shot = async name => {
    if (!output) return
    await page.waitForTimeout(250)
    await page.screenshot({ path: output + '/' + name + '.png' })
  }
  await page.goto(url)
  await page.waitForFunction(() => window.experience?.cameras && window.experience?.cruise, null, { timeout: 120000 })
  // This suite isolates the original routes and static obstacle behavior.
  await page.evaluate(() => { window.experience.world.wildlife.automatic = false })
  await ready()
  await status.getByText('AUTO CRUISE OFF', { exact: true }).waitFor()
  await press('KeyP')
  await status.getByText('AUTO CRUISE OFF · Start the engine with E').waitFor()
  await press('KeyE')
  await page.waitForFunction(() => window.experience.carState.engineRunning)
  const revision = await page.evaluate(() => window.experience.physics.poseRevision)

  // Use the same Wide Miniature framing and loaded renderer for both samples.
  await page.evaluate(() => {
    const { cameras } = window.experience
    cameras.miniature.settings.distance = cameras.miniature.maximumDistance
    cameras.reseed()
  })
  const profile = name => page.evaluate(async name => {
    const { cruise, renderer } = window.experience
    const update = cruise.update, distance = cruise.obstacle.distance
    const frames = []
    let navTime = 0, scans = 0, queryTime = 0, steps = 0
    cruise.update = dt => {
      const start = performance.now()
      update(dt)
      navTime += performance.now() - start
      steps++
    }
    cruise.obstacle.distance = function (...args) {
      const start = performance.now()
      const result = distance.apply(this, args)
      queryTime += performance.now() - start
      scans++
      return result
    }
    try {
      await new Promise(resolve => {
        let last
        function sample(now) {
          if (last !== undefined) frames.push(now - last)
          last = now
          if (frames.length < 90) requestAnimationFrame(sample)
          else resolve()
        }
        requestAnimationFrame(sample)
      })
    } finally {
      cruise.update = update
      cruise.obstacle.distance = distance
    }
    frames.sort((a, b) => a - b)
    const gl = renderer.getContext()
    return { name, meanFrameMs: frames.reduce((a, b) => a + b) / frames.length, p95FrameMs: frames[85],
      navigationMsPerStep: (navTime - queryTime) / steps, obstacleMsPerScan: scans ? queryTime / scans : 0,
      steps, scans, draws: renderer.info.render.calls, gpu: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) }
  }, name)
  const profiles = [await profile('wide · cruise off')]
  await press('KeyP')
  await status.getByText('AUTO CRUISE ON', { exact: true }).waitFor()
  profiles.push(await profile('wide · cruise on'))
  await page.waitForFunction(() => window.experience.carState.speed > 2)
  await page.evaluate(() => {
    const { cameras } = window.experience
    cameras.miniature.settings.distance = 18
    cameras.reseed()
  })
  await shot('01-activation')

  // Advance the same fixed-step controller and loaded Rapier world between
  // checkpoints so the full route can be tested without waiting several minutes.
  const drive = options => page.evaluate(({ route = 'main', progress, circuit, until, junction, frames = 18000 }) => {
    const e = window.experience
    const { cruise, physics, carState, world, renderer, cameras, studio } = e
    const road = world.network.routes.find(r => r.id === route)
    const marker = progress === undefined ? undefined : road.sample(progress).position
    renderer.setAnimationLoop(null)
    try {
      for (let step = 0; step < frames; step++) {
        physics.update(1 / 60, carState, cruise.update)
        const position = physics.body.translation()
        if (until === 'stopped' && cruise.mode === 'obstacle' && Math.abs(carState.speed) < .06)
          return { position, speed: carState.speed }
        if (until === 'resumed' && cruise.mode === 'on' && carState.speed > 2) return { position, speed: carState.speed }
        if (junction && cruise.circuitId === circuit && cruise.activeTurn?.junction === junction && carState.blinkOn)
          return { position, speed: carState.speed }
        if (cruise.mode !== 'on' && !(until && cruise.mode === 'obstacle'))
          throw Error(JSON.stringify({ mode: cruise.mode, position, route: cruise.routeId, circuit: cruise.circuitId, step }))
        if (!physics.wheelState.every(wheel => wheel.contact))
          throw Error(`Loss of wheel support on ${cruise.routeId} at ${step}`)
        if (marker && (!circuit || cruise.circuitId === circuit) && cruise.routeId === route &&
            Math.hypot(marker.x - position.x, marker.z - position.z) < 2.5)
          return { position, speed: carState.speed, circuit: cruise.circuitId, revision: physics.poseRevision }
      }
      throw Error(`Cruise never reached ${until ?? route} at ${progress} (${circuit})`)
    } finally {
      physics.render(studio.vehicle)
      cameras.reseed(false)
      e.previousTime = 0
      renderer.setAnimationLoop(e.animate)
    }
  }, options)

  const physicalSignals = (left, right, phase = true) => page.waitForFunction(({ left, right, phase }) => {
    const { carState, exteriorLights, studio } = window.experience
    if (carState.blinkOn !== phase) return false
    const kinds = ['frontSignal', 'rearSignal', 'mirrorSignal']
    return kinds.every(kind => {
      const lamps = exteriorLights.lamps.filter(lamp => lamp.kind === kind)
      return lamps.length === 2 && lamps.every(({ mesh, material, side }) => {
        // Measure each emitter in the rendered car's frame, where +X is left.
        const center = mesh.geometry.boundingBox.getCenter(mesh.position.clone())
        const physicalSide = studio.vehicle.worldToLocal(mesh.localToWorld(center)).x > 0 ? 'left' : 'right'
        return physicalSide === side && (material.emissiveIntensity > 0) === (phase && (side === 'left' ? left : right))
      })
    })
  }, { left, right, phase })

  const shotSignal = async (name, side) => {
    if (!output) return
    await page.waitForFunction(side => {
      const e = window.experience
      const { cameras, camera, controls, studio, carState, renderer } = e
      if (!carState.blinkOn || !(side === 'left' ? carState.leftIndicator : carState.rightIndicator)) return false
      renderer.setAnimationLoop(null)
      cameras.setDevelopmentOrbit(true)
      const car = studio.vehicle
      controls.target.copy(car.position).addScaledVector(camera.up, .6)
      camera.position.set(side === 'left' ? 5 : -5, 2.8, 7).applyQuaternion(car.quaternion).add(car.position)
      controls.update()
      e.previousTime = 0
      e.animate(performance.now())
      return true
    }, side)
    try {
      await page.screenshot({ path: output + '/' + name + '.png' })
    } finally {
      await page.evaluate(() => {
        const e = window.experience
        e.cameras.setDevelopmentOrbit(false)
        e.previousTime = 0
        e.renderer.setAnimationLoop(e.animate)
      })
    }
  }

  const bridgeProgress = await page.evaluate(() => window.experience.world.road.bridgeProgress)
  const checkpoints = [
    ['02-first-bend', { progress: .11, circuit: 'main-loop' }],
    ['03-bridge', { progress: bridgeProgress, circuit: 'main-loop' }],
    ['04-canal-east-junction', { route: 'east-bypass', progress: .014, circuit: 'east-loop' }],
    ['05-east-bypass', { route: 'east-bypass', progress: .39, circuit: 'east-loop' }],
    ['06-market-lane', { route: 'market-lane', progress: .46, circuit: 'market-loop' }],
  ]
  const measurements = []
  for (const [name, options] of checkpoints) {
    if (name.includes('canal-east')) {
      await drive({ junction: 'canal-east', circuit: 'east-loop' })
      await physicalSignals(false, true)
      await shotSignal('signal-right-canal-east', 'right')
      await physicalSignals(false, false, false)
      await press('KeyH')
      await physicalSignals(true, true)
      await press('KeyH')
      await physicalSignals(false, true)
    }
    if (name.includes('market-lane')) {
      await drive({ junction: 'market-north', circuit: 'market-loop' })
      await physicalSignals(true, false)
      await shotSignal('signal-left-market-north', 'left')
      await press('KeyC')
      await page.waitForFunction(() => window.experience.cameras.mode === 'cockpit')
      await physicalSignals(true, false)
      await press('KeyC')
      await page.waitForFunction(() => window.experience.cameras.mode === 'miniature')
    }
    const reached = await drive(options)
    assert.equal(reached.revision, revision)
    if (name.includes('bridge')) assert.ok(reached.position.y > 1.8)
    if (name.includes('market-lane')) await physicalSignals(false, false, false)
    measurements.push({ name, ...reached })
    await shot(name)
  }
  await press('KeyC')
  await page.waitForFunction(() => window.experience.cameras.mode === 'cockpit' && window.experience.cameras.fadeOpacity === 0)
  assert.equal(await status.textContent(), 'AUTO CRUISE ON')
  await shot('07-market-cockpit')
  await press('KeyC')
  await page.waitForFunction(() => window.experience.cameras.mode === 'miniature' && window.experience.cameras.fadeOpacity === 0)
  await press('KeyP')
  await mode('off')

  // Start another active maneuver and exercise manual priority and recovery.
  const resetForSignal = async () => {
    await page.evaluate(() => {
      const { world, physics, carState } = window.experience
      const east = world.network.routes.find(road => road.id === 'east-bypass')
      physics.reset(carState, world.network.spawn(east, .88))
    })
    await ready()
    await press('KeyP')
    await mode('on')
    await drive({ junction: 'south-gate', circuit: 'east-loop' })
    await physicalSignals(false, true)
  }
  await resetForSignal()
  await press('KeyQ')
  await physicalSignals(true, false)
  await page.keyboard.down('KeyA')
  await mode('off')
  await page.keyboard.up('KeyA')
  await physicalSignals(true, false)
  await press('KeyQ')
  await physicalSignals(false, false, false)
  await resetForSignal()
  await press('KeyT')
  await mode('off')
  await physicalSignals(false, false, false)
  await resetForSignal()
  await press('KeyH')
  await physicalSignals(true, true)
  await press('KeyT')
  await mode('off')
  await physicalSignals(true, true)
  await press('KeyH')
  await physicalSignals(false, false, false)

  const reset = async (progress = .015, offRoad = false) => {
    await page.evaluate(({ progress, offRoad }) => {
      const { world, physics, carState } = window.experience
      const pose = world.road.spawn(progress)
      if (offRoad) pose.position.set(-45, .22, 70)
      physics.reset(carState, pose)
    }, { progress, offRoad })
    await ready()
  }
  await reset(.015, true)
  await press('KeyP')
  await status.getByText('AUTO CRUISE OFF · Use Recover Car or T').waitFor()
  await reset()
  await press('KeyP')
  await mode('on')
  await page.evaluate(async () => {
    const { world, physics, studio } = window.experience
    const { installEnvironmentCollision } = await import('/src/world/EnvironmentCollision.ts')
    const { BoxGeometry, Mesh, MeshStandardMaterial } = await import('/node_modules/three/build/three.module.js')
    const { position, tangent } = world.road.sample(.098)
    const shape = { name: 'Test barrier', kind: 'wall', x: position.x, y: position.y + .48, z: position.z,
      width: 5.1, height: .96, depth: .65, yaw: Math.atan2(tangent.x, tangent.z) }
    const [{ collider }] = installEnvironmentCollision(physics, [shape])
    const mesh = new Mesh(new BoxGeometry(shape.width, shape.height, shape.depth), new MeshStandardMaterial({ color: 0xee781b }))
    mesh.position.set(shape.x, shape.y, shape.z)
    mesh.rotation.y = shape.yaw
    studio.scene.add(mesh)
    window.testBarrier = { collider, mesh }
  })
  const stopped = await drive({ until: 'stopped', frames: 1000 })
  await status.getByText('AUTO CRUISE PAUSED — OBSTACLE').waitFor()
  await shot('08-obstacle-stop')
  await page.waitForTimeout(800)
  await mode('obstacle')
  const stoppedDistance = await page.evaluate(({ x, z }) => {
    const { physics } = window.experience
    const p = physics.body.translation()
    return Math.hypot(p.x - x, p.z - z)
  }, stopped.position)
  assert.ok(stoppedDistance < .2)
  assert.ok(await page.evaluate(() => window.experience.carState.brake > .1))
  await page.keyboard.down('KeyA')
  await mode('off')
  assert.equal(await page.evaluate(() => window.experience.carState.brake), 0)
  await page.keyboard.up('KeyA')
  await press('KeyP')
  await drive({ until: 'stopped', frames: 700 })
  await page.evaluate(() => {
    const { collider, mesh } = window.testBarrier
    window.experience.physics.world.removeCollider(collider, true)
    mesh.removeFromParent()
    mesh.geometry.dispose()
    mesh.material.dispose()
    delete window.testBarrier
  })
  await drive({ until: 'resumed', frames: 500 })
  await mode('on')
  await shot('09-obstacle-cleared')

  for (const [key, command] of [['KeyA', 'steeringInput'], ['KeyW', 'driveDemand'], ['KeyS', 'brake']]) {
    await reset()
    await press('KeyP')
    await mode('on')
    await page.waitForFunction(() => window.experience.carState.speed > 1)
    await page.keyboard.down(key)
    await mode('off')
    assert.equal(await page.evaluate(command => window.experience.carState[command], command), 1)
    await page.keyboard.up(key)
    assert.deepEqual(await page.evaluate(() => {
      const { driveDemand, brake, steeringInput } = window.experience.carState
      return [driveDemand, brake, steeringInput]
    }), [0, 0, 0])
  }
  for (const recover of [() => press('KeyT'), () => page.getByRole('button', { name: 'Recover Car' }).click()]) {
    await reset()
    await press('KeyP')
    await mode('on')
    const oldPose = await page.evaluate(() => window.experience.physics.poseRevision)
    await recover()
    await mode('off')
    await page.waitForFunction(revision => window.experience.physics.poseRevision === revision + 1, oldPose)
    await page.locator('.recovery-status').getByText('Recovered nearby').waitFor()
  }
  await ready()
  await press('KeyP')
  await mode('on')
  await press('KeyE')
  await mode('off')
  assert.deepEqual(await page.evaluate(() => {
    const { driveDemand, brake, steeringInput } = window.experience.carState
    return [driveDemand, brake, steeringInput]
  }), [0, 0, 0])

  await page.evaluate(() => window.experience.dispose())
  const report = { profiles, checkpoints: measurements, obstacleStop: stopped }
  if (output) writeFileSync(output + '/cruise-report.json', JSON.stringify(report, null, 2))
  assert.deepEqual(errors, [])
  console.log('PASS Chrome activation, uninterrupted scenic traversal, cameras, obstacle pause/resume, manual overrides, recovery, and engine-off release')
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}
