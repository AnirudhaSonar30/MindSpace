import { suite } from './site.mjs'
import assert from 'node:assert/strict'
await suite(async (open) => {
  for (const mobile of [false, true]) {
    const { page, click, button, finish, audio } = await open({ mobile })
    await button('Fold a paper boat').waitFor()
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector('.shore')).visibility !== 'hidden',
    )
    for (const el of [
      page.locator('h1'),
      button('Fold a paper boat'),
      button('Explore'),
      button('Pause'),
    ]) {
      const b = await el.boundingBox()
      assert(
        b &&
          b.x >= -1 &&
          b.y >= 0 &&
          b.x + b.width <= page.viewportSize().width + 1 &&
          b.y + b.height <= page.viewportSize().height + 1,
        `outside the screen: ${el} ${JSON.stringify(b)}`,
      )
    }
    await click('Rain')
    assert.equal(await button('Rain').getAttribute('aria-pressed'), 'true')
    await click('Enter stillness')
    await page.keyboard.press('Escape')
    await button('Explore').waitFor()
    assert.equal(audio.length, 0)
    await finish()
  }
})
