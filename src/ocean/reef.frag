uniform float night,reveal;
uniform vec3 tap;
varying vec4 clipSite;
uniform float time;
uniform float depth;
varying vec3 site;
varying vec2 st;
varying float variant;
float hash(vec2 p){
 vec3 p3=fract(p.xyx*.1031);
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);
 f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float caustic(vec2 p){
 float t=time*.54;
 vec2 point=p+vec2(.35*sin(p.y*2.71+t),.25*cos(p.x*2.15-t));
 float edge=1.;
 for(int i=0;i<3;i++){
   point=mat2(1.51,.72,-.72,1.51)*point;
   edge=min(edge,abs(sin(point.x+t)+cos(point.y-t*.81)));
   t*=-1.33;
 }
 return exp(-edge*13.);
}
void main(){
 float dist=distance(cameraPosition,site);
 vec3 n=normalize(cross(dFdx(site),dFdy(site)));
 float up=clamp(n.y*.83+.17,0.,1.);
 float deep=smoothstep(.75,1.,depth);
 float topLight=exp(.062*min(site.y,0.));
 vec2 q=site.xz+site.y*vec2(-.54,-.55);
 float light=caustic(q*1.38);
 float pool=.65+.35*sin(q.x*1.8+q.y*.58+time*.42);
 vec3 colour;
 #if KIND==2
   float edge=smoothstep(.32,.5,abs(st.x-.5));
   colour=mix(vec3(.008,.055,.065),vec3(.047,.35,.234),st.y);
   colour+=vec3(.28,.24,.043)*(variant*variant)*st.y;
   colour*=.45+.62*abs(n.y)+.28*edge+.14*light;
   colour+=vec3(.018,.068,.06)*exp(-abs(st.x-.5)*44.);
 #elif KIND>=3
   float ridge=sin(51.*site.x+3.5*sin(site.z*27.)+5.*sin(site.y*19.+site.x*9.));
   #if KIND==3
    colour=mix(vec3(.78,.28,.15),vec3(.92,.61,.31),variant);
    colour+=vec3(.28,.34,.27)*(1.-smoothstep(.05,.33,abs(st.y-.5)));
   #elif KIND==4
    colour=mix(vec3(.28,.46,.26),vec3(.86,.73,.32),variant)*(.59+.41*smoothstep(-.65,.22,ridge));
   #else
    colour=mix(vec3(.92,.33,.26),vec3(1.,.84,.62),st.y*st.y);
   #endif
   colour*=.43+.52*up+.14*hash(floor(site.xz*154.))+.44*light;
 #else
   vec2 slice=site.xz+site.y*vec2(.82,.65);
   float grain=noise(slice*45.)*.33+noise(slice*13.)*.39+noise(slice*3.)*.28;
   float sand=1.-smoothstep(.34,3.35,abs(site.x));
   grain+=.15*noise(site.yz*73.)+.1*noise(site.xy*128.)-.125;
   float ripple=.5+.5*sin(29.*site.z+4.*sin(site.x*2.8)+4.*noise(site.xz));
   #if KIND==1
     sand=0.;
     grain+=.16*variant;
   #endif
   vec3 stone=mix(vec3(.06,.14,.15),vec3(.45,.53,.36),smoothstep(.21,.74,grain)*up);
   colour=mix(stone,vec3(.83,.86,.72)*(.59+.24*grain+.17*ripple),sand);
   colour+=vec3(.18,.36,.32)*light*pool*up*(.4+sand*.72);
   colour*=.5+.5*up;
 #endif
 colour*=topLight*(1.28-.75*deep);
 colour+=vec3(.009,.059,.083)*(.65+pool);
 colour+=vec3(.041,.43,.55)*light*abs(n.y)*deep*.36;
 float fog=1.-exp(-.011*dist*dist);
 vec3 ambient=mix(vec3(.053,.49,.58),vec3(.011,.088,.17),deep);
 colour=mix(colour,ambient*(.69+pool*.31),fog);
 colour*=mix(vec3(1.),vec3(.36,.52,.78),night);
 #if KIND==2
   float dots=smoothstep(.82,.99,noise(vec2(st.x*4.,st.y*88.+variant*12.)));
   float pulse=.5+.5*sin(time*1.34+site.x*1.7+site.z*1.1-2.*site.y);
   colour+=night*vec3(.051,.68,.61)*st.y*(.16+dots)*pulse;
 #else
   if(night>.001){
     vec2 poolUV=site.xz+site.y*.37;
     float pulse=noise(poolUV*1.9+time*.22);
     float glow=smoothstep(.77,.97,noise(poolUV*71.));
     colour+=vec3(.04,.75,.96)*night*glow*pow(pulse,3.)*(1.-fog);
   }
 #endif
 float alpha=smoothstep(.46,.555,depth)*(1.-smoothstep(10.,19.,dist));
 float age=time-tap.z;
 if(age>=0.&&age<2.4){
   vec2 delta=.5+.5*clipSite.xy/clipSite.w-tap.xy;
   float radius=length(delta);
   float wave=exp(-abs(radius-.14*sqrt(age))*103.);
   float puff=exp(-radius*radius*195.)*noise(site.xz*31.-age);
   colour+=vec3(.44,.57,.41)*(wave*.46+puff)*sin(age*1.309);
 }
 gl_FragColor=vec4(colour,alpha*reveal);
}
