import { compile } from '../ocean/gentle'
import * as THREE from 'three'
import type { wakeField } from './wake'
import { lineGLSL } from '../deep/water'

// Keep the full scene in a single colour target. Downsample the highlights
// separately so the glow crosses silhouettes without softening their edges.
export function lens(
  wake: ReturnType<typeof wakeField>,
  depth: { value: number },
  night: { value: number },
  line: Record<string, THREE.IUniform>,
) {
  // Only the full-screen grade pass writes here. Geometry resolves in the HDR target.
  const frame = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const light = new THREE.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  })
  const scene = new THREE.Scene(),
    camera = new THREE.Camera(),
    geometry = new THREE.PlaneGeometry(2, 2)
  const vertexShader = 'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}'
  let previous = 0
  const wetAge = { value: 10 }
  const texel = new THREE.Vector2()
  const uniforms = { image: { value: frame.texture }, texel: { value: texel }, depth, night }
  const extract = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms,
    vertexShader,
    fragmentShader: `
    uniform sampler2D image;
    uniform vec2 texel;
    varying vec2 st;
    void main(){
      vec3 col=vec3(0.);
      for(int i=0;i<4;i++){
        vec2 p=vec2(i%2,i/2)*2.-1.;
        vec3 c=texture2D(image,st+texel*p).rgb;
        col+=c*smoothstep(.46,.93,max(c.r,max(c.g,c.b)));
      }
      gl_FragColor=vec4(col*.25,1.);
    }`,
  })
  const finish = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    vertexShader,
    uniforms: {
      ...uniforms,
      ...line,
      wetAge,
      light: { value: light.texture },
      field: wake.field,
      wakeAmount: wake.wakeAmount,
    },
    fragmentShader: `
    uniform sampler2D image,light,field;
    uniform float wakeAmount,depth,night,wetAge,split;
    uniform vec2 texel;
    float hash(vec2 p){
      vec3 v=fract(p.xyx*vec3(.1031,.103,.0973));
      v+=dot(v,v.yzx+33.33);
      return fract((v.x+v.y)*v.z);
    }
    // A film drains off the lens on the way back up. Each bead collects
    // into a teardrop, slips and evaporates on its own schedule.
    vec3 draining(vec2 uv){
      float aspect=texel.y/texel.x;
      vec2 p=vec2(uv.x*aspect,uv.y);
      vec3 response=vec3(0.);
      for(int i=0;i<2;i++){
        float scale=6.+11.*float(i);
        vec2 q=p*scale;
        float drift=hash(vec2(floor(q.x),scale));
        q.y+=max(0.,wetAge-1.81*drift)*(.09+drift*drift*.98);
        vec2 cell=floor(q);
        float seed=hash(cell);
        if(seed<.62)continue;
        vec2 d=fract(q)-vec2(.24+.5*hash(cell+21.),.31+.4*hash(cell+11.));
        d.x+=.018*sin(wetAge*2.+seed*31.);
        d.y*=.79+.19*sin(seed*32.);
        float radius=(.025+.098*pow(hash(cell+3.),3.))*(1.-smoothstep(1.3,5.2,wetAge+seed));
        float r=length(d)/max(.0001,radius);
        float alpha=(1.-smoothstep(.79,1.14,r))*smoothstep(.009,.029,radius);
        response.xy+=d*alpha*vec2(1./aspect,1.)*1.41/scale;
        response.z+=alpha*(.58*exp(-abs(r-.75)*9.)*smoothstep(0.,.39,d.y/max(radius,.001))-.1);
      }
      return response;
    }
    ` + lineGLSL + `
    varying vec2 st;
    void main(){
      float deep=smoothstep(.32,.62,depth);
      vec2 offset=vec2(0.);
      float energy=0.;
      if(wakeAmount>0.){
        vec2 slope=(texture2D(field,st).xy-128./255.)*wakeAmount;
        offset=slope*vec2(.024,.037)*deep;
        energy=length(slope);
      }
      float drop=0.;
      if(wetAge<5.2){
        vec3 bead=draining(st)*smoothstep(.0,.48,wetAge);
        drop=bead.z;
        offset+=bead.xy;
      }
      // Water climbs the glass where the sea meets it: a thin bead that bends
      // the picture, dark where it turns away from the light, bright on its lip.
      float s=1.,bead=0.;
      if(split>.5){
        s=overLine(st);
        vec2 up=vec2(dFdx(s),dFdy(s));up/=length(up)+1e-6;
        bead=exp(-pow((s-.001)/.0095,2.));
        offset+=up*bead*(s>0.?-.026:.014)*vec2(texel.x/texel.y,1.);
      }
      vec2 p=st+offset;
      vec3 c=texture2D(image,p).rgb;
      if(split>.5){
        float day=1.-.8*night;
        c*=1.-.46*exp(-pow((s+.0004)/.0030,2.))-.16*exp(-pow((s-.009)/.0085,2.));
        c+=vec3(.66,.86,.90)*day*(.17*exp(-pow((s-.0052)/.0016,2.))+.10*exp(-pow((s+.0052)/.0019,2.)));
        c+=vec3(.04,.13,.13)*day*step(s,0.)*exp(s*30.);
      }
      vec3 halo=textureLod(light,p,1.3).rgb*.27+textureLod(light,p,2.7).rgb*.36+textureLod(light,p,4.1).rgb*.37;
      c+=halo*(1.-c)*.14*deep;
      c+=vec3(.08,.79,1.)*energy*(.07+night*.42+deep*.61);
      gl_FragColor=vec4(c+drop*vec3(.56,.76,.88),1.);
    }`,
  })
  const quad = new THREE.Mesh(geometry, extract)
  quad.frustumCulled = false
  scene.add(quad)
  return {
    precompile(renderer: THREE.WebGLRenderer) {
      return Promise.all([
        compile(renderer, new THREE.Mesh(quad.geometry, extract), camera),
        renderer.compileAsync(new THREE.Mesh(quad.geometry, finish), camera),
      ])
    },
    begin(renderer: THREE.WebGLRenderer, res: THREE.Vector2, dt: number, dry = false) {
      if (dt === 0 && previous !== depth.value) wetAge.value = 10
      if (dt > 0 && previous > 0.378 && depth.value <= 0.378) wetAge.value = 0
      if (depth.value > 0.42 || dry) wetAge.value = 10
      previous = depth.value
      wetAge.value += dt
      frame.setSize(res.x, res.y)
      light.setSize(Math.max(1, Math.ceil(res.x / 4)), Math.max(1, Math.ceil(res.y / 4)))
      texel.set(1 / res.x, 1 / res.y)
      renderer.setRenderTarget(frame)
    },
    end(renderer: THREE.WebGLRenderer) {
      quad.material = extract
      renderer.setRenderTarget(light)
      renderer.render(scene, camera)
      quad.material = finish
      renderer.setRenderTarget(null)
      renderer.render(scene, camera)
    },
    dispose() {
      for (const item of [frame, light, geometry, extract, finish]) item.dispose()
    },
  }
}
