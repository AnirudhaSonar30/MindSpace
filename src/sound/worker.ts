import { formation } from './formation.ts'
self.onmessage = ({ data }) => {
  const stems = formation(data)
  self.postMessage(stems, { transfer: stems.flat().map((channel) => channel.buffer) })
}
