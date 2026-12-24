// TEST_URL=http://localhost:4173/MindSpace/ node tests/crossing.mjs
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const base = new URL(process.env.TEST_URL)
base.searchParams.delete('terrain')
const browser = await chromium.launch(process.platform === 'darwin'
  ? { channel: 'chromium', args: ['--use-angle=metal'] }
  : { args: ['--enable-unsafe-swiftshader'] })
const deadline = setTimeout(() => void browser.close(), 175000)

// One real paint per simulation step. The app caps dt at 100 ms. A 10.5 km
// crossing at 60 m/s otherwise takes three minutes per device.
function instrument() {
  const raf = window.requestAnimationFrame.bind(window)
  let offset = 0, previous
  window.requestAnimationFrame = callback => raf(now => {
    if (window.flying && previous !== now) {
      if (previous !== undefined) offset += Math.max(0, 100 - (now - previous))
      previous = now
    }
    callback(now + offset)
  })

  // Test the finest bilinear surface and the actual triangles still drawn
  // during refinement. The 129 x 129 grid precedes the vertical skirts.
  function ground(tiles, x, z) {
    let finest = Infinity, y = -Infinity, drawn = -Infinity
    for (const tile of tiles) {
      const u = (x - tile.x) / tile.step, v = (z - tile.z) / tile.step
      if (u < 0 || v < 0 || u > 128 || v > 128) continue
      const i = Math.min(127, Math.floor(u)), j = Math.min(127, Math.floor(v))
      const s = u - i, r = v - j, k = j * 129 + i
      const a = tile.height(k), b = tile.height(k + 1)
      const c = tile.height(k + 129), d = tile.height(k + 130)
      if (tile.step < finest) {
        finest = tile.step
        y = (a + s * (b - a)) * (1 - r) + (c + s * (d - c)) * r
      }
      if (tile.mask && !tile.mask[Number(u >= 64) + 2 * Number(v >= 64)]) {
        drawn = Math.max(drawn, s + r <= 1
          ? a + s * (b - a) + r * (c - a)
          : d + (1 - s) * (c - d) + (1 - r) * (b - d))
      }
    }
    return Math.max(y, drawn)
  }

  const stats = window.crossingStats = {
    phases: {}, frames: [], peak: 0, clearance: Infinity, ridge: 0, climbed: false, water: false,
  }
  let last, loaded = false
  function sample(now) {
    raf(sample)
    if (!document.querySelector('main[data-gliding=true]')) return
    const eye = document.querySelector('main canvas').crossing
    if (!eye || stats.error) return
    const { x, y, z, speed, yaw, tiles, modest } = eye
    if (last !== undefined) {
      const phase = y < 1300 ? 'climb' : z > -4000 ? 'approach' : z > -6500 ? 'ridge' : 'far side'
      const bucket = stats.phases[phase] ??= { frames: [], bands: 0, sizes: {}, passes: {} }
      stats.frames.push(now - last)
      bucket.frames.push(now - last)
      bucket.sizes[eye.width + 'x' + eye.height] = true
      bucket.bands += eye.passes.bands
      if (y >= 950 && eye.passes.mirror.calls) stats.error = 'mirror drawn at ' + y
      if (y <= 60 && eye.passes.bands !== 3) stats.error = 'missing low wave bands'
      for (const name of ['sky', 'waves', 'mirror', 'scene', 'grade']) {
        const pass = eye.passes[name]
        const total = bucket.passes[name] ??= { ms: 0, calls: 0, triangles: 0 }
        total.ms += pass.ms
        total.calls += pass.calls
        total.triangles += pass.triangles
      }
    }
    last = now
    stats.peak = Math.max(stats.peak, tiles.length)
    if (tiles.length > (modest ? 24 : 48)) stats.error = 'tile budget exceeded: ' + tiles.length
    if (!loaded && !tiles.length) return
    loaded = true
    const dx = -Math.sin(yaw) * speed, dz = -Math.cos(yaw) * speed
    for (let i = 0; i <= 20; i++) {
      const t = i / 10
      const h = ground(tiles, x + t * dx, z + t * dz)
      const clearance = y - h
      if (!Number.isFinite(clearance) || clearance < 35) {
        stats.error = JSON.stringify({ x, y, z, t, h, clearance })
        return
      }
      stats.clearance = Math.min(stats.clearance, clearance)
      if (i) continue
      if (y > 1300 && z > -4000) stats.climbed = true
      if (Math.abs(x + 1500) < 600 && Math.abs(z + 5300) < 700)
        stats.ridge = Math.max(stats.ridge, h)
      if (z < -6000 && h < -45) stats.water = true
    }
    if (z < -12000 && !stats.water) stats.error = 'missed water beyond ridge'
  }
  raf(sample)
}

async function run(enabled, mobile) {
  const url = new URL(base)
  if (enabled) url.searchParams.set('terrain', '1')
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1280, height: 760 }
  const page = await browser.newPage({
    viewport, deviceScaleFactor: mobile ? 3 : 1, hasTouch: mobile, reducedMotion: 'no-preference',
  })
  const errors = [], requests = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => {
    if (m.type() === 'error' || /shader error|VALIDATE_STATUS false/i.test(m.text())) errors.push(m.text())
  })
  page.on('request', r => {
    if (new URL(r.url()).pathname.includes('/terrain/')) requests.push(r.url())
  })
  if (enabled) await page.addInitScript(instrument)
  await page.goto(url.href, { waitUntil: 'domcontentloaded' })
  const button = name => page.getByRole('button', { name, exact: true })
  await page.locator('main[data-ready=true]').waitFor()
  if (await page.locator('main[data-forming=true]').count()) await button('Skip').click()
  await page.locator('main[data-forming=false]').waitFor()
  await button('Explore').click()
  await button('Glide freely').click()
  await page.locator('main[data-gliding=true]').waitFor()
  const eye = () => document.querySelector('main canvas').crossing
  assert.equal(await page.evaluate(() => 'crossing' in document.querySelector('main canvas')), enabled)
  if (enabled) {
    assert.equal(await page.evaluate(() => document.querySelector('main canvas').crossing.modest), mobile)
    await page.evaluate(() => { window.flying = true })
  }
  // A horizontal drag turns 2.5 radians per viewport width, on both layouts.
  const x = viewport.width / 2, y = viewport.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + viewport.width * Math.atan2(1500, 5300) / 2.5, y, { steps: 5 })
  await page.mouse.up()
  await page.keyboard.down('e')
  await page.keyboard.down('w')
  if (enabled) {
    await page.waitForFunction(() => window.crossingStats.water || window.crossingStats.error,
      null, { polling: 100, timeout: 110000 })
    const result = await page.evaluate(() => window.crossingStats)
    const { frames, peak, clearance, ridge, climbed, water, error } = result
    frames.sort((a, b) => a - b)
    console.log(mobile ? 'phone' : 'desktop', 'accelerated glide, real frame ms',
      'p95', frames[Math.ceil(frames.length * .95) - 1]?.toFixed(1), 'max', frames.at(-1)?.toFixed(1),
      'tiles', peak, 'minimum clearance', clearance.toFixed(1), 'ridge', ridge.toFixed(1))
    console.log('  pass averages per frame: CPU submission ms / calls / triangles')
    for (const [name, phase] of Object.entries(result.phases)) {
      const n = phase.frames.length
      phase.frames.sort((a, b) => a - b)
      const p95 = phase.frames[Math.ceil(.95 * n) - 1]
      console.log(' ', name, n, 'frames, p95', p95.toFixed(1), 'max', phase.frames.at(-1).toFixed(1),
        'ms, FFT bands', (phase.bands / n).toFixed(2), 'pixels', Object.keys(phase.sizes).join(', '))
      console.log('   ', Object.entries(phase.passes).map(([key, p]) =>
        key + ' ' + [(p.ms / n).toFixed(2), (p.calls / n).toFixed(1), Math.round(p.triangles / n)].join('/')
      ).join('  '))
    }
    assert(!error, error)
    assert(requests.length && peak && climbed && ridge > 600 && water, 'incomplete ridge crossing')
  } else {
    await page.waitForTimeout(4500)
  }
  await page.keyboard.up('w')
  await page.keyboard.up('e')
  await page.keyboard.press('Escape')
  await page.locator('main[data-gliding=false]').waitFor()
  await page.locator('.explore:focus').waitFor()
  assert(await button('Explore').isEnabled())
  if (enabled) {
    const { y, tiles } = await page.evaluate(eye)
    assert(y > 0 && y < 5, 'exit height ' + y)
    assert.equal(tiles.length, 0)
  }
  await page.close()
  if (!enabled) assert.deepEqual(requests, [])
  assert.deepEqual(errors, [])
}

try {
  await run(false, false)
  await run(true, false)
  await run(true, true)
} finally {
  clearTimeout(deadline)
  await browser.close()
}
