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
  page.on('console', message => {
    if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text())
  })
  await page.goto(process.env.WORLD_URL ?? 'http://127.0.0.1:5173')
  const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 60000 })
  const shot = name => output && page.screenshot({ path: output + '/' + name + '.png' })
  await wait(() => window.experience?.cameras)
  await page.locator('.driving-options summary').click()
  const rain = page.getByRole('button', { name: 'Rain', exact: true })
  const wipers = page.getByRole('combobox', { name: 'Wipers' })
  const state = (control, mode) => wait(({ control, mode }) => {
    const { carState } = window.experience
    return carState.wiperControl === control && carState.wiperMode === mode
  }, { control, mode })
  await state('AUTO', 'OFF')
  await rain.click()
  await state('AUTO', 'LOW')
  await wait(() => {
    const { weather, windshieldRain, world } = window.experience
    return weather.amount === 1 && weather.mesh.visible && !windshieldRain.mesh.visible &&
      Math.abs(world.materials.road.roughness - .37) < .001
  })
  const options = page.locator('.driving-options summary')
  await options.click()
  assert.equal(await rain.isVisible(), false)
  await wait(() => window.experience.weather.amount === 1 && window.experience.carState.wiperMode === 'LOW')
  await shot('rain-miniature')
  await options.click()
  await page.keyboard.press('KeyC')
  await wait(() => window.experience.cameras.mode === 'cockpit' && window.experience.cameras.fadeOpacity === 0)
  await wait(() => {
    const { wipers, windshieldRain } = window.experience
    return windshieldRain.mesh.visible && wipers.sweep > .35
  })
  await shot('rain-cockpit')
  const coverage = await page.evaluate(() => {
    const e = window.experience
    e.renderer.setAnimationLoop(null)
    const glass = e.windshieldRain
    const ctx = glass.context
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, glass.mask.width, glass.mask.height)
    const count = () => {
      const image = ctx.getImageData(0, 0, glass.mask.width, glass.mask.height).data
      let covered = 0
      for (let i = 0; i < image.length; i += 4) if (image[i] < 120) covered++
      return covered
    }
    const before = count()
    for (let i = 0; i < 36; i++) {
      e.wipers.update(1 / 60, e.carState)
      glass.update(1 / 60, 1, true)
    }
    const swept = count()
    e.carState.wiperControl = 'OFF'
    for (let i = 0; i < 110; i++) e.wipers.update(1 / 60, e.carState)
    for (let i = 0; i < 150; i++) glass.update(1 / 60, 1, true)
    const rewetted = count()
    e.previousTime = 0
    e.renderer.setAnimationLoop(e.animate)
    return { before, swept, rewetted }
  })
  assert.ok(coverage.before === 0 && coverage.swept > 300 && coverage.rewetted < coverage.swept, JSON.stringify(coverage))
  await state('OFF', 'OFF')
  await rain.click()
  await wait(() => window.experience.weather.amount === 0 && !window.experience.windshieldRain.mesh.visible &&
    Math.abs(window.experience.world.materials.road.roughness - .94) < .001)
  await rain.click()
  await state('OFF', 'OFF')
  await wipers.selectOption('HIGH')
  await state('HIGH', 'HIGH')
  await wipers.selectOption('AUTO')
  await state('AUTO', 'LOW')
  await rain.click()
  await state('AUTO', 'OFF')
  await wait(() => window.experience.wipers.phase === 0)
  assert.deepEqual(errors, [])
  if (output) writeFileSync(output + '/rain.json', JSON.stringify(coverage, null, 2))
  console.log('PASS rain, wet asphalt, real wiper sweep, rewetting and Auto/manual selection', coverage)
} finally {
  await browser.close()
}
