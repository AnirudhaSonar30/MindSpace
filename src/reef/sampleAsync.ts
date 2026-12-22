import { sample, type Samples } from './sample'

export function sampleAsync(coarse: boolean): Promise<Samples> {
  return new Promise<Samples>((resolve, reject) => {
    const worker = new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = event => { worker.terminate(); resolve(event.data) }
    worker.onerror = worker.onmessageerror = () => { worker.terminate(); reject() }
    worker.postMessage(coarse)
  }).catch(() => sample(coarse))
}
