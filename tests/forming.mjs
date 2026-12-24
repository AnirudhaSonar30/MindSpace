import { suite } from './site.mjs'
import assert from 'node:assert/strict'
await suite(async (open) => {
  const { page, click, button, finish, audio } = await open({ opening: true })
  const landed = () =>
    page
      .locator('main[data-forming=false][data-ready=true][data-still=false]')
      .waitFor({ timeout: 45000 })
  const seen = () => page.evaluate(() => sessionStorage.getItem('formed'))
  await button('Turn on sound').waitFor()
  await click('Skip')
  await landed()
  assert.equal(await seen(), 'yes')
  await page.reload()
  await landed()
  assert.equal(await page.evaluate(() => window.showedOpening), false)
  await click('Explore')
  await Promise.all([page.waitForEvent('load'), click('How this place formed')])
  await button('Skip').waitFor()
  // Replay consumes the exception as soon as the first frame is ready.
  assert.equal(await seen(), 'yes')
  await page.keyboard.press('Escape')
  await landed()
  assert.equal(audio.length, 0)
  await finish()

  const wheel = await open({ opening: true })
  await wheel.page.mouse.wheel(0, 600)
  await wheel.button('Skip').waitFor()
  await wheel.page.mouse.wheel(0, 550)
  await wheel.page.locator('main[data-forming=false]').waitFor({ timeout: 20000 })
  await wheel.finish()

  const join = await open({ opening: true, mobile: true })
  await join.page.locator('.story p:nth-child(2)[data-on=true]').waitFor({ timeout: 40000 })
  await join.click('Turn on sound')
  await join.button('Sound on', join.page.locator('.ways')).waitFor()
  await join.page.waitForFunction(() => window.starts === 1)
  await join.page.locator('.story p:nth-child(3)[data-on=true]').waitFor({ timeout: 45000 })
  await join.click('Skip')
  await join.page
    .locator('footer .sound[aria-pressed=true][aria-busy=false]')
    .waitFor({ timeout: 45000 })
  assert(join.audio.length > 0)
  await join.finish()
})
