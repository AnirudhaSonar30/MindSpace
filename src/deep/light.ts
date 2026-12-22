// The sea seen from inside. Every material under water uses this one chunk, so
// sand, coral, turtles and fish all stand in the same light.
//
// Space: 1 unit = 1 metre, y up, the surface lies at y = SEA. Colours are linear
// and open-ended; the film grade at the end of the frame does the rest.
export const SEA = 2.9
// Width of one repeating tile of the light nets, the same as the middle waves.
export const TILE = 8.3

export const deepLight = /* glsl */ `
uniform float time,depth,night;
// How deep the eye is, as the short dive the colours were first tuned on: 0 .. 1.
uniform float deepness;
uniform vec3 sunIn,beam,wide,high,low,clarity;
// The small light a visitor carries: its colour and strength, and where it points.
uniform vec3 lamp,aimed;
uniform vec2 shift;
uniform sampler2D nets,shades,roofs;
uniform mat4 shadeFrom;uniform vec4 roofFrom;uniform float shaded;
const float SEA=${SEA.toFixed(2)};
float hash(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
// Endless water in one direction: bright above, blue ahead, dark below.
vec3 openWater(vec3 d){
  vec3 c=d.y>0.?mix(wide,high,smoothstep(0.,.85,d.y)):mix(wide,low,smoothstep(0.,.80,-d.y));
  float s=max(0.,dot(d,sunIn));
  return c*(1.+.55*s*s)+high*.35*pow(s,9.);
}
// The bright, drifting nets that waves focus on everything below them. 1 is the
// average, 0 the gaps between, and the threads reach 6 or more.
float netAt(vec3 site,float blur){
  float w=max(.05,SEA-site.y);
  vec2 q=site.xz+sunIn.xz*(w/sunIn.y)+shift;
  vec3 a=textureLod(nets,q/${TILE.toFixed(1)},blur).rgb;
  vec3 b=textureLod(nets,mat2(.8,.6,-.6,.8)*q/${(TILE * 1.31).toFixed(2)}+.37,blur+.4).rgb;
  a=mix(a,b,.38);
  return w<3.4?mix(a.r,a.g,clamp((w-1.4)/2.,0.,1.)):mix(a.g,a.b,clamp((w-3.4)/3.6,0.,1.));
}
// 1 in open light, 0 where coral or rock stands between this point and the sun.
float shadeAt(vec3 site,vec3 n){
  if(shaded<.5)return 1.;
  vec4 s=shadeFrom*vec4(site+n*.022,1.);vec3 p=s.xyz*.5+.5;
  float rim=min(min(p.x,1.-p.x),min(p.y,1.-p.y));
  if(rim<.002||p.z>1.)return 1.;
  float a=hash(gl_FragCoord.xy)*6.283,sum=0.;vec2 turn=vec2(cos(a),sin(a));
  for(int i=0;i<SHADE_TAPS;i++){
    float r=sqrt((float(i)+.5)/float(SHADE_TAPS)),t=float(i)*2.39996;
    vec2 o=vec2(cos(t),sin(t))*r;o=vec2(o.x*turn.x-o.y*turn.y,o.x*turn.y+o.y*turn.x);
    sum+=step(p.z-.0011,textureLod(shades,p.xy+o*.0034,0.).r);
  }
  return mix(1.,sum/float(SHADE_TAPS),smoothstep(.002,.05,rim));
}
// How much of the bright water above is hidden by things growing close by.
float opening(vec3 site){
  if(shaded<.5)return 1.;
  vec2 u=(site.xz-roofFrom.xy)*roofFrom.zw;
  float rim=min(min(u.x,1.-u.x),min(u.y,1.-u.y));
  if(rim<0.)return 1.;
  float a=max(0.,textureLod(roofs,u,3.).r-site.y)/.13,b=max(0.,textureLod(roofs,u,4.6).r-site.y)/.42;
  return mix(1.,1./(1.+.85*a+.75*b),smoothstep(0.,.05,rim));
}
// Water between the eye and this point. Above the surface only part of the way is wet.
float wetWay(vec3 site){
  float l=length(site-cameraPosition),over=cameraPosition.y-SEA;
  return over>0.?l*clamp((SEA-site.y)/(cameraPosition.y-site.y),0.,1.):l;
}
// Lamplight reaching a place, already thinned by the water on its way out.
vec3 lamplight(vec3 view,float way){
  float off=dot(view,aimed);
  return lamp*(.10*smoothstep(.35,.85,off)+.90*smoothstep(.80,.985,off))/(2.3+.36*way*way)*exp(-clarity*way);
}
// Lights a surface and carries its colour through the water to the eye.
//   albedo  its own colour      n     its normal, towards the light side
//   glow    light of its own    thin  0 solid .. 1 thin enough to glow when lit from behind
//   shade   1, or shadeAt()     open  1, or opening()
// The alpha tells the sunbeams how much water lies in front; leave it as it is.
vec4 immerse(vec3 albedo,vec3 n,vec3 site,vec3 glow,float thin,float shade,float open){
  vec3 view=site-cameraPosition;view/=length(view);
  float way=wetWay(site),lit=dot(n,sunIn);
  // Light falling across a steep face is spread thin, so its nets are drawn out and faint.
  float net=mix(1.,netAt(site,clamp(log2(1.+way*.16),0.,3.)),.35+.65*smoothstep(.2,.65,lit));
  float direct=mix(max(0.,lit),max(0.,lit*.62+.38),.16+.5*thin)+thin*.42*max(0.,-lit);
  vec3 sky=mix(low*.85+wide*.18,high*.80+wide*.45,n.y*.5+.5);
  // Pale sand throws warm light back up into the shadows.
  sky+=beam*vec3(.030,.026,.019)*(.5-.5*n.y)*(.4+.6*open);
  vec3 c=albedo*(beam*.3183*direct*shade*net+sky*mix(.22,1.,open));
  if(lamp.g>0.)c+=albedo*lamplight(view,way)*(.06+.94*max(0.,-dot(n,view))+.30*thin);
  c+=glow;
  vec3 keep=exp(-clarity*way);
  return vec4(c*keep+openWater(view)*(1.-keep),1.-exp(-way*.16));
}`
