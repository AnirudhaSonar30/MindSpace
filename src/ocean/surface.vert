// Project a logarithmic grid around the camera. Unlike a height lookup
// along a single screen ray, nearer crests can hide the troughs behind them.
uniform vec2 horizon,resolution;
uniform vec3 observer;
uniform float time,depth,bank;
uniform sampler2D swell;
varying vec2 waterSite;
varying vec3 groundswell;
varying float distanceAlong,wakeGlow;
uniform float ringActivity;
uniform vec4 impulses[14];

void train(vec2 k,float a,float speed,inout vec3 sum){
  float phase=dot(k,waterSite)+speed*time;
  float s=sin(phase),c=cos(phase);
  sum+=a*vec3(s+.11*(s*s-c*c),k*c*(1.+.44*s));
}
void main(){
  float z=.16*exp(9.42*uv.y);
  float x=position.x*.502*resolution.x/resolution.y;
  float co=cos(horizon.x),si=sin(horizon.x);
  mat2 turn=mat2(co,si,-si,co);
  waterSite=observer.xy+turn*vec2(x,1.)*z;
  vec3 broad=vec3(0.);
  train(vec2(.184,.29),.29,1.17,broad);
  train(vec2(-.306,.48),.185,1.58,broad);
  train(vec2(.432,.146),.105,1.41,broad);
  wakeGlow=0.;
  if(ringActivity>.5){
    for(int j=0;j<14;j++){
      vec4 hit=impulses[j];
      float age=time-hit.z;
      if(age>=5.)continue;
      vec2 d=waterSite-hit.xy;
      float r2=dot(d,d);
      if(r2>36.)continue;
      float radius=sqrt(r2+.00001);
      float f=radius-age*.96;
      float envelope=hit.w*exp(-age*.75-11.*f*f)*smoothstep(.0,.125,age);
      float phase=f*24.+age*3.1;
      float cycle=sin(phase);
      broad.x+=envelope*.026*cycle;
      broad.yz+=d/radius*envelope*.026*(24.*cos(phase)-22.*f*cycle);
      wakeGlow+=envelope*(.58+.42*cycle);
    }
  }
  float fade=1.-smoothstep(42.,285.,z);
  groundswell=broad*fade;
  float mip=max(0.,log2(z*.24));
  vec3 field=textureLod(swell,waterSite/16.,mip).rgb-.5;
  float h=(field.x/1.15*1.38+groundswell.x)*fade;
  float height=h-observer.z;
  distanceAlong=z;
  gl_Position=vec4(x*2.*resolution.y/resolution.x*z,(2.*(horizon.y+bank*x)-1.)*z+2.*height,z-.21,z);
}
