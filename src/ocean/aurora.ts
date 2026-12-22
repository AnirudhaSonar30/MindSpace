import * as THREE from 'three'

// An angular light map allows the sky and moving water to see the same
// folded curtains. Mip levels soften the reflected rays on rough water.
export function aurora(time: { value: number }) {
  const target = new THREE.WebGLRenderTarget(896, 216, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  })
  const scene = new THREE.Scene(),
    camera = new THREE.Camera(),
    geometry = new THREE.PlaneGeometry(2, 2)
  const material = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { time },
    vertexShader: 'varying vec2 st; void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
      varying vec2 st;
      uniform float time;
      float hash(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
      float noise(float p){float u=fract(p);return mix(hash(floor(p)),hash(floor(p)+1.),u*u*(3.-2.*u));}
      void main(){
        float lon=(st.x-.5)*3.14159;
        float t=time*.087;
        vec3 col=vec3(0.);
        for(int i=0;i<3;i++){
          float k=float(i);
          float x=lon*(1.-st.y*.29)+.3*k+.022*t;
          float fold=x+.047*sin(13.*x+.6*t)+.029*sin(x*21.-t);
          float foot=.26+.115*sin(fold*5.2+t*.6)+.027*sin(19.*fold+t)+.07*k;
          float h=st.y-foot;
          float stripe=noise(230.*x-t*1.25)+.43*noise(713.*x+.92*t);
          float gap=.2+.8*noise(14.*fold+t*.41);
          float light=smoothstep(-.034,.02,h)*exp(-max(0.,h)*(5.2+stripe))*gap;
          vec3 tint=mix(vec3(.026,.94,.57),vec3(.34,.18,.93),smoothstep(.01,.29,h));
          col+=tint*light*(.34+.66*stripe)/(1.+.95*k);
        }
        gl_FragColor=vec4(col*smoothstep(.0,.13,st.y)*(1.-smoothstep(.73,1.,st.y)),1.);
      }`,
  })
  scene.add(new THREE.Mesh(geometry, material))
  let previous = -1
  return {
    texture: target.texture,
    draw(renderer: THREE.WebGLRenderer) {
      if (time.value - previous < 1 / 24) return
      previous = time.value
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
    },
    dispose() {
      material.dispose()
      geometry.dispose()
      target.dispose()
    },
  }
}
