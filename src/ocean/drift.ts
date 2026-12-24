// One score-length descent to the lagoon and back. Hold the camera near each habitat
// long enough to see a swimming cycle before moving through the channel.
const path = [
  [0, 0],
  [9, 0.049],
  [20, 0.399],
  [29, 0.551],
  [39, 0.646],
  [47, 0.68],
  [56, 0.73],
  [65, 0.758],
  [72, 0.765],
  [83, 0.653],
  [92, 0.24],
  [96, 0],
]
// Monotone cubic Hermite interpolation carries velocity through each habitat.
// Only the bottom turn and the surface loop should come to rest.
const velocity = path.map(([time, depth], i) => {
  if (i === 0 || i === path.length - 1) return 0
  const [t0, d0] = path[i - 1]
  const [t1, d1] = path[i + 1]
  const incoming = (depth - d0) / (time - t0)
  const outgoing = (d1 - depth) / (t1 - time)
  return incoming * outgoing <= 0 ? 0 : (2 * incoming * outgoing) / (incoming + outgoing)
})

export function driftDepth(seconds: number) {
  const t = Math.max(0, seconds) % 96
  const end = path.findIndex(([at]) => at > t)
  const [start, a] = path[end - 1],
    [finish, b] = path[end]
  const f = (t - start) / (finish - start)
  const tangent = (1 - f) * velocity[end - 1] - f * velocity[end]
  return a + (b - a) * f * f * (3 - 2 * f) + (finish - start) * f * (1 - f) * tangent
}
