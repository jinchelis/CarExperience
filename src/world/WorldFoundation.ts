import { perimeterSolids, roadsideClear } from './WorldIntegrity.ts'
import { createJindevGeometry, hillHeight } from './JindevTerrain.ts'
import { Neighborhood } from './Neighborhood.ts'
import { installEnvironmentCollision } from './EnvironmentCollision.ts'
import { DioramaDetails } from './DioramaDetails.ts'
import { Box3, BoxGeometry, CatmullRomCurve3, TubeGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh,  LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, SRGBColorSpace, RepeatWrapping, Vector3, type Material } from 'three'
import { createAsphalt, createTerrainGeometry, createVergeSections, installWorldSurfaces, terrainHeight } from './WorldSurfaces.ts'
import type { VehiclePhysics } from '../car/VehiclePhysics.ts'
import { RoadLoop, worldBounds } from './RoadLoop.ts'
import { RoadNetwork } from './RoadNetwork.ts'
import { createTownLayout, floorHeight } from './TownLayout.ts'
import { TownDistricts } from './TownDistricts.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { JindevLandmark } from './JindevLandmark.ts'
import { createCanalWater } from './CanalWater.ts'
import { WildlifeCrossings } from './WildlifeCrossings.ts'
import { NightRoadLighting, type RoadLamp } from './NightRoadLighting.ts'

/** Curated finite town. Kit sources are shared; world owns their resources. */
export class WorldFoundation {
  readonly root = new Group()
  private details: DioramaDetails
  private landmark: JindevLandmark
  private districts: TownDistricts
  private roadLighting: NightRoadLighting
  private nightLighting = 0
  private ambientTime = { value: 0 }
  private canalAtmosphere = { value: new Vector3() }
  readonly road = new RoadLoop()
  readonly network = new RoadNetwork(this.road)
  readonly wildlife = new WildlifeCrossings(this.network)
  readonly town = createTownLayout(this.network)
  readonly terrain: PlaneGeometry
  readonly roadGeometry: BufferGeometry
  readonly bounds = worldBounds
  readonly materials = {
    grass:new MeshStandardMaterial({color:0x5d853e,roughness:0.95}), road:new MeshStandardMaterial({color:0x39454b,roughness:.94}),
    concrete:new MeshStandardMaterial({color:0xbcc1b8,roughness:1}),
    boundary:new MeshStandardMaterial({color:0x727d6b,roughness:1}),
    metal:new MeshStandardMaterial({color:0x646d6d,roughness:.75}), white:new MeshStandardMaterial({color:0xf5f0da,roughness:.8}),
    leaf:new MeshStandardMaterial({color:0x367742,roughness:1}), leafLight:new MeshStandardMaterial({color:0x578b40,roughness:1}), pink:new MeshStandardMaterial({color:0xe9a7bf,roughness:1}), bark:new MeshStandardMaterial({color:0x76634c,roughness:1}),
  }
  readonly neighborhood = new Neighborhood(this.road, this.network, this.town, this.ambientTime)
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
    this.districts = new TownDistricts(this.town)
    this.root.add(this.details.root, this.landmark.root, this.districts.root)
    const terrain=createTerrainGeometry(this.network);this.terrain=terrain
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
    for(const route of this.network.routes.filter(route => route.id !== 'market-lane')) for(let i=0;i<route.length;i+=6){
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
    this.root.add(createCanalWater(this.ambientTime, this.canalAtmosphere), this.wildlife.root)
    this.makeBridge();this.makeMountains();this.makeIdentity();this.makeBoundary()
    this.makeLookout()
    this.roadLighting = new NightRoadLighting(this.makeRoadLamps())
    this.root.add(this.roadLighting.root)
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
  update(delta:number) { this.ambientTime.value+=Math.min(Math.max(delta,0),.1) }
  setNightLighting(amount: number, dusk = 0, rain = 0) {
    this.canalAtmosphere.value.set(dusk, amount, rain)
    const lamps = Math.min(1, amount + dusk * .58)
    if (lamps === this.nightLighting) return
    this.nightLighting = lamps
    this.roadLighting.setNight(lamps)
    this.neighborhood.setNight(lamps)
    this.districts.setNight(lamps)
  }
  private makeRoadLamps() {
    const lamps: RoadLamp[] = [...this.details.lamps]
    for (const pole of this.town.solids.filter(solid => solid.name === 'East utility pole')) {
      const point = new Vector3(pole.x, 5.12, pole.z)
      const sample = this.network.nearest(point)
      const toRoad = sample.position.clone().sub(point).setY(0).normalize()
      const arm = point.clone().addScaledVector(toRoad, .58)
      this.box(arm.toArray(), [.08, .08, 1.3], this.materials.metal, Math.atan2(toRoad.x, toRoad.z))
      lamps.push({ position: point.addScaledVector(toRoad, 1.15).add(new Vector3(0, -.07, 0)),
        route: sample.route, progress: sample.progress })
    }
    for (const [index, distance] of [-10, 0, 10].entries()) {
      const progress = this.road.bridgeProgress + distance / this.road.length
      const sample = this.road.sample(progress)
      const side = new Vector3(sample.tangent.z, 0, -sample.tangent.x)
      const position = sample.position.clone().addScaledVector(side, index % 2 ? -4.94 : 4.94)
      position.y += 1.08
      lamps.push({ position, route: this.road, progress, bridge: true })
    }
    const route = this.network.hillside
    const progress = (this.network.hillsideLookout.start + this.network.hillsideLookout.end) / 2
    const sample = route.sample(progress)
    const point = sample.position.clone().addScaledVector(new Vector3(sample.tangent.z, 0, -sample.tangent.x), -5.55)
    this.box([point.x, point.y + .98, point.z], [.14, 2.64, .14], this.materials.metal)
    lamps.push({ position: point.add(new Vector3(0, 2.32, 0)), route, progress })
    return lamps
  }
  private makeLookout() {
    const hill = this.network.hillside
    for (const [u, side] of [[.036, -1], [.43, -1], [.966, 1]] as const) {
      const sample = hill.sample(u)
      const offset = new Vector3(sample.tangent.z, 0, -sample.tangent.x).multiplyScalar(side * 5.25)
      const p = sample.position.clone().add(offset)
      const yaw = Math.atan2(-offset.x, -offset.z)
      this.box([p.x, p.y + .56, p.z], [.075, 1.70, .075], this.materials.metal)
      this.sign('CANAL LOOKOUT  /  運河展望台', [p.x, p.y + 1.42, p.z], 3.05, .38, yaw, '#faf1cc', '#34575c')
    }
    const sample = hill.sample(.446)
    const side = new Vector3(sample.tangent.z, 0, -sample.tangent.x).normalize()
    const point = sample.position.clone().addScaledVector(side, 7.7)
    const base = terrainHeight(this.terrain, point.x, point.z)
    const yaw = Math.atan2(side.x, side.z)
    const wood = new MeshStandardMaterial({ color: 0x9a7853, roughness: .83 })
    this.box([point.x, base + .05, point.z], [2.4, .16, 1.10], this.materials.concrete, yaw)
    this.box([point.x, base + .49, point.z], [1.85, .10, .40], wood, yaw)
    const back = point.clone().addScaledVector(side, -.17)
    this.box([back.x, base + .78, back.z], [1.85, .42, .10], wood, yaw)
    for (const leg of [-.7, .7]) {
      const foot = point.clone().addScaledVector(new Vector3(side.z, 0, -side.x), leg)
      this.box([foot.x, base + .28, foot.z], [.10, .43, .34], this.materials.metal, yaw)
    }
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
    const hill = createJindevGeometry()
    const positions = hill.getAttribute('position'), normals = hill.getAttribute('normal'), colors = []
    const meadow = new Color(0x31472c), moss = new Color(0x4a603a), rock = new Color(0x737c75)
    const strata = new Color(0x444e4a), color = new Color(), cliff = new Color()
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i)
      const seam = Math.sin(y * 1.1 + x * .21 - z * .12) * .25 + .56
      cliff.copy(strata).lerp(rock, seam)
      const exposed = Math.max(0, Math.min(.93, (1 - normals.getY(i)) * 3.1 + Math.max(0, y - 16) * .065))
      color.copy(meadow).lerp(moss, Math.max(0, Math.min(1, .53 + Math.sin(x * .24 + z * .18) * .35)))
        .lerp(cliff, exposed * Math.max(0, Math.min(1, (y - 4) / 9)))
      colors.push(color.r,color.g,color.b)
    }
    hill.setAttribute('color',new Float32BufferAttribute(colors,3))
    this.mesh(hill, new MeshStandardMaterial({ vertexColors:true, roughness:.96 }), 'JINDEV ridges and eroded foothills')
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
    await this.neighborhood.load(baseURL, (x, z) => Math.max(hillHeight(x, z), terrainHeight(this.terrain, x, z)))
    this.root.add(this.neighborhood.root)
    this.neighborhood.sources.forEach(s=>this.resources.add(s))
    if(this.disposed){this.dispose();return}
    this.flush()
  }
  private flush() {for(const batch of this.batches.values()){const mesh=new InstancedMesh(batch.geometry,batch.material,batch.matrices.length);batch.matrices.forEach((m,i)=>{mesh.setMatrixAt(i,m)});mesh.instanceMatrix.needsUpdate=true;mesh.castShadow=batch.shadow;mesh.receiveShadow=true;mesh.computeBoundingSphere();mesh.name='Shared world kit batch';this.root.add(mesh)}this.batches.clear()}
  installPhysics(physics:VehiclePhysics) {
    installWorldSurfaces(physics,this.network,this.terrain)
    installEnvironmentCollision(physics,this.collisionLayout)
  }
  get collisionLayout() {
    return [...this.neighborhood.layout.solids,...this.neighborhood.layout.secondary,
      ...this.town.solids,...this.town.secondary,...this.landmark.solids,...this.details.solids]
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
    for(const root of [this.root,...this.resources])root.traverse(o=>{if(o instanceof Mesh||o instanceof LineSegments){if(o instanceof InstancedMesh)o.dispose();geometries.add(o.geometry);(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>materials.add(m))}})
    geometries.forEach(g=>g.dispose());materials.forEach(m=>{if(m instanceof MeshStandardMaterial||m instanceof MeshBasicMaterial)m.map?.dispose();m.dispose()});this.textures.forEach(t=>t.dispose())
  }
}
