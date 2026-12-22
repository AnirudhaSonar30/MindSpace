// The passage between air and water. Drawn over the finished surface picture:
// clear above the moving waterline, and the sunlit water column below it.
uniform vec2 resolution;
uniform float time,depth,night,yaw;
float hash(vec2 p) {
  vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float noise(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float hills(vec2 p) {
  float s=0.,a=.52;
  for(int i=0;i<4;i++){
    s+=a*noise(p);
    p=p*2.15+7.3; a*=.52;
  }
  return s;
}
// Advect crossing wave bands at different speeds, filtering distant detail.
float water(vec2 p,float t,float footprint) {
  float h=0., a=.55;
  for(int i=0;i<5;i++){
    float n=noise(p+vec2(t*.28,t));
    h+=a*(n-.5)*(1.-smoothstep(.5,2.,footprint));
    p=mat2(1.98,.29,-.29,1.98)*p+2.*n;
    t*=-1.21; a*=.62; footprint*=2.;
  }
  return h;
}
// Looking up through a moving surface. Project each view ray onto the
// underside of the waves, then attenuate light along the water column.
vec3 below(vec2 uv,float aspect,float t){
  float descent=smoothstep(.48,1.,depth);
  float pitch=.39*exp(-pow(abs(depth-.555)/.073,2.))+.36*exp(-pow(abs(depth-.784)/.068,2.));
  uv.y-=pitch*.62;
  // Match the surface day/moon bearings. Snell refraction compresses the
  // horizontal component of the incident light at the air-water boundary.
  vec3 sun=normalize(mix(vec3(.55,.62,.56),vec3(.36,.30,-.88),night));
  vec2 tangent=sun.xz/1.333;
  float slope=dot(tangent,vec2(cos(yaw),-sin(yaw)))/sqrt(1.-dot(tangent,tangent));
  vec2 q=vec2((uv.x-.5)*aspect-.44*slope,uv.y-1.);
  float range=length(vec2(q.x*.82,q.y-.08));
  float fade=exp(-range*2.35-descent*.84);
  vec3 sea=mix(vec3(.045,.455,.54),vec3(.004,.021,.086),descent);
  sea+=vec3(.22,.69,.66)*fade;
  // The light fans outward from beyond the upper edge of the frame.
  float angle=atan(q.x,.19-q.y);
  // A cool pool of scattered light behind the descending camera path.
  sea+=vec3(.014,.054,.11)*descent*exp(-3.8*length(q+vec2(.14,.54)));
  float beam=hills(vec2(angle*7.+t*.17,t*.23));
  float fine=hills(vec2(angle*31.-t*.19,3.+t*.34));
  float rays=pow(beam*.65+fine*.35,3.);
  sea+=vec3(.75,.97,.98)*rays*sqrt(fade);
  float up=uv.y-.57-.15*descent;
  if(up>0.){
    float z=(1.+descent)/(.035+up);
    vec2 p=vec2(q.x*z*3.,z*1.7);
    float h=water(p,t,z*z/resolution.y);
    float n=water(p+vec2(.07,.09),t,z*z/resolution.y);
    float sparkle=smoothstep(-.16,.40,h+1.2*(h-n));
    float strength=smoothstep(0.,.32,up)*exp(-descent);
    sea+=strength*(vec3(.24,.6,.63)*h+vec3(.9,1.,.91)*sparkle*sparkle*fade*1.25);
  }
  // Suspended particles move past the viewer at different rates.
  for(int i=0;i<4;i++){
    float k=float(i);
    vec2 p=q*(8.+6.*k);
    p.y-=depth*(18.-k*4.)+t*(.5-.09*k);
    p.x+=.3*sin(p.y*.34+t*.32+k);
    vec2 cell=floor(p);
    float seed=hash(cell);
    vec2 offset=fract(p)-.18-.64*vec2(seed,hash(cell+9.));
    float r2=dot(offset,offset);
    sea+=vec3(.58,.88,1.)*smoothstep(.86,1.,seed)*(.19+fade)*
      (exp(-r2*1700.)+.12*exp(-r2*145.));
  }
  return sea;
}

// Refractive microbubbles, kept in the upper water column. The bright
// crescent and darker core rotate with the relative view direction.
vec3 bubbles(vec3 colour,vec2 uv,float aspect,float t,float edge){
  float fade=smoothstep(.24,.4,depth)*(1.-smoothstep(.58,.76,depth));
  if(fade<=.0)return colour;
  for(int i=0;i<3;i++){
    float k=float(i);
    vec2 p=vec2(uv.x*aspect,uv.y)*(8.+k*8.);
    p.y-=t*(3.7+k*.27)+depth*6.;
    p.x+=sin(p.y*.58+t)*.19;
    vec2 cell=floor(p);
    float id=hash(cell);
    if(id<.89)continue;
    vec2 q=fract(p)-vec2(.24+.5*hash(cell+2.),.24+.48*hash(cell+13.));
    float r=length(q)/(.021+.065*hash(cell+32.));
    float sheen=exp(-abs(r-.88)*8.)*(.15+smoothstep(.0,.039,q.y)*.5);
    float mask=fade*smoothstep(0.,.08,edge);
    colour+=mask*(vec3(.59,.91,1.)*sheen-colour*.28*(1.-smoothstep(.69,.99,r)));
  }
  return colour;
}


void main(){
  vec2 uv=gl_FragCoord.xy/resolution;
  float aspect=resolution.x/resolution.y,x=(uv.x-.5)*aspect,t=time*.22;
  // The meniscus climbs the lens with the same slow swell that carries it.
  float line=mix(-.14,1.14,smoothstep(.19,.558,depth));
  float calm=1.-smoothstep(.48,.55,depth);
  line+=calm*(.034*sin(x*2.3+time*.83)+.017*sin(x*5.1-time*1.21)+.007*sin(x*13.+time*2.3)+.012*(noise(vec2(x*7.,time*.9))-.5));
  float edge=uv.y-line;
  if(edge>.05)discard;
  float lens=exp(-abs(edge)*39.),bend=.5-noise(vec2(x*34.+t,edge*95.-t));
  vec3 deep=below(uv+vec2(.035*bend,-.06)*lens,aspect,t);
  deep=bubbles(deep,uv,aspect,t,-edge);
  deep+=vec3(.09,.22,.18)*exp(-abs(edge)*9.)*(1.-night);
  deep=mix(deep,vec3(.03,.31,.395)+deep*.32,1.-smoothstep(.25,.52,depth));
  deep*=mix(vec3(1.),vec3(.56,.57,.82),night);
  float rim=exp(-abs(edge+.004)*260.)*(.6+bend);
  deep+=vec3(.42,.56,.56)*rim*mix(1.,.3,night);
  deep*=1.-.34*exp(-abs(edge+.02)*120.);
  deep*=1.-.22*length(uv-.5);
  deep+=(hash(gl_FragCoord.xy)-.5)*.02;
  // A thin dark film of water hangs just above the line.
  float film=exp(-max(edge,0.)*150.)*step(0.,edge);
  float body=1.-smoothstep(-.0022,.0022,edge);
  gl_FragColor=vec4(mix(vec3(.01,.10,.13),deep,body),max(body,film*.55));
}
