import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptSimplifier } from 'meshopt'
await MeshoptSimplifier.ready
const W=1024,H=512
const gl=new T.WebGLRenderer({antialias:false,preserveDrawingBuffer:true,alpha:true});gl.setSize(W,H,false);gl.outputColorSpace=T.SRGBColorSpace;gl.setClearColor(0,0);gl.toneMapping=T.NoToneMapping
// Merge every piece except the little colour chart, welding equal corners.
function gather(scene){
  scene.updateMatrixWorld(true);const parts=[];scene.traverse(o=>{if(o.isMesh&&(o.geometry.index?.count??9e9)>60)parts.push(o)})
  let nv=0,ni=0;for(const p of parts){nv+=p.geometry.attributes.position.count;ni+=p.geometry.index.count}
  const P=new Float32Array(nv*3),I=new Uint32Array(ni);let v=0,i=0;const q=new T.Vector3()
  for(const p of parts){const a=p.geometry.attributes.position,x=p.geometry.index.array;for(let k=0;k<a.count;k++){q.fromBufferAttribute(a,k).applyMatrix4(p.matrixWorld);P.set([q.x,q.y,q.z],(v+k)*3)}for(let k=0;k<x.length;k++)I[i+k]=x[k]+v;v+=a.count;i+=x.length}
  return{P,I,parts}
}
function weld(P,I){
  const n=P.length/3,size=1<<Math.ceil(Math.log2(n*2)),table=new Int32Array(size).fill(-1),map=new Uint32Array(n),out=[];let box=new T.Box3().setFromArray(P),s=(2**20)/Math.max(...box.getSize(new T.Vector3()).toArray()),c=0
  const X=new Int32Array(n*3);for(let i=0;i<n*3;i++)X[i]=Math.round((P[i]-box.min.getComponent(i%3))*s)
  const Q=new Float32Array(n*3),K=new Int32Array(n*3)
  for(let i=0;i<n;i++){const a=X[i*3],b=X[i*3+1],d=X[i*3+2];let h=(Math.imul(a,73856093)^Math.imul(b,19349663)^Math.imul(d,83492791))&(size-1)
    for(;;){const t=table[h];if(t<0){table[h]=c;K.set([a,b,d],c*3);Q.set(P.subarray(i*3,i*3+3),c*3);map[i]=c++;break}if(K[t*3]===a&&K[t*3+1]===b&&K[t*3+2]===d){map[i]=t;break}h=(h+1)&(size-1)}}
  const J=new Uint32Array(I.length);let m=0;for(let i=0;i<I.length;i+=3){const a=map[I[i]],b=map[I[i+1]],d=map[I[i+2]];if(a!==b&&b!==d&&a!==d){J[m++]=a;J[m++]=b;J[m++]=d}}
  return{P:Q.slice(0,c*3),I:J.slice(0,m)}
}
// Keep the largest connected piece: pins and crumbs fall away.
function largest(P,I){
  const n=P.length/3,up=new Uint32Array(n).map((_,i)=>i),find=a=>{while(up[a]!==a){up[a]=up[up[a]];a=up[a]}return a}
  for(let i=0;i<I.length;i+=3){const a=find(I[i]),b=find(I[i+1]);if(a!==b)up[a]=b;const c=find(I[i+2]),d=find(I[i]);if(c!==d)up[c]=d}
  const size=new Map();for(let i=0;i<I.length;i+=3){const r=find(I[i]);size.set(r,(size.get(r)||0)+1)}
  const [best]=[...size].sort((a,b)=>b[1]-a[1])[0];const keep=[];for(let i=0;i<I.length;i+=3)if(find(I[i])===best)keep.push(I[i],I[i+1],I[i+2]);return{I:new Uint32Array(keep),pieces:[...size.values()].sort((a,b)=>b-a).slice(0,4)}
}
function frame(P,I){
  // Principal directions, weighted by area.
  const m=[0,0,0],C=[0,0,0,0,0,0];let w=0;const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),e=new T.Vector3(),f=new T.Vector3();const mids=[]
  for(let i=0;i<I.length;i+=3*Math.max(1,Math.floor(I.length/3/200000))){a.fromArray(P,I[i]*3);b.fromArray(P,I[i+1]*3);c.fromArray(P,I[i+2]*3);const s=e.subVectors(b,a).cross(f.subVectors(c,a)).length();a.add(b).add(c).divideScalar(3);mids.push([a.x,a.y,a.z,s]);w+=s;m[0]+=a.x*s;m[1]+=a.y*s;m[2]+=a.z*s}
  for(let i=0;i<3;i++)m[i]/=w
  for(const[x,y,z,s]of mids){const X=x-m[0],Y=y-m[1],Z=z-m[2];C[0]+=X*X*s;C[1]+=X*Y*s;C[2]+=X*Z*s;C[3]+=Y*Y*s;C[4]+=Y*Z*s;C[5]+=Z*Z*s}
  let A=[[C[0],C[1],C[2]],[C[1],C[3],C[4]],[C[2],C[4],C[5]]],V=[[1,0,0],[0,1,0],[0,0,1]]
  for(let it=0;it<60;it++){let p=0,q=1;for(const[i,j]of[[0,1],[0,2],[1,2]])if(Math.abs(A[i][j])>Math.abs(A[p][q])){p=i;q=j}
    if(Math.abs(A[p][q])<1e-12*(A[0][0]+A[1][1]+A[2][2]))break;const t=.5*Math.atan2(2*A[p][q],A[q][q]-A[p][p]),co=Math.cos(t),si=Math.sin(t)
    const R=[[1,0,0],[0,1,0],[0,0,1]];R[p][p]=co;R[q][q]=co;R[p][q]=si;R[q][p]=-si
    const mul=(X,Y)=>X.map(r=>Y[0].map((_,j)=>r.reduce((s,v,k)=>s+v*Y[k][j],0))),tr=X=>X[0].map((_,j)=>X.map(r=>r[j]));A=mul(tr(R),mul(A,R));V=mul(V,R)}
  const order=[0,1,2].sort((i,j)=>A[j][j]-A[i][i]),col=i=>new T.Vector3(V[0][i],V[1][i],V[2][i]).normalize()
  return{centre:new T.Vector3(...m),z:col(order[0]),y:col(order[1])}
}
window.bake=async(url,{flipZ=false,flipY=false,tilt=0,near=2400,far=260}={})=>{
  const{scene}=await new GLTFLoader().loadAsync(url);const g=gather(scene);let{P,I}=weld(g.P,g.I);const L=largest(P,I);I=L.I
  const f=frame(P,I);let z=f.z,y=f.y
  // Nose: the end away from the narrow stalk of the tail.
  const prof=(z,y)=>{const N=40,lo=Array(N).fill(1e9),hi=Array(N).fill(-1e9);let a=1e9,b=-1e9;const p=new T.Vector3();for(let i=0;i<I.length;i+=3){p.fromArray(P,I[i]*3).sub(f.centre);const s=p.dot(z);a=Math.min(a,s);b=Math.max(b,s)}for(let i=0;i<I.length;i+=3){p.fromArray(P,I[i]*3).sub(f.centre);const k=Math.min(N-1,Math.floor((p.dot(z)-a)/(b-a)*N)),h=p.dot(y);lo[k]=Math.min(lo[k],h);hi[k]=Math.max(hi[k],h)}return{h:lo.map((l,i)=>hi[i]-l),a,b}}
  const pr=prof(z,y),neck=r=>Math.min(...r.slice(3,15));if(neck(pr.h)>neck([...pr.h].reverse()))z.negate()
  if(flipZ)z.negate();if(flipY)y.negate();const x=new T.Vector3().crossVectors(y,z);if(tilt){y.applyAxisAngle(x,tilt*Math.PI/180);z.applyAxisAngle(x,tilt*Math.PI/180)}
  const R=new T.Matrix4().makeBasis(x,y,z).transpose()
  const lo=new T.Vector3(1e9,1e9,1e9),hi=lo.clone().negate(),p=new T.Vector3();const used=new Uint8Array(P.length/3);for(const i of I)used[i]=1
  for(let i=0;i<P.length/3;i++){p.fromArray(P,i*3).sub(f.centre).applyMatrix4(R);p.toArray(P,i*3);if(used[i]){lo.min(p);hi.max(p)}}
  const len=hi.z-lo.z,mid=lo.clone().add(hi).multiplyScalar(.5);for(let i=0;i<P.length;i+=3){P[i]=(P[i]-mid.x)/len;P[i+1]=(P[i+1]-mid.y)/len;P[i+2]=(P[i+2]-mid.z)/len}
  const size=[(hi.x-lo.x)/len,(hi.y-lo.y)/len,1]
  // Photographs from both sides: colour, then direction of the surface.
  const toFish=new T.Matrix4().makeScale(1/len,1/len,1/len).multiply(new T.Matrix4().makeTranslation(-mid.x,-mid.y,-mid.z)).multiply(R).multiply(new T.Matrix4().makeTranslation(-f.centre.x,-f.centre.y,-f.centre.z))
  const shown=new T.Scene();shown.matrixAutoUpdate=false;shown.matrix.copy(toFish);shown.matrixWorldNeedsUpdate=true
  const worldOf=g.parts.map(m=>m.matrixWorld.clone());const coats=g.parts.map(m=>new T.MeshBasicMaterial({map:m.material.map,side:T.DoubleSide}))
  g.parts.forEach((m,i)=>{m.material.map.anisotropy=8;const o=new T.Mesh(m.geometry,coats[i]);o.matrixAutoUpdate=false;o.matrix.copy(worldOf[i]);shown.add(o)})
  const normalMat=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{toFish:{value:new T.Matrix3().setFromMatrix4(R)}},vertexShader:'uniform mat3 toFish;varying vec3 n;void main(){mat3 m=mat3(modelMatrix);n=toFish*(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}',fragmentShader:'uniform mat3 toFish;varying vec3 n;void main(){gl_FragColor=vec4(normalize(n)*.5+.5,1.);}'})
  const tall=size[1]*1.04,wide=1.04,cam=new T.OrthographicCamera(-wide/2,wide/2,tall/2,-tall/2,.01,10),shots={}
  // The group transform already turns normals, so undo the double turn.
  normalMat.vertexShader='varying vec3 n;void main(){n=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}'
  for(const[name,s]of[['left',1],['right',-1]]){cam.position.set(s*3,0,0);cam.up.set(0,1,0);cam.lookAt(0,0,0)
    shown.overrideMaterial=null;gl.render(shown,cam);shots[name]=gl.domElement.toDataURL()
    shown.overrideMaterial=normalMat;gl.outputColorSpace=T.LinearSRGBColorSpace;gl.render(shown,cam);shots[name+'N']=gl.domElement.toDataURL();gl.outputColorSpace=T.SRGBColorSpace}
  // Light versions. Both sides get their own half of the picture.
  const light=(count,err)=>{const[idx,e]=MeshoptSimplifier.simplify(I,P,3,count*3,err,[]);const V=[],U=[],J=[],seen=new Map();const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),n=new T.Vector3()
    const vn=new Float32Array(P.length);for(let i=0;i<idx.length;i+=3){a.fromArray(P,idx[i]*3);b.fromArray(P,idx[i+1]*3);c.fromArray(P,idx[i+2]*3);n.subVectors(b,a).cross(c.clone().sub(a));for(let k=0;k<3;k++){vn[idx[i+k]*3]+=n.x;vn[idx[i+k]*3+1]+=n.y;vn[idx[i+k]*3+2]+=n.z}}
    const N=[];for(let i=0;i<idx.length;i+=3){a.fromArray(P,idx[i]*3);b.fromArray(P,idx[i+1]*3);c.fromArray(P,idx[i+2]*3);n.subVectors(b,a).cross(c.clone().sub(a)).normalize();let s=n.x;if(Math.abs(s)<.25){s=0;for(let k=0;k<3;k++){const q=idx[i+k]*3,l=Math.hypot(vn[q],vn[q+1],vn[q+2])||1;s+=vn[q]/l}}const side=s>=0?0:1
      for(let k=0;k<3;k++){const v=idx[i+k],key=v*2+side;let o=seen.get(key);if(o===undefined){o=V.length/3;seen.set(key,o);const x=P[v*3],yy=P[v*3+1],zz=P[v*3+2];V.push(x,yy,zz);const l=Math.hypot(vn[v*3],vn[v*3+1],vn[v*3+2])||1;N.push(vn[v*3]/l,vn[v*3+1]/l,vn[v*3+2]/l)
          // From the +X side the nose (+Z) is on the left of the picture.
          const u=side?.5+zz/wide:.5-zz/wide,w=.5-yy/tall;U.push(u,(w+side)*.5)}J.push(o)}}
    return{V,N,U,J,tris:J.length/3,error:e}}
  const r={size,pieces:L.pieces,shots,near:light(near,.02),far:light(far,.2)}
  scene.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.map?.dispose();o.material.dispose()}});return r
}
window.ok=true
