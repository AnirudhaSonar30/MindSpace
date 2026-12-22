precision highp float;
uniform sampler2D colourMap,nearMap,shapeMap,cloudMap,grain;uniform float nearby;
uniform vec3 eye,sun;uniform mat3 view;uniform vec2 lens;
uniform float level,life,cover,youth,filling,time,starry;
// The first part of the story: how molten the rock is, how much dust still
// circles it, whether the real maps have arrived, and the stones that fall.
uniform float heat,dust,mapped,age;uniform vec4 hits[7];
varying vec2 st;
const float PI=3.14159265,SHELL=1.0016,TOP=1.032;
const vec4 BOX=vec4(-100.,-70.,110.,85.)*PI/180.,NEAR=vec4(-4.,32.,32.,58.)*PI/180.;
float hash(vec2 p){vec3 a=fract(p.xyx*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
// Smooth noise from one picture whose second channel is the next slice down.
float noise(vec3 p){
  vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  vec2 uv=i.xy+vec2(37.,17.)*i.z+f.xy,g=textureLod(grain,(uv+.5)/256.,0.).yx;
  return mix(g.x,g.y,f.z);
}
float fbm(vec3 p){return noise(p)*.52+noise(p*2.03+7.)*.27+noise(p*4.1+3.)*.14+noise(p*8.3)*.07;}
// Glowing rock, from dull red to nearly white.
vec3 ember(float k){k=max(k,0.);return vec3(1.,.235*k,.030*k*k)*k*k*k*1.7;}
float crack(float n){return 1.-abs(2.*n-1.);}
// Temperature of the young surface at one place. y tells how much is solid crust.
vec2 molten(vec3 p,float low){
  vec3 w=p*1.9+vec3(0.,time*.010,time*.014);
  vec3 bend=vec3(noise(w),noise(w.yzx+11.),noise(w.zxy+23.))-.5;
  vec3 q=p+bend*.42;
  float plates=fbm(q*3.7+3.),seams=crack(noise(q*7.3+bend*3.)),veins=crack(noise(q*17.+bend*5.)),hair=crack(noise(q*41.+bend*8.));
  float solid=smoothstep(heat*.66-.13,heat*.66+.06,plates+.10-.20*low+.16*(noise(q*23.)-.5));
  float open=.50+.62*fbm(q*9.+bend*4.+time*.02)+.46*pow(seams,4.)+.26*pow(veins,5.);
  float shut=.20*heat+smoothstep(0.,.5,heat)*(1.12*pow(seams,13.)+.80*pow(veins,14.)+.46*pow(hair,10.));
  float k=mix(open,shut,solid)*smoothstep(0.,.30,heat);
  for(int i=0;i<7;i++){
    float a=age-hits[i].w;if(a<0.||a>7.)continue;
    float s=.16+.13*fract(float(i)*.37+.2),d=acos(clamp(dot(p,hits[i].xyz),-1.,1.))+(noise(p*15.)-.5)*s*.35;
    k+=3.1*exp(-d*d/(s*s*.07)-a*2.7)+1.25*exp(-d*d/(s*s*.30)-a*.42);
    float front=s*(.35+2.1*(1.-exp(-a*1.3)));
    k+=1.15*exp(-pow((d-front)/(s*.13),2.)-a*1.5);
  }
  return vec2(k,solid);
}
vec2 lonlat(vec3 p){return vec2(atan(p.x,p.z),asin(clamp(p.y,-1.,1.)));}
vec2 place(vec2 ll,vec4 box){return (ll-box.xy)/(box.zw-box.xy);}
float strip(vec2 q,float i){q.x=abs(mod(q.x+1.,2.)-1.);return texture2D(shapeMap,vec2(q.x,(clamp(q.y,.003,.997)+2.-i)/3.)).r;}
vec3 east(vec3 p){return normalize(vec3(p.z,0.,-p.x)+1e-6);}
// Distance to a sphere round the centre: near and far, or negative when missed.
vec2 ball(vec3 o,vec3 d,float r){float b=dot(o,d),h=b*b-dot(o,o)+r*r;if(h<0.)return vec2(1e9,-1e9);h=sqrt(h);return vec2(-b-h,-b+h);}
// How much air sunlight crosses to reach a point. Follows C. Schueler's
// approximation of the Chapman function.
const float HR=.0046,HM=.0017;
float through(float r,float mu,float H){
  float X=r/H,c=sqrt(1.5708*X);
  if(mu>=0.)return H*exp((1.-r)/H)*c/((c-1.)*mu+1.);
  float s=sqrt(1.-mu*mu),X0=X*s;
  if(r*s<1.)return 1e3;
  return H*(2.*sqrt(1.5708*X0)*exp(1./H-X0)-exp((1.-r)/H)*c/((c-1.)*-mu+1.));
}
vec3 rayleigh(){return mix(vec3(.046,.108,.265),vec3(.058,.086,.135),youth)/HR;}
float mie(){return mix(.022,.055,youth)/HM;}
vec3 sunlight(vec3 p){
  float r=length(p),mu=dot(p,sun)/r;
  return exp(-rayleigh()*through(r,mu,HR)-mie()*1.1*through(r,mu,HM));
}
float clouds(vec3 p,float far){
  vec2 ll=lonlat(p);
  // Slow currents bend the weather; a young sky turns faster.
  float turn=time*(.0035+.010*youth);
  vec2 q=place(ll,BOX)+vec2(turn,0.);
  vec3 w=p*3.1;vec2 bend=vec2(noise(w+time*.05),noise(w.zxy-time*.045)+.02)-.5;
  q+=bend*(.004+.05*youth);
  q.x=abs(mod(q.x+1.,2.)-1.);
  float c=texture2D(cloudMap,clamp(q,.002,.998)).r*mapped;
  // Detail the satellite picture cannot hold appears as the camera closes in.
  float fine=smoothstep(.9,.06,far);
  if(fine>0.){float d=noise(p*310.)*.30+noise(p*700.+7.)*.28+noise(p*1500.)*.24+noise(p*3300.+3.)*.18;c=clamp(c*(1.+.35*fine)+(d-.5)*1.05*fine*smoothstep(.0,.32,c+.05),0.,1.);}
  if(youth>0.){
    float steam=fbm(p*vec3(5.,9.,5.)+vec3(bend*5.,time*.06));
    c=mix(c,max(c,smoothstep(.42,.80,steam+.2*c)),youth);
  }
  return clamp(c*cover*1.18-.03,0.,1.);
}
vec3 ground(vec3 p,vec3 ray,float far){
  vec2 ll=lonlat(p),q=place(ll,BOX);
  float e=mix(.5,strip(q,0.)*1.25,mapped),height=e<1.?(e-1.)*8000.:(e-1.)*(e-1.)*16.*6400.;
  vec2 slope=clamp(vec2(strip(q,1.),strip(q,2.))*2.-1.,-.97,.97);
  slope=.5*log((1.+slope)/(1.-slope))/22.;
  vec3 E=east(p),N=cross(p,E),n=normalize(p-mix(13.,17.,youth)*(slope.x*E+slope.y*N));
  vec2 m=vec2(abs(mod(q.x+1.,2.)-1.),clamp(q.y,.002,.998));
  vec3 map=texture2D(colourMap,m).rgb;
  vec2 z=place(ll,NEAR);vec2 inside=smoothstep(vec2(0.),vec2(.06),z)*smoothstep(vec2(1.),vec2(.94),z);
  map=mix(map,texture2D(nearMap,clamp(z,0.,1.)).rgb,inside.x*inside.y*nearby);
  map=pow(map,vec3(2.2));
  float grain=fbm(p*38.),lum=dot(map,vec3(.3,.55,.15)),land=smoothstep(-60.,60.,height);
  // Before there was water: dark basalt floors, rusted highlands.
  vec3 bare=mix(vec3(.055,.037,.030),vec3(.235,.135,.082),smoothstep(-5600.,-200.,height));
  bare=mix(bare,vec3(.40,.275,.185),smoothstep(300.,3600.,height));
  bare*=(.55+.9*grain)*mix(1.,.62+2.2*lum,land);
  float green=smoothstep(0.,.22,life*1.5-.28*grain-.42*smoothstep(.0,1.3,abs(ll.y))-.12);
  vec3 c=mix(bare,map*1.32+.004,green);
  vec3 fire=vec3(0.);
  if(heat>.003){
    vec2 m=molten(p,smoothstep(-1200.,-5600.,height)*mapped);
    c*=mix(1.,mix(.12,.34,grain),smoothstep(0.,.45,heat));
    fire=ember(m.x);
  }
  // Water finds the lowest places first.
  float depth=level-height+(filling>0.?(fbm(p*150.)-.5)*170.*filling:0.),wet=smoothstep(-40.,60.,depth);
  vec3 light=sunlight(p*1.0002);
  float mu=dot(n,sun),soft=dot(p,sun);
  vec3 half_=normalize(sun-ray);
  vec3 sea=mix(vec3(.010,.085,.105),vec3(.0022,.0125,.036),1.-exp(-max(depth,0.)/850.));
  sea=mix(sea,map*vec3(.36,.58,.76)+vec3(0.,.002,.004),life*.75);
  c=mix(c,sea,wet);
  float day=mix(max(0.,mu)*smoothstep(-.12,.10,soft),max(0.,soft),wet);
  vec3 col=c*(light*day*8.6/PI+vec3(.006,.0085,.013)*mix(1.,3.4,youth)+vec3(.05,.085,.15)*max(0.,soft+.12)*(1.-.5*youth));
  // Sun on water. The moving shoreline catches it too.
  float nh=max(0.,dot(p,half_)),calm=fbm(p*34.+7.);
  // Smooth water mirrors a small sun, ruffled water spreads it thin.
  col+=wet*light*max(0.,soft)*(.95*exp(-(1.-nh)*mix(5200.,1500.,calm))+.17*exp(-(1.-nh)*mix(420.,130.,calm)));
  float rim=smoothstep(-50.,10.,depth)*exp(-max(depth,0.)/95.)*filling;
  col+=rim*light*max(0.,soft+.05)*vec3(.50,.92,1.)*.62;
  return col+fire*(1.-wet);
}
// The disc of dust and stone the planet grew from, in a few thin sheets.
// Inner orbits run faster, so every clump is drawn out into a long curve.
const vec3 AXLE=vec3(.262,.951,.164);
vec4 disc(vec3 ray,float stop){
  float h=dot(eye,AXLE),v=dot(ray,AXLE);vec4 sum=vec4(0.);
  vec3 side=normalize(cross(AXLE,vec3(0.,0.,1.))),fore=cross(side,AXLE);
  float glare=pow(max(0.,dot(ray,sun)),5.);
  for(int i=0;i<5;i++){
    float lift=(v>0.?1.:-1.)*(float(i)-2.)*.030,t=(lift*1.35-h)/v;
    if(t<0.||t>stop)continue;
    vec3 x=eye+ray*t;vec2 p=vec2(dot(x,side),dot(x,fore));float r=length(p);
    if(r<1.12||r>11.)continue;
    float a=-(6.+time*.55)*pow(r,-1.5)*1.9,c=cos(a),s=sin(a);vec2 q=vec2(p.x*c-p.y*s,p.x*s+p.y*c);
    float broad=fbm(vec3(q*.85,lift*9.)),grooves=noise(vec3(r*19.,q/r*2.6)),grit=noise(vec3(q*21.,lift*70.+r*9.));
    float d=smoothstep(1.2,2.0,r)*exp(-max(0.,r-1.9)*.36)*smoothstep(10.,4.5,r);
    d*=smoothstep(.40,.86,broad*.86+grooves*.30)*(.25+1.2*grit*grit)*(.35+.65*smoothstep(.30,.62,noise(vec3(r*3.1,7.,lift*20.))));
    d*=dust*exp(-abs(float(i)-2.)*.45);
    if(d<.002)continue;
    // The planet's own shadow lies across the far side.
    float along=dot(x,sun),off=length(x-sun*along),lit=along<0.?smoothstep(.94,1.10,off):1.;
    vec3 light=lit*(mix(vec3(.95,.62,.40),vec3(.50,.56,.66),smoothstep(2.2,6.5,r))*(.075+1.5*glare))+ember(1.0)*heat*1.5/(r*r);
    // Larger stones catch the light one by one.
    vec2 cell=floor(q*26.),o=fract(q*26.)-.5;float big=step(.972,hash(cell+float(i)*31.));
    light*=1.+big*11.*smoothstep(.42,.05,length(o-.4*(vec2(hash(cell+3.),hash(cell+9.))-.5)));
    float alpha=1.-exp(-d*.95);
    sum+=vec4(light*alpha,alpha*.85)*(1.-sum.a);
  }
  return sum;
}
// Falling stones: a hot head and a long tail, drawn by how near the line of sight passes.
vec3 falling(vec3 ray,float stop){
  vec3 sum=vec3(0.);
  for(int i=0;i<7;i++){
    float a=hits[i].w-age;if(a<0.||a>1.1)continue;
    vec3 n=hits[i].xyz,across=normalize(cross(n,vec3(.3,1.,.2)+n.zxy));
    vec3 way=normalize(n+across*(.9+.5*fract(float(i)*.61))),head=n+way*a*2.3,tail=head+way*(.10+.75*smoothstep(1.1,.0,a));
    vec3 u=tail-head,w=eye-head;float uu=dot(u,u),ud=dot(u,ray),uw=dot(u,w),dw=dot(ray,w);
    float k=clamp((uw-ud*dw)/(uu-ud*ud),0.,1.),t=max(0.,k*ud-dw);if(t>stop)continue;
    float near=length(eye+ray*t-head-u*k),wide=.0042*(1.-.75*k)*(1.+.12*t);
    sum+=ember(2.1-1.5*k)*exp(-near*near/(wide*wide))*(1.-k)*smoothstep(1.1,.75,a)*2.+ember(1.4)*.05*(1.-k)*exp(-near/(wide*7.));
  }
  return sum;
}
void main(){
  vec2 s=(st*2.-1.)*lens;
  vec3 ray=normalize(view*vec3(s,1.));
  vec2 body=ball(eye,ray,1.),air=ball(eye,ray,TOP),veil=ball(eye,ray,SHELL);
  bool hit=body.x>0.&&body.x<1e8;
  vec3 col=vec3(0.);
  float jitter=hash(gl_FragCoord.xy);
  if(hit){
    vec3 p=eye+ray*body.x;float far=body.x;
    col=ground(normalize(p),ray,far);
    vec3 q=length(eye)>SHELL?normalize(eye+ray*veil.x):normalize(p);
    vec3 T=normalize(sun-q*dot(sun,q)+1e-5);
    // Shadow the clouds cast, then the clouds themselves.
    float shade=clouds(normalize(normalize(p)+T*.0022),far);
    col*=1.-.62*shade*smoothstep(-.05,.2,dot(q,sun));
    if(length(eye)>SHELL){
      float c=clouds(q,far),toward=clouds(normalize(q+T*mix(.0007,.0048,smoothstep(.05,1.5,far))),far);
      float mu=dot(q,sun),relief=clamp(1.+(c-toward)*mix(.95,1.5,smoothstep(.1,1.,far)),.35,1.45);
      vec3 light=sunlight(q*SHELL);
      vec3 white=mix(vec3(.80,.82,.84),vec3(.50,.40,.32),youth)*(light*8.6/PI*smoothstep(-.10,.75,mu)*relief*(.55+.55*c)+vec3(.06,.09,.15)*max(0.,mu+.15)+vec3(.003,.004,.006));
      // Steam above molten rock glows from below.
      white+=heat*ember(.95)*.45*(1.1-.8*c);
      col=mix(col,white,smoothstep(.02,.85,c)*.97);
    }
  }else{
    // Stars, sized in pixels, with a faint river of them across the dark.
    float river=exp(-pow(dot(ray,normalize(vec3(.35,.86,.37)))*3.2,2.));
    for(int k=0;k<2;k++){
      float grid=k==0?95.:210.;vec3 a=abs(ray);
      vec2 f=a.z>a.x&&a.z>a.y?ray.xy/a.z:a.x>a.y?ray.yz/a.x:ray.xz/a.y;
      vec2 cell=floor(f*grid),o=fract(f*grid)-.5;float seed=hash(cell+float(k)*17.+(a.z>a.x&&a.z>a.y?0.:a.x>a.y?91.:47.));
      vec2 c=.6*(vec2(hash(cell+3.1),hash(cell+8.7))-.5);float px=grid*fwidth(ray.x+ray.y)*.62+.012;
      float mag=pow(max(0.,seed-(k==0?.978:.925))/(k==0?.022:.075),4.)*(k==0?1.5:.14+.60*river);
      col+=starry*mag*smoothstep(px*1.5,px*.3,length(o-c))*mix(vec3(1.,.84,.70),vec3(.72,.85,1.),hash(cell+5.));
    }
    col+=starry*vec3(.0026,.0032,.0046)*river*(.4+1.2*fbm(ray*7.));
    float off=acos(clamp(dot(ray,sun),-1.,1.));
    col+=vec3(1.,.92,.80)*(60.*smoothstep(.0125,.0095,off)+.0040/(off*off*6.+.0035)+.011*exp(-off*5.));
  }
  // Single scattering through the air, sampled where it is thickest.
  if(air.y>0.){
    float a=max(air.x,0.),b=hit?body.x:air.y,mid=clamp(-dot(eye,ray),a,b);
    float mu=dot(ray,sun),pr=.0597*(1.+mu*mu),g=.78,pm=.1194*(1.-g*g)*(1.+mu*mu)/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
    vec3 sumR=vec3(0.),sumM=vec3(0.),T=vec3(1.);vec3 bR=rayleigh();float bM=mie(),before=a;
    float dR=0.,dM=0.;
    int count=hit?STEPS/2:STEPS;
    for(int i=0;i<STEPS;i++){
      if(i>=count)break;
      float u=(float(i)+1.)/float(count),t;
      if(hit)t=b-(b-a)*(1.-u)*(1.-u);
      else{float w=u*2.-1.;t=w<0.?mid-(mid-a)*w*w:mid+(b-mid)*w*w;}
      float ds=t-before,at=mix(before,t,.35+.3*jitter);before=t;
      vec3 p=eye+ray*at;float r=length(p),h=max(0.,r-1.),eR=exp(-h/HR)*ds,eM=exp(-h/HM)*ds;
      dR+=eR*.5;dM+=eM*.5;
      vec3 lit=sunlight(p)*exp(-bR*dR-bM*1.1*dM);
      dR+=eR*.5;dM+=eM*.5;
      sumR+=lit*eR;sumM+=lit*eM;
    }
    T=exp(-bR*dR-bM*1.1*dM);
    col=col*T+9.2*(sumR*bR*pr+sumM*bM*pm*mix(vec3(1.),vec3(1.,.82,.62),youth));
    // The air over a molten world is a furnace of its own.
    col+=heat*ember(.92)*(1.-exp(-dM*bM*.55))*.75;
  }
  if(age<9.){
    float stop=hit?body.x:1e9;
    col+=falling(ray,stop);
    if(dust>.003){vec4 d=disc(ray,stop);col=col*(1.-d.a)+d.rgb;}
  }
  gl_FragColor=vec4(min(col,vec3(40.)),1.);
}
