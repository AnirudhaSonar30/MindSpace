import { compile } from '../ocean/gentle'
import * as THREE from 'three'

// One finishing pass for the whole world: soft bloom, film response, a little
// lens falloff and grain. Nothing before this point is tone mapped.
export function grade(modest = false) {
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: modest ? 0 : 4, stencilBuffer: true })
  const glow = Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }))
  const vertexShader = 'varying vec2 st;void main(){st=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}'
  const texel = new THREE.Vector2()
  const down = new THREE.ShaderMaterial({
    vertexShader, depthTest: false, depthWrite: false, uniforms: { image: { value: null }, texel: { value: texel }, first: { value: 1 } },
    fragmentShader: `uniform sampler2D image;uniform vec2 texel;uniform float first;varying vec2 st;
    vec3 tap(vec2 o){vec3 c=texture2D(image,st+o*texel).rgb;if(first>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(1.1,3.2,l)/(1.+.12*l);}return c;}
    void main(){gl_FragColor=vec4((tap(vec2(0.))*4.+tap(vec2(1.,1.))+tap(vec2(-1.,1.))+tap(vec2(1.,-1.))+tap(vec2(-1.,-1.)))/8.,1.);}`,
  })
  const finish = new THREE.ShaderMaterial({
    vertexShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    uniforms: { image: { value: target.texture }, g0: { value: glow[1].texture }, g1: { value: glow[3].texture }, g2: { value: glow[4].texture }, exposure: { value: 1.0 }, seed: { value: 0 }, night: { value: 0 }, rain: { value: 0 }, time: { value: 0 }, aspect: { value: 1 } },
    fragmentShader: `uniform sampler2D image,g0,g1,g2;uniform float exposure,seed,night,rain,time,aspect;varying vec2 st;
    float hash(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
    // Falling rain at four distances: a few long soft drops close by, then
    // finer and slower ones that thin into mist. Gusts carry it across.
    float threads(){
      float sum=0.,gust=.62+.38*sin(st.x*aspect*2.1+time*.31+sin(time*.17)*2.);
      for(int i=0;i<4;i++){
        float k=float(i),near=1.-k/3.,across=mix(150.,26.,near),rows=mix(17.,3.6,near);
        vec2 q=vec2((st.x*aspect+st.y*(.07+.02*k))*across,st.y*rows);
        float column=floor(q.x),lane=hash(vec2(column,k*7.+1.));
        q.y+=lane*19.+time*rows*mix(.62,1.75,near)*(.9+.2*lane);
        float drop=hash(vec2(column+k*13.,floor(q.y))),y=fract(q.y);
        float x=abs(fract(q.x)-.2-.6*fract(drop*17.));
        sum+=step(1.-mix(.62,.26,near)*gust,drop)*smoothstep(mix(.17,.045,near),0.,x)*smoothstep(.04,.30,y)*smoothstep(.74,.34,y)*mix(.50,.62,near);
      }
      return sum;
    }
    vec3 film(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
    void main(){
      vec3 c=texture2D(image,st).rgb;
      c+=texture2D(g0,st).rgb*.10+texture2D(g1,st).rgb*.10+texture2D(g2,st).rgb*.09;
      if(rain>.01)c=mix(c,c*.86+vec3(.46,.52,.58)*mix(1.,.10,night),min(threads()*rain*.34,.5));
      c*=exposure*mix(1.,1.9,night);
      vec2 d=st-.5;c*=1.-.34*dot(d,d);
      // Keep hue in bright clouds by compressing luminance and colour together.
      vec3 per=film(c*.72);float l=dot(c,vec3(.2126,.7152,.0722));vec3 whole=c*(film(vec3(l*.72)).x/max(l,1e-4));
      c=mix(per,clamp(whole,0.,1.),.38);
      c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.08);
      c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));
      gl_FragColor=vec4(c+(hash(gl_FragCoord.xy+seed*61.)-.5)*.011,1.);
    }`,
  })
  const scene = new THREE.Scene(), camera = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), finish)
  quad.frustumCulled = false
  scene.add(quad)
  return {
    precompile(renderer: THREE.WebGLRenderer) {
      return Promise.all([down, finish].map(material => compile(renderer, new THREE.Mesh(quad.geometry, material), camera)))
    },
    target, finish,
    size(w: number, h: number) { target.setSize(w, h); glow.forEach((g, i) => g.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))) },
    end(renderer: THREE.WebGLRenderer, output: THREE.WebGLRenderTarget | null, time: number, night: number, rain = 0) {
      let source: THREE.WebGLRenderTarget = target
      quad.material = down
      glow.forEach((g, i) => {
        down.uniforms.image.value = source.texture; down.uniforms.first.value = i ? 0 : 1
        texel.set(1 / source.width, 1 / source.height)
        renderer.setRenderTarget(g); renderer.render(scene, camera); source = g
      })
      finish.uniforms.seed.value = time % 1; finish.uniforms.night.value = night
      finish.uniforms.rain.value = rain; finish.uniforms.time.value = time % 600; finish.uniforms.aspect.value = target.width / target.height
      quad.material = finish
      renderer.setRenderTarget(output); renderer.render(scene, camera)
    },
    dispose() { for (const x of [target, ...glow, down, finish, quad.geometry]) x.dispose() },
  }
}
