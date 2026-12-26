import { suite } from './site.mjs'
import assert from 'node:assert/strict'

// "I can't sleep": slow lines on the night sea while the screen dims, then a
// quiet note and a very dim page; Escape or Stop ends it. "I'm done for now":
// one kind line and a way to stay. Long pauses are shortened here only.
const shots = process.env.SLEEP_SHOTS
await suite(async (open) => {
  const { page, finish, ask } = await open()
  await page.evaluate(() => {
    const later = window.setTimeout
    window.setTimeout = (f, ms = 0, ...rest) => later(f, ms >= 8000 ? ms / 40 : ms, ...rest)
  })
  await ask()
  await page.getByRole('button', { name: "I can't sleep" }).click()
  await page.locator('main[data-sleep="1"][data-quiet="true"]').waitFor()
  await page.locator('.sleepLine', { hasText: "You don't have to sleep" }).waitFor({ timeout: 8000 })
  assert(await page.locator('.feelings[data-away="true"]').count(), 'the choices step aside')
  assert(await page.locator('main > .supportLinks .needHelp').isVisible(), 'help stays in reach')
  await page.waitForTimeout(4000)
  if (shots) await page.screenshot({ path: shots + '/sleep-1.png' })
  await page.locator('.sleepLine', { hasText: 'Moonlight on the water' }).waitFor({ timeout: 60000 })
  await page.locator('main[data-sleep="2"]').waitFor({ timeout: 60000 })
  await page.locator('.sleepNote').waitFor()
  await page.waitForTimeout(9000)
  if (shots) await page.screenshot({ path: shots + '/sleep-2.png' })
  await page.keyboard.press('Escape')
  await page.locator('main[data-sleep="0"][data-quiet="false"]').waitFor()
  assert.equal(await page.locator('.sleepLine, .sleepNote').count(), 0)

  await page.locator('header .explore').click()
  await page.getByRole('button', { name: "I'm done for now" }).click()
  await page.locator('.goodbye', { hasText: 'Go gently' }).waitFor()
  await page.waitForFunction(() => document.activeElement?.textContent?.includes('Stay a little longer'))
  await page.waitForTimeout(3500)
  if (shots) await page.screenshot({ path: shots + '/goodbye.png' })
  await page.keyboard.press('Enter')
  await page.locator('.goodbye').waitFor({ state: 'detached' })
  await page.waitForFunction(() => document.activeElement?.classList.contains('explore'))
  await finish()

  // Without WebGL the wind-down still works, over the still picture.
  const still = await open({ fallback: true, mobile: true })
  await still.ask()
  await still.page.getByRole('button', { name: "I can't sleep" }).click()
  await still.page.locator('main[data-sleep="1"]').waitFor()
  await still.page.locator('.sleepLine', { hasText: "You don't have to sleep" }).waitFor({ timeout: 8000 })
  await still.page.waitForTimeout(3000)
  if (shots) await still.page.screenshot({ path: shots + '/sleep-phone.png' })
  await still.page.getByRole('button', { name: /Stop wind-down/ }).click()
  await still.page.locator('main[data-sleep="0"]').waitFor()
  await still.finish()
  console.log('Sleep wind-down and goodbye work, with and without WebGL')
})
