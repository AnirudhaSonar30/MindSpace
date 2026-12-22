uniform float time,fade;
varying float piece;
varying vec3 local,eye;
float hash(vec2 p){
 vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
 a+=dot(a,a.yzx+33.33);
 return fract((a.x+a.y)*a.z);
}
float grain(vec2 p){
 vec2 f=fract(p),i=floor(p);
 f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
void main(){
 vec3 n=normalize(cross(dFdx(eye),dFdy(eye)));
 float sun=max(0.,dot(n,normalize(vec3(.39,1.,-.25))));
 float rim=pow(1.-abs(dot(n,normalize(eye))),3.);
 vec2 p=local.xy+vec2(.14,.71)*abs(local.z);
 float freckle=grain(382.*p);
 float mottling=grain(65.*p)*.59+freckle*.22+.19*grain(p*13.);
 float x=local.x,y=local.y;
 float jaw=.014-.03*smoothstep(.025,.19,x);
 float mask=1.-smoothstep(.167,.19,x);
 float pale=1.-smoothstep(-.066,-.041,y+.022*(mottling-.5));
 pale*=1.-smoothstep(.38,.74,x);
 float pleat=sin(478.*abs(local.z)/(1.+x*2.)+48.*x+12.*y);
 pale*=1.-.31*(1.-smoothstep(.24,.47,x))*(.5+.5*pleat);
 if(piece==1.) pale=.3+.63*smoothstep(.27,.64,mottling);
 if(piece==2.) pale=.2*smoothstep(.32,.63,mottling);
 vec3 base=mix(vec3(.038,.129,.19),vec3(.35,.64,.68),pale);
 base*=.72+.57*mottling;
 if(piece==0.){
   float scar=abs(y+.023*sin(16.*x)-.017+.001*freckle);
   base+=vec3(.105,.13,.13)*(1.-smoothstep(.0004,.002,scar))*smoothstep(.62,.85,grain(p*32.));
 }
 base*=1.-.77*mask*(1.-smoothstep(.0002,.0025,abs(y-jaw)));
 if(piece==4.)base=vec3(.003)+.35*smoothstep(.001,.004,y+.012);
 float web=grain(p*23.+vec2(time*.26,-time*.19))+.26*grain(63.*p-time*.25);
 float caustic=exp(-17.*abs(web-.65));
 vec3 col=base*(.56+sun)+vec3(.23,.73,.86)*(rim*.61+sun*.14+(.09+sun*.42)*caustic);
 col=mix(col+vec3(.018,.067,.088),vec3(.027,.227,.31),smoothstep(1.,14.,length(eye))*.83);
 gl_FragColor=vec4(col,fade);
}
