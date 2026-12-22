import { suite } from './site.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

// Help never depends on the 3D world, on JavaScript, or on finishing anything.
await suite(async (open) => {
  // The help page works with JavaScript switched off.
  const bare = await chromium.launch(process.platform === 'darwin' ? { channel: 'chromium' } : {})
  const page0 = await (await bare.newContext({ javaScriptEnabled: false })).newPage()
  await page0.goto(process.env.TEST_URL + 'help.html')
  assert.equal(await page0.getByRole('heading', { name: 'Need help now?' }).count(), 1)
  assert.equal(await page0.locator('a[href="https://findahelpline.com"]').count(), 1)
  await bare.close()

  // The link is there during the opening, before anything else.
  const film = await open({ opening: true })
  if (await film.page.locator('main[data-forming=true]').count())
    assert(await film.page.locator('.forming a[href="./help.html"]').isVisible())
  await film.finish()

  // The help path, by keyboard alone, and Escape always closes it.
  const { page, finish } = await open()
  const trigger = page.getByRole('button', { name: 'Help me through this moment' })
  await trigger.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: 'Notice' }).waitFor()
  await page.getByRole('button', { name: 'Next' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: 'Let it be' }).waitFor()
  await page.getByRole('button', { name: 'Skip' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: 'Return' }).waitFor()
  await page.getByRole('button', { name: 'Nothing right now' }).focus()
  await page.keyboard.press('Enter')
  await page.locator('.helpPath .carried').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.helpPath').waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.activeElement?.textContent === 'Help me through this moment')
  // Nothing about the path is remembered.
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))
  assert(!/help|carry|nothing/i.test(stored), 'Help choices must not be stored')
  await finish()
  console.log('Help page without JavaScript, link during opening, keyboard path and Escape passed')
})
