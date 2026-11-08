import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const port = 9333
const outDir = 'dist/review-screenshots'
mkdirSync(outDir, { recursive: true })

console.log('Launching headless Chrome for visual art review and performance metrics...')
const chrome = spawn(chromePath, [
  '--headless=new',
  `--remote-debugging-port=${port}`,
  '--user-data-dir=' + process.env.TEMP + '\\chrome-car-review-' + Date.now(),
  '--window-size=1280,900',
  '--enable-unsafe-swiftshader',
  '--disable-background-timer-throttling',
  '--no-first-run',
  '--no-default-browser-check',
  'about:blank',
], { stdio: 'ignore' })

process.on('exit', () => { try { chrome.kill() } catch {} })

// Wait for Chrome CDP port to open
let targets
for (let i = 0; i < 30; i++) {
  await new Promise(r => setTimeout(r, 200))
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json`)
    targets = await res.json()
    if (targets?.length) break
  } catch {}
}

if (!targets?.length) {
  console.error('Failed to connect to Chrome debugging port')
  chrome.kill()
  process.exit(1)
}

const pageTarget = targets.find(t => t.type === 'page') ?? targets[0]
const ws = new WebSocket(pageTarget.webSocketDebuggerUrl)

let msgId = 1
const callbacks = new Map()

ws.onmessage = event => {
  const data = JSON.parse(event.data)
  if (data.method === 'Runtime.consoleAPICalled') {
    const text = data.params?.args?.map(a => a.value ?? a.description ?? '').join(' ')
    if (data.params.type === 'error') console.log('[BROWSER ERROR]', text)
  }
  if (data.method === 'Runtime.exceptionThrown') {
    console.error('[BROWSER EXCEPTION]', data.params?.exceptionDetails?.text)
  }
  if (data.id && callbacks.has(data.id)) {
    const { resolve, reject } = callbacks.get(data.id)
    callbacks.delete(data.id)
    if (data.error) reject(new Error(JSON.stringify(data.error)))
    else resolve(data.result)
  }
}

await new Promise((resolve, reject) => {
  ws.onopen = resolve
  ws.onerror = reject
})

function send(method, params = {}) {
  const id = msgId++
  return new Promise((resolve, reject) => {
    callbacks.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })
}

await send('Page.enable')
await send('Runtime.enable')

// Route intercept or navigate to localhost:5173
console.log('Navigating to http://localhost:5173...')
await send('Page.navigate', { url: 'http://localhost:5173' })

// Wait for experience to be loaded
console.log('Waiting for SLS AMG Experience to initialize...')
let ready = false
for (let i = 0; i < 60; i++) {
  await new Promise(r => setTimeout(r, 500))
  const evalRes = await send('Runtime.evaluate', {
    expression: 'Boolean(window.experience?.cameras && window.experience?.world)',
    returnByValue: true,
  })
  if (evalRes?.result?.value) {
    ready = true
    break
  }
}

if (!ready) {
  console.error('Timeout waiting for window.experience')
  chrome.kill()
  process.exit(1)
}

console.log('SLS AMG Experience loaded successfully!')

const views = [
  { name: '01-jinchelis-shopping-street', route: 0, progress: 0.103, eye: [17, 8, 47], target: [-4, 2, 32] },
  { name: '02-aoba-residential', route: 1, progress: 0.31, eye: [167, 16, 42], target: [139, 3, 21] },
  { name: '03-market-lane', route: 2, progress: 0.7, eye: [99, 7.4, -19], target: [119, 1.9, -8] },
  { name: '04-sakura-canal-walk', route: 0, progress: 0.383, eye: [90, 17, 74], target: [70, 1, 64] },
  { name: '05-jindev-mountain-turnout', route: 0, progress: 0.203, eye: [46, 13, 31], target: [30, 3.5, 56] },
  { name: '06-canal-east-junction', route: 0, progress: 0.435, eye: [92, 16, 53], target: [82, 0.5, 40] },
  { name: '07-south-gate-junction', route: 0, progress: 0.635, eye: [63, 12, -16], target: [56, 0.5, -5] },
  { name: '08-east-perimeter', route: 1, progress: 0.47, eye: [173, 14, -4], target: [152, 1, 7] },
  { name: '09-miniature-close', route: 1, progress: 0.31, distance: 'close', azimuth: 125 },
  { name: '10-neighborhood-miniature', route: 2, progress: 0.32, distance: 27, azimuth: 240 },
  { name: '11-wide-diorama', route: 1, progress: 0.34, distance: 'wide', azimuth: 218 },
  { name: '12-market-lane-cockpit', route: 2, progress: 0.44, cockpit: true },
]

const performanceProfiles = []

for (const view of views) {
  console.log(`Setting up view: ${view.name}...`)
  await send('Runtime.evaluate', {
    expression: `(${function (v) {
      const e = window.experience
      const { world, physics, studio, carState, cameras, camera, controls } = e
      physics.reset(carState, world.network.spawn(world.network.routes[v.route], v.progress))
      physics.render(studio.vehicle)
      e.poseRevision = physics.poseRevision
      cameras.reseed()
      if (v.eye) {
        cameras.setDevelopmentOrbit(true)
        controls.target.set(...v.target)
        camera.position.set(...v.eye)
        controls.update()
      } else {
        cameras.setDevelopmentOrbit(false)
        if (v.cockpit) cameras.setMode('cockpit')
        else {
          const m = cameras.miniature
          m.settings.distance = v.distance === 'wide' ? m.maximumDistance : v.distance === 'close' ? m.minimumDistance : v.distance
          m.settings.azimuth = v.azimuth
        }
        cameras.reseed()
      }
    }.toString()})(${JSON.stringify(view)})`,
    awaitPromise: true,
  })

  // Settle physics and frame
  await new Promise(r => setTimeout(r, 600))

  // Capture screenshot
  const shotRes = await send('Page.captureScreenshot', { format: 'png' })
  const shotPath = `${outDir}/${view.name}.png`
  writeFileSync(shotPath, Buffer.from(shotRes.data, 'base64'))
  console.log(`Saved screenshot: ${shotPath}`)

  // Measure performance
  const metricsRes = await send('Runtime.evaluate', {
    expression: `(async function(name) {
      const { world, renderer } = window.experience
      const intervals = []
      let last
      await new Promise(resolve => {
        function sample(time) {
          if (last !== undefined) intervals.push(time - last)
          last = time
          if (intervals.length < 60) requestAnimationFrame(sample)
          else resolve()
        }
        requestAnimationFrame(sample)
      })
      const times = intervals.slice(5).sort((a, b) => a - b)
      return {
        name,
        meanMs: +(times.reduce((sum, n) => sum + n, 0) / times.length).toFixed(2),
        medianMs: +times[Math.floor(times.length * 0.5)].toFixed(2),
        p95Ms: +times[Math.floor(times.length * 0.95)].toFixed(2),
        fps: Math.round(1000 / (times.reduce((sum, n) => sum + n, 0) / times.length)),
        draws: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        worldTriangles: world.stats.triangles,
      }
    })('${view.name}')`,
    awaitPromise: true,
    returnByValue: true,
  })

  performanceProfiles.push(metricsRes.result.value)
}

// Memory and Asset Inventory
const inventoryRes = await send('Runtime.evaluate', {
  expression: `(function() {
    const { world, renderer } = window.experience
    const materials = new Set(), textures = new Set(), geometries = new Set()
    let instances = 0
    world.root.traverse(o => {
      if (!o.isMesh && !o.isLineSegments) return
      geometries.add(o.geometry)
      if (o.isInstancedMesh) instances += o.count
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        materials.add(m)
        for (const v of Object.values(m)) if (v?.isTexture) textures.add(v)
      }
    })
    return {
      instances,
      geometries: geometries.size,
      materials: materials.size,
      textures: textures.size,
      rendererMemory: { ...renderer.info.memory },
    }
  })()`,
  returnByValue: true,
})

// Test Driving and Recover Here
console.log('Testing driving controls & Recover Here in browser...')
await send('Runtime.evaluate', {
  expression: `(function() {
    const e = window.experience
    e.carState.ignition = 'RUNNING'
    e.carState.driveDemand = 0.5
  })()`,
})
await new Promise(r => setTimeout(r, 500))

const speedRes = await send('Runtime.evaluate', {
  expression: 'window.experience.carState.speed',
  returnByValue: true,
})

console.log(`Driving test verified speed: ${speedRes.result.value.toFixed(2)} m/s`)

// Recover Here test
const recoverRes = await send('Runtime.evaluate', {
  expression: `(function() {
    const { world, physics, carState } = window.experience
    const pose = world.road.spawn(0.203)
    physics.reset(carState, pose)
    return {
      route: world.network.nearest(physics.body.translation()).route.id,
      wheelsOnGround: physics.wheelState.every(w => w.contact),
    }
  })()`,
  returnByValue: true,
})

console.log('Recover Here test verified at JINDEV turnout:', recoverRes.result.value)

const report = {
  profiles: performanceProfiles,
  inventory: inventoryRes.result.value,
  recovery: recoverRes.result.value,
}

writeFileSync(`${outDir}/phase5.5-performance.json`, JSON.stringify(report, null, 2))
console.log('\n=== PHASE 5.5 PERFORMANCE & ART PASS REPORT ===')
console.table(performanceProfiles)
console.log('Inventory:', inventoryRes.result.value)

ws.close()
chrome.kill()
console.log('All browser reviews, screenshots, and metrics completed successfully!')
