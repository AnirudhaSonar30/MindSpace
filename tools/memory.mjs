// node tools/memory.mjs http://localhost:4173/MindSpace/ > phone.jsonl
// One JSON record per stop. Totals count attachment storage once, excluding
// browser/compositor surfaces, geometry, driver alignment and CPU image copies.
import { chromium } from 'playwright'
import { readFileSync, readdirSync } from 'node:fs'
import { stops } from '../src/ocean/route.ts'
import { scrollAtDepth } from '../src/deep/plan.ts'

const url = process.argv[2]
if (!url) throw Error('Supply the preview URL including its base path')

// Embedded glTF images arrive at createImageBitmap as anonymous blobs.
const assets = {}
for (const folder of ['life', 'reef', 'sky', 'range', 'earth']) {
  const base = new URL('../public/' + folder + '/', import.meta.url)
  for (const name of readdirSync(base)) {
    if (!/\.(webp|glb)$/.test(name)) continue
    const b = readFileSync(new URL(name, base)), label = folder + '/' + name
    if (name.endsWith('.webp')) assets[b.length] = label
    else {
      const g = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)))
      for (const [i, image] of (g.images ?? []).entries()) {
        if (image.bufferView != null) assets[g.bufferViews[image.bufferView].byteLength] = label + '#' + i
      }
    }
  }
}

function monitor(assets) {
  const names = new WeakMap(), handles = new WeakMap(), live = new Map()
  const contexts = new WeakMap()
  let renderer, serial = 0
  const bitmap = window.createImageBitmap
  window.createImageBitmap = async function (source, ...args) {
    const result = await bitmap.call(window, source, ...args)
    const name = names.get(source) || assets[source.size]
    if (name) names.set(result, name)
    return result
  }
  // Three exposes its renderer to devtools even in a minified preview.
  window.__THREE_DEVTOOLS__ = new EventTarget()
  window.__THREE_DEVTOOLS__.addEventListener('observe', ({ detail: r }) => {
    if (!r.isWebGLRenderer) return
    renderer = r
    const get = r.properties.get
    const known = new WeakSet()
    r.properties.get = object => {
      const data = get(object)
      if (object.isMaterial && !known.has(object)) {
        known.add(object)
        for (const [key, u] of Object.entries(object.uniforms ?? {}))
          if (u.value?.isTexture && !names.has(u.value)) names.set(u.value, key)
      }
      if (object.isTexture && !known.has(object)) {
        known.add(object)
        // Do not retain the texture or its source image through this probe.
        const ref = new WeakRef(object)
        const dispose = () => { refs.delete(ref); known.delete(object); object.removeEventListener('dispose', dispose) }
        refs.add(ref)
        object.addEventListener('dispose', dispose)
      }
      return data
    }
  })
  const refs = new Set()
  const proto = WebGL2RenderingContext.prototype
  const formats = {}
  for (const [bytes, list] of [
    [1, 'R8 RED ALPHA LUMINANCE STENCIL_INDEX8'],
    [2, 'RG8 R16F R16UI DEPTH_COMPONENT16 RGBA4 RGB565 RGB5_A1'],
    [3, 'RGB RGB8 SRGB8'],
    [4, 'RGBA RGBA8 SRGB8_ALPHA8 RG16F R32F R32UI DEPTH_COMPONENT24 DEPTH_COMPONENT32F DEPTH24_STENCIL8 DEPTH_STENCIL RGB10_A2 R11F_G11F_B10F'],
    [6, 'RGB16F'], [8, 'RGBA16F RG32F DEPTH32F_STENCIL8'], [12, 'RGB32F'], [16, 'RGBA32F'],
  ]) for (const name of list.split(' ')) formats[proto[name]] = { bytes, name }

  function record(gl, object, kind, format, w, h, depth, levels, samples, type) {
    if (!object) return
    const id = handles.get(object) ?? ++serial
    handles.set(object, id)
    const fmt = formats[format]
    const bpp = (fmt?.bytes ?? 4) * ([gl.RGBA, gl.RED, gl.RGB].includes(format)
      ? type === gl.FLOAT ? 4 : type === gl.HALF_FLOAT ? 2 : 1 : 1)
    live.set(id, { id, kind, format: fmt?.name ?? 'unknown:' + format, w, h, depth, levels, samples, bpp })
    if (!contexts.has(gl)) {
      const ids = new Set()
      contexts.set(gl, ids)
      gl.canvas.addEventListener('webglcontextlost', () => {
        for (const id of ids) live.delete(id)
        ids.clear()
      })
    }
    contexts.get(gl).add(id)
  }
  function bound(gl, target) {
    const binding = target === gl.TEXTURE_2D ? gl.TEXTURE_BINDING_2D
      : target === gl.TEXTURE_3D ? gl.TEXTURE_BINDING_3D
      : target === gl.TEXTURE_2D_ARRAY ? gl.TEXTURE_BINDING_2D_ARRAY : gl.TEXTURE_BINDING_CUBE_MAP
    return gl.getParameter(binding)
  }
  function hook(name, after) {
    const original = proto[name]
    proto[name] = function (...args) {
      const result = original.apply(this, args)
      after(this, ...args)
      return result
    }
  }
  for (const dimension of [2, 3]) {
    const allocate = (gl, target, levels, format, w, h, d, type) => {
      const cube = target === gl.TEXTURE_CUBE_MAP || (target >= gl.TEXTURE_CUBE_MAP_POSITIVE_X && target <= gl.TEXTURE_CUBE_MAP_NEGATIVE_Z)
      const kind = cube ? 'cube' : target === gl.TEXTURE_3D ? 'volume' : 'texture'
      record(gl, bound(gl, target), kind, format, w, h, cube ? 6 : dimension === 3 ? d : 1, levels, 1, type)
    }
    hook('texStorage' + dimension + 'D', allocate)
    hook('texImage' + dimension + 'D', (gl, target, level, format, ...args) => {
      if (level) {
        const item = live.get(handles.get(bound(gl, target)))
        if (item) item.levels = Math.max(item.levels, level + 1)
      } else if (args.length === 3) {
        allocate(gl, target, 1, format, args[2].width, args[2].height, 1, args[1])
      } else allocate(gl, target, 1, format, args[0], args[1], args[2], args[dimension + 2])
    })
  }
  hook('generateMipmap', (gl, target) => {
    const item = live.get(handles.get(bound(gl, target)))
    if (item) item.levels = 1 + Math.floor(Math.log2(Math.max(item.w, item.h, item.depth)))
  })
  function rb(gl, target, format, w, h) {
    const samples = gl.getRenderbufferParameter(target, gl.RENDERBUFFER_SAMPLES)
    record(gl, gl.getParameter(gl.RENDERBUFFER_BINDING), 'renderbuffer', format, w, h, 1, 1, samples || 1)
  }
  hook('renderbufferStorage', rb)
  hook('renderbufferStorageMultisample', (gl, target, n, ...args) => rb(gl, target, ...args))
  for (const name of ['deleteTexture', 'deleteRenderbuffer'])
    hook(name, (gl, object) => {
      const id = handles.get(object)
      contexts.get(gl)?.delete(id)
      live.delete(id)
    })

  window.memorySnapshot = () => {
    if (!renderer) throw Error('No Three renderer observed')
    for (const ref of refs) {
      const t = ref.deref()
      if (!t) { refs.delete(ref); continue }
      const item = live.get(handles.get(renderer.properties.get(t).__webglTexture))
      if (!item) continue
      item.label = names.get(t.image) || t.image?.src?.slice(0, 150) || t.name || names.get(t) || ''
      item.target = t.isRenderTargetTexture || t.isDepthTexture || false
    }
    const rows = [...live.values()].map(item => {
      let { w, h, depth, label = '' } = item
      let bytes = 0
      for (let i = 0; i < item.levels; i++) {
        bytes += w * h * depth * item.samples * item.bpp
        w = Math.max(1, w >> 1); h = Math.max(1, h >> 1)
        if (item.kind === 'volume') depth = Math.max(1, depth >> 1)
      }
      // Asset names take precedence. Unnamed attachments use the site's target sizes.
      const owner = /range\/|rockLight|rockForm|skyShare|farness/.test(label) ? 'mountains'
        : /life\/|boneTexture/.test(label) ? 'life'
        : /reef\/|shades|roofs|nets|bumps|sandNormal/.test(label) ? 'reef'
        : /sky\/|earth\/|moon|galaxy|cloud|puffs|wisps|weatherMap|skyMap|passMap|multiMap/i.test(label) ? 'sky'
        : /flock|migration/i.test(label) ? 'migration flock target'
        : /paper/i.test(label) ? 'paper'
        : item.kind === 'volume' || item.w === 4 * item.h && item.w >= 1536 ? 'sky'
        : item.w === item.h && /DEPTH|^R8$|^R16F$/.test(item.format) && item.w >= 512 ? 'reef'
        : 'ocean'
      return { ...item, owner, bytes }
    }).sort((a, b) => b.bytes - a.bytes)
    const groups = {}
    for (const name of ['sky','ocean','mountains','reef','life','migration flock target','paper'])
      groups[name] = { count: 0, bytes: 0 }
    for (const r of rows) {
      groups[r.owner].count++
      groups[r.owner].bytes += r.bytes
    }
    const gl = renderer.getContext()
    return { canvas: [gl.drawingBufferWidth, gl.drawingBufferHeight], info: renderer.info.memory,
      groups, gpuBytes: rows.reduce((s, r) => s + r.bytes, 0), rows }
  }
}

const browser = await chromium.launch(process.platform === 'darwin'
  ? { channel: 'chromium', args: ['--use-angle=metal'] }
  : { args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3,
    isMobile: true, hasTouch: true, serviceWorkers: 'block',
  })
  const cdp = await page.context().newCDPSession(page)
  page.setDefaultTimeout(120000)
  page.on('pageerror', e => console.error(e.message))
  await page.addInitScript(monitor, assets)
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.locator('main[data-ready=true][data-forming=false][data-still=false]').waitFor()
  if (!await page.evaluate(() => matchMedia('(pointer: coarse)').matches && devicePixelRatio === 3))
    throw Error('Phone emulation failed')
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
  const mib = n => (n / 1048576).toFixed(2)
  async function sample(state) {
    await page.waitForTimeout(900)
    const heap = await cdp.send('Runtime.getHeapUsage')
    const result = await page.evaluate(() => window.memorySnapshot())
    console.error(state, 'heap', mib(heap.usedSize), 'GPU images', mib(result.gpuBytes), 'MiB')
    console.log(JSON.stringify({ state, heap, ...result }))
  }
  async function visit(i) {
    await page.evaluate(s => window.scrollTo({ top: s * (document.documentElement.scrollHeight - innerHeight), behavior: 'instant' }), scrollAtDepth(stops[i].depth))
    await page.waitForFunction(p => Math.abs(parseFloat(document.querySelector('main').style.getPropertyValue('--progress')) - p) < .003, i / (stops.length - 1))
    await page.locator('canvas[aria-busy=true]').waitFor({ state: 'detached' })
  }
  await sample('shore')
  for (let i = 1; i < stops.length; i++) {
    await visit(i)
    await sample(stops[i].name)
  }
  await visit(0)
  await sample('returned')
  await button('Explore').click()
  await button('Free glide').click()
  await page.locator('main[data-gliding=true]').waitFor()
  await sample('free glide')
  await page.keyboard.press('Escape')
  await button('Fold a paper boat', page.locator('.shore')).click()
  const dialog = page.locator('dialog.letter')
  await dialog.getByRole('button', { name: /Fold a paper boat/ }).click()
  await page.locator('.letter[data-part="2"]').waitFor()
  await sample('paper fold')
  await page.locator('.letter[data-part="3"]').waitFor()
  await sample('paper afloat')
} finally {
  await browser.close()
}
