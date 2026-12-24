import { suite } from './site.mjs'
import assert from 'node:assert/strict'

// A line of narration is never cut off by the next place: passing straight
// through a place stays quiet, and each line plays to its end.
await suite(async (open) => {
  const { page, finish } = await open()
  await page.evaluate(() => {
    window.spoken = []
    const play = HTMLMediaElement.prototype.play, pause = HTMLMediaElement.prototype.pause
    HTMLMediaElement.prototype.play = function () {
      if (/\/voice\//.test(this.src)) window.spoken.push({ src: this.src.split('/').pop(), at: performance.now() })
      return play.call(this)
    }
    HTMLMediaElement.prototype.pause = function () {
      if (/\/voice\//.test(this.src) && !this.ended && this.currentTime > 0) window.spoken.push({ cut: this.src.split('/').pop(), t: this.currentTime, of: this.duration })
      return pause.call(this)
    }
  })
  await page.locator('footer .sound').click()
  await page.locator('footer .sound[aria-pressed=true][aria-busy=false]').waitFor({ timeout: 45000 })
  await page.waitForFunction(() => window.spoken.length > 0, null, { timeout: 15000 })
  await page.locator('.journey').click()
  await page.locator('main[data-deep=true]').waitFor()
  await page.waitForTimeout(26000)
  const spoken = await page.evaluate(() => window.spoken)
  assert(!spoken.some((s) => s.cut), 'a line was cut off: ' + JSON.stringify(spoken))
  assert(spoken.filter((s) => s.src).length >= 2, 'the dive should speak: ' + JSON.stringify(spoken))
  await finish()
  console.log('Narration lines finish before the next begins:', spoken.map((s) => s.src).join(', '))
})
