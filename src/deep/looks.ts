// Files are relative to public/deep. A matching -540.mp4 is optional.
// A look with no loop keeps the drawn blue of the scene behind it; its
// visitors fade in over that water now and then, and out again.
export type Look = {
  id: string
  label: string
  loop?: string
  poster: string
  nativeHeight: number
  visitors?: readonly string[]
  showVisitors: boolean
  // How a visitor lies on the water: 'screen' for things that glow in the
  // dark, 'normal' for dark animals in lit blue water.
  blend?: 'screen' | 'normal'
  // Seconds before the first visitor, and the quiet spell between visitors.
  firstVisit?: number
  gap?: readonly [number, number]
  playbackRate: number
  grade: string
  tint: string
}

export const DEFAULT_LOOK = 'noaa-snow'
export const looks: readonly Look[] = [
  {
    id: 'noaa-snow', label: 'Marine snow and visitors',
    loop: 'snow.mp4', poster: 'snow.jpg', nativeHeight: 720,
    visitors: ['colony.mp4', 'comb.mp4'], showVisitors: true,
    playbackRate: 1,
    grade: 'brightness(1) contrast(1) saturate(1) hue-rotate(0deg)',
    tint: '#03132a',
  },
  {
    id: 'blue-snow', label: 'Slow blue snow',
    loop: 'snow.mp4', poster: 'snow.jpg', nativeHeight: 720,
    showVisitors: false, playbackRate: .65,
    grade: 'brightness(1.14) contrast(.96) saturate(.82) hue-rotate(-8deg)',
    tint: '#073450',
  },
  {
    // Nothing filmed: the drawn sea darkens into open blue and stays empty.
    id: 'open-blue', label: 'Open blue, nothing in it',
    poster: '', nativeHeight: 720,
    showVisitors: false, playbackRate: 1,
    grade: 'none', tint: '#06213f',
  },
  {
    // NOAA Fisheries b-roll (public domain, credit NOAA): a humpback mother
    // and calf resting in the blue at Silver Bank, then one rising past.
    id: 'whales', label: 'Humpback whales passing',
    poster: 'whale-calf.jpg', nativeHeight: 720,
    visitors: ['whale-calf.mp4', 'whale-pass.mp4'], showVisitors: true,
    blend: 'normal', firstVisit: 5, gap: [18, 30],
    playbackRate: .8,
    grade: 'brightness(.86) contrast(1.02) saturate(.92)',
    tint: '#06213f',
  },
  {
    // David Rojo, CC BY 3.0, via Wikimedia Commons: a whale shark gliding
    // through hazy blue in the Maldives.
    id: 'whale-shark', label: 'Whale shark gliding',
    poster: 'shark-pass.jpg', nativeHeight: 1080,
    visitors: ['shark-pass.mp4'], showVisitors: true,
    blend: 'normal', firstVisit: 5, gap: [20, 32],
    playbackRate: .8,
    grade: 'brightness(.5) contrast(1.1) saturate(.8) hue-rotate(10deg)',
    tint: '#06213f',
  },
]

export function deepLook(id: string | null) {
  return looks.find(look => look.id === id) ?? looks.find(look => look.id === DEFAULT_LOOK)!
}
