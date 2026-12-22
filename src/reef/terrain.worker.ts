import { sample } from './sample'

self.onmessage = event => {
  const result = sample(event.data)
  self.postMessage(result, { transfer: Object.values(result).map(a => a.buffer) })
}
