import { track } from '../ocean/orbit'

// Scrolling moves the eye along one line, from standing height to the reef.
// Heights are metres above the calm sea; below .5 the reef's own path takes over.
export const descent = (depth: number) => ({
  y: track(depth, [[0, 1.95], [0.12, 1.52], [0.24, 0.86], [0.33, 0.34], [0.4, 0.06], [0.46, -0.56], [0.5, -1.08], [0.555, -1.76], [0.6, -2.3]]),
  // Look down into the clear water, level out at the line, then follow the light.
  pitch: track(depth, [[0, 0], [0.1, -0.05], [0.24, -0.225], [0.33, -0.205], [0.4, -0.125], [0.46, -0.02], [0.51, -0.13], [0.56, -0.43]]),
  wide: track(depth, [[0.08, 0], [0.4, 1]]),
  // Clear water under the viewer, seen from above.
  glass: track(depth, [[0.03, 0], [0.2, 1]]),
})
// From the sea's coordinates to the reef's.
export const REEF_Z = 5.005
