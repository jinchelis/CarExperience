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
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'en-US' })
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  page.on('console', message => {
    if (message.type() === 'error' && !message.location().url.endsWith('/favicon.ico')) errors.push(message.text())
  })
  await page.goto(process.env.WORLD_URL ?? 'http://127.0.0.1:5173')
  await page.waitForFunction(() => window.experience?.cameras && window.experience?.cruise, null, { timeout: 120000 })
  const route = page.getByRole('combobox', { name: 'Cruise route' })
  const toggle = page.getByRole('button', { name: 'Toggle Auto Cruise' })
  const routeStatus = page.locator('.cruise-route-status')
  const shot = name => output && page.screenshot({ path: output + '/' + name + '.png' })
  const advance = checkpoint => page.evaluate(checkpoint => {
    const e = window.experience
    const { physics, carState, cruise, world } = e
    const revision = physics.poseRevision
    e.renderer.setAnimationLoop(null)
    try {
      for (let i = 0; i < 15000; i++) {
        physics.update(1 / 60, carState, cruise.update)
        if (cruise.mode !== 'on' || physics.poseRevision !== revision) throw Error('Cruise stopped or the car was moved')
        const p = physics.body.translation()
        const arrived = checkpoint === 'lookout' ? cruise.routeId === 'hillside' && p.y > 2.75 &&
          world.network.hillside.nearest(p).progress > .42 : cruise.circuitId === 'market-loop'
        if (!arrived) continue
        physics.render(e.studio.vehicle)
        e.cameras.miniature.settings.distance = 30
        e.cameras.reseed()
        e.previousTime = 0
        e.animate(performance.now())
        return { circuit: cruise.circuitId, route: cruise.routeId, position: p }
      }
      throw Error('Cruise did not reach ' + checkpoint)
    } finally {
      e.previousTime = 0
      e.renderer.setAnimationLoop(e.animate)
    }
  }, checkpoint)

  assert.deepEqual(await route.locator('option').evaluateAll(items => items.map(item => item.value)),
    ['scenic', 'main-loop', 'east-loop', 'market-loop', 'hill-loop'])
  await page.evaluate(() => { window.experience.world.wildlife.automatic = false })
  await page.keyboard.press('KeyE')
  await page.waitForFunction(() => window.experience.carState.engineRunning)
  await route.selectOption('hill-loop')
  await toggle.click()
  await routeStatus.getByText('Canal Hillside', { exact: true }).waitFor()
  const hill = await advance('lookout')
  assert.equal(hill.circuit, 'hill-loop')
  assert.ok(hill.position.y > 2.75)
  await shot('canal-hillside')
  await page.evaluate(() => {
    const { cameras } = window.experience
    cameras.miniature.settings.azimuth = 51
    cameras.miniature.settings.angle = 26
    cameras.miniature.settings.distance = 89
    cameras.reseed()
  })
  await shot('canal-hillside-wide')
  await route.selectOption('market-loop')
  await routeStatus.getByText('Next lap Market Lane', { exact: true }).waitFor()
  const market = await advance('market')
  assert.equal(market.circuit, 'market-loop')
  await routeStatus.getByText('Market Lane', { exact: true }).waitFor()
  await toggle.click()
  await page.waitForFunction(() => document.querySelector('.cruise-toggle').getAttribute('aria-pressed') === 'false')

  await page.evaluate(() => {
    const { world, physics, carState, cameras, studio } = window.experience
    physics.reset(carState, world.network.spawn(world.network.routes[2], .18))
    physics.render(studio.vehicle)
    cameras.reseed()
  })
  await page.locator('.driving-options summary').click()
  await page.getByRole('button', { name: 'Night mode' }).click()
  await page.waitForFunction(() => window.experience.studio.nightBlend === 1)
  await shot('market-shelters-night')
  assert.deepEqual(errors, [])
  console.log('PASS cruise route menu, hillside selection, queued change at the seam and Market Lane at night')
} finally {
  await browser.close()
}
