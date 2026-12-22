import { suite } from './site.mjs'
import assert from 'node:assert/strict'
// The light and recorded sound now follow the weather and time of day.
await suite(async (open) => {
  const { page, click, state, finish, audio } = await open()
  await click('Sound off')
  await page.locator('.sound[aria-busy=false][aria-pressed=true]').waitFor({ timeout: 20000 })
  await click('Mix')
  const sliders = page.locator('.mixer input')
  assert.equal(await sliders.count(), 3)
  for (const control of await sliders.all()) {
    const before = +(await control.inputValue())
    await control.press('ArrowLeft')
    assert(+(await control.inputValue()) < before)
  }
  await click('Done')
  await click('Moonlight', page.locator('header'))
  await state('night', true)
  // The score follows the sky through the nine-second sunset.
  await page.waitForFunction(
    () => performance.getEntriesByType('resource').some((e) => e.name.includes('night.m4a')),
    undefined,
    { timeout: 30000 },
  )
  await click('Daylight', page.locator('header'))
  await state('night', false)
  await click('Sound on')
  assert(audio.some((u) => u.includes('near.m4a')) && audio.some((u) => u.includes('day.m4a')))
  await finish()
})
