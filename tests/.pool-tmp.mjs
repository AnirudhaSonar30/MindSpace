import { chromium } from 'playwright'
const out = process.argv[2]
const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] })
for (const [w, h, mobile] of [[1440, 900, false], [390, 844, true]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 })).newPage()
  p.on('pageerror', e => console.log('pageerror', e.message))
  await p.addInitScript(() => sessionStorage.setItem('formed', 'yes'))
  await p.goto('http://localhost:5180/MindSpace/')
  await p.waitForSelector('main[data-ready="true"]', { timeout: 60000 })
  await p.waitForTimeout(2500)
  await p.locator('.explore').click()
  await p.getByRole('button', { name: 'Tide pool' }).click()
  await p.locator('.pool[open]').waitFor()
  await p.waitForTimeout(1500)
  await p.mouse.click(w * 0.4, h * 0.45); await p.waitForTimeout(250); await p.mouse.click(w * 0.62, h * 0.55)
  await p.waitForTimeout(700)
  await p.screenshot({ path: `${out}/rings-${w}.png` })
}
await b.close()
