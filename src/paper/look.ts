import * as THREE from 'three'

export function paperLook(
  light: Record<string, THREE.IUniform>,
  state: { waterLevel: THREE.IUniform; wet: THREE.IUniform; openness: THREE.IUniform },
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...light, ...state },
    side: THREE.DoubleSide,
    vertexShader: `
      attribute float layer,density;
      varying float thick;
      varying vec3 site;
      varying vec2 stock;
      uniform float openness;
      void main(){
        vec3 p=position;
        float curl=pow(abs(uv.x),12.)*sin(uv.y*5.)*.003*openness;
        p.z+=curl;
        site=(modelMatrix*vec4(p,1.)).xyz;
        thick=density;stock=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
        gl_Position.z-=layer*.00009*min(1.,5./gl_Position.w);
      }`,
    fragmentShader: `
      uniform vec3 skyLight,groundLight,sunColour,sunDirection;
      uniform float shade,waterLevel,wet,openness;
      varying vec3 site;
      varying vec2 stock;
      varying float thick;

      float seed(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
        q+=dot(q,q.yzx+19.19);
        return fract((q.x+q.y)*q.z);
      }
      float pulp(vec2 p){
        vec2 i=floor(p),u=fract(p);
        u=u*u*(3.-2.*u);
        return mix(mix(seed(i),seed(i+vec2(1,0)),u.x),
                   mix(seed(i+vec2(0,1)),seed(i+1.),u.x),u.y)-.5;
      }
      float strand(vec2 p){
        float footprint=length(fwidth(p));
        return pulp(p)*(1.-smoothstep(.42,1.65,footprint));
      }

      // A pressed channel with a rounded shoulder on either side.
      // Widen the filter and conserve its area as the paper recedes.
      float score(float d,float px){
        float width=sqrt(.000025+.36*px*px);
        float x=d/width;
        return (.58*exp(-.45*x*x)-1.18*exp(-2.7*x*x))*.005/width;
      }

      void main(){
        vec3 dx=dFdx(site),dy=dFdy(site);
        vec3 face=normalize(cross(dx,dy));
        vec3 eye=normalize(cameraPosition-site);
        vec2 s=abs(stock);
        float px=max(.0001,max(length(dFdx(stock)),length(dFdy(stock))));
        float detail=1.-smoothstep(.008,.035,px);
        float diagonal=(s.x-s.y)*.707107;
        float brim=s.y-1.;
        float tip=(s.x+s.y-1.)*.707107;
        float ear=(s.x+s.y-2.)*.707107;
        float creases=score(diagonal,px)+score(brim,px)+.72*score(tip,px)
          +.56*score(ear,px)*smoothstep(.97,1.03,s.y)+.47*score(stock.x,px);
        creases*=detail*openness;
        vec2 grain=mat2(.992,.126,-.126,.992)*stock;
        float fibres=strand(grain*vec2(42.,185.))+.76*strand(grain.yx*vec2(81.,330.));
        float cloud=strand(stock*vec2(13.,18.));
        // Convert stock-space height gradients to the actual folded facet.
        // Differentiate only unfiltered heights. Nested derivatives are undefined.
        float relief=.00072*(exp(-39000.*diagonal*diagonal)+exp(-39000.*brim*brim)
                           +.7*exp(-39000.*tip*tip))
                     +.00015*pulp(grain*vec2(42.,185.));
        vec3 tx=cross(dy,face),ty=cross(face,dx);
        vec3 slope=(tx*dFdx(relief)+ty*dFdy(relief))/max(1.e-10,dot(dx,tx));
        vec3 n=normalize(face-slope*detail*min(1.,.24/max(.0001,length(slope))));

        float h=site.y-waterLevel;
        float wick=.038+.031*pulp(stock*8.)+.012*strand(stock*39.)+.004*fibres;
        float feather=.014+fwidth(h);
        float damp=wet*(1.-smoothstep(wick-feather,wick+feather,h));
        float layers=clamp(thick,0.,1.);
        float pocket=layers*(.54+.28*exp(-7.*abs(brim))+.18*exp(-5.*abs(diagonal)));
        float cavity=1.-.32*pocket;
        float nl=dot(n,sunDirection);
        vec3 ambient=mix(groundLight,skyLight,.5+.5*n.y);
        vec3 reverseLight=mix(skyLight,groundLight,.5+.5*n.y);
        vec3 key=sunColour*shade;
        vec3 stockColour=mix(vec3(.94,.885,.774),vec3(.59,.60,.58),damp);
        vec3 front=stockColour*(ambient*cavity+key*max(0.,nl)*(1.-.17*pocket));
        // Each extra sheet blocks more short wavelengths. Moist fibres
        // scatter less, so the darker wet stock admits more light.
        vec3 through=vec3(.46,.318,.188)*exp(-layers*vec3(1.76,2.1,2.55));
        through*=mix(vec3(1.),vec3(1.12,1.22,1.4),damp);
        vec3 back=through*(reverseLight*.61+key*max(0.,-nl));
        float grazing=pow(1.-clamp(dot(n,eye),0.,1.),4.);
        vec3 sheen=skyLight*(.019+.052*damp)*grazing*cavity;
        vec3 lit=(front+back)*.31830989+sheen;
        float peak=max(lit.r,max(lit.g,lit.b));
        if(peak>1.18)lit*=(1.18+.94*(1.-exp(-(peak-1.18)/.94)))/peak;
        lit*=1.+.16*creases+.066*fibres+.032*cloud;
        vec3 card=mix(vec3(2.16,1.83,1.33),vec3(1.82,1.44,.95),s.y*.707);
        gl_FragColor=vec4(mix(card,min(lit,vec3(2.29)),smoothstep(0.,.37,openness)),1.);
      }`,
  })
}
