import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

// Unpacks one compressed buffer of a model away from the page's own thread.
self.onmessage = async ({ data }: MessageEvent<{ id: number; count: number; size: number; source: Uint8Array; mode: string; filter: string }>) => {
  try {
    await MeshoptDecoder.ready
    const target = new Uint8Array(data.count * data.size)
    MeshoptDecoder.decodeGltfBuffer(target, data.count, data.size, data.source, data.mode, data.filter)
    self.postMessage({ id: data.id, value: target }, { transfer: [target.buffer] })
  } catch (error) {
    self.postMessage({ id: data.id, error: String(error) })
  }
}
