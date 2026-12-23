// From ~/.cache/mindspace/tk run node /path/to/tools/terrain-bake.mjs
import fs from 'node:fs'
import { homedir } from 'node:os'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const sharp = createRequire(process.cwd() + '/')('sharp')
sharp.concurrency(3)
sharp.cache(false)
const start = performance.now()
const src = homedir() + '/.cache/mindspace/terrain/'
const root = fileURLToPath(new URL('../', import.meta.url))
const out = root + 'public/terrain/odle/', notes = root + 'notes/'
fs.mkdirSync(notes, { recursive: true })
const site = { look: [711000,5165000], from: 333, span: [9200,4600], sea: 1900, x: -1500, z: -5300, turn: .16, scale: 1.12 }
const side = 16384, x0 = site.x - side/2, z0 = site.z - side/2
// From panorama.mjs. Keep the original inverse transform as a reference.
function field(site, H, P, W, D) {
  const c = Math.cos(site.turn), s = Math.sin(site.turn), k = 1 / site.scale
  const sample = (a, i, j) => {
    if (i < 0 || j < 0 || i >= W - 1 || j >= D - 1) return -60
    const x = i | 0, y = j | 0, u = i - x, v = j - y, q = y * W + x
    return (a[q] * (1 - u) + a[q + 1] * u) * (1 - v) + (a[q + W] * (1 - u) + a[q + W + 1] * u) * v
  }
  return {
    site, H, P, W, D,
    // world to scan cells, and back for directions
    cell(x, z) { x = (x - site.x) * k; z = (z - site.z) * k; return [x * c - z * s + site.span[0] / 2, x * s + z * c + site.span[1] / 2] },
    height(x, z) { x = (x - site.x) * k; z = (z - site.z) * k; return sample(H, x * c - z * s + site.span[0] / 2, x * s + z * c + site.span[1] / 2) * site.scale },
  }
}
function tiff(file) {
  const b = fs.readFileSync(file), d = new DataView(b.buffer, b.byteOffset, b.length), le = b[0] === 73
  const start = d.getUint32(4, le), tags = {}, size = { 3: 2, 4: 4 }
  for (let i = 0; i < d.getUint16(start, le); i++) {
    const p = start + 2 + i * 12, type = d.getUint16(p + 2, le), count = d.getUint32(p + 4, le)
    if (!size[type]) continue
    const at = count * size[type] > 4 ? d.getUint32(p + 8, le) : p + 8
    tags[d.getUint16(p, le)] = Array.from({ length: count }, (_, k) => type === 3 ? d.getUint16(at + 2 * k, le) : d.getUint32(at + 4 * k, le))
  }
  const w = tags[256][0], h = tags[257][0], tw = tags[322]?.[0] ?? w, th = tags[323]?.[0] ?? tags[278][0], across = Math.ceil(w / tw)
  const data = new Float32Array(w * h)
  ;(tags[324] ?? tags[273]).forEach((offset, i) => {
    const X = (i % across) * tw, Y = Math.floor(i / across) * th
    for (let y = 0; y < th && Y + y < h; y++) for (let x = 0; x < tw && X + x < w; x++) { const v = d.getFloat32(offset + 4 * (y * tw + x), le); data[(Y + y) * w + X + x] = v > 0 && v < 5000 ? v : 0 }
  })
  return data
}
const [W,D] = site.span, ref = field(site,null,null,W,D)
const a = (site.from + 180) * Math.PI/180, ahead = [Math.sin(a),Math.cos(a)], right = [Math.cos(a),-Math.sin(a)]
function spot(i,j) {
  const x=i-W/2, z=D/2-j
  return [site.look[0]+right[0]*x+ahead[0]*z, site.look[1]+right[1]*x+ahead[1]*z]
}
const map = (x,z) => spot(...ref.cell(x,z))
const [E,N] = map(x0,z0)
const [east,north] = map(x0+side,z0)
const b = (east-E)/side, c = (north-N)/side
// Orthogonal columns (b,c), (c,-b), offsets relative to the square corner.
const corners = [map(x0,z0),map(x0+side,z0),map(x0,z0+side),map(x0+side,z0+side)]
const bounds = [Math.min,Math.max].flatMap(f=>[0,1].map(k=>f(...corners.map(p=>p[k]))))
console.log('UTM west south east north',bounds)
const data = new Map(), missing = []
const key = (i,j) => i*10000+j
// Include the outermost 128 m box-filter halo and two cubic taps.
const half = side/2+64
for(let j=Math.floor((bounds[1]-90)/2000);j<=Math.floor((bounds[3]+90)/2000);j++)
  for(let i=Math.floor((bounds[0]-90)/2000);i<=Math.floor((bounds[2]+90)/2000);i++){
    const dx=i*2000+1000-site.look[0], dy=j*2000+1000-site.look[1]
    const r=Math.abs(b)+Math.abs(c)
    if(Math.max(Math.abs(dx),Math.abs(dy))>half*r+1005 ||
       Math.max(Math.abs(b*dx+c*dy),Math.abs(b*dy-c*dx))>half/site.scale**2+1005*r) continue
    const id=i*2000+'_'+j*2000, d='d_'+id+'.tif', p='p_'+id+'.jpg'
    const tile={}
    if(fs.existsSync(src+d)) tile.d=tiff(src+d)
    else missing.push(d)
    if(fs.existsSync(src+p)) {
      tile.p=await sharp(src+p).removeAlpha().raw().toBuffer()
      assert.equal(tile.p.length,12000000)
    } else missing.push(p)
    if(tile.d || tile.p) data.set(key(i,j),tile)
  }
console.log('Missing',missing.join(' '))
const cubic=(a,b,c,d,t)=>b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
function raw(i,j,fallback){
  const u=Math.floor(i/800),v=Math.floor(j/800)
  return data.get(key(u,v))?.d?.[(799-j+v*800)*800+i-u*800] || fallback
}
function read(e,n){
  const x=e/2.5-.5,y=n/2.5-.5,i=Math.floor(x),j=Math.floor(y)
  const center=raw(Math.floor(x+.5),Math.floor(y+.5),0)
  if(!center) return NaN
  // Extend valid edges through missing cubic taps to prevent a spike.
  const row=q=>cubic(raw(i-1,q,center),raw(i,q,center),raw(i+1,q,center),raw(i+2,q,center),x-i)
  return (cubic(row(j-1),row(j),row(j+1),row(j+2),y-j)-site.sea)*site.scale
}
const height=(u,v)=>read(E+b*u+c*v,N+c*u-b*v)
const checks=[]
const H=new Float32Array(W*D), scan=field(site,H,null,W,D)
for(const [di,dj] of [[0,0],[300,100],[-240,240],[140,-310]]){
  const x=site.x+site.scale*(di*Math.cos(site.turn)+dj*Math.sin(site.turn))
  const z=site.z+site.scale*(dj*Math.cos(site.turn)-di*Math.sin(site.turn))
  const [i,j]=scan.cell(x,z).map(Math.floor)
  for(let t=j;t<=j+1;t++)for(let s=i;s<=i+1;s++) H[t*W+s]=read(...spot(s,t))/site.scale
  const direct=height(x-x0,z-z0),reference=scan.height(x,z)
  if (!Number.isFinite(direct)) continue
  assert(Math.abs(direct-reference)<.001)
  checks.push([x,z,direct,reference].map(v=>v.toFixed(3)).join(' / '))
}
console.log(checks)
// A summed-area table of 2 m midpoint samples, centred boxes even at the boundary.
const stride=(side+128)/2+1, sums=new Float64Array(stride*stride)
// Mark invalid terrain before filtering. Distances are in decimetres, with
// cardinal/diagonal moves of 2 and 2.8 m. Include the outside halo as sea.
const distance=new Uint16Array(stride*stride)
for(let j=33;j<stride-32;j++)for(let i=33;i<stride-32;i++){
  const k=j*stride+i
  sums[k]=height(2*i-65,2*j-65)
  if(Number.isFinite(sums[k])) distance[k]=Math.min(6000,distance[k-1]+20,
    distance[k-stride]+20,distance[k-stride-1]+28,distance[k-stride+1]+28)
}
for(let j=stride-33;j>=33;j--)for(let i=stride-33;i>=33;i--){
  const k=j*stride+i
  distance[k]=Math.min(distance[k],distance[k+1]+20,distance[k+stride]+20,
    distance[k+stride-1]+28,distance[k+stride+1]+28)
}
function taper(y,d){
  if(!d || !Number.isFinite(y))return -80
  const t=Math.min(1,d/6000)
  return -80+(Math.max(-80,y)+80)*t*t*(3-2*t)
}
function fine(x,z){
  const k=(z/2+32)*stride+x/2+32
  return taper(height(x,z),Math.min(distance[k],distance[k+1],distance[k+stride],distance[k+stride+1]))
}
for(let j=1;j<stride;j++){
  let row=0
  for(let i=1;i<stride;i++){
    const k=j*stride+i
    row+=taper(sums[k],distance[k])
    sums[k]=sums[k-stride]+row
  }
}
function box(x,z,h){
  const k=(z/2+32-h/4)*stride+x/2+32-h/4,w=h/2
  return (sums[k]+sums[k+w*stride+w]-sums[k+w]-sums[k+w*stride])/(w*w)
}
// Integrate each 4 m square in scene axes with 8x8 subpixels. Coarser
// colours are exact 2x2 averages of the uncompressed child rasters.
let width=4096, photo=new Float32Array(width*width*3)
for(let j=0;j<width;j++)for(let i=0;i<width;i++){
  const e=E+4*(b*i+c*j), n=N+4*(c*i-b*j)
  let red=0,green=0,blue=0
  const u=Math.floor(e/2000),v=Math.floor(n/2000)
  if(!data.get(key(u,v))?.p && e-u*2000>6 && e-u*2000<1994 && n-v*2000>6 && n-v*2000<1994){
    red=98*64; green=106*64; blue=94*64
  }else for(let y=.25;y<4;y+=.5)for(let x=.25;x<4;x+=.5){
    const m=Math.floor(e+b*x+c*y),l=Math.floor(n+c*x-b*y)
    const a=Math.floor(m/2000),d=Math.floor(l/2000),p=data.get(key(a,d))?.p
    if(!p){red+=98;green+=106;blue+=94;continue}
    const k=((1999-l+d*2000)*2000+m-a*2000)*3
    red+=p[k];green+=p[k+1];blue+=p[k+2]
  }
  const k=(j*width+i)*3
  photo[k]=red/64;photo[k+1]=green/64;photo[k+2]=blue/64
}
const meta={centre:[site.x,site.z],side,levels:5,grid:129,colour:256,decode:'(R*256+G)/8-2000',tiles:{}}
const counts=[0,0,0,0,0], grids=[]
for(let L=0;L<5;L++){
  fs.mkdirSync(out+L,{recursive:true})
  const n=2**L,w=n*128+1,h=side/(w-1)
  const grid=new Uint16Array(w*w)
  grids.push(grid)
  for(let z=0;z<w;z++)for(let x=0;x<w;x++){
    const y=!x || !z || x===w-1 || z===w-1 ? -80 : L===4?fine(x*h,z*h):box(x*h,z*h,h)
    grid[z*w+x]=Math.min(65535,Math.max(0,Math.round((y+2000)*8)))
  }
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    if(L && !meta.tiles[(L-1)+'/'+(i>>1)+'_'+(j>>1)])continue
    let min=65535,max=0
    for(let v=0;v<=128;v++)for(let u=0;u<=128;u++){
      const value=grid[(j*128+v)*w+i*128+u]
      min=Math.min(min,value);max=Math.max(max,value)
    }
    if(max/8-2000 < -40) continue
    meta.tiles[L+'/'+i+'_'+j]=[min/8-2000,max/8-2000]
    counts[L]++
  }
}
let png=0,webp=0,largest=0,who='',bigFile=0,file=''
const image=(buf,w)=>sharp(buf,{raw:{width:w,height:w,channels:3}})
for(let L=4;L>=0;L--){
  const n=2**L,w=n*128+1
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const id=L+'/'+i+'_'+j
    if(!meta.tiles[id])continue
    const rgb=Buffer.alloc(129*129*3),colour=Buffer.alloc(256*256*3)
    for(let v=0;v<=128;v++)for(let u=0;u<=128;u++)
      rgb.writeUInt16BE(grids[L][(j*128+v)*w+i*128+u],3*(v*129+u))
    for(let v=0;v<256;v++)for(let u=0;u<768;u++)
      colour[v*768+u]=Math.round(photo[((j*256+v)*width+i*256)*3+u])
    const a=(await image(rgb,129).png({compressionLevel:9}).toFile(out+id+'.png')).size
    const b=(await image(colour,256).webp({quality:82}).toFile(out+id+'.webp')).size
    assert(rgb.equals(await sharp(out+id+'.png').raw().toBuffer()))
    png+=a;webp+=b
    if(a+b>largest){largest=a+b;who=id}
    if(Math.max(a,b)>bigFile){bigFile=Math.max(a,b);file=id+(a>b?'.png':'.webp')}
  }
  if(!L)break
  const next=new Float32Array(photo.length/4)
  for(let y=0;y<width/2;y++)for(let x=0;x<width/2;x++)for(let ch=0;ch<3;ch++){
    const k=(y*width+x)*6+ch
    next[(y*width/2+x)*3+ch]=(photo[k]+photo[k+3]+photo[k+width*3]+photo[k+width*3+3])/4
  }
  photo=next;width/=2
}
// Local contrast only, from the front face of the Odle panorama.
// Mirrored repeat in the shader keeps the photographed bedding continuous.
const cliff=sharp(root+'public/range/colour.webp').extract({left:2070,top:384,width:320,height:256}).removeAlpha().greyscale()
const detail=await cliff.clone().raw().toBuffer()
const trend=await cliff.clone().blur(15).raw().toBuffer()
for(let i=0;i<detail.length;i++)detail[i]=Math.max(0,Math.min(255,128+5*(detail[i]-trend[i])))
await sharp(detail,{raw:{width:320,height:256,channels:1}}).webp({quality:92}).toFile(out+'limestone.webp')
// Sparse refinements. The renderer keeps parent quadrants for omitted children.
// --rock-only (default) reserves L6 for high cliffs. --all-detail includes low land.
const rockOnly=!process.argv.includes('--all-detail')
const extra=[]
for(const L of [5,6]){
  if(L===6 && process.argv.includes('--no-l6'))break
  fs.mkdirSync(out+L,{recursive:true})
  counts[L]=0
  const span=side/2**L, pixel=span/256, limit=rockOnly?(L===5?300:1000):-40
  const before=png+webp
  for(const [parent,range] of Object.entries(meta.tiles)){
    if(!parent.startsWith((L-1)+'/') || range[1]<limit)continue
    const [pi,pj]=parent.split('/')[1].split('_').map(Number)
    for(let q=0;q<4;q++){
      const i=2*pi+q%2,j=2*pj+(q>>1),id=L+'/'+i+'_'+j
      const rgb=Buffer.alloc(129*129*3)
      let min=65535,max=0
      for(let v=0;v<=128;v++)for(let u=0;u<=128;u++){
        const y=fine(i*span+2*u*pixel,j*span+2*v*pixel)
        const val=Math.max(0,Math.min(65535,Math.round((y+2000)*8)))
        min=Math.min(min,val);max=Math.max(max,val)
        rgb.writeUInt16BE(val,3*(v*129+u))
      }
      if(max/8-2000<limit)continue
      const colour=Buffer.alloc(256*256*3)
      for(let v=0;v<256;v++)for(let u=0;u<256;u++){
        const x=i*span+u*pixel,z=j*span+v*pixel
        let r=0,g=0,blue=0
        for(let dz=.25;dz<pixel;dz+=.5)for(let dx=.25;dx<pixel;dx+=.5){
          const m=Math.floor(E+b*(x+dx)+c*(z+dz)),l=Math.floor(N+c*(x+dx)-b*(z+dz))
          const I=Math.floor(m/2000),J=Math.floor(l/2000),p=data.get(key(I,J))?.p
          if(!p){r+=98;g+=106;blue+=94;continue}
          const k=((1999-l+J*2000)*2000+m-I*2000)*3
          r+=p[k];g+=p[k+1];blue+=p[k+2]
        }
        const k=3*(256*v+u),samples=4*pixel*pixel
        colour[k]=Math.round(r/samples);colour[k+1]=Math.round(g/samples);colour[k+2]=Math.round(blue/samples)
      }
      const bytesH=(await image(rgb,129).png({compressionLevel:9}).toFile(out+id+'.png')).size
      const bytesC=(await image(colour,256).webp({quality:82}).toFile(out+id+'.webp')).size
      png+=bytesH;webp+=bytesC
      if(bytesH+bytesC>largest){largest=bytesH+bytesC;who=id}
      if(Math.max(bytesH,bytesC)>bigFile){bigFile=Math.max(bytesH,bytesC);file=id+(bytesH>bytesC?'.png':'.webp')}
      assert(rgb.equals(await sharp(out+id+'.png').raw().toBuffer()))
      meta.tiles[id]=[min/8-2000,max/8-2000]
      counts[L]++
    }
  }
  meta.levels=L+1
  extra.push('L'+L+' '+counts[L]+' pairs, '+(png+webp-before)+' bytes')
  console.log(extra.at(-1))
}
fs.writeFileSync(out+'meta.json',JSON.stringify(meta))
assert(counts[0], 'No land in root')
await sharp(out+'0/0_0.webp').jpeg({quality:94}).toFile(notes+'terrain-L0.jpg')
const shade=Buffer.alloc(1024*1024),g=grids[4]
for(let j=0;j<1024;j++)for(let i=0;i<1024;i++){
  const k=(2*j+1)*2049+2*i+1
  const dx=(g[k+1]-g[k-1])/128,dz=(g[k+2049]-g[k-2049])/128
  shade[j*1024+i]=g[k]===15360?32:Math.round(45+205*Math.max(0,(.6*dx+.64*dz+.48)/Math.hypot(dx,dz,1)))
}
await sharp(shade,{raw:{width:1024,height:1024,channels:1}}).jpeg({quality:92}).toFile(notes+'terrain-shade.jpg')
// Remove only obsolete generated tile pairs after a successful rebake.
for(let L=0;L<7;L++)if(fs.existsSync(out+L))for(const name of fs.readdirSync(out+L)){
  const id=name.match(/^(\d+_\d+)\.(png|webp)$/)
  if(id && !meta.tiles[L+'/'+id[1]]) fs.unlinkSync(out+L+'/'+name)
}
const rows = new Map()
for(const name of missing){
  const [kind,e,n]=name.split('.')[0].split('_')
  if(!rows.has(n)) rows.set(n,new Map())
  const row=rows.get(n)
  row.set(e,(row.get(e)||'')+kind)
}
const list=Array.from(rows,([n,row])=>'- '+n+': '+Array.from(row,([e,k])=>e+(k==='dp'?'':' ('+k+')')).join(', '))
const summary=[
  '# Odle terrain bake',
  'Run node /path/to/tools/terrain-bake.mjs from ~/.cache/mindspace/tk.',
  'UTM 32N west, south, east, north (m): '+bounds.map(v=>v.toFixed(2)).join(', ')+'.',
  ((performance.now()-start)/1000).toFixed(1)+' s. Tiles L0–'+(meta.levels-1)+': '+counts.join(', ')+'. PNG '+png+' bytes, WebP '+webp+' bytes. Largest pair '+who+' ('+largest+' bytes), largest file '+file+' ('+bigFile+' bytes).',
  extra.join('. '),
  'Scene x / z / cubic y / field().height y (m) at whole scan cells, before edge taper and panorama edits: '+checks.join('; ')+'.',
  'Missing terrain and the outer border taper to −80 m over approximately 600 m. Shared grid edges. All height PNGs decoded byte-exact. Box averages use 2 m height and 0.5 m photo subpixels. Hillshade uses the full L4 source grid, including submerged cells.',
  '![Root colour](terrain-L0.jpg) ![Hillshade](terrain-shade.jpg)',
  'Missing at bake time, including filter margins ('+missing.length+'): '+(missing.length?'northing then eastings. Both files unless marked d (terrain only) or p (photo only).\n\n'+list.join('\n'):'none')
].join('\n\n')
fs.writeFileSync(notes+'terrain-bake.md',summary+'\n')
console.log(summary.split('Missing')[0])
