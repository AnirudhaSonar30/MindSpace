import { Vector3 } from 'three'
import { RISE, SET, sunAt } from './arc.ts'

export type Weather = {
  name: 'clear' | 'fair' | 'high cloud' | 'grey' | 'drizzle' | 'rain' | 'clearing'
  cumulus: number
  high: number
  grey: number
  rain: number
  mist: number
  wind: number
  bow: number
}
export type Part =
  | 'dawn'
  | 'morning'
  | 'noon'
  | 'afternoon'
  | 'golden hour'
  | 'sunset'
  | 'blue hour'
  | 'night'
  | 'midnight'
  | 'first light'
export type Sky = {
  sun: Vector3
  moon: Vector3
  moonTurn: number
  moonlight: number
  day: number
  turn: number
  stars: number
  starlight: number
  hour: number
  part: Part
  weather: Weather
}

const rad = Math.PI / 180
// The sun is just below the sea here, and the sky has begun to colour.
const FIRST = 0.19
function ease(a: number, b: number, x: number) {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return u * u * (3 - 2 * u)
}
function wrap(t: number) {
  return t - Math.floor(t)
}

// Cubic Hermite, with shared end velocities in turns per second.
function span(t: number, d: number, a: number, b: number, v: number, w: number) {
  const u = t / d
  return a + (b - a) * u * u * (3 - 2 * u) + t * (1 - u) * (v * (1 - u) - w * u)
}
function daylight(t: number) {
  const x = t > 225 ? 450 - t : t
  const s =
    x < 21
      ? span(x, 21, 0, 0.17, 0.011, 0.003)
      : x < 48
        ? span(x - 21, 27, 0.17, RISE, 0.003, 0.00085)
        : x < 132
          ? span(x - 48, 84, RISE, 0.35, 0.00085, 0.002)
          : span(x - 132, 93, 0.35, 0.5, 0.002, 0.0017)
  return t > 225 ? 1 - s : s
}
const positions: Record<Part, number> = {
  dawn: 42,
  morning: 168,
  noon: 225,
  afternoon: 298,
  'golden hour': 350,
  sunset: 395,
  'blue hour': 437,
  night: 0,
  midnight: 210,
  'first light': 351,
}
const story: Weather['name'][] = [
  'clear',
  'fair',
  'high cloud',
  'grey',
  'drizzle',
  'rain',
  'clearing',
  'fair',
]
const forecasts = {
  clear: [0.04, 0.06, 0, 0, 0.04, 0.13, 0],
  fair: [0.38, 0.24, 0.02, 0, 0.1, 0.28, 0],
  'high cloud': [0.23, 0.81, 0.09, 0, 0.16, 0.38, 0],
  grey: [0.63, 0.88, 0.72, 0, 0.36, 0.54, 0],
  drizzle: [0.76, 0.92, 0.83, 0.18, 0.53, 0.61, 0],
  rain: [0.82, 0.97, 0.96, 1, 0.72, 0.8, 0],
  clearing: [0.46, 0.36, 0.17, 0, 0.26, 0.35, 1],
}
const fields = ['cumulus', 'high', 'grey', 'rain', 'mist', 'wind', 'bow'] as const
const lead = [0.12, 0.08, 0.16, 0.43, 0.32, 0, 0.43],
  end = [0.8, 0.76, 0.84, 0.93, 1, 0.64, 1]

export function moonAt(u: number, out: number[]) {
  const b = (-18 + 58 * u) * rad, h = (7 + 17 * Math.sin(Math.PI * u)) * rad
  out[0] = Math.sin(b) * Math.cos(h)
  out[1] = Math.sin(h)
  out[2] = -Math.cos(b) * Math.cos(h)
  return out
}

// Seconds for the sky to pass from day to night, or back, when asked: slow
// enough that sunset and twilight are seen rather than flashed past.
const GLIDE = 15

export function clock(seed = 1) {
  const weather: Weather = {
    name: 'fair',
    cumulus: 0.38,
    high: 0.24,
    grey: 0.02,
    rain: 0,
    mist: 0.1,
    wind: 0.28,
    bow: 0,
  }
  const sky: Sky = {
    sun: new Vector3(),
    moon: new Vector3(),
    moonTurn: 0,
    moonlight: 0,
    day: 1,
    turn: 0.35,
    stars: 0,
    starlight: 0,
    hour: 8.4,
    part: 'morning',
    weather,
  }
  let moonOrigin = 0
  const xyz = [0, 0, 0],
    from = forecasts.fair.slice(),
    values = from.slice()
  let night = false,
    time = positions.morning,
    glide = 0,
    start = 0,
    startY = 0,
    startLight = 0,
    startStars = 0,
    startAngle = 0,
    rising = 1
  let stage = 1,
    age = 0,
    duration = 110,
    transition = 30,
    forced: boolean | null = null,
    dry = 100
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  function forecast(next: number, manual = false) {
    stage = next
    weather.name = story[next]
    for (let i = 0; i < fields.length; i++) from[i] = values[i]
    age = 0
    transition = manual ? 12 : 25 + 15 * random()
    duration = next === 5 ? 40 : 80 + 60 * random()
  }
  function air(dt: number) {
    dry -= dt
    age += dt
    if (forced !== true && age >= duration) {
      const colour = sky.part === 'sunset' || sky.part === 'first light' || sky.part === 'dawn'
      let next = (stage + 1) % story.length
      if (stage === 5 || (stage === 4 && (night || forced === false))) next = 6
      else if (night && stage !== 6) next = stage >= 3 ? 6 : colour ? 1 : stage === 0 ? 1 : 0
      else if (next === 3 && (colour || dry > 0 || forced === false)) next = 7
      forecast(next)
    }
    const target = forecasts[weather.name]
    for (let i = 0; i < fields.length; i++) {
      // Only the trailing edge of the drizzle front is wet.
      const u =
        i === 3 && stage === 6
          ? ease(0, Math.min(20, transition), age)
          : i === 3 && stage === 4
            ? ease(duration - 12, duration, age)
            : ease(lead[i], end[i], age / transition)
      values[i] = from[i] + (target[i] - from[i]) * u
      weather[fields[i]] = values[i]
    }
    const elevation = Math.asin(sky.sun.y) / rad
    const bearing = Math.abs(Math.atan2(sky.sun.x, -sky.sun.z)) / rad
    weather.bow *= ease(4, 8, elevation) * ease(38, 34, elevation) * ease(95, 104, bearing)
  }
  function draw(dt: number) {
    const glow = ease(285, 344, time) * ease(420, 363, time)
    // The winter sun drifts below the horizon before first light.
    const drift = 0.035 * Math.sin((Math.PI * time) / 285) ** 2 * (time < 285 ? 1 : 0)
    let turn = night ? 0.186 * glow + drift : daylight(time)
    let floor = night ? 0 : 1
    const blend = ease(GLIDE, 0, glide)
    if (rising < 1) {
      turn = FIRST + (daylight(positions.morning) - FIRST) * rising
      floor = 0
    } else if (glide > 0) {
      turn = start + (turn - start) * blend
      // The last of the twilight fades over the final third, never all at once.
      floor = night ? 1 - ease(0.62, 1, blend) : ease(0, 0.45, blend)
    }
    sky.turn = wrap(turn)
    sky.hour = 24 * sky.turn
    const t = sky.turn
    if (night && !glide) sky.part = time < 150 ? 'night' : time < 300 ? 'midnight' : 'first light'
    else if (glide && (t < 0.12 || t > 0.88)) sky.part = 'night'
    else if (glide && t < 0.17) sky.part = 'first light'
    else
      sky.part =
        t < 0.17 || t > 0.83
          ? 'blue hour'
          : t < RISE + 0.025
            ? 'dawn'
            : t < 0.435
              ? 'morning'
              : t < 0.565
                ? 'noon'
                : t < 0.68
                  ? 'afternoon'
                  : t < SET - 0.038
                    ? 'golden hour'
                    : 'sunset'
    sunAt(sky.turn, xyz)
    const e = Math.asin(xyz[1]) / rad
    // Ease into a summer twilight below the last baked shadow.
    const low = e >= -4 ? e : e <= -9 ? -6.5 : e + (e + 4) ** 2 / 10
    let y = Math.sin((e + (low - e) * floor - (night && !glide ? 90 * drift : 0)) * rad)
    if (glide > 0) y += (startY - y) * (1 - ease(0, 0.12, blend))
    sky.sun.set(xyz[0], 0, xyz[2]).setLength(Math.sqrt(1 - y * y))
    sky.sun.y = y
    sky.day = ease(-12, 6, Math.asin(y) / rad)
    const m = night ? ease(115, 365, time) * ease(420, 365, time) : 0
    const light = night ? ease(142, 190, time) * ease(350, 279, time) : 0
    sky.moonTurn = glide ? moonOrigin * (1 - blend) : m
    sky.moon.fromArray(moonAt(sky.moonTurn, xyz))
    air(dt)
    sky.moonlight = startLight * (1 - blend) + light * blend * (1 - 0.82 * weather.grey)
    // Rewind during the flat, starless crest of first light.
    const seconds = night ? (time < 354 ? time : time - 420) : 0
    sky.stars = (257.55 + (seconds - 75) / 8) * rad
    sky.starlight =
      ease(-6.6, -15, Math.asin(y) / rad) *
      (1 - 0.46 * sky.moonlight) *
      (1 - 0.92 * weather.grey) *
      (1 - 0.25 * weather.high) *
      (1 - 0.12 * weather.cumulus)
    if (glide) {
      if (blend < 0.5) sky.stars = startAngle
      sky.starlight =
        startStars * (1 - ease(0, 0.44, blend)) + (night ? sky.starlight * ease(0.56, 1, blend) : 0)
    }
    if (rising < 1) sky.starlight = 0
  }
  function update(seconds: number) {
    const dt = Math.min(0.25, seconds)
    if (!(dt > 0)) return
    if (rising < 1) return draw(dt)
    time = (time + Math.max(0, dt - glide)) % (night ? 420 : 450)
    glide = Math.max(0, glide - dt)
    draw(dt)
  }
  function seek(part: Part, name?: Weather['name']) {
    night = part === 'night' || part === 'midnight' || part === 'first light'
    time = positions[part]
    glide = 0
    rising = 1
    if (name) {
      forecast(story.indexOf(name), true)
      for (let i = 0; i < fields.length; i++) from[i] = values[i] = forecasts[name][i]
      age = transition
    }
    draw(0)
  }
  function choose(want: boolean, at_once = false) {
    if (want === night && rising === 1 && !(at_once && glide)) return
    start = sky.turn
    if (want && start >= RISE - 0.04) start -= 1
    if (!want && start > 0.5) start -= 1
    startY = sky.sun.y
    moonOrigin = sky.moonTurn
    startLight = sky.moonlight
    startStars = sky.starlight
    startAngle = sky.stars
    night = want
    time = want ? 0 : positions.morning
    glide = 0
    rising = 1
    // The day's clouds clear while the light goes, so the night arrives clear
    // instead of daytime cumulus lingering, oddly lit, in the dark.
    if (want && forced !== true) {
      if (stage >= 3 && stage <= 5) forecast(6, true)
      else if (stage !== 6) forecast(0, true)
    }
    if (!at_once) glide = GLIDE
    draw(0)
  }
  function rain(want: boolean | null) {
    if (want === forced) return
    const wet = forced === true || stage === 4 || stage === 5
    forced = want
    if (want) forecast(5, true)
    else if (wet) forecast(6, true)
  }
  // The sunrise that ends the opening. 0 is first light, 1 is morning, and then
  // the day goes on by itself.
  function rise(share: number) {
    if (rising === 1) {
      seek('morning')
      dry = 100
      if (forced !== true) {
        values[3] = 0
        forecast(1)
      }
    }
    rising = Math.max(0, Math.min(1, share))
    draw(0)
  }
  draw(0)
  return { sky, update, choose, rain, seek, rise }
}
