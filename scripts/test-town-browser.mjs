import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
  args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling'] })
const output = process.env.WORLD_REPORT_DIR
if (output) mkdirSync(output, { recursive: true })

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await page.route('**/src/main.ts*', async route => {
    const response = await route.fetch()
    await route.fulfill({ response, body: (await response.text()).replace('void experience.start()', 'window.experience = experience; void experience.start()') })
  })
  await page.goto(process.env.WORLD_URL ?? 'http://127.0.0.1:5173')
  await page.waitForFunction(() => window.experience?.cameras, null, { timeout: 120000 })
  const landmarkSolids = await page.evaluate(() => {
    const { world, physics } = window.experience
    if (!world.collisionLayout) return null // The matched handoff baseline predates this layout.
    const expected = world.collisionLayout.filter(s => /JINDEV (outcrop|cedar trunk|monument footing|timber terrace)|Main street utility pole/.test(s.name))
    const colliders = []
    physics.world.colliders.forEach(collider => colliders.push(collider.translation()))
    return { count: expected.length, missing: expected.filter(s => !colliders.some(p =>
      Math.hypot(s.x-p.x,s.y-p.y,s.z-p.z)<.002)).map(s => s.name) }
  })
  if (landmarkSolids) {
    assert.ok(landmarkSolids.count > 25)
    assert.deepEqual(landmarkSolids.missing, [])
  }
  const views = [
    { name: 'JINDEV ridge panorama', route: 0, progress: .22, eye: [75, 29, 30], target: [26, 11, 98] },
    { name: 'Original residential', route: 0, progress: .047, eye: [14, 7.5, 18], target: [-3, 2.4, 10] },
    { name: 'Canal bridge approach', route: 0, progress: .275, eye: [37, 7.5, 57], target: [49, 1.8, 48] },
    { name: 'JINCHELIS shopping street', route: 0, progress: .103, eye: [17, 8, 47], target: [-4, 2, 32] },
    { name: 'Aoba residential', route: 1, progress: .31, eye: [167, 16, 42], target: [139, 3, 21] },
    { name: 'Market Lane', route: 2, progress: .7, eye: [99, 7.4, -19], target: [119, 1.9, -8] },
    { name: 'Sakura Canal Walk', route: 0, progress: .383, eye: [90, 17, 74], target: [70, 1, 64] },
    { name: 'JINDEV turnout', route: 0, progress: .203, eye: [46, 13, 31], target: [30, 3.5, 56] },
    { name: 'Canal east junction', route: 0, progress: .435, eye: [92, 16, 53], target: [82, .5, 40] },
    { name: 'South gate junction', route: 0, progress: .635, eye: [63, 12, -16], target: [56, .5, -5] },
    { name: 'East perimeter', route: 1, progress: .47, eye: [173, 14, -4], target: [152, 1, 7] },
    { name: 'Close Miniature', route: 1, progress: .31, distance: 'close', azimuth: 125 },
    { name: 'Neighborhood Miniature', route: 2, progress: .32, distance: 27, azimuth: 240 },
    { name: 'Wide Miniature', route: 1, progress: .34, distance: 'wide', azimuth: 218 },
    { name: 'Market Lane cockpit', route: 2, progress: .44, cockpit: true },
  ]
  const profile = []
  for (const view of views) {
    await page.evaluate(view => {
      const e = window.experience
      const { world, physics, studio, carState, cameras, camera, controls } = e
      physics.reset(carState, world.network.spawn(world.network.routes[view.route], view.progress))
      physics.render(studio.vehicle)
      e.poseRevision = physics.poseRevision
      cameras.reseed()
      if (view.eye) {
        cameras.setDevelopmentOrbit(true)
        controls.target.set(...view.target)
        camera.position.set(...view.eye)
        controls.update()
      } else {
        cameras.setDevelopmentOrbit(false)
        if (view.cockpit) cameras.setMode('cockpit')
        else {
          const m = cameras.miniature
          m.settings.distance = view.distance === 'wide' ? m.maximumDistance : view.distance === 'close' ? m.minimumDistance : view.distance
          m.settings.azimuth = view.azimuth
        }
        cameras.reseed()
      }
    }, view)
    await page.waitForFunction(() => window.experience.physics.wheelState.every(wheel => wheel.contact))
    await page.waitForTimeout(450)
    if (output) await page.screenshot({ path: output + '/' + view.name.toLowerCase().replaceAll(' ', '-') + '.png' })
    profile.push(await page.evaluate(async name => {
      const { world, renderer } = window.experience
      const intervals = []
      let last
      await new Promise(resolve => {
        function sample(time) {
          if (last !== undefined) intervals.push(time - last)
          last = time
          if (intervals.length < 95) requestAnimationFrame(sample)
          else resolve()
        }
        requestAnimationFrame(sample)
      })
      const times = intervals.slice(5).sort((a, b) => a - b)
      return { name, meanMs: times.reduce((sum, n) => sum + n, 0) / times.length,
        medianMs: times[45], p95Ms: times[85], draws: renderer.info.render.calls,
        submittedTriangles: renderer.info.render.triangles, activeWorldTriangles: world.stats.triangles }
    }, view.name))
  }
  const inventory = await page.evaluate(() => {
    const { world, renderer } = window.experience
    const materials = new Set(), textures = new Set(), buffers = new Set()
    let matrices = 0, instances = 0
    world.root.traverse(o => {
      if (o.parent === window.experience.worldDiagnostics?.collision || o.parent === window.experience.worldDiagnostics?.markers) return
      if (!o.isMesh && !o.isLineSegments) return
      for (const attribute of [...Object.values(o.geometry.attributes), o.geometry.index]) {
        if (!attribute) continue
        buffers.add((attribute.isInterleavedBufferAttribute ? attribute.data.array : attribute.array).buffer)
      }
      if (o.isInstancedMesh) {
        instances += o.count
        matrices += o.instanceMatrix.array.byteLength + (o.instanceColor?.array.byteLength ?? 0)
      }
      for (const material of Array.isArray(o.material) ? o.material : [o.material]) {
        materials.add(material)
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value)
      }
    })
    const context = renderer.getContext(), extension = context.getExtension('WEBGL_debug_renderer_info')
    return { instances, materials: materials.size, materialTextures: textures.size,
      textureRGBAWithMips: [...textures].reduce((total, t) => total + (t.image?.width ?? 0) * (t.image?.height ?? 0) * 16 / 3, 0),
      geometryAndInstanceBytes: [...buffers].reduce((sum, b) => sum + b.byteLength, matrices),
      rendererMemory: { ...renderer.info.memory },
      gpu: context.getParameter(extension?.UNMASKED_RENDERER_WEBGL ?? context.RENDERER) }
  })
  await page.keyboard.press('KeyE')
  await page.waitForFunction(() => window.experience.carState.engineRunning)
  await page.keyboard.down('KeyW')
  await page.waitForFunction(() => window.experience.carState.speed > 2)
  await page.keyboard.up('KeyW')
  await page.keyboard.down('KeyS')
  await page.waitForFunction(() => Math.abs(window.experience.carState.speed) < .25)
  await page.keyboard.up('KeyS')
  await page.keyboard.down('KeyS')
  await page.waitForFunction(() => window.experience.carState.speed < -.9)
  await page.keyboard.up('KeyS')

  for (const [position, route] of [[[158, .25, 11], 'east-bypass'], [[116, .25, 8], 'market-lane'], [[72, .25, 72], 'main']]) {
    const start = await page.evaluate(position => {
      const { world, physics, carState } = window.experience
      const pose = world.road.spawn()
      pose.position.set(...position)
      physics.reset(carState, pose)
      return physics.poseRevision
    }, position)
    await page.keyboard.press('KeyT')
    await page.waitForFunction(start => {
      const p = window.experience.physics
      return p.poseRevision > start && p.wheelState.every(wheel => wheel.contact)
    }, start)
    const result = await page.evaluate(position => {
      const { world, physics, studio } = window.experience
      const point = studio.vehicle.position.clone().copy(physics.body.translation())
      return { route: world.network.nearest(point).route.id, distance: point.distanceTo(point.clone().set(...position)) }
    }, position)
    assert.equal(result.route, route)
    assert.ok(result.distance < 25)
  }
  await page.evaluate(() => window.experience.dispose())
  assert.deepEqual(errors, [])
  const report = { profile, inventory, landmarkSolids }
  if (output) writeFileSync(output + '/town-profile.json', JSON.stringify(report, null, 2))
  console.log(`PASS ${views.length} district views, native drive/brake/reverse, three loaded-town recoveries and disposal`)
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}
