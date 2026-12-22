uniform float time,fade;
varying float kind;
varying vec3 local,eye;

float hash(vec2 p){
  vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
// Distance to the nearer two scute centres. Stagger the rows either
// side of the dorsal ridge, then break up the smaller scales on the skin.
vec3 plates(vec2 p,float jitter){
  float first=8.,second=8.,id=0.;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
    vec2 c=floor(p)+vec2(float(i),float(j));
    float seed=hash(c);
    vec2 q=c+vec2(.49*mod(c.y,2.),0.)+jitter*(vec2(seed,hash(c+42.))-.5)-p;
    float d=dot(q,q);
    if(d<first){second=first;first=d;id=seed;}else second=min(second,d);
  }
  return vec3(sqrt(second)-sqrt(first),sqrt(first),id);
}
void main(){
  vec3 n=normalize(cross(dFdx(eye),dFdy(eye)));
  float light=max(0.,dot(n,normalize(vec3(.31,.97,.27))));
  float rim=pow(1.-abs(dot(n,normalize(eye))),3.);
  vec2 uv=local.xz+local.y*vec2(.12,.5);
  float fleck=hash(floor(uv*322.));
  vec3 colour;
  if(kind<.5){
    vec3 cell=plates(local.xz*vec2(5.2,6.7),.11);
    float stria=sin(cell.y*105.+sin(uv.x*64.)+.55*fleck)*(1.-smoothstep(.013,.06,fwidth(cell.y)));
    colour=mix(vec3(.19,.21,.095),vec3(.51,.33,.135),cell.z*.64+.13*stria+.14*sin(uv.x*29.)*cos(uv.y*42.));
    colour*=.56+.54*smoothstep(.018,.113,cell.x);
    colour+=vec3(.18,.135,.058)*(1.-smoothstep(.007,.044,cell.x));
    colour=mix(vec3(.84,.75,.52),colour,smoothstep(-.012,.013,local.y));
  }else{
    vec3 cells=plates(uv*vec2(23.,26.),.56);
    colour=mix(vec3(.155,.203,.104),vec3(.6,.56,.38),1.-smoothstep(.02,.14,cells.x));
    colour+=.21*cells.z+.05*fleck; colour*=.88+.12*smoothstep(.04,.23,cells.y);
    if(kind==2.)colour=mix(vec3(.58,.51,.32),colour,smoothstep(.025,.07,local.y));
    if(kind==3.)colour=vec3(.015,.021,.019)+vec3(.86)*pow(max(n.y,0.),12.);
  }
  float band=sin(15.*uv.x+time*.84+sin(13.*uv.y+time*.74))+cos(17.*uv.y-.75*time+sin(10.*uv.x));
  float pool=exp(-7.*abs(band));
  vec3 c=colour*vec3(.72,1.,.89)*(.41+.64*light+.09*fleck);
  c+=vec3(.14,.42,.46)*.23*rim+colour*vec3(1.5,1.6,1.25)*pool*light*.8;
  gl_FragColor=vec4(mix(c,vec3(.053,.49,.58),.13+.72*smoothstep(3.,10.,length(eye))),fade);
}
