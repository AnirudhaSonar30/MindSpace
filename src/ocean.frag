uniform float presence,afterglow;
uniform vec4 paper;
uniform vec2 horizon;

uniform sampler2D sky;
uniform sampler2D curtains;
uniform sampler2D coast;
uniform sampler2D stars;
uniform float night;
uniform float yaw,bank,flight;

uniform sampler2D swell;
uniform vec2 resolution;
uniform float time,rain;
uniform vec3 berth;
uniform vec4 dream;
uniform sampler2D vision;
vec3 apparition(vec3 colour,vec2 screen,float amount){
  if(dream.w<=.001)return colour;
  vec2 st=(screen-dream.xy)/dream.z*vec2(.5,1.)+.5;
  if(any(greaterThan(abs(st-.5),vec2(.499))))return colour;
  vec4 body=textureLod(vision,st,0.);
  float edge=1.-smoothstep(.41,.499,max(abs(st.x-.5),abs(st.y-.5)));
  return colour+(body.rgb-colour*body.a)*(edge*amount*dream.w);
}

uniform float depth;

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
  for(int i=0;i<7;i++){
    s+=a*noise(p);
    p=p*2.15+7.3; a*=.52;
  }
  return s;
}
// Advect crossing wave bands at different speeds, filtering distant detail.
float water(vec2 p,float t,float footprint) {
  float h=0., a=.55;
  for(int i=0;i<6;i++){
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
  float pitch=.31*exp(-pow(abs(depth-.555)/.073,2.))+.42*exp(-pow(abs(depth-.784)/.068,2.));
  uv.y-=pitch*.62;
  vec2 q=vec2((uv.x-.67)*aspect-yaw*.62,uv.y-1.);
  float range=length(vec2(q.x*.82,q.y-.08));
  float fade=exp(-range*2.35-descent*.84);
  vec3 sea=mix(vec3(.004,.247,.32),vec3(.004,.021,.086),descent);
  sea+=vec3(.015,.94,1.02)*fade;
  // The light fans outward from beyond the upper edge of the frame.
  float angle=atan(q.x,.19-q.y);
  // A cool pool of scattered light behind the descending camera path.
  sea+=vec3(.014,.054,.11)*descent*exp(-3.8*length(q+vec2(.14,.54)));
  float beam=hills(vec2(angle*7.+t*.17,t*.23));
  float fine=hills(vec2(angle*31.-t*.19,3.+t*.34));
  float rays=pow(beam*.65+fine*.35,3.);
  sea+=vec3(.62,1.26,1.44)*rays*sqrt(fade);
  float up=uv.y-.57-.15*descent;
  if(up>0.){
    float z=(1.+descent)/(.035+up);
    vec2 p=vec2(q.x*z*3.,z*1.7);
    float h=water(p,t,z*z/resolution.y);
    float n=water(p+vec2(.07,.09),t,z*z/resolution.y);
    float sparkle=smoothstep(-.08,.24,h+1.2*(h-n));
    float strength=smoothstep(0.,.32,up)*exp(-descent);
    sea+=strength*(vec3(.24,.6,.63)*h+vec3(.9,1.,.91)*sparkle*fade*1.8);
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

vec3 sampleSea(vec2 p,float lod){
  vec3 field=textureLod(swell,p,lod).xyz-.5;
  vec3 fine=textureLod(swell,mat2(3.4,-1.5,1.5,3.4)*p+vec2(.13,time*.014),lod+1.86).xyz-.5;
  return field/vec3(1.15,1.55,1.55)+fine*vec3(.055,.24,.24);
}

// Position the same angular environment around the camera and each
// reflected ray. Keep the azimuth steady near the sun as clouds pass.
vec3 radiance(vec3 ray,float azimuth,float lod){
  float lon=mod(atan(ray.x,ray.z)-azimuth+3.14159265,6.2831853)-3.14159265;
  float lat=asin(clamp(ray.y,0.,1.));
  vec2 coord=vec2(.5+lon/6.283185,(.035+lat*.91)/1.178097);
  float cloudLayer=smoothstep(.05,.67,lat);
  coord.x+=.0175*sin(.039*time)*cloudLayer;
  coord.y+=.0035*cloudLayer*sin(37.6991*coord.x+.13*time);
  vec3 light=vec3(0.);
  if(night<1.){
    vec3 encoded=textureLod(sky,coord,lod).rgb;
    light=(exp2(encoded*8.5)-1.)*.125;
    // Cooler skylight, warm light confined to the channel.
    float blue=smoothstep(.025,.32,lat+.12*abs(lon));
    light*=mix(vec3(1.,1.08,1.09),vec3(.47,1.12,1.77),blue);
  }
  if(night>0.){
    vec2 starUV=vec2(.5+lon/6.283185,(.118+lat*.94)/1.178097);
    vec3 moon=(exp2(textureLod(stars,starUV,lod).rgb*8.5)-1.)*.125;
    moon*=vec3(.57,1.15,2.02);
    moon+=vec3(.053,.122,.27)*exp(-3.7*lat);
    vec3 polar=textureLod(curtains,vec2(.5+lon/3.14159,lat/.83),lod*.45).rgb;
    moon+=polar*(1.-smoothstep(1.18,1.57,abs(lon)))*(1.12-.56*exp(-6.*abs(lon)));
    light=mix(light,moon,night);
  }
  if(lat<.36){
    vec3 ridges=textureLod(coast,vec2(.5+lon/6.283185,.5),0.).rgb*.34;
    vec3 west=textureLod(coast,vec2(.5+(lon-.006)/6.283185,.5),0.).rgb*.34;
    vec3 east=textureLod(coast,vec2(.5+(lon+.006)/6.283185,.5),0.).rgb*.34;
    float blur=.0012+.00063*lod*lod;
    for(int i=0;i<3;i++){
      float d=float(i);
      float h=ridges[i]*(1.-.31*flight);
      if(h<=lat-blur||h<=0.)continue;
      float cover=smoothstep(lat-blur,lat+blur,h)*smoothstep(.0,.005,h);
      vec3 mist=mix(vec3(.28,.355,.44),vec3(.005,.018,.06),night);
      mist+=vec3(.74,.38,.13)*exp(-abs(lon)*2.6)*(1.-night);
      // Slanted strata, shadowed gullies and snow catching light above the haze.
      float drop=max(0.,h-lat);
      vec2 cliff=vec2(lon+.36*drop*sin(lon*37.),lat);
      float crag=noise(cliff*vec2(133.,39.));
      float seam=noise(cliff*vec2(461.,181.)+crag);
      float face=clamp(.48+(west[i]-east[i])*21.*sign(lon)+.62*(crag-.5)+.25*(seam-.5),0.,1.);
      float snow=smoothstep(.115,.168,lat+.063*(crag-.5)+.03*(seam-.5)-.045*d);
      vec3 stone=mix(vec3(.096,.143,.217),vec3(.61,.48,.415),face*face);
      stone=mix(stone,mix(vec3(.58,.68,.86),vec3(2.9,2.12,1.54),face),snow);
      stone*=mix(vec3(1.),vec3(.072,.14,.24),night);
      vec3 rock=mix(stone*exp(-.26*d),mist,clamp(.56-.21*d+.36*exp(-lat*29.),.12,.94));
      light=mix(light,rock,cover);
    }
  }
  if(rain>0.){
    float overcast=dot(light,vec3(.2,.68,.12));
    vec3 veil=mix(vec3(.23,.49,.68),vec3(.04,.087,.17),night);
    light=mix(light,veil*(.84+1.2*overcast/(1.+overcast*.42)),rain*.88);
  }
  return light;
}
vec3 film(vec3 light){
  light*=vec3(.349,.293,.278);
  vec3 mapped=light*(2.51*light+.03)/(light*(2.43*light+.59)+.14);
  vec3 colour=pow(max(mapped,vec3(0.)),vec3(.57));
  colour+=vec3(.006,.029,.048)*(1.-colour.r);
  return colour;
}
// A cutter on a slow tack. The hull and its reflection share the same
// bearing, roll and sail trim. Units are mast heights above the water.
uniform sampler2D vessel;
vec3 cutter(vec3 base,vec2 pixel,float heading,float aspect,float approach,vec2 rippleSlope){
  if(max(presence,flight)>.998)return base;
  float bearing=horizon.x+berth.x;
  float size=berth.y;
  float spread=cos(bearing);
  if(spread<.25)return base;
  size/=spread;
  vec2 q=vec2((pixel.x-tan(bearing))*spread,pixel.y-berth.z/spread)/size;
  bool reflected=q.y<0.;
  if(reflected){
    q.y=-q.y;
    q+=rippleSlope*vec2(1.7,5.3)*smoothstep(0.,.64,q.y);
  }
  if(abs(q.x)>.78||q.y>1.26||q.y<-.05)return base;
  vec2 st=(q+vec2(.75,.25))/1.5;
  float level=max(.0,log2(283./(resolution.y*size)));
  vec4 hull=textureLod(vessel,st,level+(reflected?.52:0.));
  vec3 c=base*(1.-hull.a)+hull.rgb*mix(vec3(1.),vec3(.63,.77,.85),rain);
  float lamp=length(q-vec2(.298,.135));
  c+=vec3(1.,.59,.21)*(.59*exp(-lamp*18.)+1.2*exp(-lamp*79.))*(.31+night);
  float wash=exp(-abs(q.y+.003)*63.)*smoothstep(.22,.43,abs(q.x))*(1.-smoothstep(.44,.73,abs(q.x)));
  c+=vec3(.23,.47,.62)*wash*(.35+.46*noise(q*50.+time));
  return mix(base,c,(1.-flight)*(1.-presence)*(reflected?.58*exp(-1.9*q.y):.96));
}

// A drop expands in coordinates fixed to the sea. Perturb the reflected
// ray too, so the rings borrow their colour from what is above them.
vec2 drops(vec2 site,float t){
  vec2 grid=site*2.5;
  vec2 cell=floor(grid);
  float phase=t+hash(cell);
  float age=fract(phase);
  vec2 seed=cell+floor(phase)*.73;
  vec2 d=fract(grid)-.5+.27*(vec2(hash(seed),hash(seed+8.))-.5);
  float r=length(d);
  float f=r-.34*age;
  float rim=exp(-1900.*f*f)*sin(85.*f);
  return d/(.001+r)*rim*(1.-age)*smoothstep(.0,.08,age);
}
float shower(vec2 p,float t,float scale){
  vec2 st=vec2(p.x-.135*p.y,p.y)*vec2(89.,4.1)*scale;
  float lane=hash(vec2(floor(st.x),scale));
  st.y+=t*(3.2+1.6*lane)*scale+lane*37.;
  vec2 jitter=vec2(hash(floor(st)),hash(floor(st)+2.3));
  vec2 d=fract(st)-.15-.7*jitter;
  return smoothstep(.65,.97,lane)*exp(-d.x*d.x*160.-d.y*d.y*620.);
}
#ifdef PROJECTED_WATER
varying vec2 waterSite;
varying vec3 groundswell;
varying float distanceAlong,wakeGlow;
vec3 oceanLight(vec2 uv,float azimuth,float v,float aspect,float approach){
  float z=distanceAlong;
  vec2 p=waterSite/16.;
  vec2 footprint=max(abs(dFdx(p)),abs(dFdy(p)));
  float lod=clamp(log2(478.*max(footprint.x,footprint.y)),.5,8.);
  vec3 wave=sampleSea(p,lod);
  float co=cos(horizon.x),si=sin(horizon.x);
  vec2 slope=wave.yz*1.09+groundswell.yz;
  // Fine crosswind capillaries are filtered before they reach the horizon.
  vec2 fine=mat2(7.,4.,-4.,7.)*p+vec2(.006,-.018)*time;
  slope+=(textureLod(swell,fine,lod+3.).yz-.5)*.093;
  slope=mat2(co,-si,si,co)*slope*(.19+.75*(1.-smoothstep(1.,33.,z)));
  if(rain>.001 && z<16.){
    vec2 rings=drops(waterSite,time*1.28)+drops(waterSite*1.27+19.,time*1.52);
    slope+=rain*.29*rings*(1.-smoothstep(4.,16.,z));
  }
  wave.x+=.29*groundswell.x;
  float wake=min(1.,wakeGlow);
  vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
  vec3 view=normalize(vec3((uv.x-.5)*aspect,-v,1.));
  vec3 refl=reflect(view,n);
  float grazing=clamp(-dot(n,view),0.,1.);
  float fresnel=.021+.979*pow(1.-grazing,5.);
  float detail=clamp(lod+2.25,3.25,5.15);
  vec3 reflection=radiance(vec3(refl.x,abs(refl.y),refl.z),azimuth,detail);

  // Grazing backlight passes through the thin crests. Small capillary
  // highlights pick out the path from the solar disc to the observer.
  float crest=smoothstep(.018,.182,wave.x);
  float alignment=atan(refl.x,refl.z)-azimuth;
  float sunPath=exp(-22.*alignment*alignment);
  float glint=exp(-540.*(alignment*alignment+pow(abs(refl.y-.067),2.)));
  reflection+=mix(vec3(11.,6.5,2.7),vec3(1.23,1.84,2.4),night)*glint;
  vec3 scattered=vec3(.008,.134,.206)*(.64+smoothstep(-.14,.24,wave.x));
  scattered+=vec3(.008,.27,.224)*crest*(.51+sunPath)*(1.-night*.78);
  vec3 waterColour=mix(scattered,reflection,fresnel);
  float breakage=smoothstep(.104,.34,wave.x+.49*slope.y);
  float froth=0.;
  if(breakage>.001&&z<21.){
    vec2 drift=p*117.+vec2(time*.38,time*1.73);
    float lace=noise(drift)+.54*noise(drift*2.63+time*.32);
    froth=breakage*smoothstep(.81,1.27,lace)*smoothstep(.0,.16,v);
    waterColour=mix(waterColour,mix(vec3(.87,1.19,1.25),vec3(.03,.38,.48),night),froth*.67);
  }
  vec3 haze=waterColour;
  if(v<.12)haze=radiance(normalize(vec3(view.x,0.,view.z)),azimuth,2.);
  vec3 result=film(mix(waterColour,haze,.78*exp(-v*88.)));
    if(night>.0){
      // Moonlit plankton in the breaking crests and wakes.
      float fleck=noise(p*418.+time*.21);
      float foam=smoothstep(.08,.27,wave.x+.28*slope.y+.055*fleck);
      float sparks=smoothstep(.74,.93,fleck);
      result+=vec3(.04,.8,1.)*night*(foam*(.12+sparks*.64)+wake*(.32+sparks))*
        smoothstep(.0,.18,v);
    }
    if(paper.w>0.){
      vec2 d=vec2((uv.x-.5)*aspect*z,z)-paper.xy;
      float shimmer=noise(p*133.+time*.24);
      float gleam=exp(-abs(d.x+slope.x*.62)*4.6-abs(d.y+.34)*2.1);
      float shade=exp(-dot(d*vec2(1.9,4.),d*vec2(1.9,4.)));
      result*=1.-paper.w*.52*shade;
      result+=paper.w*mix(vec3(1.,.68,.32),vec3(.42,.74,1.),night)*gleam*.65*(.37+shimmer);
    }
    if(afterglow>0.){
      vec2 gap=vec2((uv.x-.5)*aspect,uv.y-horizon.y)-paper.xz/paper.y;
      float light=exp(-length(gap*vec2(26.,98.)));
      float dust=smoothstep(.58,.91,noise(p*127.+time*.28));
      result+=mix(vec3(1.,.66,.3),vec3(.35,.81,1.),night)*afterglow*light*(.53+2.8*dust);
    }
    if(dream.w>.001){
      vec2 reflectionSite=vec2((uv.x-.5)*aspect,horizon.y+v)+slope*vec2(-.43,.79);
      result=apparition(result,reflectionSite,.41*(1.-smoothstep(.3,.54,v)));
    }
    result+=presence*wake*vec3(.36,.29,.19)*(1.-night);
    return cutter(result,vec2((uv.x-.5)*aspect,-v),azimuth,aspect,approach,slope);

}

#endif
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
  float aspect=resolution.x/resolution.y;
  float x=(uv.x-.5)*aspect;
  float t=time*.22;
  float approach=smoothstep(.015,.46,depth);
  float y=uv.y-horizon.y-bank*x;
  float azimuth=mod(horizon.x+atan(.185*aspect)+3.14159265,6.2831853)-3.14159265;
  float line=mix(-.1,1.12,smoothstep(.19,.558,depth));
  if(depth>.17 && depth<.59){
    vec3 face=sampleSea(vec2(x*.21,.18+.014*time),1.5);
    float wave=.26*face.x+.008*face.y+.012*sin(x*9.-t);
    line+=(wave+.027*sin(x*4.2+t*1.9))*(1.-smoothstep(.48,.55,depth));
  }
  float edgeDistance=uv.y-line;
  float lens=exp(-abs(edgeDistance)*39.);
  float bend=.5-noise(vec2(x*34.+t,edgeDistance*95.-t));
  y+=lens*(.028+.03*bend);
  x+=lens*.045*bend;
  vec3 col=vec3(0.);
  #ifdef PROJECTED_WATER
    if(edgeDistance<=-.012)discard;
    col=oceanLight(uv,azimuth,max(.0001,-y),aspect,approach);
  #else
    if(edgeDistance>-.012){
      vec3 ray=normalize(vec3(x,max(y,0.),1.));
      vec3 cloud=radiance(ray,azimuth,0.);
      float high=smoothstep(.04,.49,y);
      cloud*=mix(vec3(1.),vec3(.38,.52,.68),high);
      col=cutter(apparition(film(cloud),vec2(x,uv.y),.98),vec2(x,y),azimuth,aspect,approach,vec2(0.));
      col+=(1.-night)*vec3(.21,.085,.032)*exp(-5.2*length(vec2(atan(x)-azimuth,y-.05)));
    }
  #endif
  if(edgeDistance>-.012){
    // Sea mist softens the distant boundary and picks up the sun shaft.
    float sun=exp(-5.*abs(atan(x)-azimuth));
    vec3 haze=vec3(.48,.52,.6)+vec3(.62,.34,.059)*sun;
    haze=mix(haze,vec3(.13,.205,.305)+sun*vec3(.11,.13,.18),night);
    float shore=textureLod(coast,vec2(.5+(atan(x)-azimuth)/6.283185,.5),0.).r;
    col=mix(col,haze,mix(.46,.055,smoothstep(.0,.07,shore))*exp(-abs(y)*58.));
  }
  if(edgeDistance<.012){
    vec3 deep=below(uv+vec2(.035*bend,-.06)*lens,aspect,t);
    deep=bubbles(deep,uv,aspect,t,-edgeDistance);
    float scattering=exp(-abs(edgeDistance)*12.);
    deep+=vec3(.25,.32,.17)*scattering*exp(-4.*abs(x-azimuth));
    deep*=mix(vec3(1.),vec3(.56,.57,.82),night);
    deep+=vec3(.05,.29,.32)*lens*(.65+bend);
    col=mix(deep,col,smoothstep(-.012,.012,edgeDistance));
    col+=vec3(.12,.17,.16)*exp(-abs(edgeDistance)*180.)*(.73+bend);
    col*=1.-.25*exp(-abs(edgeDistance+.012)*143.);
    col+=vec3(.045,.084,.071)*exp(-abs(edgeDistance+.022)*93.);
  }
  if(rain>0. && depth<.53){
    vec2 plane=vec2(x,y);
    float fall=shower(plane,time,1.)+.65*shower(plane+1.4,time,1.87);
    col+=vec3(.66,.89,1.)*fall*rain*.31*(1.-smoothstep(.12,.53,depth));
  }
  col*=1.-.22*length(uv-.5);
  col+=(hash(gl_FragCoord.xy)-.5)*.026;
  gl_FragColor=vec4(col,1.);
}
