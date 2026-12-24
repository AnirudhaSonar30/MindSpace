import { suite } from './site.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

// The five answers open from one small button.
async function openAsk(pg) {
  const t = pg.locator('.feelings .askToggle')
  if ((await t.getAttribute('aria-expanded')) === 'false') await t.click()
}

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
  const sizes = [[390, 844], [375, 667], [320, 568], [844, 390], [1280, 760]]
  async function geometry(state, root = 'main') {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      const issues = await page.evaluate(selector => {
        const scope = document.querySelector(selector)
        const visible = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
        const links = [...scope.querySelectorAll(selector === 'main'
          ? ':scope > .supportLinks, .feelings .helpEntry, .shore .needHelp, header .needHelp'
          : '.supportLinks')].filter(visible)
        const controls = [...scope.querySelectorAll(
          '.journey, footer button, .stop, .pilot button, .transport, .letterTop button, .letterEnd button, .verse button, .atlasBody button, .chartHeading button'
        )].filter(visible)
        const errors = []
        if (!links.length) errors.push('missing support')
        for (const link of links) {
          const a = link.getBoundingClientRect()
          if (a.left < 0 || a.right > innerWidth || a.top < 0 || a.bottom > innerHeight)
            errors.push('offscreen ' + link.className)
          for (const control of controls) {
            const b = control.getBoundingClientRect()
            if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
              errors.push(link.className + ' overlaps ' + (control.textContent || control.ariaLabel))
          }
        }
        return errors
      }, root)
      assert.deepEqual(issues, [], state + ' ' + width + 'x' + height + ' ' + issues.join(', '))
    }
  }
  async function noDuplicates() {
    // Short landscape windows can clamp scrollY on the 900vh dive rail.
    const y = await page.evaluate(() => scrollY)
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      assert.equal(await page.locator(':is(.supportLinks,.helpEntry,.needHelp,.filmHelp):not(.helpPath *):visible').count(), 0)
      assert(await page.locator('.helpPath .needHelp').isVisible())
    }
    await page.evaluate(top => window.scrollTo({ top, behavior: 'instant' }), y)
  }
  await openAsk(page)
  await geometry('shore')
  const trigger = page.getByRole('button', { name: 'I feel tense' })
  await trigger.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: 'Notice' }).waitFor()
  await noDuplicates()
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
  await page.waitForFunction(() => document.activeElement?.matches('.feelings .helpEntry'))
  // Feeling low: a few kind words, then the same gentle return.
  await page.getByRole('button', { name: 'I feel low' }).click()
  await page.getByRole('heading', { name: 'Go gently' }).waitFor()
  await noDuplicates()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('heading', { name: 'Return' }).waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.helpPath').waitFor({ state: 'detached' })
  const check = async (scope) => {
    const entry = scope.getByRole('button', { name: 'Help me through this moment' })
    const state = () => page.locator('main').evaluate(el => [
      el.dataset.deep, el.dataset.gliding, el.dataset.drifting,
      el.style.getPropertyValue('--progress'), window.scrollY,
    ])
    await entry.focus()
    const before = await state()
    await page.keyboard.press('Enter')
    await page.getByRole('heading', { name: 'Notice' }).waitFor()
    await noDuplicates()
    const urgent = page.locator('.helpPath a[href="./help.html"]')
    await urgent.focus()
    assert(await urgent.evaluate(el => document.activeElement === el))
    await page.keyboard.press('Escape')
    await page.locator('.helpPath').waitFor({ state: 'detached' })
    await page.waitForFunction(el => el === document.activeElement, await entry.elementHandle())
    assert.deepEqual(await state(), before)
  }
  const menu = page.locator('.routes')
  const floating = page.locator('main > .supportLinks')
  await page.locator('.explore').click()
  // Measure the menu where it rests, not while it slides in.
  await page.evaluate(() => Promise.all(document.querySelector('.routes')
    .getAnimations({ subtree: true }).filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished)))
  await geometry('Explore', '.routes')
  await check(menu)
  await menu.getByRole('button', { name: 'Map of the sea' }).click()
  await page.locator('.chart[open]').waitFor()
  // The atlas fades in too: measure it once it has arrived.
  await page.evaluate(() => Promise.all(document.querySelector('.chart')
    .getAnimations({ subtree: true }).filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished)))
  await geometry('Map of the sea', '.chart')
  await check(page.locator('.chart'))
  await page.keyboard.press('Escape')
  await openAsk(page)
  await page.locator('.feelings .first').click()
  await page.locator('.letter[open]').waitFor()
  await geometry('Paper Boat', '.letter')
  await check(page.locator('.letter'))
  await page.keyboard.press('Escape')
  await page.locator('.explore').click()
  await menu.getByRole('button', { name: 'Glide freely' }).click()
  await geometry('glide')
  await check(floating)
  await page.locator('.pilot .stop').click()
  await page.locator('.journey').click()
  await page.locator('main[data-deep=true]').waitFor()
  await page.waitForFunction(() => {
    const progress = Number(document.querySelector('main').style.getPropertyValue('--progress'))
    return document.querySelector('.chapter')?.dataset.zone === '3' && Math.abs(progress - .75) < .002
  }, null, { timeout: 45000 })
  await page.waitForTimeout(1500)
  await check(floating)
  await geometry('underwater')
  await page.locator('.explore').click()
  await menu.getByRole('button', { name: 'Drift' }).click()
  await page.locator('.transport').waitFor()
  await geometry('drift')
  await floating.locator('button').click()
  await page.locator('.helpPath[open]').waitFor()
  await noDuplicates()
  await page.keyboard.press('Escape')
  // Nothing about the path is remembered.
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))
  assert(!/help|carry|nothing/i.test(stored), 'Help choices must not be stored')
  await finish()
  const fallback = await open({ reduce: true, fallback: true })
  await openAsk(fallback.page)
  const shore = fallback.page.locator('.feelings .helpEntry')
  await shore.focus()
  await fallback.page.keyboard.press('Enter')
  await fallback.page.locator('.helpPath[open]').waitFor()
  await fallback.page.keyboard.press('Escape')
  await fallback.page.waitForFunction(() => document.activeElement?.matches('.helpEntry'))
  await fallback.finish()
  console.log('Help page without JavaScript, link during opening, keyboard path and Escape passed')
})
