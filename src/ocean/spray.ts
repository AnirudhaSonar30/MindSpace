import * as THREE from 'three'

// Launch a short burst only where the crest is high enough. Each group
// shares a launch site, then follows separate ballistic paths through the wind.
export function spray(uniforms: Record<string, THREE.IUniform>) {
  const geometry = new THREE.BufferGeometry()
  const points = new Float32Array(8400 * 3)
  let seed = 581
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < points.length; i += 3) {
    if (i % 30 === 0) {
      points[i] = random()
      points[i + 1] = random()
    } else {
      points[i] = points[i - 3]
      points[i + 1] = points[i - 2]
    }
    points[i + 2] = random()
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3))
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      uniform float time,bank,flight,night;
      uniform vec3 observer;
      uniform vec2 resolution,horizon;
      uniform sampler2D swell;
      varying vec4 tint;
      void main(){
        vec2 base=mod(position.xy*18.-observer.xy+9.,18.)-9.;
        float range=length(base);
        float seed=position.z;
        float age=fract(time*1.06+position.x*44.+position.y*23.);
        float t=age*.84;
        vec2 anchor=observer.xy+base;
        vec3 sea=textureLod(swell,anchor/16.,.3).xyz-.5;
        float crest=smoothstep(.163,.325,sea.x+.24*sea.z);
        vec3 phase=vec3(dot(anchor,vec2(.184,.29)),dot(anchor,vec2(-.306,.48)),dot(anchor,vec2(.432,.146)))+time*vec3(1.17,1.58,1.41);
        float height=sea.x*1.2+dot(sin(phase)-.11*cos(2.*phase),vec3(.29,.185,.105));
        height+=t*(1.14+2.2*seed-4.905*t);
        base+=t*vec2(.51+sin(113.*seed)*.84,-.72+.58*cos(71.*seed));
        float c=cos(horizon.x),s=sin(horizon.x);
        vec2 view=mat2(c,-s,s,c)*base;
        float z=view.y;
        float x=view.x;
        float fade=smoothstep(.75,2.,range)*(1.-smoothstep(6.,8.8,range))*smoothstep(.0,.08,t)*(1.-smoothstep(.36,.65,t));
        vec3 light=mix(vec3(1.,.93,.78),vec3(.07,.83,1.),night);
        tint=vec4(light,crest*fade*(.31+.43*flight));
        gl_Position=vec4(x*2.*resolution.y/resolution.x,(2.*horizon.y-1.)*z+2.*(height-observer.z+x*bank),z-.21,z);
        gl_PointSize=clamp((.005+.011*seed)*resolution.y/max(.5,z),1.,8.);
      }`,
    fragmentShader: `
      varying vec4 tint;
      void main(){
        float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(tint.rgb,tint.a*(1.-smoothstep(.02,.5,r)));
      }`,
  })
  const mist = new THREE.Points(geometry, material)
  mist.frustumCulled = false
  return {
    mist,
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
