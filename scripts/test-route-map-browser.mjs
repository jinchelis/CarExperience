import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling'],
})
const output = process.env.WORLD_REPORT_DIR
if (output) mkdirSync(output, { recursive: true })

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'en-US', deviceScaleFactor: 2 })
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  page.on('console', message => {
    if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text())
  })
  await page.goto(process.env.WORLD_URL ?? 'http://127.0.0.1:5173')
  const map = page.getByRole('region', { name: 'Route map' })
  const status = map.getByRole('status')
  const show = text => status.getByText(text, { exact: true }).waitFor()
  const marker = () => map.locator('canvas').evaluate(canvas => {
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
    let x = 0, y = 0, count = 0, route = 0, junction = 0
    for (let i = 0; i < pixels.length; i += 4) {
      const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]]
      if (r > 247 && g > 247 && b > 247) {
        const index = i / 4
        x += index % canvas.width
        y += Math.floor(index / canvas.width)
        count++
      }
      if (r === 113 && g === 213 && b === 229) route++
      if (r === 255 && g === 207 && b === 133) junction++
    }
    return { x: x / count, y: y / count, count, route, junction }
  })
  const place = (route, progress, reverse = false) => page.evaluate(({ route, progress, reverse }) => {
    const { world, physics, carState } = window.experience
    const road = world.network.routes.find(item => item.id === route)
    const pose = world.network.spawn(road, progress)
    if (reverse) {
      const axis = pose.position.clone().set(0, 1, 0)
      pose.rotation.premultiply(pose.rotation.clone().setFromAxisAngle(axis, Math.PI))
    }
    physics.reset(carState, pose)
  }, { route, progress, reverse })
  const start = () => page.waitForFunction(() => window.experience?.routeMap, null, { timeout: 120000 })
  const shot = name => output && page.screenshot({ path: output + '/' + name + '.png' })
  await start()
  assert.equal(await map.locator('button, input, select, a').count(), 0)
  assert.equal(await map.evaluate(element => getComputedStyle(element).pointerEvents), 'none')
  await show('Next junction · Canal East')
  const home = await marker()
  assert.ok(home.count > 20 && home.route > 50 && home.junction > 10)
  await place('east-bypass', .104)
  await map.getByText('East Bypass', { exact: true }).waitFor()
  await show('Next junction · Market North')
  const east = await marker()
  assert.ok(east.count > 20 && Math.hypot(east.x - home.x, east.y - home.y) > 100)
  await place('east-bypass', .104, true)
  await show('Next junction · Hillside West')

  await place('main', .015)
  await show('Next junction · Canal East')
  await page.keyboard.press('KeyE')
  await page.waitForFunction(() => window.experience.carState.engineRunning &&
    window.experience.physics.wheelState.every(wheel => wheel.contact))
  await page.evaluate(() => { window.experience.world.wildlife.automatic = false })
  await page.getByRole('combobox', { name: 'Cruise route' }).selectOption('hill-loop')
  await page.getByRole('button', { name: 'Toggle Auto Cruise' }).click()
  await map.getByText('Canal Hillside', { exact: true }).waitFor()
  await status.getByText(/^(Left|Right) · Canal East$/).waitFor()
  const hill = await marker()
  assert.ok(hill.route > home.route * 1.35)
  const before = Number.parseInt(await map.locator('.route-map-distance').textContent())
  await page.evaluate(() => {
    const e = window.experience
    e.renderer.setAnimationLoop(null)
    try {
      for (let i = 0; i < 360; i++) e.physics.update(1 / 60, e.carState, e.cruise.update)
    } finally {
      e.previousTime = 0
      e.renderer.setAnimationLoop(e.animate)
    }
  })
  await page.waitForFunction(before => {
    const now = parseInt(document.querySelector('.route-map-distance').textContent, 10)
    return before - now > 5
  }, before)
  await shot('route-map-miniature')

  const overlap = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x &&
    a.y < b.y + b.height && a.y + a.height > b.y
  const layout = async viewport => {
    await page.setViewportSize(viewport)
    const bounds = await map.boundingBox()
    assert.ok(bounds && bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= viewport.width &&
      bounds.y + bounds.height <= viewport.height)
    for (const element of ['header', '.camera-toggle', '.camera-hint']) {
      const other = await page.locator(element).boundingBox()
      if (other) assert.ok(!overlap(bounds, other), element + ' overlaps the route map at ' + viewport.width)
    }
  }
  await layout({ width: 390, height: 780 })
  await page.keyboard.press('KeyC')
  await page.waitForFunction(() => window.experience.cameras.mode === 'cockpit' && window.experience.cameras.fadeOpacity === 0)
  await layout({ width: 390, height: 780 })
  await shot('route-map-cockpit-mobile')
  await layout({ width: 844, height: 390 })
  await layout({ width: 740, height: 390 })
  await layout({ width: 1280, height: 900 })
  assert.deepEqual(errors, [])
  console.log('PASS passive map, scaled markers, forward/reverse junctions, route guidance, distance and responsive camera HUD')
} finally {
  await browser.close()
}
