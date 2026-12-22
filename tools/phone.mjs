// Rebuild with the existing libwebp command line tools. No runtime encoder.
import { unlinkSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { gzipSync } from 'node:zlib'
function resize(input,width,q) {
  const run=(cmd,args,input)=>execFileSync(cmd,args,{input,maxBuffer:128e6})
  const tmp='.source-'+process.pid+'.webp'
  write(tmp,input)
  try {
    run('dwebp',['-quiet',tmp,'-o',tmp+'.png'])
    return run('cwebp',['-quiet','-resize',String(width),width===900?'1992':'0','-q',String(q),tmp+'.png','-o','-'])
  } finally {
    unlinkSync(tmp)
    unlinkSync(tmp+'.png')
  }
}
for(const [name,width,q] of [
  ['earth/shape-small',900,82],['earth/clouds-small',1024,80],['earth/colour-small',1024,82],
  ['earth/near',1024,80],['range/sky-open',1024,88],['sky/milkyway-small',768,82],
]) write('public/'+name+'-phone.webp',resize(read('public/'+name+'.webp'),width,q))
for(const site of ['odle','lang']){
  const path='public/range/'+site, raw=read(path+'.bin'), bytes=Buffer.alloc(raw.length)
  let prev=0
  for(let i=0;i<raw.length;i+=2){
    const n=raw.readUInt16LE(i),d=(n-prev)&65535
    bytes[i/2]=d; bytes[(raw.length+i)/2]=d>>8;prev=n
  }
  write(path+'-delta.bin',gzipSync(bytes,{level:9}))
}

// Retain the shared index stream and only the vertex streams used by far meshes.
const b=read('public/reef/corals.glb'), end=20+b.readUInt32LE(12)
const j=JSON.parse(b.subarray(20,end)), binary=b.subarray(end+8)
const views=[],accessors=[],chunks=[]
let offset=0
function copy(v,image=false){
  const data=v.extensions?.EXT_meshopt_compression??v
  let bytes=binary.subarray(data.byteOffset??0,(data.byteOffset??0)+data.byteLength)
  if(image) bytes=resize(bytes,256,78)
  data.byteOffset=offset
  data.byteLength=bytes.length
  const padding=(-bytes.length)&3
  chunks.push(bytes,Buffer.alloc(padding))
  offset+=bytes.length+padding
  return views.push(v)-1
}
for(const image of j.images) image.bufferView=copy(j.bufferViews[image.bufferView],true)
const used=new Map()
function retain(i){
  const a={...j.accessors[i]}, v=a.bufferView
  if(!used.has(v)) used.set(v,copy(j.bufferViews[v]))
  a.bufferView=used.get(v)
  return accessors.push(a)-1
}
const nodes=[],meshes=[]
for(const node of j.nodes.filter(n=>n.name.endsWith('-far'))){
  const name=node.name.slice(0,-4), source=j.nodes.find(n=>n.name===name)
  const mesh=j.meshes[node.mesh], p=mesh.primitives[0]
  p.material=j.meshes[source.mesh].primitives[0].material
  p.indices=retain(p.indices)
  for(const key in p.attributes) p.attributes[key]=retain(p.attributes[key])
  nodes.push({...node,name,mesh:meshes.push(mesh)-1})
}
Object.assign(j,{nodes,meshes,accessors,bufferViews:views})
j.scenes[0].nodes=nodes.map((_,i)=>i)
j.buffers[0].byteLength=offset
const json=Buffer.from(JSON.stringify(j)), padded=Buffer.concat([json,Buffer.alloc((-json.length)&3,32)])
const words=(...values)=>Buffer.from(new Uint32Array(values).buffer)
write('public/reef/corals-phone.glb',Buffer.concat([words(0x46546c67,2,28+padded.length+offset,padded.length,0x4e4f534a),padded,words(offset,0x004e4942),...chunks]))
