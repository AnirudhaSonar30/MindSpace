import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

// Models are unpacked on another thread. three's own worker option writes its
// worker out of function source text, which stops working once the site is
// minified, so the site keeps a worker of its own that the bundler builds.
// Without workers, or if the worker fails, unpacking happens here instead.
type Job = { source: Uint8Array; count: number; size: number; mode: string; filter: string; resolve: (value: Uint8Array) => void; reject: (error: unknown) => void }
const jobs = new Map<number, Job>()
let worker: Worker | undefined, broken = typeof Worker === 'undefined', next = 0

async function here(job: Job) {
  await MeshoptDecoder.ready
  const target = new Uint8Array(job.count * job.size)
  MeshoptDecoder.decodeGltfBuffer(target, job.count, job.size, job.source, job.mode, job.filter)
  return target
}
function fail() {
  broken = true
  worker?.terminate()
  worker = undefined
  for (const job of jobs.values()) here(job).then(job.resolve, job.reject)
  jobs.clear()
}
function start() {
  if (worker || broken) return worker
  try {
    worker = new Worker(new URL('./unpacker.ts', import.meta.url), { type: 'module' })
  } catch {
    broken = true
    return undefined
  }
  worker.onmessage = ({ data }: MessageEvent<{ id: number; value?: Uint8Array; error?: string }>) => {
    const job = jobs.get(data.id)
    if (!job) return
    jobs.delete(data.id)
    if (data.value) job.resolve(data.value)
    else here(job).then(job.resolve, job.reject)
  }
  worker.onerror = fail
  return worker
}

// What GLTFLoader.setMeshoptDecoder expects: three's decoder, unpacking elsewhere.
type Unpack = (count: number, size: number, source: Uint8Array, mode: string, filter?: string) => Promise<Uint8Array>
export const decoder: typeof MeshoptDecoder & { decodeGltfBufferAsync: Unpack } = {
  ...MeshoptDecoder,
  decodeGltfBufferAsync(count: number, size: number, source: Uint8Array, mode: string, filter = 'NONE') {
    return new Promise<Uint8Array>((resolve, reject) => {
      const job = { source, count, size, mode, filter, resolve, reject }
      const thread = start()
      if (!thread) return void here(job).then(resolve, reject)
      const id = next++
      jobs.set(id, job)
      // The source is a view into the whole file: send a copy of just this part.
      const copy = source.slice()
      thread.postMessage({ id, count, size, source: copy, mode, filter }, [copy.buffer])
    })
  },
}
