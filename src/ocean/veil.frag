precision highp float;
// Cloud that the camera falls through. Marched at low resolution.
uniform sampler2D grain;uniform mat3 view;uniform vec2 lens;uniform vec3 sun,at;uniform float thick,glow;
varying vec2 st;
float noise(vec3 x){vec3 p=floor(x),f=fract(x);f=f*f*(3.-2.*f);vec2 uv=p.xy+vec2(37.,17.)*p.z+f.xy;vec2 g=texture2D(grain,(uv+.5)/256.).yx;return mix(g.x,g.y,f.z);}
float rough(vec3 p){return noise(p*.55)*.50+noise(p*1.3+3.)*.27+.115;}
float field(vec3 p){return noise(p*.55)*.50+noise(p*1.3+3.)*.27+noise(p*2.9+9.)*.145+noise(p*6.3)*.085;}
void main(){
  vec3 ray=normalize(view*vec3((st*2.-1.)*lens,1.));
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec4 sum=vec4(0.);float ahead=pow(max(0.,dot(ray,sun)),6.);
  for(int i=0;i<22;i++){
    float t=.35+(float(i)+j)*(.24+.016*float(i));
    vec3 p=at+ray*t;
    float n=field(p),d=smoothstep(mix(.74,.20,thick),mix(.96,.52,thick),n)*smoothstep(.2,1.5,t);
    if(d>.004){
      float lit=clamp(.60+(n-rough(p+sun*.8))*3.4,.04,1.35);
      vec3 c=mix(vec3(.42,.53,.68),vec3(1.62,1.52,1.38),lit)*glow+vec3(.9,.75,.55)*ahead*(1.-d)*.8*glow;
      float a=1.-exp(-d*(1.6+.02*float(i))*(.6+1.9*thick)*.62);
      sum+=vec4(c*a,a)*(1.-sum.a);
      if(sum.a>.985)break;
    }
  }
  // Deep inside there is only light.
  float full=smoothstep(.80,1.,thick);
  vec3 bright=mix(vec3(.62,.76,.92),vec3(1.9,1.74,1.5),smoothstep(-.55,.75,ray.y+.5*ahead))*glow;
  sum=mix(sum,vec4(mix(sum.rgb*1.15+bright*(1.-sum.a),bright,.30*full),1.),full);
  gl_FragColor=sum;
}
