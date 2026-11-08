import { createHillGeometry, hillHeight, hills, perimeterSolids, roadsideClear } from './WorldIntegrity.ts'
import { Neighborhood } from './Neighborhood.ts'
import { installEnvironmentCollision } from './EnvironmentCollision.ts'
import { DioramaDetails } from './DioramaDetails.ts'
import { Box3, BoxGeometry, CatmullRomCurve3, TubeGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh,  LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, SRGBColorSpace, RepeatWrapping, Vector3, type Material } from 'three'
import { createAsphalt, createTerrainGeometry, createVergeSections, installWorldSurfaces } from './WorldSurfaces.ts'
import type { VehiclePhysics } from '../car/VehiclePhysics.ts'
import { RoadLoop, riverPoints, worldBounds } from './RoadLoop.ts'
import { RoadNetwork } from './RoadNetwork.ts'
import { createTownLayout, floorHeight } from './TownLayout.ts'
import { TownDistricts } from './TownDistricts.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { JindevLandmark } from './JindevLandmark.ts'

/** Curated finite town. Kit sources are shared; world owns their resources. */
export class WorldFoundation {
  readonly root = new Group()
  private details: DioramaDetails
  private landmark: JindevLandmark
  private waterTime = { value: 0 }
  readonly road = new RoadLoop()
  readonly network = new RoadNetwork(this.road)
  readonly town = createTownLayout(this.network)
  readonly terrain: PlaneGeometry
  readonly roadGeometry: BufferGeometry
  readonly bounds = worldBounds
  readonly materials = {
    grass:new MeshStandardMaterial({color:0x5d853e,roughness:0.95}), road:new MeshStandardMaterial({color:0x39454b,roughness:.94}),
    concrete:new MeshStandardMaterial({color:0xbcc1b8,roughness:1}), water:new MeshStandardMaterial({color:0x235f63,roughness:.18,metalness:.22}),
    boundary:new MeshStandardMaterial({color:0x727d6b,roughness:1}),
    metal:new MeshStandardMaterial({color:0x646d6d,roughness:.75}), white:new MeshStandardMaterial({color:0xf5f0da,roughness:.8}),
    leaf:new MeshStandardMaterial({color:0x367742,roughness:1}), leafLight:new MeshStandardMaterial({color:0x578b40,roughness:1}), pink:new MeshStandardMaterial({color:0xe9a7bf,roughness:1}), bark:new MeshStandardMaterial({color:0x76634c,roughness:1}),
  }
  readonly neighborhood = new Neighborhood(this.road, this.network, this.town)
  private boxGeometry = new BoxGeometry(1,1,1)
  private resources = new Set<Object3D>()
  private textures = new Set<CanvasTexture>()
  private batches = new Map<string,{geometry:BufferGeometry;material:Material;matrices:Matrix4[];shadow:boolean}>()
  private dummy = new Object3D()
  private disposed = false
  constructor() {
    this.root.name='Japanese suburban diorama / Bright Day'
    this.details = new DioramaDetails(this.road,[...this.neighborhood.layout.plots,...this.town.buildings.map(p=>({...p,height:p.floors*floorHeight,index:-1,store:!!p.sign}))],this.network)
    this.landmark = new JindevLandmark()
    this.root.add(this.details.root, this.landmark.root, new TownDistricts(this.town).root)
    const terrain=createTerrainGeometry();this.terrain=terrain
    this.mesh(terrain,this.materials.grass,'Terrain / authored canal bed')
    this.roadGeometry=createAsphalt(this.network);this.mesh(this.roadGeometry,this.materials.road,'Connected asphalt')
    this.makeSurfaceMaterials()
    const edges = this.network.routes.flatMap(route => [-1,1].flatMap(side => {
      const offset = side * (route.width / 2 - .3)
      const sections = this.network.roadsideSections(route,offset).flatMap(([start,end]):[number,number][] => {
        const turnout = this.network.turnout
        return route === this.road && side < 0 && start < turnout.end && end > turnout.start ?
          [[start, Math.min(end,turnout.start)], [Math.max(start,turnout.end),end]] : [[start,end]]
      })
      return sections.filter(([start,end])=>end>start).map(([start,end]) =>
        route.ribbon(.075,offset,.01,Math.ceil((end-start)*route.length/.55),start,end))
    }))
    this.mesh(mergeGeometries(edges)!,this.materials.white,'Road edges with open junctions')
    edges.forEach(edge=>edge.dispose())
    this.mesh(createVergeSections(this.network),this.materials.concrete,'Beveled compact verges and sidewalks')
    const marking=new MeshStandardMaterial({color:0xf4eacf,roughness:1,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4})
    this.materials.white.polygonOffset=true;this.materials.white.polygonOffsetFactor=-4;this.materials.white.polygonOffsetUnits=-4
    for(const route of this.network.routes.slice(0,2)) for(let i=0;i<route.length;i+=6){
      const s=route.sample(i/route.length)
      if(!this.network.nearJunction(route,s.progress,7)) this.box([s.position.x,s.position.y+.012,s.position.z],[.12,.012,2.4],marking,Math.atan2(s.tangent.x,s.tangent.z))
    }
    for (const { branch } of this.network.junctions) {
      const entry = branch.progress === 0
      const s = branch.route.sample(branch.progress + (entry ? 1 : -1) * 6 / branch.route.length)
      const lane = new Vector3(s.tangent.z,0,-s.tangent.x).normalize().multiplyScalar(s.width * (entry ? -.25 : .25))
      this.box([s.position.x+lane.x,s.position.y+.014,s.position.z+lane.z],
        [s.width/2-.35,.012,.22],marking,Math.atan2(s.tangent.x,s.tangent.z))
    }
    for (let u = this.network.turnout.start; u < this.network.turnout.end; u += 3.4 / this.road.length) {
      const s = this.road.sample(u)
      const side = new Vector3(s.tangent.z,0,-s.tangent.x).normalize()
      const p = s.position.clone().addScaledVector(side, -3.7)
      this.box([p.x,p.y+.015,p.z],[.075,.012,1.25],marking,Math.atan2(s.tangent.x,s.tangent.z))
    }
    this.makeRiver();this.makeBridge();this.makeMountains();this.makeIdentity();this.makeBoundary()
    for(const s of perimeterSolids())this.box([s.x,s.y,s.z],[s.width,s.height,s.depth],this.materials.boundary,s.yaw)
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
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float waterTime; varying vec3 waterPosition;').replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal=normalize(normal+vec3(.055*sin(waterPosition.z*3.5+waterPosition.x*1.8+waterTime*.9)+.025*sin(waterPosition.x*6.0+waterTime*.5),.02*cos(waterPosition.x*8.0-waterTime),.045*sin(waterPosition.z*7.0-waterTime*.7)));')
    }
    this.materials.water.customProgramCacheKey=()=> 'suburban-ripples-v3'
    // Multi-tonal Japanese suburban ground texture with lawn, thatch, and soil variation
    const lawn=document.createElement('canvas');lawn.width=lawn.height=256
    const lc=lawn.getContext('2d')!;lc.fillStyle='#5b803b';lc.fillRect(0,0,256,256)
    let gseed=341;const grand=()=>{gseed=(Math.imul(gseed,1664525)+1013904223)>>>0;return gseed/4294967296}
    for(let i=0;i<320;i++){
      const x=grand()*256, y=grand()*256, r=10+grand()*22
      lc.fillStyle=i%3===0?'rgba(128,154,72,0.18)':i%3===1?'rgba(168,156,108,0.15)':'rgba(74,104,46,0.16)'
      lc.beginPath();lc.ellipse(x,y,r,r*0.75,grand()*Math.PI,0,Math.PI*2);lc.fill()
    }
    for(let i=0;i<400;i++){
      lc.fillStyle=i%2?'rgba(215,206,162,0.08)':'rgba(48,68,30,0.09)'
      lc.fillRect(grand()*256,grand()*256,1.5+grand()*2,2+grand()*3)
    }
    const grass=new CanvasTexture(lawn);grass.wrapS=grass.wrapT=RepeatWrapping;grass.repeat.set(12,16);grass.colorSpace=SRGBColorSpace;this.textures.add(grass);this.materials.grass.map=grass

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
      for(const side of [-1,1]){const p=s.position.clone().addScaledVector(left,side*5.1);this.box([p.x,p.y+.6,p.z],[.1,1.2,.1],this.materials.metal,yaw)}
    }
    for(const side of [-1,1])for(const height of [.55,1.15]){
      const points=Array.from({length:57},(_,i)=>{const s=this.road.sample((center-15+i*.5357)/this.road.length);return s.position.clone().add(new Vector3(s.tangent.z*side*5.1,height,-s.tangent.x*side*5.1))})
      this.mesh(new TubeGeometry(new CatmullRomCurve3(points),112,.045,6,false),height>1?this.materials.white:this.materials.metal,'Continuous bridge handrail')
    }
    for(const d of [-10,10]){const s=this.road.sample((center+d)/this.road.length);this.box([s.position.x,-.25,s.position.z],[7,2.6,1.4],this.materials.concrete,Math.atan2(s.tangent.x,s.tangent.z))}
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
    const hill=createHillGeometry()
    const positions = hill.getAttribute('position'), colors = []
    const shade = new Color(0x1a2d1c), moss = new Color(0x354b2b), scree = new Color(0x484d48), rock = new Color(0x5e635e), ridge = new Color(0x818780)
    const color = new Color()
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i)
      const strata = Math.sin(y * 30 + x * 9 + z * 7) * 0.08 + Math.cos(z * 18 + x * 4) * 0.04
      const elev = Math.max(0, (y + 0.15) / 1.15)
      const t = Math.max(0, Math.min(1, elev + strata))
      if (t < 0.28) {
        color.copy(shade).lerp(moss, t / 0.28)
      } else if (t < 0.58) {
        color.copy(moss).lerp(scree, (t - 0.28) / 0.3)
      } else if (t < 0.82) {
        color.copy(scree).lerp(rock, (t - 0.58) / 0.24)
      } else {
        color.copy(rock).lerp(ridge, (t - 0.82) / 0.18)
      }
      colors.push(color.r,color.g,color.b)
    }
    hill.setAttribute('color',new Float32BufferAttribute(colors,3))
    const foothills = new MeshStandardMaterial({vertexColors:true,roughness:0.96})
    for(const [x,y,z,sx,sy,sz] of hills){const m=this.mesh(hill,foothills,'JINDEV foothills');m.position.set(x,y,z);m.scale.set(sx,sy,sz)}
  }
  private sign(text:string,position:number[],width:number,height:number,yaw:number,color:string,background?:string) {
    const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=256;const ctx=canvas.getContext('2d')!
    if(background){ctx.fillStyle=background;ctx.fillRect(0,0,1024,256)}ctx.fillStyle=color;ctx.font='bold 140px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,512,135,990)
    const texture=new CanvasTexture(canvas);texture.colorSpace=SRGBColorSpace;this.textures.add(texture)
    const mat=new MeshStandardMaterial({map:texture,transparent:!background,alphaTest:.4,roughness:.7,emissive:0xffffff,emissiveIntensity:.06})
    const mesh=this.mesh(new PlaneGeometry(width,height),mat,text+' sign');mesh.position.set(position[0]!,position[1]!,position[2]!);mesh.rotation.y=yaw
  }
  private makeIdentity() {
    this.sign('JINCHELIS',[-6.81,3.45,25],7.7,.65,Math.PI/2,'#fff7db','#27656a')
    const s=this.road.sample(.12),side=new Vector3(s.tangent.z,0,-s.tangent.x).normalize(),p=s.position.clone().addScaledVector(side,6.5)
    if(!roadsideClear(this.road,p.x,p.z,.45))throw new Error('Road mirror clearance')
    this.box([p.x,1.4,p.z],[.09,2.8,.09],this.materials.metal)
    const mirror=this.mesh(new CylinderGeometry(.42,.42,.07,32),new MeshStandardMaterial({color:0xd6e4e5,metalness:.8,roughness:.18}),'Convex road mirror / outside asphalt')
    mirror.position.set(p.x,2.9,p.z);mirror.rotation.set(Math.PI/2,0,-Math.atan2(side.x,side.z))
  }
  async loadAssets(baseURL:string) {
    await this.neighborhood.load(baseURL,hillHeight)
    this.root.add(this.neighborhood.root)
    this.neighborhood.sources.forEach(s=>this.resources.add(s))
    if(this.disposed){this.dispose();return}
    this.flush()
  }
  private flush() {for(const batch of this.batches.values()){const mesh=new InstancedMesh(batch.geometry,batch.material,batch.matrices.length);batch.matrices.forEach((m,i)=>{mesh.setMatrixAt(i,m)});mesh.instanceMatrix.needsUpdate=true;mesh.castShadow=batch.shadow;mesh.receiveShadow=true;mesh.computeBoundingSphere();mesh.name='Shared world kit batch';this.root.add(mesh)}this.batches.clear()}
  installPhysics(physics:VehiclePhysics) {
    installWorldSurfaces(physics,this.network,this.terrain)
    installEnvironmentCollision(physics,[...this.neighborhood.layout.solids,...this.neighborhood.layout.secondary,...this.town.solids,...this.town.secondary])
  }
  get dioramaBounds() {
    const bounds = new Box3().setFromObject(this.root)
    // The distant landscape apron surrounds the playable diorama.
    bounds.min.x = this.bounds.minX
    bounds.min.z = this.bounds.minZ
    bounds.max.x = this.bounds.maxX
    bounds.max.z = this.bounds.maxZ
    return bounds
  }
  get stats() {
    const geometries=new Set<BufferGeometry>(),materials=new Set<Material>();let triangles=0,shadowCasters=0
    this.root.traverseVisible(o=>{if(o instanceof Mesh){geometries.add(o.geometry);(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>materials.add(m));triangles+=(o.geometry.index?.count??o.geometry.getAttribute('position').count)/3*(o instanceof InstancedMesh?o.count:1);if(o.castShadow)shadowCasters++}})
    return {triangles,geometries:geometries.size,materials:materials.size,shadowCasters,bounds:new Box3().setFromObject(this.root).getSize(new Vector3()).toArray()}
  }
  dispose() {
    this.disposed=true;this.root.removeFromParent();const geometries=new Set<BufferGeometry>(),materials=new Set<Material>()
    this.landmark.dispose()
    for(const root of [this.root,...this.resources])root.traverse(o=>{if(o instanceof Mesh||o instanceof LineSegments){if(o instanceof InstancedMesh)o.dispose();geometries.add(o.geometry);(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>materials.add(m))}})
    geometries.forEach(g=>g.dispose());materials.forEach(m=>{if(m instanceof MeshStandardMaterial||m instanceof MeshBasicMaterial)m.map?.dispose();m.dispose()});this.textures.forEach(t=>t.dispose())
  }
}
