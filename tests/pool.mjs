import { suite } from './site.mjs'
import assert from 'node:assert/strict'

// The tide pool: no sound until the water is touched, a touch makes a ripple and
// starts the bells, Escape returns to the ocean, and nothing is kept.
await suite(async (open) => {
  for (const mobile of [false, true]) {
    const { page, click, button, finish } = await open({ mobile })
    await page.locator('.explore').click()
    await click('Tide pool')
    await page.locator('.pool[open]').waitFor()
    const water = page.locator('.pool .water')
    await page.waitForTimeout(600)
    assert.equal(await page.evaluate(() => window.starts), 0, 'no sound before a touch')
    const box = await water.boundingBox()
    const before = await water.screenshot()
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5)
    assert.equal(await water.getAttribute('data-touches'), '1')
    assert.equal(await page.evaluate(() => window.starts), 1, 'the first touch starts the bells')
    await page.waitForTimeout(400)
    assert(!before.equals(await water.screenshot()), 'the water should move')
    // The sound can be turned off, and help is always there.
    const pool = page.locator('.pool')
    await click('Bells on', pool)
    assert(await button('Bells off', pool).isVisible())
    assert(await page.locator('.pool .needHelp').isVisible())
    await page.keyboard.press('Escape')
    await page.locator('.pool').waitFor({ state: 'detached' })
    await page.waitForFunction(() => document.activeElement?.matches('.explore'))
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))
    assert(!/pool|tide|touch/i.test(stored), 'nothing about the pool is kept')
    await finish()
  }
  console.log('Tide pool silence until touch, ripples, bells switch, Escape and privacy passed')
})
