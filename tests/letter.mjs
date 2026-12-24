import { suite } from './site.mjs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
await suite(async (open) => {
  for (const mobile of [false, true]) {
    const marker = randomUUID()
    let leaked = false
    const inspect = (value) => {
      if (String(value).includes(marker)) leaked = true
    }
    const { page, click, button, finish } = await open({
      mobile,
      reduce: mobile,
      setup: async (p) => {
        p.on('framenavigated', (frame) => inspect(frame.url()))
        p.on('console', (m) => inspect(m.text()))
        p.on('request', (r) => {
          inspect(r.url())
          inspect(r.postData())
          inspect(JSON.stringify(r.headers()))
        })
        p.on('websocket', (ws) => ws.on('framesent', (f) => inspect(f.payload)))
        await p.addInitScript((token) => {
          window.noteLeak = false
          function check(value) {
            try {
              if (JSON.stringify(value)?.includes(token)) window.noteLeak = true
            } catch {
              /* cyclic platform objects */
            }
          }
          for (const [proto, keys] of [
            [Storage.prototype, ['setItem']],
            [History.prototype, ['pushState', 'replaceState']],
            [IDBObjectStore.prototype, ['put', 'add']],
            [console, ['log', 'debug', 'info', 'warn', 'error', 'dir', 'table']],
            [CanvasRenderingContext2D.prototype, ['fillText', 'strokeText']],
          ]) {
            for (const key of keys) {
              const orig = proto[key]
              proto[key] = function (...args) {
                check(args)
                return orig.apply(this, args)
              }
            }
          }
        }, marker)
      },
    })
    const dialog = page.getByRole('dialog')
    const field = page.getByRole('textbox')
    const launch = button("My mind won't stop", page.locator('.feelings'))
    const ask = page.locator('.feelings .askToggle')
    if ((await ask.getAttribute('aria-expanded')) === 'false') await ask.click()
    await launch.click()
    await field.fill(marker)
    const note = await field.elementHandle()
    await field.press(process.platform === 'darwin' ? 'Meta+ArrowUp' : 'Home')
    assert.equal(await field.evaluate((el) => el.selectionStart), 0)
    await click(/Fold a paper boat/, dialog)
    if (!mobile) {
      await page.locator('[data-part="2"]').waitFor()
      await click('Pause motion', dialog)
      await page.waitForTimeout(300)
      await click('Play motion', dialog)
      await click('Skip animation', dialog)
    }
    await page.locator('[data-part="3"]').waitFor()
    assert(await note.evaluate((el) => !el.isConnected && el.value.length === 0))
    if (mobile) await page.touchscreen.tap(100, 460)
    else await page.keyboard.press('ArrowRight')
    await click(/Let it sail/, dialog)
    if (!mobile) await click('Skip animation', dialog)
    await click('Fold another', dialog)
    assert(await field.evaluate((el) => !el.value))
    for (const exit of ['Escape', 'back', 'pagehide']) {
      await field.fill(marker)
      const previous = await field.elementHandle()
      if (exit === 'Escape') await page.keyboard.press('Escape')
      if (exit === 'back') await click(/Back to shore/, dialog)
      if (exit === 'pagehide')
        await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
      assert(await previous.evaluate((el) => el.value.length === 0))
      if (exit !== 'pagehide') {
        await page.locator('.feelings button:focus').waitFor()
        await launch.press('Enter')
        assert(await field.evaluate((el) => !el.value))
      }
    }
    assert(
      await page.evaluate(
        (token) =>
          !window.noteLeak &&
          !JSON.stringify([
            localStorage,
            sessionStorage,
            document.cookie,
            history.state,
            location.href,
          ]).includes(token),
        marker,
      ),
    )
    assert(!leaked, 'Private text escaped the writing field')
    await finish()
  }
})
