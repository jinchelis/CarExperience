import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
  args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling'] })
const output = process.env.WORLD_REPORT_DIR
const baseline = process.env.PHASE7_BASELINE === '1'
if (output) mkdirSync(output, { recursive: true })

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const url = process.env.WORLD_URL ?? 'http://127.0.0.1:5173'
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  page.on('console', message => {
    if (message.type() === 'error' && message.location().url !== new URL('/favicon.ico', url).href)
      errors.push(message.text())
  })
  await page.goto(url)
  await page.waitForFunction(() => window.experience?.cameras, null, { timeout: 120000 })
  const view = (position, target) => page.evaluate(({ position, target }) => {
    const e = window.experience
    e.cameras.setDevelopmentOrbit(true)
    e.camera.position.set(...position)
    e.controls.target.set(...target)
    e.controls.update()
  }, { position, target })
  const shot = name => output && page.screenshot({ path: `${output}/${name}.png` })
  await view([170, 150, -110], [49, 0, 32])
  const wide = await page.evaluate(async () => {
    const { renderer, world } = window.experience
    const samples = []
    await new Promise(resolve => {
      let last
      const collect = now => {
        if (last !== undefined) samples.push(now - last)
        last = now
        if (samples.length === 135) resolve()
        else requestAnimationFrame(collect)
      }
      requestAnimationFrame(collect)
    })
    const frames = samples.slice(15).sort((a, b) => a - b)
    return { meanMs: frames.reduce((sum, frame) => sum + frame, 0) / frames.length, p95Ms: frames[113],
      draws: renderer.info.render.calls, triangles: renderer.info.render.triangles, memory: { ...renderer.info.memory },
      materials: world.stats.materials }
  })

  const animation = {}
  const renderCost = baseline ? undefined : await page.evaluate(() => {
    const e = window.experience
    const { renderer, studio, world, cameras } = e
    const water = world.root.getObjectByName('Canal / directional ripples and stone wakes')
    const features = [water, world.wildlife?.root].filter(Boolean)
    const gl = renderer.getContext()
    const render = () => {
      gl.finish()
      const start = performance.now()
      renderer.render(studio.scene, cameras.camera)
      gl.finish()
      return { ms: performance.now() - start, draws: renderer.info.render.calls, triangles: renderer.info.render.triangles }
    }
    renderer.setAnimationLoop(null)
    try {
      const ambientStart = performance.now()
      for (let i = 0; i < 10000; i++) world.update(0)
      const ambientMicroseconds = (performance.now() - ambientStart) / 10
      const visibleCost = {}
      for (const feature of features) {
        const paired = []
        for (let i = 0; i < 9; i++) {
          feature.visible = true
          const full = render()
          feature.visible = false
          const omitted = render()
          if (i) paired.push({ ms: full.ms - omitted.ms, draws: full.draws - omitted.draws, triangles: full.triangles - omitted.triangles })
        }
        feature.visible = true
        paired.sort((a, b) => a.ms - b.ms)
        visibleCost[feature.name] = paired[4]
      }
      return { ambientMicroseconds, pairedSynchronousRenderDelta: visibleCost }
    } finally {
      for (const feature of features) feature.visible = true
      e.previousTime = 0
      renderer.setAnimationLoop(e.animate)
    }
  })
  if (!baseline) {
    await view([59, 2.8, 70], [54, -1.15, 52])
    await shot('canal-under-bridge-a')
    await page.waitForTimeout(1700)
    await shot('canal-under-bridge-b')
    const movingPixels = async (feature, hidden) => page.evaluate(({ feature, hidden }) => {
      const { renderer, world, cameras, studio, animate } = window.experience
      const water = world.root.getObjectByName('Canal / directional ripples and stone wakes')
      if (!water) throw Error('Missing water surface')
      const original = water.visible
      const pixels = document.createElement('canvas')
      pixels.width = 640
      pixels.height = 450
      const context = pixels.getContext('2d', { willReadFrequently: true })
      const render = () => {
        renderer.render(studio.scene, cameras.camera)
        context.drawImage(renderer.domElement, 0, 0, pixels.width, pixels.height)
        return context.getImageData(0, 0, pixels.width, pixels.height).data
      }
      renderer.setAnimationLoop(null)
      try {
        water.visible = !hidden
        const a = render()
        for (let frame = 0; frame < 18; frame++) world.update(.1)
        const b = render()
        let changed = 0
        for (let i = 0; i < a.length; i += 4) {
          if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 5) changed++
        }
        return { feature, changed }
      } finally {
        water.visible = original
        window.experience.previousTime = 0
        renderer.setAnimationLoop(animate)
      }
    }, { feature, hidden })
    animation.canal = await movingPixels('canal and shoreline', false)
    await view([72, 4.5, 63], [65, 1.9, 72])
    animation.foliage = await movingPixels('foliage with water hidden', true)
    await shot('sakura-branches')
    assert.ok(animation.canal.changed > 400, JSON.stringify(animation))
    assert.ok(animation.foliage.changed > 100, JSON.stringify(animation))

    // At bridge height, capture the same world through the car's cockpit camera.
    await page.evaluate(() => {
      const { world, physics, carState, cameras } = window.experience
      physics.reset(carState, world.road.spawn(world.road.bridgeProgress))
      cameras.setDevelopmentOrbit(false)
      cameras.setMode('cockpit')
      cameras.reseed()
    })
    await page.waitForFunction(() => window.experience.cameras.mode === 'cockpit')
    await shot('bridge-cockpit')
  }
  const report = { baseline, wide, animation, renderCost, errors }
  if (output) writeFileSync(`${output}/${baseline ? 'phase6-baseline' : 'living-world'}.json`, JSON.stringify(report, null, 2))
  assert.deepEqual(errors, [])
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}
