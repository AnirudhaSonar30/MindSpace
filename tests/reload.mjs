import assert from 'node:assert/strict'
import { suite } from './site.mjs'

await suite(async open => {
  const { page, click, state, finish } = await open({ opening: true, mobile: true })
  const shore = () => page.locator('main[data-ready=true][data-forming=false][data-still=false][data-deep=false]').waitFor({ timeout: 45000 })
  const noFilm = async () => {
    assert.equal(await page.evaluate(() => window.showedOpening), false)
  }

  // Unlike the explicit Skip button, Escape used to leave the next load unmarked.
  await state('forming', true)
  await page.keyboard.press('Escape')
  await shore()
  await page.evaluate(() => window.scrollTo(0, innerHeight * 3))
  await state('deep', true)
  await page.reload()
  await shore()
  await noFilm()
  assert.equal(await page.evaluate(() => scrollY), 0)

  // Deliberate replay is allowed. Interrupt it while the planet is still visible.
  await click('Explore')
  await Promise.all([page.waitForEvent('load'), click('Watch it form')])
  await state('ready', true)
  await state('forming', true)
  await page.evaluate(() => {
    const gl = document.querySelector('main canvas').getContext('webgl2')
    const extension = gl.getExtension('WEBGL_lose_context')
    if (!extension) throw Error('WEBGL_lose_context unavailable')
    window.showedOpening = false
    window.restoreOcean = () => extension.restoreContext()
    extension.loseContext()
  })
  await state('still', true)
  await state('forming', false)
  await click('Help me through this moment')
  await page.locator('.helpPath').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.helpPath').waitFor({ state: 'detached' })
  await page.evaluate(() => window.restoreOcean())
  await shore()
  await noFilm()
  await page.reload()
  await shore()
  await noFilm()
  await finish()
  console.log('Session reload, deliberate replay, context loss, fallback help and restoration passed')
})
