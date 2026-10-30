import { Box3, BoxGeometry, BufferGeometry, CanvasTexture, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, SphereGeometry, SRGBColorSpace, Vector3, type Material } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createTerrainGeometry, installWorldSurfaces } from './WorldSurfaces.ts'
import type { VehiclePhysics } from '../car/VehiclePhysics.ts'
import { RoadLoop, riverPoints, worldBounds } from './RoadLoop.ts'

/** Curated finite Phase-1 layout. Kit sources are shared; world owns their resources. */
export class WorldFoundation {
  readonly root = new Group()
  readonly road = new RoadLoop()
  readonly terrain: PlaneGeometry
  readonly roadGeometry: BufferGeometry
  readonly bounds = worldBounds
  readonly materials = {
    grass:new MeshStandardMaterial({color:0x78aa52,roughness:1}), road:new MeshStandardMaterial({color:0x515d65,roughness:.94}),
    concrete:new MeshStandardMaterial({color:0xc7c9b8,roughness:1}), water:new MeshStandardMaterial({color:0x389eb1,roughness:.32,metalness:.12}),
    metal:new MeshStandardMaterial({color:0x646d6d,roughness:.75}), white:new MeshStandardMaterial({color:0xf5f0da,roughness:.8}),
    leaf:new MeshStandardMaterial({color:0x438f47,roughness:1}), pink:new MeshStandardMaterial({color:0xe8a4bd,roughness:1}), bark:new MeshStandardMaterial({color:0x76634c,roughness:1}),
  }
  private boxGeometry = new BoxGeometry(1,1,1)
  private cylinder = new CylinderGeometry(1,1,1,8)
  private resources = new Set<Object3D>()
  private textures = new Set<CanvasTexture>()
  private batches = new Map<string,{geometry:BufferGeometry;material:Material;matrices:Matrix4[];shadow:boolean}>()
  private dummy = new Object3D()
  private kitMaterials = new Map<string,Material>()
  private disposed = false
  constructor() {
    this.root.name='Japanese suburb / PHASE 1'
    const terrain=createTerrainGeometry();this.terrain=terrain
    this.mesh(terrain,this.materials.grass,'Terrain / authored canal bed')
    this.roadGeometry=this.road.ribbon();this.mesh(this.roadGeometry,this.materials.road,'Continuous road')
    for(const side of [-1,1])this.mesh(this.road.ribbon(1.35,side*4.7,-.055),this.materials.concrete,'Compact verge / sidewalk')
    const marking=new MeshStandardMaterial({color:0xf4eacf,roughness:1})
    for(let i=0;i<this.road.length;i+=6){const s=this.road.sample(i/this.road.length);this.box([s.position.x,s.position.y+.012,s.position.z],[.12,.012,2.4],marking,Math.atan2(s.tangent.x,s.tangent.z),false)}
    this.makeRiver();this.makeBridge();this.makeMountains();this.makeIdentity()
  }
  private mesh(geometry:BufferGeometry,material:Material,name:string,shadow=false) {const m=new Mesh(geometry,material);m.name=name;m.receiveShadow=true;m.castShadow=shadow;this.root.add(m);return m}
  private instance(geometry:BufferGeometry,material:Material,position:number[],scale:number[],yaw=0,shadow=false) {
    const key=geometry.uuid+material.uuid+shadow
    let batch=this.batches.get(key);if(!batch){batch={geometry,material,matrices:[],shadow};this.batches.set(key,batch)}
    this.dummy.position.set(position[0]!,position[1]!,position[2]!);this.dummy.scale.set(scale[0]!,scale[1]!,scale[2]!);this.dummy.rotation.set(0,yaw,0);this.dummy.updateMatrix();batch.matrices.push(this.dummy.matrix.clone())
  }
  private box(position:number[],scale:number[],material:Material,yaw=0,shadow=false){this.instance(this.boxGeometry,material,position,scale,yaw,shadow)}
  private makeRiver() {
    const p:number[]=[],idx:number[]=[]
    for(let i=0;i<riverPoints.length;i++){const a=riverPoints[Math.max(0,i-1)]!,b=riverPoints[Math.min(riverPoints.length-1,i+1)]!,c=riverPoints[i]!,side=new Vector3(b[1]-a[1],0,a[0]-b[0]).normalize();for(const sign of [-1,1])p.push(c[0]+side.x*4.5*sign,-1.15,c[1]+side.z*4.5*sign);if(i<riverPoints.length-1){const k=i*2;idx.push(k,k+2,k+1,k+1,k+2,k+3)}}
    const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(p,3));g.setIndex(idx);g.computeVertexNormals();this.mesh(g,this.materials.water,'Canal / simple Bright Day water')
    const pond=new Mesh(new CylinderGeometry(6,6,.1,32),this.materials.water);pond.position.set(50,-1.2,5);this.root.add(pond)
  }
  private makeBridge() {
    const center=this.road.bridgeProgress*this.road.length
    this.mesh(this.road.ribbon(10.7,0,-.06,64,(center-14)/this.road.length,(center+14)/this.road.length),this.materials.concrete,'Continuous bridge deck',true)
    for(let d=-14;d<=14;d+=2){const s=this.road.sample((center+d)/this.road.length),yaw=Math.atan2(s.tangent.x,s.tangent.z),left=new Vector3(s.tangent.z,0,-s.tangent.x).normalize();
      for(const side of [-1,1]){const p=s.position.clone().addScaledVector(left,side*5.1);this.box([p.x,p.y+.6,p.z],[.1,1.2,.1],this.materials.metal,yaw);this.box([p.x,p.y+1.15,p.z],[.1,.12,2.2],this.materials.white,yaw);this.box([p.x,p.y+.55,p.z],[.07,.07,2.2],this.materials.metal,yaw)}
    }
    for(const d of [-10,10]){const s=this.road.sample((center+d)/this.road.length);this.box([s.position.x,-.25,s.position.z],[7,2.6,1.4],this.materials.concrete,Math.atan2(s.tangent.x,s.tangent.z))}
  }
  private makeMountains() {
    const hill=new SphereGeometry(1,32,16)
    for(const [x,y,z,sx,sy,sz] of [[24,-1,74,24,17,25],[-12,-2,94,30,18,22],[63,-2,108,27,20,24]]){const m=this.mesh(hill,this.materials.leaf,'JINDEV foothills');m.position.set(x!,y!,z!);m.scale.set(sx!,sy!,sz!)}
    this.sign('JINDEV',[28,3,49],10,1.8,Math.PI,'#fffaf0',undefined)
    for(const x of [24,32])this.box([x,1.5,49.3],[.12,3,.12],this.materials.metal)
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
    // A few intentional poles and one shared line buffer, not hundreds of tubes.
    const polePoints=[[-5,2],[-5,18],[-5,36],[11,46],[30,49]],wires:number[]=[]
    for(const [x,z] of polePoints){this.instance(this.cylinder,this.materials.metal,[x!,4.1,z!],[.13,8.2,.13]);this.box([x!,7.3,z!],[2.2,.13,.13],this.materials.metal)}
    for(let i=1;i<polePoints.length;i++)for(const offset of [-.8,0,.8]){const a=polePoints[i-1]!,b=polePoints[i]!;for(let j=0;j<12;j++)for(const t of [j/12,(j+1)/12])wires.push(a[0]!+(b[0]!-a[0]!)*t+offset,7.35-Math.sin(t*Math.PI)*.45,a[1]!+(b[1]!-a[1]!)*t)}
    const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(wires,3));this.root.add(new LineSegments(g,new LineBasicMaterial({color:0x414a50})))
    this.box([8,1.4,34],[.1,2.8,.1],this.materials.metal)
    const mirror=this.mesh(new CylinderGeometry(.5,.5,.07,24),new MeshStandardMaterial({color:0xd6e4e5,metalness:.7,roughness:.25}),'Road mirror');mirror.position.set(8,2.9,34);mirror.rotation.x=Math.PI/2
  }
  async loadAssets(baseURL:string) {
    const loader=new GLTFLoader(),base=baseURL+'models/world/kenney/'
    const [a,e,l,u,tree,oak]=await Promise.all(['suburban/building-type-a.glb','suburban/building-type-e.glb','suburban/building-type-l.glb','suburban/building-type-u.glb','nature/tree_detailed.glb','nature/tree_oak.glb'].map(path=>loader.loadAsync(base+path).then(g=>g.scene)))
    const assets=[a!,e!,l!,u!,tree!,oak!];assets.forEach(asset=>this.resources.add(asset))
    if(this.disposed){this.dispose();return}
    const plots=[[-11,2,0],[-11,14,1],[-10,25,3],[11,10,2],[12,24,1],[-25,8,2],[-25,23,0],[2,49,1],[19,54,2],[30,30,0],[39,31,2],[88,39,2],[91,53,1],[70,5,0],[53,-21,1],[34,-31,2],[16,-44,1],[-4,-45,0],[-25,-23,2]]
    plots.forEach(([x,z,index],i)=>{
      const asset=assets[index!]!,scale=index===0?6.2:index===3?6.1:6.5,yaw=x!<0?Math.PI/2:x!>60?-Math.PI/2:0
      this.placeAsset(asset,new Vector3(x!,-.05,z!),new Vector3(scale,scale,scale),yaw,true)
      // Compact plots; repeated foundations establish street rhythm without full decoration.
      this.box([x!,-.035,z!],[10,.09,10],this.materials.concrete)
      if(i%3===0)this.box([x!-4.6,.6,z!],[.18,1.2,7],this.materials.white)
    })
    const trees=[[-18,37],[-24,40],[19,20],[24,27],[35,25],[41,9],[43,0],[45,-3],[65,26],[67,34],[68,42],[72,68],[80,70],[88,63],[34,61],[25,64],[14,67],[-5,56],[-16,51],[-28,-35],[1,-43],[20,-39],[45,-30],[69,-7],[85,16]]
    trees.forEach(([x,z],i)=>this.placeAsset(i%2?tree!:oak!,new Vector3(x!,0,z!),new Vector3(4.2,4.6,4.2),i*.7,i%3===0,i===0||i===10||i===20))
    this.flush()
  }
  private placeAsset(source:Object3D,position:Vector3,scale:Vector3,yaw:number,shadow:boolean,pink=false) {
    source.updateMatrixWorld(true);const placement=new Matrix4().compose(position,new Quaternion().setFromAxisAngle(new Vector3(0,1,0),yaw),scale)
    source.traverse(o=>{if(!(o instanceof Mesh))return;const original=Array.isArray(o.material)?o.material[0]:o.material;let mat=original
      if(original.name.toLowerCase().includes('leaf'))mat=pink?this.materials.pink:this.materials.leaf
      else if(original.name.toLowerCase().includes('wood'))mat=this.materials.bark
      else {const key=original.name;if(this.kitMaterials.has(key))mat=this.kitMaterials.get(key)!;else{this.kitMaterials.set(key,mat);if(mat instanceof MeshStandardMaterial){mat.metalness=0;mat.roughness=.88}}}
      const key=o.geometry.uuid+mat.uuid+shadow;let batch=this.batches.get(key);if(!batch){batch={geometry:o.geometry,material:mat,matrices:[],shadow};this.batches.set(key,batch)}batch.matrices.push(new Matrix4().multiplyMatrices(placement,o.matrixWorld))
    })
  }
  private flush() {for(const batch of this.batches.values()){const mesh=new InstancedMesh(batch.geometry,batch.material,batch.matrices.length);batch.matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.instanceMatrix.needsUpdate=true;mesh.castShadow=batch.shadow;mesh.receiveShadow=true;mesh.computeBoundingSphere();mesh.name='Shared world kit batch';this.root.add(mesh)}this.batches.clear()}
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
