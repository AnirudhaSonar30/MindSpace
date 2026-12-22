import { build, preview } from 'vite'
import { readdir } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const exec = promisify(execFile)
const queue = (await readdir('tests')).filter(
  (name) => name.endsWith('.mjs') && !['run.mjs', 'site.mjs'].includes(name),
)
let passed = 0,
  failed = 0
async function run(name, url) {
  const env = url ? { ...process.env, TEST_URL: url } : process.env
  try {
    const { stdout } = await exec(process.execPath, ['tests/' + name], { env, timeout: 165000 })
    passed++
    console.log('PASS', name, stdout.trim().split('\n').at(-1))
  } catch (e) {
    failed++
    process.exitCode = 1
    console.error('FAIL', name, (e.stderr || e.message).replace(/\s+/g, ' ').slice(0, 650))
  }
}
// Run the offline checks even when a browser or a preview port is unavailable.
for (const name of ['sound', 'clock', 'daylight', 'motion', 'paper', 'stars', 'budget']) {
  if (name === 'budget') {
    await build({
      logLevel: 'error',
      build: { rollupOptions: { input: ['index.html', 'practices.html', 'src/studio.html'] } },
    })
  }
  const file = name + '.mjs'
  const index = queue.indexOf(file)
  if (index < 0) throw Error('Missing suite ' + file)
  await run(queue.splice(index, 1)[0])
}
let host
try {
  host = await preview({ logLevel: 'error', preview: { host: '127.0.0.1', port: 0 } })
  const url = host.resolvedUrls.local[0]
  // Measure the opening in isolation.
  await run(queue.splice(queue.indexOf('frames.mjs'), 1)[0], url)
  async function next() {
    while (queue.length) await run(queue.shift(), url)
  }
  await Promise.all([next(), next()])
} finally {
  await host?.close()
  console.log(passed, 'passed,', failed, 'failed,', queue.length, 'not run')
}
