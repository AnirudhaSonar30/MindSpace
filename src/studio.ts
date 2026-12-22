import { ocean } from './ocean'
import type { Part, Weather } from './sky/clock'

// Shows one exact moment of the real site, for looking closely and for tests.
// studio.html?depth=.555&time=54&part=sunset&weather=high cloud&yaw=0 or studio.html?birth=2.4
// The page keeps a pose('depth=.6&time=20') for going from moment to moment.
const opening = new URLSearchParams(location.search).has('birth')
const scene = ocean(document.querySelector('canvas')!, !opening, () => {}, () => {}, () => {}, opening ? () => {} : undefined)
async function pose(query: string) {
  const asked = new URLSearchParams(query), number = (key: string, or: number) => Number(asked.get(key) ?? or), word = (key: string) => asked.get(key) ?? undefined
  await scene.pose({
    birth: opening ? number('birth', 0) : undefined, depth: number('depth', 0), time: number('time', 12), yaw: number('yaw', 0),
    part: (word('part') ?? (asked.get('night') === '1' ? 'midnight' : undefined)) as Part, weather: word('weather') as Weather['name'], turn: asked.has('turn') ? number('turn', 0.35) : undefined, drift: asked.get('drift')?.split(',').map(Number),
  })
  document.documentElement.dataset.done = query
}
Object.assign(window, { pose, scene })
pose(location.search).catch((error) => console.error(String(error)))
