import * as THREE from 'three'

// The blue dark at the end of the way. Down here almost nothing is seen by
// daylight: what the eye finds is light the animals make themselves. Nearly all
// of it is blue, the colour that carries furthest through sea water, and most
// of it comes as small points and brief flashes rather than glowing shapes:
// - lanternfish, seen only as the short rows of lights along their bellies,
//   drifting together a few metres off;
// - sparks out in the dark, each one alone, there and gone in about a second;
// - one long colonial animal far off, a string of faint lights that sways.
// The longer someone stays still, the more of these the eye picks out.
const COLOURS = /* glsl */ `
vec3 glow(float k){return mix(vec3(.02,.42,1.),vec3(.05,.95,.80),k*k);}`

type Stage = { at: THREE.Vector3; ahead: THREE.Vector3 }

export function abyss(time: { value: number }, stage: Stage) {
  const group = new THREE.Group()
  const shared = { time, fade: { value: 0 }, still: { value: 0 }, height: { value: 720 } }
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const side = new THREE.Vector3().crossVectors(stage.ahead, new THREE.Vector3(0, 1, 0)).normalize()

  // Lanternfish. Each fish is a short row of lights; the rows belong to small
  // loose groups that wander slowly through the water ahead.
  const SCHOOLS = 5, EACH = 22, DOTS = 7
  const fish = new Float32Array(SCHOOLS * EACH * DOTS * 4), home = new Float32Array(SCHOOLS * EACH * DOTS * 4)
  let n = 0
  for (let s = 0; s < SCHOOLS; s++) {
    const far = 4.5 + s * 2.6 + random() * 1.5, across = (random() - 0.5) * (3 + far * 0.8), up = (random() - 0.4) * (1.2 + far * 0.25)
    const centre = stage.at.clone().addScaledVector(stage.ahead, far).addScaledVector(side, across)
    centre.y += up
    for (let f = 0; f < EACH; f++) {
      const ox = (random() - 0.5) * 2.6, oy = (random() - 0.5) * 1.1, oz = (random() - 0.5) * 2.6, phase = random() * 100, size = 0.6 + random() * 0.6
      for (let d = 0; d < DOTS; d++) {
        home.set([centre.x + ox, centre.y + oy, centre.z + oz, s], n * 4)
        fish.set([d / (DOTS - 1), phase, size, f / EACH], n * 4)
        n++
      }
    }
  }
  const school = new THREE.BufferGeometry()
  school.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(home, 4), 3, 0))
  school.setAttribute('group', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(home, 4), 1, 3))
  school.setAttribute('fish', new THREE.BufferAttribute(fish, 4))
  const schoolMaterial = new THREE.ShaderMaterial({
    uniforms: shared,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
    attribute vec4 fish;
    attribute float group;
    uniform float time,fade,still,height;
    varying vec3 hue;
    ${COLOURS}
    void main(){
      float school=group,t=time*.5+fish.y;
      // The whole group drifts on a slow loop; each fish idles inside it.
      vec3 drift=vec3(sin(time*.031+school*2.1)*2.2,sin(time*.023+school)*.5,cos(time*.027+school*1.3)*1.6);
      vec3 idle=vec3(sin(t*.37),sin(t*.29)*.4,cos(t*.33))*.35;
      float heading=time*.04+school*1.7+.6*sin(t*.11);
      vec3 along=vec3(cos(heading),.08*sin(t*.2),sin(heading));
      // Photophores run in a row along the belly, about seven centimetres long.
      vec3 p=position+drift+idle+along*(fish.x-.5)*.075*fish.z;
      p.y-=.003*sin(fish.x*3.14);
      vec4 view=viewMatrix*vec4(p,1.);
      float d=max(.05,-view.z);
      // Lights come and go as fish turn and as each switches its row on and off.
      float on=smoothstep(.15,.6,sin(t*.21+fish.w*9.)*.5+.5)*(.55+.45*sin(t*1.7+fish.x*2.));
      float seen=fade*on*mix(.55,1.,still)*(1.-smoothstep(16.,24.,d));
      gl_PointSize=clamp(height*.0028/d*12.,1.,3.2);
      hue=glow(.2)*seen*1.5/(1.+.04*d*d);
      gl_Position=projectionMatrix*view;
    }`,
    fragmentShader: /* glsl */ `
    varying vec3 hue;
    void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(hue*(1.-smoothstep(.2,1.,r)),1.);}`,
  })
  const lanterns = new THREE.Points(school, schoolMaterial)

  // Sparks: single flashes scattered through the dark around the eye.
  const SPARKS = 420
  const spark = new Float32Array(SPARKS * 4)
  for (let i = 0; i < SPARKS; i++) spark.set([(random() - 0.5) * 30, (random() - 0.5) * 16, (random() - 0.5) * 30, random()], i * 4)
  const sparkGeometry = new THREE.BufferGeometry()
  sparkGeometry.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(spark, 4), 3, 0))
  sparkGeometry.setAttribute('key', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(spark, 4), 1, 3))
  const sparkMaterial = new THREE.ShaderMaterial({
    uniforms: shared,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
    attribute float key;
    uniform float time,fade,still,height;
    varying vec3 hue;
    ${COLOURS}
    void main(){
      vec3 span=vec3(30.,16.,30.);
      vec3 p=mod(position-cameraPosition+span*.5,span)-span*.5;
      // Each spark keeps its own slow rhythm, from every six to every thirty seconds.
      float period=6.+24.*fract(key*13.7),age=mod(time+key*97.,period);
      float length_=.25+.9*fract(key*31.3);
      float flash=age<length_?exp(-4.*age/length_)*smoothstep(0.,.06,age):0.;
      // A few are pairs: a second, smaller answer just after the first.
      float echo=fract(key*7.1)<.25&&age>length_*1.4&&age<length_*2.4?.45*exp(-4.*(age-length_*1.4)/length_):0.;
      // Stillness lets the eye adjust: more of the faint ones are seen.
      float shown=step(fract(key*5.3),.45+.55*still);
      vec4 view=viewMatrix*vec4(p+cameraPosition,1.);
      float d=max(.1,-view.z);
      float seen=fade*shown*(flash+echo)*(1.-smoothstep(9.,15.,length(p)));
      gl_PointSize=clamp(height*.004/d*10.,1.,4.);
      hue=glow(fract(key*3.3))*seen*2.2/(1.+.05*d*d);
      gl_Position=projectionMatrix*view;
    }`,
    fragmentShader: /* glsl */ `
    varying vec3 hue;
    void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(hue*exp(-3.*r*r),1.);}`,
  })
  const sparks = new THREE.Points(sparkGeometry, sparkMaterial)
  sparks.frustumCulled = false

  // A siphonophore far off: a long string of small lights, swaying slowly.
  const LINKS = 46
  const chain = new Float32Array(LINKS * 4)
  for (let i = 0; i < LINKS; i++) chain.set([i / (LINKS - 1), random(), 0, 0], i * 4)
  const chainGeometry = new THREE.BufferGeometry()
  chainGeometry.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(chain, 4), 3, 0))
  const anchor = stage.at.clone().addScaledVector(stage.ahead, 17).addScaledVector(side, -6)
  anchor.y += 2.5
  const chainMaterial = new THREE.ShaderMaterial({
    uniforms: { ...shared, anchor: { value: anchor } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
    uniform float time,fade,still,height;
    uniform vec3 anchor;
    varying vec3 hue;
    ${COLOURS}
    void main(){
      float s=position.x,t=time*.5;
      // About seven metres long, hanging in a lazy curve that a slow wave runs along.
      // Its members are not evenly spaced, and the stem bends where the water pushes it.
      s+=(position.y-.5)*.018;
      vec3 p=anchor+vec3(s*6.5,-.9*s*s+.45*sin(s*5.3+t*.21)+.2*sin(s*11.-t*.3),.7*sin(s*4.-t*.17)+.25*sin(s*9.+t*.13))
        +vec3(0.,.25*sin(t*.07),.4*sin(t*.05));
      vec4 view=viewMatrix*vec4(p,1.);
      float d=max(.1,-view.z);
      // A pulse of brightness travels down the colony now and then.
      float pulse=exp(-pow((s-fract(t*.03))*9.,2.));
      float seen=fade*(.25+.75*pulse)*(.6+.4*sin(position.y*40.+t))*mix(.7,1.,still);
      gl_PointSize=clamp(height*.012/d*10.,2.,7.);
      hue=glow(.55)*seen*.32/(1.+.006*d*d);
      gl_Position=projectionMatrix*view;
    }`,
    fragmentShader: /* glsl */ `
    varying vec3 hue;
    void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(hue*(1.-smoothstep(.2,1.,r)),1.);}`,
  })
  chainMaterial.fragmentShader = /* glsl */ `
    varying vec3 hue;
    void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(hue*(exp(-9.*r*r)+.25*exp(-2.5*r*r)),1.);}`
  const colony = new THREE.Points(chainGeometry, chainMaterial)
  colony.frustumCulled = false
  lanterns.frustumCulled = false

  for (const m of [schoolMaterial, sparkMaterial, chainMaterial]) m.userData.linear = true
  for (const p of [lanterns, sparks, colony]) p.renderOrder = 21
  group.add(lanterns, sparks, colony)
  group.visible = false
  return {
    group,
    // fade: how far into the dark the eye is; still: 0 .. 1 how long it has rested.
    update(fade: number, still: number, height: number) {
      shared.fade.value = fade
      shared.still.value = still
      shared.height.value = height
      group.visible = fade > 0.001
    },
    dispose() {
      for (const m of [schoolMaterial, sparkMaterial, chainMaterial]) m.dispose()
      for (const g of [school, sparkGeometry, chainGeometry]) g.dispose()
    },
  }
}
