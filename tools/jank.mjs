// npx vite build --sourcemap && npx vite preview
// node tools/jank.mjs http://localhost:4173/MindSpace/ [output-prefix]
// Use the same local dist as the preview. Keep profiling maps out of production.
import { chromium } from 'playwright'
import { SourceMap } from 'node:module'
import { basename } from 'node:path'
import { open, readFile, writeFile } from 'node:fs/promises'
import { stops } from '../src/ocean/route.ts'
import { scrollAtDepth } from '../src/deep/plan.ts'

const [, , url, prefix = 'jank'] = process.argv
if (!url) throw Error('Supply a preview URL including the base path')
const browser = await chromium.launch(process.platform === 'darwin'
  ? { channel: 'chromium', args: ['--use-angle=metal'] }
  : { args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    deviceScaleFactor: 3, serviceWorkers: 'block',
  })
  page.setDefaultTimeout(180000)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await cdp.send('Performance.enable')
  await cdp.send('Profiler.enable')
  await cdp.send('Profiler.setSamplingInterval', { interval: 1000 })
  await page.addInitScript(() => {
    const tasks = [], frames = [], phases = [{ name: 'opening', at: 0 }]
    const collect = entries => {
      for (const e of entries) if (e.duration > 50) tasks.push([e.startTime, e.duration])
    }
    const observer = new PerformanceObserver(list => collect(list.getEntries()))
    observer.observe({ type: 'longtask', buffered: true })
    let last, count = 0
    function tick(t) {
      if (last !== undefined && t - last > 33) frames.push([last, t - last])
      last = t
      count++
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    window.jank = {
      mark(name) { phases.push({ name, at: performance.mark('ocean:' + name).startTime }) },
      finish() {
        collect(observer.takeRecords())
        return { phases, frames, tasks, count, end: performance.now() }
      },
    }
  })
  await cdp.send('Tracing.start', {
    categories: 'devtools.timeline,blink.user_timing,toplevel,v8,loading',
    transferMode: 'ReturnAsStream',
  })
  await cdp.send('Profiler.start')
  let origin, result
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 180000 })
    const { metrics } = await cdp.send('Performance.getMetrics')
    origin = metrics.find(m => m.name === 'NavigationStart').value * 1e6
    if (!await page.evaluate(() => matchMedia('(pointer: coarse)').matches && devicePixelRatio === 3))
      throw Error('Phone profile unavailable')
    const mark = name => page.evaluate(n => window.jank.mark(n), name)
    const click = (name, scope = page) => scope.getByRole('button', { name, exact: true }).click()
    await page.locator('main[data-ready=true][data-still=false][data-forming=false]').waitFor()
    await mark(stops[0].name)
    await page.waitForTimeout(1500)
    async function scroll(i) {
      await mark(i ? stops[i].name : 'return')
      // Repeated short swipes with eased ends. Scroll from the page itself
      // so CDP latency does not set the rate or interfere with canvas gestures.
      await page.evaluate(async share => {
        const end = Math.round(share * (document.documentElement.scrollHeight - innerHeight))
        const start = scrollY, steps = Math.ceil(Math.abs(end - start) / 480)
        for (let i = 0; i < steps; i++) {
          for (let j = 1; j <= 16; j++) {
            await new Promise(requestAnimationFrame)
            const t = j / 16
            scrollTo({ top: start + (end - start) * (i + t * t * (3 - 2 * t)) / steps, behavior: 'instant' })
          }
        }
      }, scrollAtDepth(stops[i].depth))
      await page.waitForFunction(p => Math.abs(parseFloat(document.querySelector('main').style.getPropertyValue('--progress')) - p) < .003, i / (stops.length - 1))
      await page.waitForTimeout(800)
    }
    for (let i = 1; i < stops.length; i++) await scroll(i)
    await scroll(0)
    await mark('free glide')
    await click('Explore')
    await click('Free glide')
    await page.locator('main[data-gliding=true]').waitFor()
    await page.waitForTimeout(10000)
    await page.keyboard.press('Escape')
    await page.locator('main[data-gliding=false]').waitFor()
    await mark('paper boat')
    await click('Fold a paper boat', page.locator('.shore'))
    const dialog = page.locator('dialog.letter')
    await dialog.getByRole('button', { name: /Fold a paper boat/ }).click()
    await page.locator('.letter[data-part="3"]').waitFor()
    await page.waitForTimeout(800)
    result = await page.evaluate(() => window.jank.finish())
  } finally {
    const { profile } = await cdp.send('Profiler.stop')
    const complete = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve))
    await cdp.send('Tracing.end')
    const { stream, dataLossOccurred } = await complete
    const file = await open(prefix + '.trace.json', 'w')
    try {
      for (;;) {
        const { data, base64Encoded, eof } = await cdp.send('IO.read', { handle: stream })
        await file.writeFile(Buffer.from(data, base64Encoded ? 'base64' : 'utf8'))
        if (eof) break
      }
    } finally {
      await file.close()
      await cdp.send('IO.close', { handle: stream })
    }
    if (dataLossOccurred) console.warn('Chromium reported trace data loss')
    await writeFile(prefix + '.cpuprofile', JSON.stringify(profile))
    if (result) await report(result, profile, origin)
  }
} finally {
  await browser.close()
}

async function report(result, profile, origin) {
  const maps = new Map(), nodes = new Map(), missing = new Set()
  for (const node of profile.nodes) {
    const f = node.callFrame
    if (!f.url || !/^https?:/.test(f.url)) continue
    const asset = basename(new URL(f.url).pathname)
    if (!maps.has(asset)) {
      try {
        maps.set(asset, new SourceMap(JSON.parse(await readFile('dist/assets/' + asset + '.map', 'utf8'))))
      } catch {
        maps.set(asset, null)
        missing.add(asset)
      }
    }
    const loc = maps.get(asset)?.findEntry(f.lineNumber, f.columnNumber)
    const file = loc?.originalSource?.replace(/^(\.\.\/)+/, '') ?? asset
    const name = loc?.name || f.functionName || '(anonymous)'
    nodes.set(node.id, name + ' ' + file + ':' + ((loc?.originalLine ?? f.lineNumber) + 1))
  }
  if (missing.size) console.warn('Missing local source maps. Build with --sourcemap:', ...missing)
  const phases = result.phases.map(({ name, at }, i) => ({
    name, at, end: result.phases[i + 1]?.at ?? result.end,
    tasks: [], frames: [], self: new Map(),
  }))
  for (const key of ['tasks', 'frames']) {
    for (const entry of result[key]) phases.findLast(p => p.at <= entry[0])[key].push(entry)
  }
  // CDP profiler and NavigationStart share Chromium's monotonic clock.
  // Count only the sampled leaf, clipping each sampling interval to the task.
  let us = profile.startTime, task = 0
  for (let i = 0; i < profile.samples.length; i++) {
    const from = (us - origin) / 1000
    us += profile.timeDeltas[i]
    const to = (us - origin) / 1000
    const name = nodes.get(profile.samples[i])
    if (!name) continue
    while (task < result.tasks.length && result.tasks[task][0] + result.tasks[task][1] <= from) task++
    for (let j = task; j < result.tasks.length && result.tasks[j][0] < to; j++) {
      const [at, duration] = result.tasks[j]
      const ms = Math.max(0, Math.min(to, at + duration) - Math.max(from, at))
      const totals = phases.findLast(p => p.at <= at).self
      totals.set(name, (totals.get(name) ?? 0) + ms)
    }
  }
  for (const p of phases) {
    p.self = [...p.self].sort((a, b) => b[1] - a[1]).slice(0, 10)
    console.log(p.name, p.tasks.length, 'long tasks,', p.frames.length, 'slow frames')
    for (const [name, ms] of p.self) console.log(' ', ms.toFixed(1), 'ms', name)
  }
  console.log('Total', result.tasks.length, 'long tasks,', result.frames.length, 'slow frames of', result.count)
  await writeFile(prefix + '.json', JSON.stringify({
    units: 'ms since navigation, tasks and frames are [start, duration], self is [function, ms]',
    frames: result.count, phases,
  }, null, 2))
}
