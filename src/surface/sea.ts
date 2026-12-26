import * as THREE from 'three'
import { airGLSL } from './air'
import { swellGLSL, bandSlopes, type waves } from './waves'

const ringGLSL = /* glsl */ `
uniform vec4 rings[14];uniform float ringing;
vec3 rippled(vec2 p){
  vec3 o=vec3(0.);
  if(ringing<.5)return o;
  for(int i=0;i<14;i++){
    vec4 r=rings[i];float age=time-r.z;
    if(age<0.||age>6.)continue;
    vec2 d=p-r.xy;float l=length(d)+1e-4,f=l-age*.82;
    float env=r.w*exp(-age*.62-7.*f*f)*smoothstep(0.,.15,age)/(1.+l*.35),ph=f*19.;
    o.x+=env*.021*sin(ph);
    o.yz+=d/l*env*.021*(19.*cos(ph)-14.*f*sin(ph));
  }
  return o;
}`
export function sea(air: Record<string, THREE.IUniform>, field: ReturnType<typeof waves>, mirror: THREE.Texture, detail: number) {
  const rings = Array.from({ length: 14 }, () => new THREE.Vector4(0, 0, -99, 0))
  let cursor = 0, last = -99
  const direction = new THREE.Vector3()
  // Exponential row scale, exponent, rear margin and half diagonal of the frustum.
  const grid = new THREE.Vector4()
  const uniforms = {
    grid: { value: grid }, reflection: { value: 1 }, flight: { value: 0 },
    ...air, ...field.uniforms, deepView: { value: null as THREE.Texture | null }, glass: { value: 0 }, calm: { value: 0 }, rings: { value: rings }, ringing: { value: 0 }, mirror: { value: mirror },
    eye: { value: new THREE.Vector3() }, facing: { value: new THREE.Vector2(0, -1) }, spread: { value: 1 }, resolution: { value: new THREE.Vector2(1, 1) },
  }
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms,
    vertexShader: airGLSL + swellGLSL + ringGLSL + `
      uniform vec3 eye;uniform vec4 grid;uniform float flight;uniform vec2 facing;uniform float spread;uniform sampler2D move0,move1;uniform vec3 bands;uniform float calm;
      varying vec2 rest;varying vec3 world;
      void main(){
        // Rows grow with distance. One grid covers a boat's wake and the horizon.
        float z=grid.x*(exp(grid.y*uv.y)-1.)+uv.y*1.6-grid.z;
        vec2 side=vec2(-facing.y,facing.x);
        float width=spread*(abs(z)+.7)+.6;
        if(flight>0.)width=mix(width,grid.w*length(vec2(z,eye.y)),flight);
        rest=eye.xz+facing*z+side*position.x*width;
        world=vec3(rest.x,0.,rest.y);
        // Once displacement is subpixel, the fragment normals carry the swell.
        if(flight<1.){
          float spacing=max(z*12.6/${(1.5 * detail).toFixed(1)},.02);
          vec4 w=groundswell(rest,spacing*1.4);
          float lod=log2(max(1.,spacing*256./bands.x)),lod1=log2(max(1.,spacing*256./bands.y));
          vec3 m=textureLod(move0,rest/bands.x,lod).xyz+textureLod(move1,rest/bands.y,lod1).xyz*(1.-smoothstep(8.,30.,z));
          m*=1.-.45*calm;
          world+=(vec3(0.,w.x+rippled(rest).x,0.)+m)*(1.-flight);
        }
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: airGLSL + swellGLSL + ringGLSL + `
      uniform sampler2D move0,move1,slope0,slope1,slope2,mirror,deepView;uniform vec3 bands;uniform vec2 resolution;uniform float glass,flight,calm,reflection,activeBands;
      varying vec2 rest;varying vec3 world;
      vec2 drops(vec2 p,float t){
        vec2 id=floor(p),o=vec2(0.);
        float seed=hash12(id),age=fract(t+seed);vec2 c=.25+.5*vec2(hash12(id+floor(t+seed)*.7),hash12(id+floor(t+seed)*1.3+5.));
        vec2 d=fract(p)-c;float l=length(d)+1e-3,f=l-.3*age;
        return d/l*exp(-900.*f*f)*sin(70.*f)*(1.-age)*smoothstep(0.,.07,age);
      }
      void main(){
        vec3 toEye=cameraPosition-world;float dist=length(toEye);vec3 v=toEye/dist;
        vec2 fw=max(abs(dFdx(rest)),abs(dFdy(rest)));float footprint=max(fw.x,fw.y);
        // Filter by the longer pixel axis, including foreshortening at grazing angles.
        if(flight>0.)footprint=mix(footprint,max(length(dFdx(rest)),length(dFdy(rest))),flight);
        vec4 g=groundswell(rest,footprint);
        // Only sample strips produced this frame. The variance below
        // still accounts for the energy of the unresolved bands.
        vec4 a=vec4(0.),b=vec4(0.),c=vec4(0.);
        if(activeBands>0.)a=texture2D(slope0,rest/bands.x);
        if(activeBands>1.)b=texture2D(slope1,rest/bands.y);
        if(activeBands>2.)c=texture2D(slope2,rest/bands.z);
        // Seen from high up, a rotated second reading hides the repeat of the large waves.
        float aloft=smoothstep(5.,18.,cameraPosition.y)*.5;
        if(activeBands>0.&&aloft>0.)a.xy=mix(a.xy,texture2D(slope0,mat2(.6,.8,-.8,.6)*rest/(bands.x*1.73)).xy,aloft)*(1.+.35*aloft);
        // Break the repeat of the smaller tiles with a rotated second reading.
        if(activeBands>1.)b.xy=mix(b.xy,texture2D(slope1,mat2(.8,.6,-.6,.8)*rest/(bands.y*1.37)).xy,.42)*1.12;
        // A long stillness lets the wind drop: the big waves ease and the small ones go glassy.
        float hush=1.-.5*calm;a.xy*=hush;a.z*=hush*hush;
        // Cat's paws: wind touches the surface unevenly, leaving smoother lanes.
        float gust=.50+.95*vnoise(rest/vec2(170.,61.)+vec2(time*.013,time*.034));
        gust*=.80+.40*vnoise(rest/vec2(23.,11.)+time*.05);
        gust*=1.-.85*calm;
        // Fade each FFT octave before the longest waves in it alias. Its
        // mean square slope becomes unresolved roughness rather than vanishing.
        vec3 total=vec3(${bandSlopes.map((s) => (s * s).toFixed(5)).join(',')});
        vec3 keep=vec3(1.);
        if(flight>0.){
          keep-=flight*smoothstep(vec3(.045),vec3(.28),footprint/vec3(9.5,1.9,.36));
          a.xyz=mix(vec3(0.,0.,total.x),a.xyz,keep.x);
          b.xyz=mix(vec3(0.,0.,total.y),b.xyz,keep.y);
          c.xyz=mix(vec3(0.,0.,total.z),c.xyz,keep.z);
          gust=mix(gust,1.,flight*smoothstep(2.,12.,footprint));
        }
        vec2 slope=g.yz+a.xy+(b.xy+c.xy)*gust;
        vec3 ring=rippled(rest);slope+=ring.yz;
        if(rain>.01&&dist<26.){slope+=rain*.5*(drops(rest*3.1,time*1.3)+drops(rest*4.7+9.,time*1.6))*(1.-smoothstep(9.,26.,dist));}
        // Whatever a pixel is too large to show becomes roughness instead of sparkle noise.
        float lost=g.w+max(0.,a.z-dot(a.xy,a.xy))+(max(0.,b.z-dot(b.xy,b.xy))+max(0.,c.z-dot(c.xy,c.xy)))*gust*gust;
        float s2=clamp(lost,.00035,.09);
        vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
        float nv=dot(n,v);
        // Wave faces that point away are hidden by the ones in front.
        if(nv<.02){n=normalize(n+v*(.02-nv)*1.01);nv=.02;}
        float sigma=sqrt(s2);
        float fresnel=.02+.98*pow(1.-nv,5.*exp(-2.69*sigma))/(1.+22.7*pow(sigma,1.5));
        vec3 r=reflect(-v,n);r.y=abs(r.y)+sigma*.55*(1.-nv);r=normalize(r);
        vec3 above=calmHaze(r,skyColour(r,clamp(log2(1.+sigma*330.),0.,7.)));
        // Mountains and boats come from a mirrored view, bent by the waves.
        vec2 screen=gl_FragCoord.xy/resolution;
        if(reflection>0.){
        vec3 vn=(viewMatrix*vec4(slope.x,0.,slope.y,0.)).xyz;
        float stretch=.5+.5*smoothstep(0.,60.,dist);
        // From high up the mirror image of a coast is small and close to the coast itself.
        vec2 bend=vec2(-vn.x*.30,-abs(vn.z)*.42-sigma*.10)*stretch*(1.-.85*flight);
        vec4 m=vec4(0.);
        for(int i=0;i<4;i++){
          // Seen from the air the roughness is large; an even spread blurs where a random one speckles.
          float k=(float(i)+mix(hash12(gl_FragCoord.xy),.5,flight))*.25-.5;
          vec2 q=screen+bend+vec2(k*sigma*.06,k*sigma*.34)*(1.-.85*flight);
          m+=texture2D(mirror,clamp(q,.001,.999))*.25;
        }
        above=mix(above,m.rgb/max(m.a,.001),m.a*reflection);
        }
        float shine=sunshine(world.xz);
        // Light that enters a wave, scatters, and leaves through its thin crest.
        float sunDown=max(sunDirection.y,0.);
        vec3 inside=(sunColour*sunDown*shine+skyLight*.85)/PI;
        float crest=g.x;
        if(flight>0.){
          if(keep.x>0.)crest+=keep.x*textureLod(move0,rest/bands.x,flight*log2(max(1.,footprint*256./bands.x))).y;
          if(keep.y>0.)crest+=.6*keep.y*textureLod(move1,rest/bands.y,flight*log2(max(1.,footprint*256./bands.y))).y;
        }else crest+=textureLod(move0,rest/bands.x,0.).y+.6*textureLod(move1,rest/bands.y,0.).y;
        vec3 body=inside*mix(vec3(.004,.053,.098),vec3(.006,.044,.088),night);
        float away=max(0.,dot(-v,normalize(sunDirection+n*.25)));
        float thin=smoothstep(-.12,.55,crest)*(.30+.70*smoothstep(.0,.34,dot(slope,normalize(-v.xz))));
        body+=inside*vec3(.006,.168,.160)*thin*thin*(1.-.5*night)+sunColour*shine*vec3(.0,.055,.045)*thin*pow(away,3.);
        if(glass>0.){
          // Clear water: the reef below, bent by every wave it is seen through.
          // Long waves move the picture; the finest ripples only soften it.
          vec2 lens=g.yz+a.xy+b.xy*gust*.62+c.xy*gust*.16+ring.yz;
          vec3 ln=(viewMatrix*vec4(lens.x,0.,lens.y,0.)).xyz;
          vec2 through=screen+vec2(-ln.x,-ln.y*.6-abs(ln.z)*.4)*min(.22,.70/dist);
          vec2 soft=(.6+13.*length(c.xy))/vec2(textureSize(deepView,0));
          vec3 seen=vec3(0.);
          for(int i=0;i<5;i++){
            vec2 o=i==0?vec2(0.):vec2(i%2,i/3)*2.-1.;
            seen+=texture2D(deepView,clamp(through+o*soft,.002,.998)).rgb*(i==0?.36:.16);
          }
          body=mix(body,seen*(1.+.35*thin),glass*exp(-dist*.050));
        }
        vec3 col=mix(body,above,fresnel);
        // Sun glitter with the same roughness, so far water shimmers steadily.
        vec3 h=normalize(v+sunDirection);float hy=max(h.y,.02);
        vec2 hs=-h.xz/hy-slope;
        float rough=s2+.0011;
        float lobe=exp(-dot(hs,hs)/(2.*rough))/(2.*PI*rough*hy*hy*hy*hy);
        float fh=.02+.98*pow(1.-max(dot(h,v),0.),5.);
        vec3 glint=sunColour*shine*fh*lobe/(4.*max(nv,.12));
        // From the air the path breaks into patches of wind-roughened water.
        if(flight>0.)glint*=mix(1.,.25+1.5*vnoise(rest/vec2(260.,140.)+vec2(time*.02,0.))*vnoise(rest/55.-time*.05),flight);
        // From the air, roll off softly instead of clipping, so the path never ends in a hard edge.
        float cap=mix(22.,.55,night);
        col+=mix(min(glint,vec3(cap)),glint/(1.+glint/cap),flight)*mix(1.,.55,night);
        // Small breaking crests, where the surface folds over itself.
        if(flight<1.||tempest>.01||ringing>.5){
          float fold=textureLod(move0,rest/bands.x,.5).w*.6+texture2D(move1,rest/bands.y).w*.4;
          float lace=vnoise(rest*6.5+time*.2)*.6+vnoise(rest*17.-time*.3)*.4;
          float foam=smoothstep(.60,.30,fold+.25*lace)*gust*gust*(1.-smoothstep(20.,150.,dist))*.6;
          if(tempest>.01){
            // Heavy weather: crests break and leave long torn streaks.
            float torn=vnoise(rest*vec2(.16,.42)+vec2(time*.10,time*.22))*.55+vnoise(rest*vec2(.55,1.3)-time*.3)*.30+lace*.15;
            foam+=tempest*smoothstep(.50,.74,torn+.16*g.x/(1.+.0*dist)-.04)*(.75-.35*smoothstep(200.,2400.,dist))*smoothstep(4200.,900.,dist);
          }
          foam+=smoothstep(.55,1.,length(ring.yz)*3.2)*lace*.22*(1.-smoothstep(6.,20.,dist));
          vec3 white=.82*(sunColour*sunDown*shine+skyLight)/PI;
          col=mix(col,white,clamp(foam,0.,.8));
          if(night>.2)col+=night*vec3(.01,.20,.23)*smoothstep(.12,.9,length(ring.yz)*2.4)*(.4+lace);
        }
        // Night water is deep blue, never black: the whole sky shines into it a little.
        col+=night*vec3(.0030,.0082,.0165)*(.75+.5*thin+.35*smoothstep(-.4,.5,crest))*(1.-.5*fresnel);
        // Excess slant path is zero at nadir and grows towards the horizon.
        // Far water under the coast mirrors the dark land, not the glow above it.
        vec3 air=calmHaze(-v,haze(-v))*mix(1.,.55,glowHour());
        // The farthest strip of water can peek a pixel above the coast; lit by the
        // haze it read as a line crawling along the shore (orange in the glow hours).
        // It takes the darker of the haze and its own reflection, as real water would.
        air=mix(air,min(air,above),reflection);
        float path=max(0.,dist-cameraPosition.y);
        float low=exp(-dist*fog)*(1.-.9*smoothstep(2500.,17000.,dist));
        if(flight>0.){
          // The long path over water sees diffuse skylight, not the hot
          // horizon. Keep the directional glint and the wave normals visible.
          float dusk=lowSun();
          vec3 scatter=mix(air,seaScatter()*.32,dusk);
          float high=exp(-path*(fog+mix(.000045,.000006,dusk)));
          col=mix(scatter,col,mix(low,high,flight));
          // Off-axis rays can still hit the grid beyond the horizon circle.
          float edge=flight*smoothstep(mix(16000.,29000.,dusk),mix(34000.,39500.,dusk),dist);
          if(edge>0.)col=mix(col,offshore(-v,air),edge);
        }else col=mix(air,col,low);
        gl_FragColor=vec4(min(col,vec3(24.)),1.);
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, Math.round(1.25 * detail), Math.round(1.5 * detail)), material)
  // Above the displacement transition the grid is planar. All swell,
  // normals and reflections are evaluated per fragment in world space.
  const near = mesh.geometry, far = new THREE.PlaneGeometry(2, 2, 2, 24)
  mesh.frustumCulled = false
  mesh.renderOrder = 10
  const time = air.time as { value: number }
  return {
    mesh, uniforms,
    ring(x: number, z: number, strength: number) { rings[cursor].set(x, z, time.value, strength); cursor = (cursor + 1) % 14; last = time.value },
    lift(x: number, z: number) {
      if (time.value - last > 6) return 0
      let y = 0
      for (const r of rings) {
        const age = time.value - r.z
        if (age < 0 || age > 6) continue
        const l = Math.hypot(x - r.x, z - r.y), f = l - age * 0.82
        y += ((r.w * Math.exp(-age * 0.62 - 7 * f * f) * THREE.MathUtils.smoothstep(age, 0, 0.15)) / (1 + l * 0.35)) * 0.021 * Math.sin(f * 19)
      }
      return y
    },
    update(camera: THREE.PerspectiveCamera, width: number, height: number) {
      uniforms.eye.value.copy(camera.position)
      const d = camera.getWorldDirection(direction), l = Math.hypot(d.x, d.z)
      if (l > 1e-6) uniforms.facing.value.set(d.x / l, d.z / l)
      else uniforms.facing.value.set(0, -1)
      const half = Math.tan((camera.fov * Math.PI) / 360)
      const h = camera.position.y, flight = THREE.MathUtils.smoothstep(h, 60, 150)
      // A ray inside the view cone can stray sideways by at most the
      // half diagonal times its axial distance, even when banked.
      const diagonal = half * Math.hypot(1, camera.aspect) * 1.05
      const back = 0.6 + flight * h * diagonal
      const scale = 0.05 + flight * h * (1 + diagonal)
      const reach = THREE.MathUtils.lerp(0.05 * Math.expm1(12.6), camera.far * Math.hypot(1, diagonal) + back, flight)
      grid.set(scale, Math.log1p(reach / scale), back, diagonal)
      uniforms.flight.value = flight
      mesh.geometry = flight === 1 ? far : near
      uniforms.reflection.value = 1 - THREE.MathUtils.smoothstep(h, 350, 950)
      uniforms.spread.value = (half * camera.aspect * 1.12 + 0.06) / Math.max(0.35, l - Math.abs(d.y) * half)
      uniforms.resolution.value.set(width, height)
      uniforms.ringing.value = time.value - last < 6 ? 1 : 0
    },
    dispose() { material.dispose(); near.dispose(); far.dispose() },
  }
}
