import { suite } from './site.mjs'
import assert from 'node:assert/strict'
import { sunAt } from '../src/sky/arc.ts'

await suite(async (open) => {
  const birth = await open({ studio: 'birth=2.4' })
  let last = await birth.page.locator('canvas').screenshot()
  assert(last.length > 15000, 'Expected a detailed opening')
  await birth.finish()

  const morning = 'depth=0&time=54&part=morning&weather=fair&yaw=0'
  const { page, finish } = await open({ studio: morning })
  for (const query of [
    morning,
    morning.replace('depth=0', 'depth=.555'),
    'depth=0&time=54&part=sunset&weather=high%20cloud&turn=.78&drift=28,9',
    'depth=0&time=54&part=midnight&weather=clear',
    'depth=0&time=54&part=midnight&weather=rain',
  ]) {
    const actual = await page.evaluate(async (query) => {
      if (query !== location.search.slice(1)) await window.pose(query)
      const { sky, weather } = window.scene
      return {
        done: document.documentElement.dataset.done.replace(/^\?/, ''),
        part: sky.part,
        weather: sky.weather.name,
        rain: sky.weather.rain,
        sun: sky.sun.toArray(),
        turn: sky.turn,
        drift: weather.clouds.drift.toArray(),
      }
    }, query)
    const params = new URLSearchParams(query)
    assert.equal(actual.done, query)
    assert.equal(actual.part, params.get('part'))
    assert.equal(actual.weather, params.get('weather'))
    if (params.has('turn')) {
      assert.equal(actual.turn, 0.78)
      assert.deepEqual(actual.drift, [28, 9])
      sunAt(0.78, []).forEach((v, i) => assert(Math.abs(actual.sun[i] - v) < 1e-8))
    }
    if (actual.weather === 'rain') assert.equal(actual.rain, 1)
    const image = await page.locator('canvas').screenshot()
    assert(image.length > 15000, 'Expected a detailed scene')
    assert(!last.equals(image), 'Changing the pose must change the picture')
    last = image
  }
  await finish()
})
