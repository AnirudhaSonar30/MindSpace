import { suite } from './site.mjs'
import assert from 'node:assert/strict'

// Lead the shoal: the fish follow the pointer and lone fish join. No sound
// starts by itself, nothing is kept, and Escape or Stop always ends it.
await suite(async (open) => {
  const { page, click, state, finish } = await open()
  await click('Explore')
  await click('Lead the shoal')
  await state('leading', true)
  assert(await page.evaluate(() => document.documentElement.classList.contains('leading')))
  assert(await page.locator('a[href="./help.html"]:visible').first().isVisible())
  const size = () => page.evaluate(() => Number(document.documentElement.dataset.shoal || 0))
  await page.waitForFunction(() => Number(document.documentElement.dataset.shoal || 0) > 0, null, { timeout: 30000 })
  const first = await size()
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2
    await page.mouse.move(640 + 300 * Math.sin(a), 420 + 80 * Math.sin(2 * a))
    await page.waitForTimeout(60)
  }
  await page.waitForTimeout(1200)
  assert((await size()) >= first, 'the shoal never shrinks while led')
  const before = await page.evaluate(() => scrollY)
  await page.mouse.wheel(0, 600)
  await page.waitForTimeout(400)
  assert.equal(await page.evaluate(() => scrollY), before, 'the page holds still')
  assert.equal(await page.evaluate(() => window.starts), 0)
  await page.keyboard.press('Escape')
  await state('leading', false)
  await page.locator('.explore:focus').waitFor()
  assert(!(await page.evaluate(() => document.documentElement.classList.contains('leading'))))
  assert.equal(await page.evaluate(() => document.documentElement.dataset.shoal), undefined)

  // The Stop button ends it too.
  await click('Explore')
  await click('Lead the shoal')
  await state('leading', true)
  await click(/Stop leading/)
  await state('leading', false)
  assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length - (sessionStorage.getItem('formed') ? 1 : 0)]), [0, 0])
  await finish()
})
