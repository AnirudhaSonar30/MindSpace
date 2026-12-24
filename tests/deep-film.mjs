import assert from 'node:assert/strict'
import { scrollAtDepth } from '../src/deep/plan.ts'
import { railProgress } from '../src/ocean/route.ts'
import { DEFAULT_LOOK, looks } from '../src/deep/looks.ts'
import { suite } from './site.mjs'

await suite(async (open) => {
  for (const mode of ['live', 'reduced', 'fallback', 'saveData']) {
    const errors = [], videos = []
    const fallback = mode === 'fallback' || mode === 'saveData'
    const still = mode === 'reduced' || mode === 'saveData'
    const id = mode === 'live' ? 'blue-snow' : mode === 'fallback' ? 'noaa-snow' : DEFAULT_LOOK
    const look = looks.find(item => item.id === id)
    const { page, state, click, finish } = await open({
      query: mode === 'saveData' ? undefined : 'deep=' + (mode === 'reduced' ? 'unknown' : id),
      fallback, reduce: mode === 'reduced', mobile: fallback,
      setup: async p => {
        p.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
        p.on('request', r => {
          if (/\/deep\/.*\.mp4$/.test(new URL(r.url()).pathname)) videos.push(r.url())
        })
        if (mode === 'saveData') await p.addInitScript(() => {
          Object.defineProperty(navigator, 'connection', { value: Object.assign(new EventTarget(), { saveData: true }) })
        })
        if (mode === 'live') await p.addInitScript(() => {
          const play = HTMLMediaElement.prototype.play
          window.attempts = 0
          HTMLMediaElement.prototype.play = function () {
            if (this.matches('.deep-film .snow') && ++window.attempts === 1)
              return Promise.reject(new DOMException('Gesture required', 'NotAllowedError'))
            return play.call(this)
          }
        })
      },
    })
    const scroll = d => page.evaluate(share => {
      window.scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * share, behavior: 'instant' })
    }, scrollAtDepth(d))
    const paused = () => page.waitForFunction(() =>
      [...document.querySelectorAll('.deep-film video')].every(v => v.paused))
    const playing = () => page.waitForFunction(() => {
      const snow = document.querySelector('.deep-film .snow')
      return snow.muted && !snow.paused && snow.currentTime > 0
    })
    await state('still', fallback)
    assert.equal(await page.locator('.deep-film').getAttribute('data-look'), id)
    await scroll(.81)
    if (!fallback) await page.waitForFunction(progress =>
      Number(document.querySelector('main').style.getPropertyValue('--progress')) >= progress,
    railProgress(.805), { timeout: 45000 })
    await page.waitForTimeout(250)
    assert.deepEqual(videos, [], mode + ' loaded video before .82')
    await scroll(1)
    await page.waitForFunction(() => {
      const layer = document.querySelector('.deep-film')
      return layer && getComputedStyle(layer).visibility === 'visible' && Number(getComputedStyle(layer).opacity) > .95
    }, null, { timeout: 30000 })
    if (still) {
      assert(await page.locator('.deep-film img').evaluate(img => !img.hidden && img.naturalWidth > 0))
      await paused()
      assert((await page.locator('.deep-film img').getAttribute('src')).endsWith(look.poster))
      assert.deepEqual(videos, [])
    } else {
      assert(videos.some(url => url.includes('/deep/snow')))
      if (mode === 'live') {
        assert.equal(await page.evaluate(() => window.attempts), 1)
        await page.keyboard.press('Shift')
      }
      await playing()
      const rate = await page.locator('.deep-film .snow').evaluate(v => v.playbackRate)
      assert(Math.abs(rate - look.playbackRate) < .001)
      if (mode === 'live') {
        const measured = await page.locator('.deep-film .snow').evaluate(async v => {
          const start = performance.now(), before = v.currentTime
          await new Promise(resolve => setTimeout(resolve, 1800))
          return (v.currentTime - before) * 1000 / (performance.now() - start)
        })
        assert(Math.abs(measured - rate) < .15, 'Measured playback rate ' + measured)
      }
      await click('Pause')
      await paused()
      await click('Resume')
      await playing()
    }
    const links = page.locator('main > .supportLinks')
    await links.getByRole('link', { name: 'Need help now?' }).click({ trial: true })
    await click('Help me through this moment', links)
    await page.locator('.helpPath[open]').waitFor()
    await paused()
    await page.keyboard.press('Escape')
    await page.locator('.helpPath').waitFor({ state: 'detached' })
    await click('Return to surface')
    await state('deep', false)
    await page.locator('.deep-film').waitFor({ state: 'hidden' })
    await paused()
    assert.equal(await page.evaluate(() => window.starts), 0)
    assert.deepEqual(errors, [])
    await finish()
  }
  console.log('Deep film loading, gesture retry, pause, stills, fallback, help and exit passed')
})
