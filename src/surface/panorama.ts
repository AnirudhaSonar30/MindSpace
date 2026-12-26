import * as THREE from 'three'
import { airGLSL } from './air'
import { feed, picture, type Pause } from '../ocean/gentle'

// The mountains, traced offline from one metre laser scans at the exact place
// the visitor looks from (tools/panorama.mjs). The bake holds rock colour, sun
// shadow, moonlight and sky light separately, so weather and time stay live.
// The same picture clothes a solid model of the range while it rises.
const SPREAD = (60 * Math.PI) / 180, LOW = -0.004, HIGH = 0.272, EYE = 2.2
const COLS = 768, ROWS = 384, APPROACH = 2600
const places = [
  { name: 'odle', width: 9200, depth: 4600, x: -1500, z: -5300, turn: 0.16, scale: 1.12 },
  { name: 'lang', width: 6000, depth: 3000, x: 7300, z: -12800, turn: -0.35, scale: 1.1 },
]
const light = /* glsl */ `
uniform sampler2D rockColour,rockLight,rockForm,skyShare,farness;uniform float mirrored,forming,green,settle,sunWay,moonWay,moonGlow;uniform vec3 peakColour;
vec2 place(vec3 p){return vec2(atan(p.x,-p.z)/${(2 * SPREAD).toFixed(6)}+.5,((p.y-${EYE.toFixed(1)})/length(p.xz)-(${LOW.toFixed(3)}))/${(HIGH - LOW).toFixed(4)});}
float openness(vec2 st){return textureLod(skyShare,vec2(st.x,clamp(st.y,.004,.996)),0.).r;}
// The moments, along the path of the sun, when light comes to and leaves each rock.
float moment(vec2 st,float i){return texture2D(rockLight,vec2(st.x,(clamp(st.y,.005,.995)+5.-i)/6.)).r;}
float past(float x){return smoothstep(-.008,.008,x);}
vec4 lit(vec2 st,vec3 ray,float wet,out float away){
  vec4 a=texture2D(rockColour,st);
  a.rgb=pow(a.rgb,vec3(2.2));
  if(green<1.){
    // New rock is bare. Grass and forest climb it from the shore.
    float leaf=smoothstep(-.006,.014,a.g-max(a.r*.97,a.b)),bright=dot(a.rgb,vec3(.3,.6,.1));
    float grown=smoothstep(0.,.22,green*1.45-st.y*1.5-.40*vnoise(st*vec2(190.,60.))-.05);
    a.rgb=mix(a.rgb,vec3(.155,.135,.112)*(.45+5.5*bright),leaf*(1.-grown));
  }
  away=1500.*pow(14.,texture2D(farness,st).r);
  // Cloud shadow reads a softened distance, so the stored steps never show.
  vec2 ground=normalize(ray.xz)*1500.*pow(14.,textureLod(farness,st,3.).r);
  float open=openness(st);open*=open;
  float way=clamp(st.y,.005,.995)*.5,high=max(0.,ray.y*away);
  vec2 form=vec2(texture2D(rockForm,vec2(st.x,way+.5)).r,texture2D(rockForm,vec2(st.x,way)).r)*2.-1.;
  vec3 out_=normalize(vec3(-ray.x,0.,-ray.z)),n=vec3(-out_.z,0.,out_.x);
  n=normalize(-n*form.x+vec3(0.,form.y,0.)+out_*sqrt(max(.0004,1.-dot(form,form))));
  float sunlit=past(sunWay-moment(st,0.))*past(moment(st,3.)-sunWay)*(1.-past(sunWay-moment(st,1.))*past(moment(st,2.)-sunWay));
  float moonlit=past(moonWay-moment(st,4.))*past(moment(st,5.)-moonWay);
  float shine=mix(.5,1.,sunshine(ground)),direct=max(0.,dot(n,sunDirection))*mix(sunlit,moonlit,step(.5,night))*shine;
  // The summits stand in sunlight before it reaches the sea, and after it has left.
  vec3 beam=mix(sunColour,peakColour,clamp(high/1300.,0.,1.)*step(night,.5));
  vec3 rock=a.rgb*vec3(.95,.88,.78)*mix(1.,.42,wet);
  vec3 bounce=beam*.050*open*shine;
  // After dark the eye opens and colour drains to blue.
  rock=mix(rock,dot(rock,vec3(.25,.62,.13))*vec3(.86,1.,1.16),night*.72);
  // Shade is lit by the blue of the open sky, so it stays cool even at sunset.
  vec3 sky=mix(groundLight,skyLight,.5+.5*n.y)*vec3(.82,.92,1.18)*open*.62;
  // Starlight and moonlight find the pale rock first.
  sky+=night*open*(vec3(.085,.135,.215)+vec3(.30,.40,.55)*moonGlow*(.35+.65*max(0.,n.y*.6+.4)));
  return vec4(rock*(beam*direct+sky+bounce)/PI,a.a);
}`
// Great blocks of the sea floor let go one after another. Returns how far a
// place has risen, and how fast it is rising now.
const blocks = /* glsl */ `
uniform float forming;
float heave(vec2 p,out float climb){
  float away=length(p);
  float wait=vnoise(p/1500.+3.)*.30+vnoise(p/420.)*.07+smoothstep(4200.,12500.,away)*.14;
  float t=clamp((forming-wait)/.49,0.,1.);
  climb=30.*t*t*(1.-t)*(1.-t)/1.875;
  return t*t*t*(t*(t*6.-15.)+10.);
}`
export async function panorama(renderer: THREE.WebGLRenderer, air: Record<string, THREE.IUniform>, modest: boolean, pause: Pause, reveal?: THREE.IUniform<number>) {
  const base = import.meta.env.BASE_URL + 'range/', name = modest ? '-small' : ''
  // One channel each, except the colour. This saves a good deal of graphics memory.
  const grey = { format: THREE.RedFormat as THREE.AnyPixelFormat }
  const maps = await Promise.all([
    picture(base + 'colour' + name + '.webp'), picture(base + 'light' + name + '.webp', grey), picture(base + 'normal' + name + '.webp', grey),
    picture(base + (modest ? 'sky-open-phone.webp' : 'sky-open.webp'), { ...grey, generateMipmaps: false, minFilter: THREE.LinearFilter }), picture(base + 'far.webp', grey),
  ])
  for (const map of maps) await feed(renderer, map, pause)
  const [colour, light_, form_, sky, far] = maps
  const uniforms = { ...air, ...(reveal ? { reveal } : {}), rockColour: { value: colour }, rockLight: { value: light_ }, rockForm: { value: form_ }, skyShare: { value: sky }, farness: { value: far }, mirrored: { value: 0 }, nearer: { value: 0 }, forming: { value: 1 }, green: { value: 1 }, settle: { value: 0 } }
  // A curved screen at the distance of the shore.
  const COLUMNS = 160, R = 5200, points: number[] = [], index: number[] = []
  for (let i = 0; i <= COLUMNS; i++) {
    const a = (i / COLUMNS * 2 - 1) * SPREAD
    for (const t of [LOW, HIGH]) points.push(Math.sin(a) * R, t * R + EYE, -Math.cos(a) * R)
    if (i) { const k = i * 2; index.push(k - 2, k, k - 1, k - 1, k, k + 1) }
  }
  const strip = new THREE.BufferGeometry()
  strip.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  strip.setIndex(index)
  const still = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide, blending: THREE.NoBlending,
    // Behind the solid model during the hand-over, but still in front of the sky.
    vertexShader: `uniform float settle;varying vec3 world,seen;${reveal ? 'varying vec2 clipX;' : ''}void main(){world=position;vec4 w=modelMatrix*vec4(position,1.);seen=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;${reveal ? 'clipX=gl_Position.xw;' : ''}if(settle<1.)gl_Position.z=gl_Position.w*.999998;}`,
    fragmentShader: airGLSL + light + `varying vec3 world,seen;uniform float nearer;
      ${reveal ? 'uniform float reveal; varying vec2 clipX;' : ''}
      void main(){
        ${reveal ? 'if(reveal>0. && .5+.5*clipX.x/clipX.y+.06*hash12(gl_FragCoord.xy)<1.06*reveal)discard;' : ''}
        vec2 st=place(world);vec3 ray=normalize(world-vec3(0.,${EYE},0.));float away;
        vec4 c=lit(st,ray,0.,away);
        // The picture ends in open sea on either side. The land runs down into the
        // water as a low, uneven headland instead of stopping at a straight edge.
        float side=min(st.x,1.-st.x),shore=${(-EYE / 5300 - LOW) / (HIGH - LOW)},
          ridge=shore+(1.-shore)*pow(smoothstep(.003,.2,side),1.7)*(.58+.42*vnoise(vec2(st.x*38.,7.))+.24*vnoise(vec2(st.x*120.,3.))+.09*vnoise(vec2(st.x*400.,1.)));
        c.a*=smoothstep(0.,.006,side)*(1.-smoothstep(ridge-.006,ridge,st.y));
        if(c.a<.01)discard;
        vec3 view=normalize(seen-cameraPosition);
        // A glider that has come closer looks through less air.
        away=max(300.,away-nearer*max(0.,-ray.z));
        // Clear mountain air: the range keeps its own colour, and at sunset stands dark against the glow.
        // The air in front of the rock takes the sky's colour low down, but calmed:
        // with the sun low it keeps to a cool grey-blue rather than the orange of
        // the glow, and it never quite hides the far ridge, even in grey weather.
        vec3 air=calmHaze(view,haze(view));
        float airLight=dot(air,vec3(.3,.59,.11)),lowSun=1.-smoothstep(-.04,.30,sunDirection.y);
        air=mix(air,airLight*vec3(.84,.94,1.12),.72*lowSun);
        // With the sun low or just set, the range stands darker than the glow behind
        // it, as real mountains do: the air before it is dimmer, greyer and thinner,
        // so the far rock never looks see-through and its foot never shines.
        float twilight=max(lowSun*(1.-night*night),glowHour());
        air=mix(air,airLight*vec3(.84,.94,1.12),.25*twilight)*mix(1.,.5,twilight);
        c.rgb=mix(c.rgb,air,min(mix(.7,.42,twilight),1.-exp(-away*mix(.5,.3,smoothstep(.15,-.02,sunDirection.y))*fog)));
        // Kilometres of air soften and cool the far rock.
        c.rgb=mix(c.rgb,air,smoothstep(2500.,12000.,away)*.12*(1.-night));
        float y=max(0.,ray.y*away);
        float bank=.35+1.1*vnoise(vec2(atan(ray.x,-ray.z)*11.+time*.006,y*.004+time*.003));
        float mist=exp(-y/(22.+70.*rain+44.*night*bank))*smoothstep(900.,5200.,away)*mix(.16,.62*min(bank,1.15),night);
        // Low mist at the foot of the range stays dim in the hour after sunset,
        // so the base never glows brighter than the sky above it; only moonlit
        // night mist is brighter than the air.
        vec3 low=air*mix(1.,1.5,night*night*(1.-glowHour()));
        // Around sunset the mist takes the bright colour of the evening sky while the
        // rock behind it is dark, so it shone as a band where land meets sea. In those
        // hours it may veil the rock but never be much brighter than it.
        float rock=dot(c.rgb,vec3(.3,.59,.11)),veil=dot(low,vec3(.3,.59,.11));
        low*=mix(1.,min(1.,(rock*1.15+.01)/max(veil,1e-4)),twilight);
        c.rgb=mix(c.rgb,low,mist);
        gl_FragColor=mirrored>.5?vec4(c.rgb*c.a,c.a):vec4(mix(calmHaze(view,skyColour(view,0.)),c.rgb,c.a),1.);
      }`,
  })
  const screen = new THREE.Mesh(strip, still)
  screen.frustumCulled = false
  const group = new THREE.Group()
  group.add(screen)

  // ---- The same mountains as a solid, used only while they rise ----
  const rising = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide,
    vertexShader: airGLSL + blocks + `varying vec3 rest,world;varying float climb;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);rest=p.xyz;
        p.y-=(1.-heave(p.xz,climb))*1420.;
        world=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: airGLSL + light + `varying vec3 rest,world;varying float climb;
      void main(){
        if(world.y<-3.||hash12(gl_FragCoord.xy)<settle)discard;
        vec2 st=place(rest);vec3 ray=normalize(world-cameraPosition);float away;
        float high=max(world.y,0.),fresh=exp(-high/520.)*smoothstep(0.,.25,climb);
        vec4 c=lit(clamp(st,.001,.999),normalize(rest-vec3(0.,${EYE},0.)),max(fresh,.55*smoothstep(0.,.3,climb)),away);
        // The sea pours off the rock. It gathers where the gullies are.
        vec3 face=normalize(cross(dFdx(rest),dFdy(rest)));
        float steep=1.-abs(face.y),gully=1.-openness(clamp(st,.001,.999)),across=atan(rest.x,-rest.z)*760.,wet=smoothstep(.03,.4,climb);
        // A few great falls, each a bundle of strands that fray on the way down.
        float bend=3.*vnoise(vec2(across*.05,high*.006));
        float course=vnoise(vec2((across+bend)*.085,high*.0011+3.))+.34*gully;
        float strand=vnoise(vec2((across+bend)*1.05,high*.0085+time*1.1))*.5+vnoise(vec2((across+bend)*3.3,high*.019+time*1.9))*.5;
        float thread=smoothstep(.68,.94,course+.20*(strand-.5))*smoothstep(.25,.80,strand)*smoothstep(1250.,300.,high+260.*strand)*wet*smoothstep(.10,.40,steep);
        float sun=sunshine(normalize(rest.xz)*away);
        vec3 glow=haze(ray),white=.80*(sunColour*.34*sun+skyLight*1.15)/PI+glow*.36;
        c.rgb+=glow*.16*max(fresh,.4*wet)*pow(1.-abs(dot(face,ray)),3.);
        c.rgb=mix(c.rgb,white*1.05,thread*.80);
        c.rgb=throughAir(c.rgb,ray,away);
        // Fine spray hangs along the foot of every cliff.
        float billow=vnoise(vec2(across*.11,high*.009-time*.42))*.6+vnoise(vec2(across*.31,high*.022-time*.75))*.4;
        float spray=exp(-high/(20.+190.*billow*billow*billow))*smoothstep(.02,.5,climb);
        c.rgb=mix(c.rgb,mix(white,glow,.5),clamp(spray*1.05,0.,.94));
        gl_FragColor=vec4(c.rgb,1.);
      }`,
  })
  // Great plumes thrown up where the rock breaks the sea, drawn as soft lit puffs.
  const PLUMES = modest ? 130 : 340
  const plume = new THREE.InstancedBufferGeometry(), puff = new THREE.PlaneGeometry(1, 1)
  plume.index = puff.index
  plume.attributes = { ...puff.attributes }
  plume.instanceCount = 0
  const plumes = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: airGLSL + blocks + `attribute vec4 spot,seed;varying vec2 disc;varying vec3 world;varying float alive,id;varying float lofted;
      void main(){
        float climb,up=heave(spot.xz,climb);
        float age=fract(time*(.050+.045*seed.x)+seed.y);
        lofted=age;alive=smoothstep(.10,.75,climb)*smoothstep(0.,.14,age)*(1.-age)*(1.-age)*1.6*step(spot.y-(1.-up)*1420.,60.);
        float size=spot.w*(.42+1.15*sqrt(age));
        vec3 c=vec3(spot.x+seed.z*130.*age,max(spot.y-(1.-up)*1420.,0.)+size*.20+spot.w*(1.5*seed.w+.35)*(age-.55*age*age),spot.z);
        vec3 side=normalize(cross(vec3(0.,1.,0.),cameraPosition-c));
        world=c+side*position.x*size*1.25+vec3(0.,position.y*size,0.);disc=position.xy*2.;id=seed.y*61.;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
        if(alive<.004)gl_Position=vec4(2.,2.,2.,1.);
      }`,
    fragmentShader: airGLSL + `varying vec2 disc;varying vec3 world;varying float alive,id,lofted;
      void main(){
        vec2 q=disc*(1.5+id*.004)+vec2(id,-lofted*1.6);
        float n=vnoise(q*1.1)*.5+vnoise(q*2.6+3.)*.28+vnoise(q*6.1+7.)*.15+vnoise(q*13.)*.07;
        float body=smoothstep(1.,.18,length(disc*vec2(1.,.94))+(.52-n)*1.75)*smoothstep(1.,.62,length(disc));
        float a=body*alive*.62;if(a<.004)discard;
        vec3 ray=normalize(world-cameraPosition),glow=haze(ray);
        float lit=.42+.9*(n-.35)+.34*disc.y,sun=sunshine(world.xz);
        vec3 c=(sunColour*sun*.30+skyLight*1.6)/PI*(.35+1.0*lit)+glow*(.30+.85*lit);
        c=throughAir(c,ray,length(world-cameraPosition));
        gl_FragColor=vec4(c*a,a);
      }`,
  })
  const spray = new THREE.Mesh(plume, plumes)
  spray.frustumCulled = false
  spray.visible = false
  group.add(spray)
  const solids: THREE.Mesh[] = []
  async function solid(pause: Pause) {
    const ground: ((x: number, z: number) => number)[] = []
    await Promise.all(places.map(async (site) => {
      const heights = await heightsAt(base + site.name), step = modest ? 3 : site.name === 'odle' ? 1 : 2
      const cols = Math.floor((COLS - 1) / step) + 1, rows = Math.floor((ROWS - 1) / step) + 1
      const position = new Float32Array(cols * rows * 3), faces = new Uint32Array(cols * rows * 6)
      let used = 0
      const h = (i: number, j: number) => heights[Math.min(ROWS - 1, j * step) * COLS + Math.min(COLS - 1, i * step)] / 40 - 60
      for (let j = 0; j < rows; j++) {
        if (j % 12 === 0) await pause()
        for (let i = 0; i < cols; i++) {
          const k = j * cols + i
          position[k * 3] = ((i * step) / (COLS - 1) - 0.5) * site.width
          position[k * 3 + 1] = h(i, j)
          position[k * 3 + 2] = ((j * step) / (ROWS - 1) - 0.5) * site.depth
          if (i && j && Math.max(h(i, j), h(i - 1, j), h(i, j - 1), h(i - 1, j - 1)) > -12) for (const corner of [k - cols - 1, k - 1, k, k - cols - 1, k, k - cols]) faces[used++] = corner
        }
      }
      const cos = Math.cos(site.turn), sin = Math.sin(site.turn)
      ground.push((x, z) => {
        const X = (x - site.x) / site.scale, Z = (z - site.z) / site.scale
        const i = ((X * cos - Z * sin) / site.width + 0.5) * (COLS - 1), j = ((X * sin + Z * cos) / site.depth + 0.5) * (ROWS - 1)
        return i < 0 || j < 0 || i > COLS - 1 || j > ROWS - 1 ? -60 : (heights[Math.round(j) * COLS + Math.round(i)] / 40 - 60) * site.scale
      })
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
      geometry.setIndex(new THREE.BufferAttribute(faces.subarray(0, used), 1))
      const mesh = new THREE.Mesh(geometry, rising)
      mesh.position.set(site.x, 0, site.z)
      mesh.rotation.y = site.turn
      mesh.scale.setScalar(site.scale)
      mesh.frustumCulled = false
      mesh.visible = false
      solids.push(mesh)
      group.add(mesh)
    }))
    // Walk out from the viewer until rock is met: that is where the sea breaks.
    const spots: number[] = [], seeds: number[] = [], roll = (n: number) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v) }
    for (let n = 0, k = 0; k < PLUMES && n < PLUMES * 4; n++) {
      const a = -0.80 + 1.56 * roll(n), deep = roll(n + 0.31)
      let r = 2300
      while (r < 13000 && Math.max(...ground.map((g) => g(Math.sin(a) * r, -Math.cos(a) * r))) < 8) r += 30
      if (r >= 13000) continue
      // Some plumes rise behind the first ridge, so the cliffs stand in mist.
      r += deep > 0.55 ? 180 + 1500 * (deep - 0.55) : -60
      const x = Math.sin(a) * r, z = -Math.cos(a) * r, y = Math.max(0, ...ground.map((g) => g(x, z)))
      spots.push(x, y, z, (95 + 480 * roll(n + 0.7) ** 3.2) * (r / 4600))
      seeds.push(roll(n + 0.11), roll(n + 0.53), roll(n + 0.91) - 0.5, roll(n + 0.23))
      k++
    }
    plume.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(spots), 4))
    plume.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(seeds), 4))
    plume.instanceCount = spots.length / 4
  }
  return {
    group, solid,
    mirror(on: boolean) { uniforms.mirrored.value = on ? 1 : 0 },
    // Keeps the range where a glider can reach it: it comes closer as the eye
    // flies towards it, up to APPROACH metres, and otherwise keeps its distance,
    // so the picture is never seen from the side or from behind.
    follow(eye: THREE.Vector3) {
      if (reveal) group.visible = reveal.value < 1
      // While the solid range rises in the opening, it stays where it was baked.
      if (solids.some((s) => s.visible)) { group.position.set(0, 0, 0); uniforms.nearer.value = 0; return }
      const a = THREE.MathUtils.clamp(-eye.z, 0, APPROACH)
      group.position.set(eye.x, 0, eye.z + a)
      uniforms.nearer.value = a
    },
    // 0 = still beneath the sea, 1 = standing.
    form(value: number, green = 1, settle = 1) {
      uniforms.forming.value = value
      uniforms.green.value = green
      uniforms.settle.value = settle
      // The solid model hands over to the finer picture grain by grain.
      const solid = solids.length > 0 && settle < 1
      screen.visible = value >= 1 && (!solid || settle > 0)
      screen.renderOrder = solid ? -1 : 0
      for (const s of solids) s.visible = solid && value > 0
      spray.visible = solid && value > 0 && value < 1
    },
    dispose() {
      for (const x of [...maps, strip, still, rising, plume, puff, plumes]) x.dispose()
      solids.forEach((s) => s.geometry.dispose())
    },
  }
}


async function heightsAt(path: string) {
  if (typeof DecompressionStream !== 'undefined') {
    try {
      const response = await fetch(path + '-delta.bin')
      if (!response.ok || !response.body) throw Error('Missing heights')
      const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
      const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
      const grid = new Uint16Array(COLS * ROWS)
      if (bytes.length !== grid.byteLength) throw Error('Invalid grid')
      let height = 0
      for (let i = 0; i < grid.length; i++) {
        height = (height + bytes[i] + (bytes[i + grid.length] << 8)) & 65535
        grid[i] = height
      }
      return grid
    } catch { /* Original grid for older deployments and browsers. */ }
  }
  const response = await fetch(path + '.bin')
  if (!response.ok) throw Error('terrain ' + path)
  return new Uint16Array(await response.arrayBuffer())
}
