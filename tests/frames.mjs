import { suite } from './site.mjs'
import assert from 'node:assert/strict'
await suite(async (open) => {
  const { page, audio, finish } = await open({
    opening: true,
    setup: (p) =>
      p.addInitScript(() => {
        let previous
        window.framesSeen = 0
        window.worst = 0
        function sample(now) {
          if (document.querySelector('.forming .story p[data-on]')) {
            if (previous !== undefined) window.worst = Math.max(window.worst, now - previous)
            previous = now
            window.framesSeen++
          } else if (previous !== undefined) {
            window.worst = Math.max(window.worst, now - previous)
            previous = undefined
          }
          requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      }),
  })
  await page.locator('main[data-forming=false][data-still=false]').waitFor({ timeout: 95000 })
  const [count, worst, starts] = await page.evaluate(() => [
    window.framesSeen,
    window.worst,
    window.starts,
  ])
  assert.equal(starts, 0)
  assert.equal(audio.length, 0)
  assert(count > 100)
  assert(worst <= 80, `Longest frame ${worst.toFixed(2)} ms exceeds 80 ms`)
  console.log(count, 'frames, max', worst.toFixed(2), 'ms')
  await finish()
})
