import * as T from 'three'

// A sunlit tide pool, seen from above. The surface is a small wave simulation:
// touches and raindrops start rings that spread, cross and fade. Light bends
// through it onto pale sand and smooth pebbles, sun patterns drift over the
// floor, glints catch on the ripples, and a few petals float and bob away.

const quad = /* glsl */ `
varying vec2 vUv;
void main(){ vUv=uv; gl_Position=vec4(position.xy*2.,0.,1.); }`

const step = /* glsl */ `
precision highp float;
uniform sampler2D state;
uniform vec2 texel;
uniform vec4 drops[8];
uniform int count;
uniform float aspect,damping;
varying vec2 vUv;
void main(){
  vec4 s=texture2D(state,vUv);
  float avg=(texture2D(state,vUv+vec2(texel.x,0.)).r+texture2D(state,vUv-vec2(texel.x,0.)).r
            +texture2D(state,vUv+vec2(0.,texel.y)).r+texture2D(state,vUv-vec2(0.,texel.y)).r)*.25;
  s.g+=(avg-s.r)*2.;
  s.g*=damping;
  s.r+=s.g;
  s.r*=.9995;
  for(int i=0;i<8;i++){
    if(i>=count)break;
    vec2 d=(vUv-drops[i].xy)*vec2(aspect,1.);
    float k=max(0.,1.-length(d)/drops[i].z);
    s.r+=(.5-.5*cos(k*3.14159265))*drops[i].w;
  }
  gl_FragColor=s;
}`

const look = /* glsl */ `
precision highp float;
uniform sampler2D state,floorMap;
uniform vec2 texel;
uniform float time,aspect;
varying vec2 vUv;
float hash(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
// Sun patterns on the floor: the thin bright seams between slowly wandering
// cells, two layers at different sizes so the net never repeats.
vec2 seed(vec2 id,float t){vec2 k=vec2(hash(id),hash(id+17.3));return .5+.38*sin(t*(.25+.2*k)+6.2832*k);}
float seams(vec2 p,float t){
  vec2 i=floor(p),f=fract(p);
  float a=8.,b=8.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 g=vec2(float(x),float(y));
    float d=length(g+seed(i+g,t)-f);
    if(d<a){b=a;a=d;}else if(d<b)b=d;
  }
  return b-a;
}
float sunNet(vec2 p){
  // Bend the cells so their seams curve like light through moving water.
  p+=vec2(noise(p*.9+time*.06),noise(p*.9+7.3-time*.05))*1.1;
  float one=1.-smoothstep(0.,.13,seams(p,time));
  float two=1.-smoothstep(0.,.1,seams(p*1.6+3.1,time*1.2));
  return one*one*.75+two*two*.3;
}
void main(){
  float h=texture2D(state,vUv).r;
  float l=texture2D(state,vUv-vec2(texel.x,0.)).r, r=texture2D(state,vUv+vec2(texel.x,0.)).r;
  float d=texture2D(state,vUv-vec2(0.,texel.y)).r, u=texture2D(state,vUv+vec2(0.,texel.y)).r;
  vec3 n=normalize(vec3((l-r)*3.2,(d-u)*3.2,1.));
  // Light bends through the surface: the floor shifts under each ripple.
  vec2 bend=n.xy*vec2(1./aspect,1.)*.05;
  vec3 floorCol=texture2D(floorMap,vUv+bend).rgb;
  vec2 p=vUv*vec2(aspect,1.)*6.+n.xy*.8;
  float net=sunNet(p);
  // Ripples gather light where they curve inward, and spread it where they bulge.
  float focus=clamp((l+r+u+d-4.*h)*-14.,-.35,.7);
  vec3 col=floorCol*(.9+focus)+vec3(1.,.97,.86)*net*.26;
  // Clear shallow water: a cool tint, a touch deeper towards the rim.
  float rim=length((vUv-.5)*vec2(aspect,1.));
  // Warm sand in the shallow middle, a clearer turquoise towards the deeper rim.
  float deep=smoothstep(.15,.85,rim);
  col*=mix(vec3(.88,.98,.97),vec3(.58,.86,.9),deep);
  col+=mix(vec3(.0,.03,.04),vec3(.0,.07,.1),deep);
  // Sky on the tilted water, and sun glints on the slopes of the rings.
  col+=(1.-n.z)*vec3(.6,.85,.95)*1.6;
  vec3 sun=normalize(vec3(-.35,.45,.82));
  float glint=pow(max(0.,dot(reflect(-sun,n),vec3(0.,0.,1.))),420.);
  col+=glint*vec3(1.,.97,.9)*1.6;
  col*=mix(.8,1.,smoothstep(1.,.35,rim));
  gl_FragColor=vec4(col,1.);
}`

// The floor: pale fine sand, broad soft ripples in it, and smooth pebbles
// gathered towards the edges, painted once.
function paintFloor(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = '#f4e6c8'
  g.fillRect(0, 0, w, h)
  let seed = 11
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  g.globalAlpha = 0.07
  for (let i = 0; i < 14; i++) {
    const x = rand() * w, y = rand() * h, r = (0.15 + rand() * 0.3) * Math.max(w, h)
    const blob = g.createRadialGradient(x, y, 0, x, y, r)
    blob.addColorStop(0, rand() > 0.5 ? '#fff8ea' : '#cbb58f')
    blob.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = blob
    g.fillRect(0, 0, w, h)
  }
  // Wind-made sand ripples, faint.
  g.globalAlpha = 0.05
  g.strokeStyle = '#a8916c'
  g.lineWidth = Math.max(1, w / 500)
  for (let y = -h; y < 2 * h; y += h / 22) {
    g.beginPath()
    for (let x = 0; x <= w; x += w / 60) g.lineTo(x, y + Math.sin(x / w * 7 + y * 0.01) * h * 0.02 + x * 0.12)
    g.stroke()
  }
  g.globalAlpha = 1
  const img = g.getImageData(0, 0, w, h), px = img.data
  for (let i = 0; i < px.length; i += 4) {
    const n = (rand() - 0.5) * 16
    px[i] += n
    px[i + 1] += n
    px[i + 2] += n * 0.9
  }
  g.putImageData(img, 0, 0)
  const unit = Math.min(w, h)
  const palette = [[214, 196, 170], [190, 170, 146], [228, 214, 192], [170, 150, 128], [206, 176, 150], [150, 140, 126], [232, 200, 184]]
  for (let i = 0; i < 40; i++) {
    // Most pebbles gathered at the rim, a few alone in the open sand.
    const a = rand() * Math.PI * 2, edge = i > 5
    const rr = edge ? 0.82 + rand() * 0.3 : 0.15 + rand() * 0.45
    const x = w / 2 + Math.cos(a) * rr * w * 0.5, y = h / 2 + Math.sin(a) * rr * h * 0.5
    const s = unit * (0.012 + rand() * (edge ? 0.035 : 0.02))
    const [cr, cg, cb] = palette[Math.floor(rand() * palette.length)]
    g.save()
    g.translate(x, y)
    g.rotate(rand() * Math.PI)
    g.shadowColor = 'rgba(80,64,40,.35)'
    g.shadowBlur = s * 0.6
    g.shadowOffsetX = s * 0.15
    g.shadowOffsetY = s * 0.2
    const body = g.createRadialGradient(-s * 0.35, -s * 0.35, s * 0.1, 0, 0, s * 1.1)
    body.addColorStop(0, `rgb(${cr + 40},${cg + 40},${cb + 38})`)
    body.addColorStop(0.65, `rgb(${cr},${cg},${cb})`)
    body.addColorStop(1, `rgb(${cr - 40},${cg - 40},${cb - 40})`)
    g.fillStyle = body
    g.beginPath()
    g.ellipse(0, 0, s, s * (0.62 + rand() * 0.3), 0, 0, Math.PI * 2)
    g.fill()
    g.restore()
  }
  return c
}

function petalPicture() {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const g = c.getContext('2d')!
  const body = g.createRadialGradient(54, 56, 4, 64, 64, 60)
  body.addColorStop(0, '#fffaf6')
  body.addColorStop(0.6, '#fbe0e2')
  body.addColorStop(1, '#f2b9c2')
  g.fillStyle = body
  g.beginPath()
  g.moveTo(64, 8)
  g.bezierCurveTo(112, 30, 112, 98, 64, 122)
  g.bezierCurveTo(16, 98, 16, 30, 64, 8)
  g.fill()
  g.strokeStyle = 'rgba(220,150,160,.35)'
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(64, 18)
  g.lineTo(64, 112)
  g.stroke()
  return c
}

export type Pool = ReturnType<typeof tidePool>

export function tidePool(canvas: HTMLCanvasElement, options: { reduced: boolean; ring: (x: number, strength: number) => void }) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'low-power' })
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5))
  renderer.autoClear = false
  const camera = new T.OrthographicCamera(0, 1, 1, 0, -1, 1)
  // The petals' view keeps true proportions on any screen.
  const above = new T.OrthographicCamera(0, 1, 1, 0, -1, 1)
  const geometry = new T.PlaneGeometry(1, 1)
  const made: { dispose(): void }[] = [renderer, geometry]

  let aspect = 1, simW = 2, simH = 2
  let targets: [T.WebGLRenderTarget, T.WebGLRenderTarget] | undefined
  const stepper = new T.ShaderMaterial({
    vertexShader: quad,
    fragmentShader: step,
    uniforms: {
      state: { value: null },
      texel: { value: new T.Vector2() },
      drops: { value: Array.from({ length: 8 }, () => new T.Vector4()) },
      count: { value: 0 },
      aspect: { value: 1 },
      damping: { value: options.reduced ? 0.975 : 0.992 },
    },
    depthTest: false,
    depthWrite: false,
  })
  const floorTexture = new T.CanvasTexture(document.createElement('canvas'))
  const water = new T.ShaderMaterial({
    vertexShader: quad,
    fragmentShader: look,
    uniforms: {
      state: { value: null },
      floorMap: { value: floorTexture },
      texel: { value: new T.Vector2() },
      time: { value: 0 },
      aspect: { value: 1 },
    },
    depthTest: false,
    depthWrite: false,
  })
  made.push(stepper, water, floorTexture)
  const simScene = new T.Scene(), viewScene = new T.Scene()
  simScene.add(new T.Mesh(geometry, stepper))
  viewScene.add(new T.Mesh(geometry, water))

  // Petals float above the water, each with a faint shadow on the sand.
  const petalTexture = new T.CanvasTexture(petalPicture())
  petalTexture.colorSpace = T.SRGBColorSpace
  const petalPlane = new T.PlaneGeometry(1, 1)
  const petalSkin = new T.MeshBasicMaterial({ map: petalTexture, transparent: true, depthTest: false })
  const shadowSkin = new T.MeshBasicMaterial({ map: petalTexture, transparent: true, depthTest: false, color: 0x30485a, opacity: 0.22 })
  made.push(petalTexture, petalPlane, petalSkin, shadowSkin)
  const overlay = new T.Scene()
  const petals = Array.from({ length: 7 }, (_, i) => {
    const shadow = new T.Mesh(petalPlane, shadowSkin), petal = new T.Mesh(petalPlane, petalSkin)
    overlay.add(shadow, petal)
    return {
      petal, shadow,
      x: 0.15 + 0.7 * ((i * 0.618) % 1), y: 0.2 + 0.6 * ((i * 0.382 + 0.3) % 1),
      vx: 0, vy: 0, angle: i * 1.7, spin: 0, size: 0.05 + 0.02 * ((i * 0.77) % 1),
    }
  })

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    aspect = w / h
    above.right = aspect
    above.updateProjectionMatrix()
    simH = Math.round(Math.min(260, h * 0.5))
    simW = Math.round(simH * aspect)
    targets?.forEach((t) => t.dispose())
    const make = () => new T.WebGLRenderTarget(simW, simH, {
      type: T.HalfFloatType, format: T.RGBAFormat, depthBuffer: false,
      minFilter: T.LinearFilter, magFilter: T.LinearFilter, wrapS: T.ClampToEdgeWrapping, wrapT: T.ClampToEdgeWrapping,
    })
    targets = [make(), make()]
    for (const t of targets) {
      renderer.setRenderTarget(t)
      renderer.setClearColor(0x000000, 1)
      renderer.clear()
    }
    renderer.setRenderTarget(null)
    const scale = Math.min(1, 1600 / Math.max(w, h))
    floorTexture.image = paintFloor(Math.round(w * scale), Math.round(h * scale))
    floorTexture.needsUpdate = true
    for (const m of [stepper, water]) {
      m.uniforms.texel.value.set(1 / simW, 1 / simH)
      m.uniforms.aspect.value = aspect
    }
  }

  const pending: T.Vector4[] = []
  // x, y in 0..1 from the top left; strength 0..1.
  function drop(x: number, y: number, strength: number, radius = 0.028) {
    if (pending.length < 8) pending.push(new T.Vector4(x, 1 - y, radius, -0.9 * strength))
    for (const p of petals) {
      const dx = (p.x - x) * aspect, dy = p.y - (1 - y), d = Math.hypot(dx, dy) + 1e-4
      const push = (0.05 * strength * Math.exp(-d / 0.12)) / d
      p.vx += (dx / aspect) * push
      p.vy += dy * push
      p.spin += (Math.random() - 0.5) * strength * 1.5
    }
  }

  let frame = 0, last = performance.now(), carry = 0, nextRain = 3, quietFor = 0, running = true
  function tick(now: number) {
    if (!running) return
    frame = requestAnimationFrame(tick)
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    if (!targets) return
    water.uniforms.time.value += dt
    // When no one is touching, single raindrops fall now and then, each with a note.
    quietFor += dt
    if (!options.reduced && quietFor > 3.5) {
      nextRain -= dt
      if (nextRain <= 0) {
        nextRain = 1.6 + Math.random() * 2.8
        const x = 0.1 + Math.random() * 0.8, y = 0.12 + Math.random() * 0.76
        drop(x, y, 0.32, 0.014)
        options.ring(x, 0.28)
      }
    }
    // The surface moves on in fixed steps, whatever the frame rate.
    carry += dt * 120
    let steps = Math.min(4, Math.floor(carry))
    carry -= steps
    if (pending.length && !steps) steps = 1
    for (let i = 0; i < steps; i++) {
      stepper.uniforms.count.value = i === 0 ? pending.length : 0
      pending.forEach((p, k) => stepper.uniforms.drops.value[k].copy(p))
      stepper.uniforms.state.value = targets[0].texture
      renderer.setRenderTarget(targets[1])
      renderer.render(simScene, camera)
      targets.reverse()
    }
    if (steps) pending.length = 0
    renderer.setRenderTarget(null)
    water.uniforms.state.value = targets[0].texture
    renderer.clear()
    renderer.render(viewScene, camera)
    // Petals drift on a slow current, nudged by the rings.
    const t = water.uniforms.time.value
    for (const p of petals) {
      p.vx += Math.sin(t * 0.07 + p.y * 3) * 0.0006 * dt
      p.vy += Math.cos(t * 0.05 + p.x * 3) * 0.0006 * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      const f = Math.exp(-dt * 0.6)
      p.vx *= f
      p.vy *= f
      p.angle += p.spin * dt
      p.spin *= Math.exp(-dt * 0.8)
      if (p.x < 0.05 || p.x > 0.95) {
        p.vx = -p.vx * 0.5
        p.x = Math.min(0.95, Math.max(0.05, p.x))
      }
      if (p.y < 0.05 || p.y > 0.95) {
        p.vy = -p.vy * 0.5
        p.y = Math.min(0.95, Math.max(0.05, p.y))
      }
      const bob = 1 + 0.04 * Math.sin(t * 1.3 + p.angle * 3)
      for (const [m, ox, oy] of [[p.shadow, 0.006, -0.012], [p.petal, 0, 0]] as const) {
        m.position.set(p.x * aspect + ox, p.y + oy, 0)
        m.rotation.z = p.angle
        const k = p.size * bob * Math.min(1, 0.45 + aspect * 0.6)
        m.scale.set(k * 0.62, k, 1)
      }
    }
    renderer.render(overlay, above)
  }

  resize()
  frame = requestAnimationFrame(tick)
  return {
    drop,
    touched() {
      quietFor = 0
    },
    resize,
    dispose() {
      running = false
      cancelAnimationFrame(frame)
      targets?.forEach((t) => t.dispose())
      made.forEach((m) => m.dispose())
      renderer.forceContextLoss()
    },
  }
}
