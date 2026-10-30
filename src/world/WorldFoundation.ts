import { DioramaDetails } from './DioramaDetails.ts'
import { Box3, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh,  LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, SphereGeometry, SRGBColorSpace, RepeatWrapping, Vector3, type Material } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createTerrainGeometry, installWorldSurfaces } from './WorldSurfaces.ts'
import type { VehiclePhysics } from '../car/VehiclePhysics.ts'
import { RoadLoop, riverDistance, riverPoints, worldBounds } from './RoadLoop.ts'

/** Curated finite Phase-1 layout. Kit sources are shared; world owns their resources. */
export class WorldFoundation {
  readonly root = new Group()
  private details: DioramaDetails
  private waterTime = { value: 0 }
  readonly road = new RoadLoop()
  readonly terrain: PlaneGeometry
  readonly roadGeometry: BufferGeometry
  readonly bounds = worldBounds
  readonly materials = {
    grass:new MeshStandardMaterial({color:0x619441,roughness:1}), road:new MeshStandardMaterial({color:0x39454b,roughness:.94}),
    concrete:new MeshStandardMaterial({color:0xbcc1b8,roughness:1}), water:new MeshStandardMaterial({color:0x288a9c,roughness:.23,metalness:.28}),
    metal:new MeshStandardMaterial({color:0x646d6d,roughness:.75}), white:new MeshStandardMaterial({color:0xf5f0da,roughness:.8}),
    leaf:new MeshStandardMaterial({color:0x367742,roughness:1}), leafLight:new MeshStandardMaterial({color:0x578b40,roughness:1}), pink:new MeshStandardMaterial({color:0xe9a7bf,roughness:1}), bark:new MeshStandardMaterial({color:0x76634c,roughness:1}),
  }
  private canopy = new SphereGeometry(1,12,8)
  private hills = [[24,-1,91,25,14,25],[-14,-2,106,31,19,25],[66,-2,118,30,22,28]]
  private boxGeometry = new BoxGeometry(1,1,1)
  private resources = new Set<Object3D>()
  private textures = new Set<CanvasTexture>()
  private batches = new Map<string,{geometry:BufferGeometry;material:Material;matrices:Matrix4[];shadow:boolean}>()
  private dummy = new Object3D()
  private kitPalette?: ImageData
  private styledGeometry = new Map<BufferGeometry,BufferGeometry>()
  private kitMaterials = new Map<string,Material>()
  private disposed = false
  constructor() {
    this.root.name='Japanese suburban diorama / Bright Day'
    this.details = new DioramaDetails(this.road); this.root.add(this.details.root)
    const terrain=createTerrainGeometry();this.terrain=terrain
    this.mesh(terrain,this.materials.grass,'Terrain / authored canal bed')
    this.roadGeometry=this.road.ribbon();this.mesh(this.roadGeometry,this.materials.road,'Continuous road')
    this.makeSurfaceMaterials()
    for (const side of [-1,1]) this.mesh(this.road.ribbon(.075,side*3.7,.008),this.materials.white,'Continuous road edge')
    for(const side of [-1,1])this.mesh(this.road.ribbon(1.35,side*4.7,-.055),this.materials.concrete,'Compact verge / sidewalk')
    const marking=new MeshStandardMaterial({color:0xf4eacf,roughness:1,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4})
    this.materials.white.polygonOffset=true;this.materials.white.polygonOffsetFactor=-4;this.materials.white.polygonOffsetUnits=-4
    for(let i=0;i<this.road.length;i+=6){const s=this.road.sample(i/this.road.length);this.box([s.position.x,s.position.y+.012,s.position.z],[.12,.012,2.4],marking,Math.atan2(s.tangent.x,s.tangent.z),false)}
    this.makeRiver();this.makeBridge();this.makeMountains();this.makeIdentity();this.makeBoundary()
  }
  private mesh(geometry:BufferGeometry,material:Material,name:string,shadow=false) {const m=new Mesh(geometry,material);m.name=name;m.receiveShadow=true;m.castShadow=shadow;this.root.add(m);return m}
  private instance(geometry:BufferGeometry,material:Material,position:number[],scale:number[],yaw=0,shadow=false) {
    const key=geometry.uuid+material.uuid+shadow
    let batch=this.batches.get(key);if(!batch){batch={geometry,material,matrices:[],shadow};this.batches.set(key,batch)}
    this.dummy.position.set(position[0]!,position[1]!,position[2]!);this.dummy.scale.set(scale[0]!,scale[1]!,scale[2]!);this.dummy.rotation.set(0,yaw,0);this.dummy.updateMatrix();batch.matrices.push(this.dummy.matrix.clone())
  }
  private box(position:number[],scale:number[],material:Material,yaw=0,shadow=false){this.instance(this.boxGeometry,material,position,scale,yaw,shadow)}
  private makeSurfaceMaterials() {
    this.materials.road.polygonOffset=true;this.materials.road.polygonOffsetFactor=-2;this.materials.road.polygonOffsetUnits=-2
    const canvas=document.createElement('canvas');canvas.width=canvas.height=128
    const ctx=canvas.getContext('2d')!, pixels=ctx.createImageData(128,128)
    let seed=731
    for(let i=0;i<pixels.data.length;i+=4){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const v=195+(seed>>>27);pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=v;pixels.data[i+3]=255}
    ctx.putImageData(pixels,0,0);const texture=new CanvasTexture(canvas);texture.wrapS=texture.wrapT=RepeatWrapping;texture.colorSpace=SRGBColorSpace;this.textures.add(texture);this.materials.road.map=texture
    const pos=this.roadGeometry.getAttribute('position'), uv=[]
    for(let i=0;i<pos.count;i++)uv.push(pos.getX(i)*1.5,pos.getZ(i)*1.5)
    this.roadGeometry.setAttribute('uv',new Float32BufferAttribute(uv,2))
    this.materials.water.onBeforeCompile=shader=>{
      shader.uniforms.waterTime=this.waterTime
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 waterPosition;').replace('#include <begin_vertex>','#include <begin_vertex>\nwaterPosition=position;')
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float waterTime; varying vec3 waterPosition;').replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal=normalize(normal+vec3(.065*sin(waterPosition.z*4.0+waterPosition.x*2.0+waterTime*.8),.025*cos(waterPosition.x*7.0-waterTime),.04*sin(waterPosition.z*8.0-waterTime*.6)));')
    }
    this.materials.water.customProgramCacheKey=()=> 'suburban-ripples-v1'
  }
  update(delta:number) { this.waterTime.value=(this.waterTime.value+Math.min(Math.max(delta,0),.1))%1000 }
  private makeRiver() {
    const p:number[]=[],idx:number[]=[]
    for(let i=0;i<riverPoints.length;i++){const a=riverPoints[Math.max(0,i-1)]!,b=riverPoints[Math.min(riverPoints.length-1,i+1)]!,c=riverPoints[i]!,side=new Vector3(b[1]-a[1],0,a[0]-b[0]).normalize();for(const sign of [-1,1])p.push(c[0]+side.x*4.5*sign,-1.15,c[1]+side.z*4.5*sign);if(i<riverPoints.length-1){const k=i*2;idx.push(k,k+2,k+1,k+1,k+2,k+3)}}
    const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(p,3));g.setIndex(idx);g.computeVertexNormals();this.mesh(g,this.materials.water,'Canal / simple Bright Day water')
    const pond=new Mesh(new CylinderGeometry(6,6,.1,32),this.materials.water);pond.position.set(50,-1.2,5);this.root.add(pond)
  }
  private makeBridge() {
    const center=this.road.bridgeProgress*this.road.length
    // Side fascias only: the continuous road and verges already form the deck top.
    for(const side of [-1,1])this.mesh(this.road.ribbon(.22,side*5.25,-.14,64,(center-14)/this.road.length,(center+14)/this.road.length),this.materials.concrete,'Bridge deck edge',true)
    for(let d=-14;d<=14;d+=2){const s=this.road.sample((center+d)/this.road.length),yaw=Math.atan2(s.tangent.x,s.tangent.z),left=new Vector3(s.tangent.z,0,-s.tangent.x).normalize();
      for(const side of [-1,1]){const p=s.position.clone().addScaledVector(left,side*5.1);this.box([p.x,p.y+.6,p.z],[.1,1.2,.1],this.materials.metal,yaw);this.box([p.x,p.y+1.15,p.z],[.1,.12,2.2],this.materials.white,yaw);this.box([p.x,p.y+.55,p.z],[.07,.07,2.2],this.materials.metal,yaw)}
    }
    for(const d of [-10,10]){const s=this.road.sample((center+d)/this.road.length);this.box([s.position.x,-.25,s.position.z],[7,2.6,1.4],this.materials.concrete,Math.atan2(s.tangent.x,s.tangent.z))}
  }
  private hillHeight(x:number,z:number) {
    let height=0
    for(const [hx,hy,hz,sx,sy,sz] of this.hills){const nx=(x-hx!)/sx!,nz=(z-hz!)/sz!,r=1-nx*nx-nz*nz;if(r>0)height=Math.max(height,hy!+sy!*Math.sqrt(r)*(1+.07*Math.sin(nx*11+nz*7)+.04*Math.cos(nz*17)))}
    return height
  }
  private crown(x:number,y:number,z:number,scale:number,pink=false){
    const material=pink?this.materials.pink:this.materials.leaf
    for(let i=0;i<4;i++){const a=i*Math.PI/2;this.instance(this.canopy,!pink&&i%2===0?this.materials.leafLight:material,[x+Math.sin(a)*scale*.18,y+scale*(.83+(i%2)*.15),z+Math.cos(a)*scale*.18],[scale*.29,scale*.31,scale*.29])}
  }
  private makeBoundary() {
    // Visual apron continues beyond the collision bounds; no second surface beneath the canal.
    const p:number[]=[],indices:number[]=[]
    const {minX,maxX,minZ,maxZ}=this.bounds
    for(const [i,pad] of [0,45,180,400].entries()) for(const [x,z] of [[minX-pad,minZ-pad],[maxX+pad,minZ-pad],[maxX+pad,maxZ+pad],[minX-pad,maxZ+pad]])p.push(x!,-.09-i*.12,z!)
    for(let ring=0;ring<3;ring++)for(let edge=0;edge<4;edge++){const a=ring*4+edge,b=ring*4+(edge+1)%4,c=a+4,d=b+4;indices.push(a,b,c,b,d,c)}
    const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(p,3));g.setIndex(indices);g.computeVertexNormals();this.mesh(g,this.materials.grass,'Landscape apron beyond simulation bounds')
  }
  private makeMountains() {
    const hill=new SphereGeometry(1,48,24)
    const hp=hill.getAttribute('position'); for(let i=0;i<hp.count;i++){const x=hp.getX(i),y=hp.getY(i),z=hp.getZ(i); hp.setY(i,y*(1+.07*Math.sin(x*11+z*7)+.04*Math.cos(z*17)))} hill.computeVertexNormals()
    for(const [x,y,z,sx,sy,sz] of this.hills){const m=this.mesh(hill,this.materials.leaf,'JINDEV foothills');m.position.set(x!,y!,z!);m.scale.set(sx!,sy!,sz!)}
    this.sign('JINDEV',[28,9.5,71],12,2.1,Math.PI,'#fffaf0',undefined)
    this.box([28,8.35,71.2],[12,.2,.5],this.materials.concrete)
    for(const x of [24,32])this.box([x,7.7,71.3],[.12,1.2,.12],this.materials.metal)
  }
  private sign(text:string,position:number[],width:number,height:number,yaw:number,color:string,background?:string) {
    const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=256;const ctx=canvas.getContext('2d')!
    if(background){ctx.fillStyle=background;ctx.fillRect(0,0,1024,256)}ctx.fillStyle=color;ctx.font='bold 140px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,512,135,990)
    const texture=new CanvasTexture(canvas);texture.colorSpace=SRGBColorSpace;this.textures.add(texture)
    const mat=new MeshStandardMaterial({map:texture,transparent:!background,alphaTest:.4,roughness:.7,emissive:0xffffff,emissiveIntensity:.06})
    const mesh=this.mesh(new PlaneGeometry(width,height),mat,text+' sign');mesh.position.set(position[0]!,position[1]!,position[2]!);mesh.rotation.y=yaw
  }
  private makeIdentity() {
    // Fictional teal/cream identity, not the trade dress of a real convenience chain.
    this.box([-10,.08,25],[12,.2,15],this.materials.concrete)
    this.sign('JINCHELIS',[-5.95,3.4,25],7,.95,Math.PI/2,'#fff7db','#27656a')
    this.box([-5.6,2.8,25],[1.4,.14,7.5],this.materials.white,0,true)
    const vending=new MeshStandardMaterial({color:0x447e94,roughness:.5});this.box([-5.5,1.05,30],[.8,1.9,1.2],vending,0,true)
    this.sign('DRINKS',[-5.08,1.65,30],.9,.25,Math.PI/2,'#ffffff','#447e94')
    this.box([-5.1,2.4,18],[.09,4.8,.09],this.materials.metal)
    this.sign('J / MARKET',[-5.05,4.35,18],2.2,.65,Math.PI/2,'#fff7db','#27656a')
    this.box([8,1.4,34],[.1,2.8,.1],this.materials.metal)
    const mirror=this.mesh(new CylinderGeometry(.5,.5,.07,24),new MeshStandardMaterial({color:0xd6e4e5,metalness:.7,roughness:.25}),'Road mirror');mirror.position.set(8,2.9,34);mirror.rotation.x=Math.PI/2
  }
  async loadAssets(baseURL:string) {
    const loader=new GLTFLoader(),base=baseURL+'models/world/kenney/'
    const [a,e,l,u,tree,oak]=await Promise.all(['suburban/building-type-a.glb','suburban/building-type-e.glb','suburban/building-type-l.glb','suburban/building-type-u.glb','nature/tree_detailed.glb','nature/tree_oak.glb'].map(path=>loader.loadAsync(base+path).then(g=>g.scene)))
    const assets=[a!,e!,l!,u!,tree!,oak!];assets.forEach(asset=>this.resources.add(asset))
    if(this.disposed){this.dispose();return}
    const plots=[[-11,2,0],[-11,14,1],[-10,25,3],[11,10,2],[12,24,1],[-25,8,2],[-25,23,0],[2,49,1],[19,54,2],[30,30,0],[39,31,2],[88,39,2],[91,53,1],[70,5,0],[53,-21,1],[34,-31,2],[16,-44,1],[-4,-45,0],[-25,-23,2],[-25,-8,0],[-25,37,1],[11,-8,0],[27,13,1],[42,16,2],[92,21,0],[79,-12,1],[63,-25,2],[34,-45,0]]
    plots.forEach(([x,z,index],i)=>{
      const asset=assets[index!]!,scale=index===0?6.2:index===3?6.1:6.5,yaw=x!<0?Math.PI/2:x!>60?-Math.PI/2:0
      this.placeAsset(asset,new Vector3(x!,-.05,z!),new Vector3(scale,scale,scale),yaw,true)
      if(index!==3)this.details.frontage(x!,z!,yaw,i)
      // Compact plots; repeated foundations establish street rhythm without full decoration.
      this.box([x!,-.035,z!],[10,.09,10],this.materials.concrete)
      if(i%3===0)this.box([x!-4.6,.6,z!],[.18,1.2,7],this.materials.white)
    })
    const trees=[[-17,-4],[-18,13],[18,0],[19,32],[28,-7],[35,6],[40,-4],[-18,37],[-24,40],[19,20],[24,27],[35,25],[41,9],[43,0],[45,-3],[65,26],[67,34],[68,42],[72,68],[80,70],[88,63],[34,61],[25,64],[14,67],[-5,56],[-16,51],[-28,-35],[1,-43],[20,-39],[45,-30],[69,-7],[85,16]]
    trees.forEach(([x,z],i)=>{if(x!>18&&x!<40&&z!>45&&z!<80)return;const y=this.hillHeight(x!,z!);this.placeAsset(i%2?tree!:oak!,new Vector3(x!,y,z!),new Vector3(4.2,4.6,4.2),i*.7,i%3===0,i===0||i===10||i===20);this.crown(x!,y,z!,4.2,i===0||i===10||i===20)})
    // Curated banks and perimeter groves: road/river clearances are checked before placing.
    for(let i=0;i<160;i++){
      const edge=i<90, x=edge ? -39+(i%30)*4.7 : 36+Math.sin(i*2.4)*15,
        z=edge ? (i<30?-52:i<60?85:101) + Math.sin(i*1.7)*3 : 8+(i-90)*1.25
      const p=new Vector3(x,this.hillHeight(x,z),z)
      if((x>18&&x<40&&z>45&&z<80)||riverDistance(x,z)<8.4 || this.road.nearest(p).position.distanceTo(p)<8)continue
      const scale=3.6+(Math.sin(i*8.1)+1)*1.1
      this.placeAsset(i%3?tree!:oak!,p,new Vector3(scale,scale,scale),i*1.3,false,i===109||i===127);this.crown(x,p.y,z,scale,i===109||i===127)
    }
    // Fill the side silhouettes and forest the hill slopes, without touching the route.
    for(let i=0;i<100;i++){
      const x=i<40?(i%2?-40:101)+Math.sin(i*2.3)*3:-32+(i%20)*6,
        z=i<40?-40+Math.floor(i/2)*6.6:73+Math.floor((i-40)/20)*12+Math.sin(i)*3,
        y=this.hillHeight(x,z),p=new Vector3(x,y,z)
      if(riverDistance(x,z)<9 || this.road.nearest(p).position.distanceTo(p)<9)continue
      // Leave a small opening around the landmark lettering.
      if(Math.abs(x-28)<12&&z<80)continue
      const scale=3.7+(Math.sin(i*5.2)+1)*.6
      this.placeAsset(tree!,p,new Vector3(scale,scale,scale),i,false);this.crown(x,y,z,scale)
    }
    this.details.flush(); this.flush()
  }
  private placeAsset(source:Object3D,position:Vector3,scale:Vector3,yaw:number,shadow:boolean,_pink=false) {
    source.updateMatrixWorld(true);const placement=new Matrix4().compose(position,new Quaternion().setFromAxisAngle(new Vector3(0,1,0),yaw),scale)
    source.traverse(o=>{if(!(o instanceof Mesh))return;const original=Array.isArray(o.material)?o.material[0]:o.material;let mat=original
      if(original.name.toLowerCase().includes('leaf'))return // Rounded shared crowns replace kit leaf silhouettes at runtime.
      else if(original.name.toLowerCase().includes('wood'))mat=this.materials.bark
      else {const key=original.name;if(this.kitMaterials.has(key))mat=this.kitMaterials.get(key)!;else{this.kitMaterials.set(key,mat);if(mat instanceof MeshStandardMaterial){mat.metalness=0;mat.roughness=.88
          if(mat.map){
            const canvas=document.createElement('canvas');canvas.width=canvas.height=512;const ctx=canvas.getContext('2d')!;ctx.drawImage(mat.map.image as CanvasImageSource,0,0,512,512)
            const pixels=ctx.getImageData(0,0,512,512);this.kitPalette=ctx.getImageData(0,0,512,512)
            for(let i=0;i<pixels.data.length;i+=4){const r=pixels.data[i]!,g=pixels.data[i+1]!,b=pixels.data[i+2]!
              // Mint roof swatch becomes deep blue-grey tile; warm wood and cream remain.
              if(g>r*1.2&&g>b*1.03){const light=g/255;pixels.data[i]=42+light*20;pixels.data[i+1]=58+light*24;pixels.data[i+2]=65+light*26}
            }
            ctx.putImageData(pixels,0,0);ctx.fillStyle='#4a8746';ctx.fillRect(0,0,16,16);const texture=new CanvasTexture(canvas);texture.colorSpace=SRGBColorSpace;texture.flipY=mat.map.flipY;this.textures.add(texture);mat.map=texture
          }}}}
      let geometry:BufferGeometry=o.geometry
      if(original.name==='colormap'&&this.kitPalette){
        let styled=this.styledGeometry.get(geometry)
        if(!styled){styled=geometry.clone();const uv=styled.getAttribute('uv'),p=styled.getAttribute('position'),pixels=this.kitPalette.data
          for(let i=0;i<uv.count;i++){const ix=Math.max(0,Math.min(511,Math.floor(uv.getX(i)*512))),iy=Math.max(0,Math.min(511,Math.floor(uv.getY(i)*512))),k=(iy*512+ix)*4,r=pixels[k]!,g=pixels[k+1]!,b=pixels[k+2]!
            // Preserve low planter foliage while recoloring the same atlas swatch on roofs.
            if(p.getY(i)<.25&&g>r*1.2&&g>b*1.03)uv.setXY(i,8/512,8/512)
          }
          this.styledGeometry.set(geometry,styled)
        }
        geometry=styled
      }
      const key=geometry.uuid+mat.uuid+shadow;let batch=this.batches.get(key);if(!batch){batch={geometry,material:mat,matrices:[],shadow};this.batches.set(key,batch)}batch.matrices.push(new Matrix4().multiplyMatrices(placement,o.matrixWorld))
    })
  }
  private flush() {for(const batch of this.batches.values()){const mesh=new InstancedMesh(batch.geometry,batch.material,batch.matrices.length);batch.matrices.forEach((m,i)=>{mesh.setMatrixAt(i,m);if(batch.material===this.kitMaterials.get('colormap'))mesh.setColorAt(i,new Color([0xffffff,0xffeed7,0xe0e8e6,0xf2e9db][i%4]))});mesh.instanceMatrix.needsUpdate=true;mesh.castShadow=batch.shadow;mesh.receiveShadow=true;mesh.computeBoundingSphere();mesh.name='Shared world kit batch';this.root.add(mesh)}this.batches.clear()}
  installPhysics(physics:VehiclePhysics) {
    installWorldSurfaces(physics,this.road,this.terrain)
  }
  get stats() {
    const geometries=new Set<BufferGeometry>(),materials=new Set<Material>();let triangles=0,shadowCasters=0
    this.root.traverseVisible(o=>{if(o instanceof Mesh){geometries.add(o.geometry);(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>materials.add(m));triangles+=(o.geometry.index?.count??o.geometry.getAttribute('position').count)/3*(o instanceof InstancedMesh?o.count:1);if(o.castShadow)shadowCasters++}})
    return {triangles,geometries:geometries.size,materials:materials.size,shadowCasters,bounds:new Box3().setFromObject(this.root).getSize(new Vector3()).toArray()}
  }
  dispose() {
    this.disposed=true;this.root.removeFromParent();const geometries=new Set<BufferGeometry>(),materials=new Set<Material>()
    for(const root of [this.root,...this.resources])root.traverse(o=>{if(o instanceof Mesh||o instanceof LineSegments){if(o instanceof InstancedMesh)o.dispose();geometries.add(o.geometry);(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>materials.add(m))}})
    geometries.forEach(g=>g.dispose());materials.forEach(m=>{if(m instanceof MeshStandardMaterial||m instanceof MeshBasicMaterial)m.map?.dispose();m.dispose()});this.textures.forEach(t=>t.dispose())
  }
}
