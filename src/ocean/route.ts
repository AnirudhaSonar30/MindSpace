export const stops = [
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
    x: 32,
    y: 30,
  },
  {
    name: 'Coral terraces',
    depth: 0.555,
    description: 'A sea turtle gliding over sunlit terraces of coral',
    x: 58,
    y: 24,
  },
  {
    name: 'The shoal',
    depth: 0.65,
    description: 'A manta ray among schools of silver fish',
    x: 79,
    y: 46,
  },
  {
    name: 'Blue ravine',
    depth: 0.834,
    description: 'A southern right whale and her calf crossing a submerged canyon',
    x: 57,
    y: 68,
  },
  {
    name: 'The blue dark',
    depth: 1,
    description: 'Small lights in the deep: lanternfish, sparks and a drifting colony',
    x: 24,
    y: 80,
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
