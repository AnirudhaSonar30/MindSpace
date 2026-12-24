import { chromium, webkit } from 'playwright'

import assert from 'node:assert/strict'

export async function suite(run) {
  const base = process.env.TEST_URL
  assert(base, 'Run npm test')
  let browser
  const deadline = setTimeout(() => void browser?.close(), 150000)
  try {
    browser = process.env.WEBKIT
      ? await webkit.launch()
      : await chromium.launch(
          process.platform === 'darwin'
            ? { channel: 'chromium', args: ['--use-angle=metal'] }
            : { args: ['--enable-unsafe-swiftshader'] },
        )
    async function open({
      mobile = false,
      reduce = false,
      fallback = false,
      opening = false,
      studio,
      setup,
    } = {}) {
      const page = await browser.newPage({
        viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 760 },
        hasTouch: mobile,
        reducedMotion: reduce ? 'reduce' : 'no-preference',
      })
      page.setDefaultTimeout(12000)
      const errors = [],
        audio = []
      page.on('pageerror', (e) => errors.push(e.name))
      page.on('console', (m) => {
        if (/shader error|VALIDATE_STATUS false/i.test(m.text())) errors.push('shader')
      })
      page.on('request', (r) => {
        if (/\/audio\/.*\.(mp3|m4a)/.test(r.url())) audio.push(r.url())
      })
      if (fallback)
        await page.addInitScript(() => {
          const get = HTMLCanvasElement.prototype.getContext
          HTMLCanvasElement.prototype.getContext = function (k, ...args) {
            return k.includes('webgl') ? null : get.call(this, k, ...args)
          }
        })
      // The film plays only when asked for, as Explore's "How this place formed" does.
      if (opening)
        await page.addInitScript(() => {
          if (!sessionStorage.getItem('formed')) sessionStorage.setItem('formed', 'watch')
        })
      await page.addInitScript(() => {
        window.starts = 0
        window.showedOpening = false
        new MutationObserver((records) => {
          for (const record of records)
            for (const node of record.addedNodes)
              if (node.matches?.('.forming') || node.querySelector?.('.forming'))
                window.showedOpening = true
        }).observe(document, { childList: true, subtree: true })
        window.AudioContext = class extends AudioContext {
          constructor(...args) {
            super(...args)
            window.starts++
          }
        }
      })
      await setup?.(page)
      await page.goto(base + (studio ? 'src/studio.html?' + studio : ''), {
        waitUntil: 'domcontentloaded',
      })
      if (studio)
        await page.locator('html[data-done]').waitFor({ state: 'attached', timeout: 60000 })
      else {
        await page.locator('main[data-ready=true]').waitFor({ timeout: 30000 })
        if (reduce) assert.equal(await page.evaluate(() => window.showedOpening), false)
        if (!opening) {
          if (await page.locator('main[data-forming=true]').count())
            await page.getByRole('button', { name: 'Skip', exact: true }).click()
          await page.locator('main[data-forming=false]').waitFor({ timeout: 45000 })
        }
      }
      const button = (name, scope = page) =>
        scope.getByRole('button', { name, exact: typeof name === 'string' })
      const click = (name, scope) => button(name, scope).click()
      // The five answers open from one small button.
      const ask = async () => {
        const t = page.locator('.feelings .askToggle')
        if ((await t.getAttribute('aria-expanded')) === 'false') await t.click()
      }
      const state = (key, value) => page.locator('main[data-' + key + '="' + value + '"]').waitFor()
      const finish = async () => {
        assert.deepEqual(errors, [])
        await page.close()
      }
      assert.equal(audio.length, 0)
      assert.equal(await page.evaluate(() => window.starts), 0)
      if (!studio)
        assert.equal(await page.locator('footer .sound').getAttribute('aria-pressed'), 'false')
      return { page, button, click, state, finish, audio, ask }
    }
    await run(open)
  } finally {
    clearTimeout(deadline)
    await browser?.close()
  }
}
