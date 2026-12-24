import { DIVE_END } from '../deep/plan.ts'

// One short line for each place, shown once the name has gone, then quiet.
export const stops: { name: string; depth: number; description: string; x: number; y: number; line?: [string, string, string] }[] = [
  {
    name: 'The bay',
    depth: 0,
    description: 'A sail crossing the bay beneath pale mountains',
    x: 12,
    y: 17,
  },
  {
    name: 'Waterline',
    depth: 0.4,
    description: 'A moving boundary between sky and sea',
    line: ['Just under the surface, the world goes ', 'quiet', '.'],
    x: 32,
    y: 30,
  },
  {
    name: 'Coral terraces',
    depth: 0.555,
    description: 'A sea turtle gliding over sunlit terraces of coral',
    line: ['Down here, the light ', 'slows', ' everything.'],
    x: 58,
    y: 24,
  },
  {
    name: 'The shoal',
    depth: 0.65,
    description: 'A manta ray among schools of silver fish',
    line: ['Thousands of small lives, moving ', 'together', '.'],
    x: 79,
    y: 46,
  },
  {
    name: 'The lagoon',
    depth: DIVE_END,
    description: 'Sunlit sand and seagrass, where the reef fish gather',
    line: ["You've arrived. ", 'Stay', ' as long as you like.'],
    x: 58,
    y: 70,
  },
]
export const nearestStop = (depth: number) =>
  stops.reduce(
    (result, stop, i) =>
      Math.abs(stop.depth - depth) < Math.abs(stops[result].depth - depth) ? i : result,
    0,
  )

// The rail spaces markers evenly, while the camera spends longer near the surface.
export function railProgress(depth: number) {
  const end = stops.findIndex((stop) => stop.depth >= depth)
  if (end <= 0) return end === 0 ? 0 : 1
  const start = stops[end - 1].depth
  return (end - 1 + (depth - start) / (stops[end].depth - start)) / (stops.length - 1)
}
