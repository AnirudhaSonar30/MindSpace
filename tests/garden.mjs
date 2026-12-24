import { suite } from './site.mjs'
import assert from 'node:assert/strict'

// The sand garden: raking marks the sand, a tap sets down and lifts a stone,
// smoothing clears it, Escape returns to the ocean, and nothing is kept.
await suite(async (open) => {
  for (const mobile of [false, true]) {
    const { page, click, button, finish } = await open({ mobile })
    await page.locator('.explore').click()
    await click('Sand garden')
    await page.locator('.garden[open]').waitFor()
    const sand = page.locator('.garden .sand')
    const box = await sand.boundingBox()
    // How many pixels across the middle row differ from the sand as it opened.
    const row = () => page.evaluate(() => {
      const c = document.querySelector('.garden .sand')
      return [...c.getContext('2d').getImageData(0, Math.round(c.height / 2), c.width, 1).data]
    })
    const first = await row()
    const changed = async () => {
      const now = await row()
      let n = 0
      for (let i = 0; i < now.length; i += 4) if (Math.abs(now[i] - first[i]) > 8) n++
      return n
    }
    // Rake a line straight down through the middle, crossing the measured row.
    const x = box.x + box.width / 2
    await page.mouse.move(x, box.y + box.height * 0.3)
    await page.mouse.down()
    for (let i = 1; i <= 20; i++) await page.mouse.move(x, box.y + box.height * (0.3 + 0.02 * i))
    await page.mouse.up()
    assert((await changed()) > 10, 'raking should leave grooves')
    // A tap sets down a stone; a second tap on it lifts it again.
    const stones = () => page.evaluate(() => {
      const c = document.querySelector('.garden .stones'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      let n = 0
      for (let i = 3; i < d.length; i += 64) if (d[i] > 200) n++
      return n
    })
    const tx = box.x + box.width * 0.25, ty = box.y + box.height * 0.7
    await page.mouse.click(tx, ty)
    assert((await stones()) > 0, 'a tap should set down a stone')
    await page.mouse.click(tx, ty)
    assert.equal(await stones(), 0, 'a tap on a stone should lift it')
    await click('Smooth the sand')
    await page.waitForFunction(() => !document.querySelector('.garden button:disabled'), null, { timeout: 5000 })
    assert.equal(await changed(), 0, 'smoothing should leave even sand')
    // The way to help is there, and Escape goes back to the ocean.
    assert(await page.locator('.garden .needHelp').isVisible())
    await page.keyboard.press('Escape')
    await page.locator('.garden').waitFor({ state: 'detached' })
    await page.waitForFunction(() => document.activeElement?.matches('.explore'))
    assert(await button('Explore').isVisible())
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))
    assert(!/sand|stone|garden/i.test(stored), 'nothing about the garden is kept')
    await finish()
  }
  console.log('Sand garden raking, stones, smoothing, Escape and privacy passed')
})
