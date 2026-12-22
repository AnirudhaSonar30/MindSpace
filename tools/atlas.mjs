import { chromium } from 'playwright'
import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'

// Photographs the finished site (run `npm run build` first) for the atlas and
// for visitors whose browser cannot draw it. Needs a real graphics processor.
// node tools/atlas.mjs [output folder]
const out = process.argv[2] ?? 'public'
const depths = [0, 0.4, 0.555, 0.65, 0.834, 1]
await mkdir(out + '/atlas', { recursive: true })
const host = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const browser = await chromium.launch(
  process.platform === 'darwin' ? { channel: 'chromium', args: ['--use-angle=metal'] } : {},
)
async function visit(width, height, night) {
  const page = await browser.newPage({ viewport: { width, height } })
  await page.goto(host.resolvedUrls.local[0])
  await page.locator('main[data-ready=true]').waitFor({ timeout: 30000 })
  if (night) await page.getByRole('button', { name: 'Moonlight', exact: true }).click()
  // Only the picture: no words, controls or shading drawn over it.
  await page.addStyleTag({
    content: 'main > :not(canvas) { visibility: hidden !important } main::after { display: none !important }',
  })
  return page
}
async function journey(style) {
  const page = await visit(960, 636, style === 'night')
  for (const [i, depth] of depths.entries()) {
    await page.evaluate((d) => scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * d, behavior: 'instant' }), depth)
    await page.waitForTimeout(i ? (i === 1 ? 3000 : 12500) : 17000)
    await page.screenshot({ path: `${out}/atlas/${style}${i}.png` })
  }
}
async function cover(file, width, height) {
  const page = await visit(width, height, false)
  await page.waitForTimeout(22000)
  await page.screenshot({ path: `${out}/${file}.png` })
}
try {
  await Promise.all([journey('day'), journey('night')])
  await Promise.all([cover('ocean', 1920, 1080), cover('ocean-portrait', 780, 1688)])
} finally {
  await browser.close()
  host.httpServer.close()
}
