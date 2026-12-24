import * as T from 'three'
import { deepLight } from '../deep/light'
import type { water } from '../deep/water'
export type Light = ReturnType<typeof water>['uniforms']
export type CameraTime = { value: number }
export function skin(
  light: Light,
  material: T.MeshStandardMaterial,
  species: string,
  vertex: string,
  far = false,
) {
  const eye = /eye/i.test(material.name)
  const shader = new T.ShaderMaterial({
    uniforms: { ...light, pigment: { value: material.map }, relief: { value: material.normalMap } },
    defines: {
      SPECIES: species === 'turtle' ? 1 : species === 'manta' ? 2 : species === 'whale' ? 3 : 4,
      PIGMENT: +!!material.map,
      RELIEF: +!!material.normalMap,
      EYE: +eye,
      GOLD: +/yellowtail|stripey|sunrise/.test(species),
      SILVER: +/scad|sardine|trevally|yellowtail/.test(species),
    },
    blending: T.NoBlending,
    stencilWrite: true,
    stencilFunc: T.EqualStencilFunc,
    stencilRef: 1,
    side: species === 'manta' || vertex !== rigVertex ? T.DoubleSide : T.FrontSide,
    vertexShader: vertex,
    fragmentShader:
      deepLight
        .replace(/SHADE_TAPS/g, far ? '1' : '4')
        .replace(
          'float net=netAt(site,clamp(log2(1.+way*.16),0.,3.));',
          species === 'whale'
            ? 'float net=mix(1.,netAt(site,clamp(1.+log2(1.+way*.16),1.,4.)),smoothstep(.05,.75,n.y));'
            : '$&',
        ) +
      `
 uniform float presence;
 varying vec3 site,axis,rest;
 varying vec2 tex;
 varying float tint;
 #if SPECIES==4
 varying mat3 bent;
 #endif
 uniform sampler2D pigment,relief;
 // Each moving cell flashes once before it is carried aft.
 vec3 plankton(vec3 p,float range){
   if(night<.01||range>13.)return vec3(0.);
   #if SPECIES==3
    vec2 q=vec2(p.x+.36*p.z,-p.y)*94.;
    float zone=smoothstep(.53,.81,abs(p.y));
   #elif SPECIES==4
    vec2 q=vec2(p.y+.42*p.x,p.z)*23.;
    float zone=smoothstep(.18,.42,-p.z);
   #else
    vec2 q=vec2(p.x+.27*p.y,p.z)*36.;
    float zone=smoothstep(.44,.82,abs(p.x));
    #if SPECIES==2
      zone*=smoothstep(-.33,.22,p.z);
    #endif
   #endif
   q.y+=time*3.1;
   vec2 id=floor(q);
   float seed=hash(id);
   float age=mod(time+seed*4.7,4.7);
   vec2 point=fract(q)-.25-.5*vec2(seed,hash(id+13.));
   float pin=1.-smoothstep(.015,.074+min(.18,fwidth(q.x)*.37),length(point));
   float flash=smoothstep(0.,.085,age)*(1.-smoothstep(.09,1.5,age));
   return vec3(.026,.69,2.3)*night*zone*pin*flash*(1.-smoothstep(6.,13.,range));
 }
 void main(){
   // Stable coverage preserves opaque depth and the water distance in alpha.
   float cover=presence;
   #if defined(COMPANION)
   // The companion swims close by design; it fades only right at the lens.
   cover*=smoothstep(.32,.55,distance(cameraPosition,site));
   #elif !defined(STUDIO_CLOSE)
   cover*=smoothstep(1.2,2.2,distance(cameraPosition,site));
   #endif
   if(cover<=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))) discard;
   vec3 v=normalize(site-cameraPosition);
   #if SPECIES==4
    #if RELIEF
     vec3 n=normalize(bent*(texture2D(relief,tex).rgb*2.-1.));
    #else
     vec3 n=normalize(axis);
    #endif
   #else
    vec3 n=normalize(axis)*(gl_FrontFacing?1.:-1.);
   #endif
   vec3 albedo=vec3(.055,.069,.078);
   #if PIGMENT
    // GLTFLoader uploads base colour as sRGB. Sampling decodes it once.
    albedo=texture2D(pigment,tex).rgb;
   #endif
   float rough=0.;
   #if RELIEF && SPECIES!=4
    vec3 dx=dFdx(site),dy=dFdy(site);
    vec2 u=dFdx(tex),w=dFdy(tex);
    vec3 r=cross(dy,n),s=cross(n,dx);
    vec3 a=r*u.x+s*w.x,b=r*u.y+s*w.y;
    float f=inversesqrt(max(1.e-20,max(dot(a,a),dot(b,b))));
    vec3 bump=texture2D(relief,tex).xyz*2.-1.;
    rough=length(bump.xy);
    n=normalize(n*max(.35,bump.z)+(SPECIES==3?1.34:.73)*f*(a*bump.x+b*bump.y));
   #endif
   float thin=0.;
   #if SPECIES==1
    thin=.48*smoothstep(.53,.86,abs(rest.x));
    albedo*=1.-.19*exp(-24.*abs(abs(rest.x)-.4))*smoothstep(.08,.25,-rest.y);
   #elif SPECIES==2
    thin=.59*smoothstep(.52,1.37,abs(rest.x));
   #elif SPECIES==3
    vec2 uvw=rest.yz+rest.x*vec2(.22,.65);
    float cloud=noise(uvw*19.)*.65+noise(uvw*62.)*.35;
    float scars=1.-smoothstep(.001,.005,abs(uvw.y+.056*sin(uvw.x*12.)-.04));
    float pale=smoothstep(.095,.17,-rest.z+.041*cloud)*(1.-smoothstep(.12,.47,abs(rest.y+.18)));
    float head=smoothstep(.43,.74,-rest.y);
    float crust=smoothstep(.19,.42,rough+.18*noise(tex*184.))*head;
    // Right whales are nearly black, a little brown in good light, with a few
    // pale scars and the odd white blaze on the belly.
    albedo=vec3(.034,.035,.038)*(.75+.5*cloud+.25*rough);
    albedo+=.05*scars*smoothstep(.44,.65,cloud)+.22*pale;
    albedo=mix(albedo,vec3(.76,.72,.62),crust);
    #ifdef CALF
     albedo*=1.25;
    #endif
   #else
    float tail=smoothstep(.29,.46,-rest.z);
    float fin=smoothstep(.095,.19,abs(rest.y))*(1.-smoothstep(.02,.065,abs(rest.x)));
    thin=.12+.49*max(tail,fin);
    #if !PIGMENT
     albedo=mix(vec3(.53,.63,.61),vec3(.05,.12,.155),smoothstep(-.09,.11,rest.y));
     #if GOLD
      albedo=mix(albedo,vec3(.92,.61,.09),.65+.18*cos(33.*rest.z));
     #endif
     albedo*=.09+.91*smoothstep(.016,.032,length(rest.zy-vec2(.36,.017)));
    #endif
    float belly=1.-smoothstep(-.11,.09,rest.y);
    albedo=mix(albedo,vec3(.48,.55,.53),.14*belly*belly);
    albedo*=tint*mix(.68,1.08,belly);
   #endif
   float facing=clamp(-dot(n,v),0.,1.);
   float fresnel=.02+.98*pow(1.-facing,5.);
   float shade=shadeAt(site,n),open=opening(site);
   vec3 reflection=reflect(v,n);
   vec3 glow=openWater(reflection)*fresnel*.47;
   #if EYE
    albedo=vec3(.008,.013,.016);
    glow+=beam*shade*.32*pow(max(0.,dot(reflection,sunIn)),155.);
    glow+=high*.63*pow(max(0.,reflection.y),12.);
   #elif SPECIES==3
    float top=smoothstep(.05,.75,n.y);
    glow+=albedo*(wide*.52+low*.72)*(1.-top);
    // A dark, wet skin: the light nets lie soft on the back, and the sky slides
    // along it as a sheen.
    glow+=top*shade*beam*(.016*netAt(site,2.2)+.05*pow(max(0.,dot(reflection,sunIn)),10.));
    float strip=reflection.y-.55;
    glow+=high*(.05+.12*top)*pow(1.-facing,3.)+high*.16*exp(-22.*strip*strip)*open;
   #elif SPECIES==4
    float flank=(1.-smoothstep(.045,.14,abs(rest.y)))*(1.-tail);
    float wrap=smoothstep(-.72,.86,n.y);
    glow+=albedo*high*open*(.04+.14*wrap);
    // Reflect a narrow strip of sky as the spine rolls through the light.
    float strip=reflection.y-.48;
    float sheen=exp(-56.*strip*strip)*flank*open;
    glow+=high*sheen*(SILVER==1?.54:.16);
    #if SILVER
     glow+=flank*(.48*openWater(reflection)+beam*shade*.32*pow(max(0.,dot(reflection,sunIn)),56.));
     albedo*=.68;
    #endif
   #endif
   glow+=plankton(rest,distance(site,cameraPosition));
   gl_FragColor=immerse(albedo,n,site,glow,thin,shade,open);
 }`,
  })
  shader.userData.linear = true
  return shader
}
export const rigVertex = `
#include <common>
#include <skinning_pars_vertex>
varying vec3 site,axis,rest;
varying vec2 tex;
varying float tint;
void main(){
 #include <beginnormal_vertex>
 #include <skinbase_vertex>
 #include <skinnormal_vertex>
 #include <begin_vertex>
 #include <skinning_vertex>
 tex=uv; rest=position;tint=1.;
 site=(modelMatrix*vec4(transformed,1.)).xyz;
 axis=inverseTransformDirection(normalMatrix*objectNormal,viewMatrix);
 gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
}`
