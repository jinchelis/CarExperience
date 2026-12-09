import { Box3, BoxGeometry, BufferGeometry, CircleGeometry, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, InstancedMesh, LOD, Matrix4, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, SRGBColorSpace, TextureLoader, Vector3, type Material } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createNeighborhoodLayout, localPoint, roadDistance, type Plot } from './NeighborhoodLayout.ts'
import { riverDistance, type RoadLoop } from './RoadLoop.ts'
import type { RoadNetwork } from './RoadNetwork.ts'
import { inFootprint, type TownLayout } from './TownLayout.ts'
import { createResidentialRoofs, residentialFamily, residentialAdditions } from './ResidentialKit.ts'

function sway(material: MeshStandardMaterial, time: { value: number }, shrub = false) {
  material.onBeforeCompile = shader => {
    shader.uniforms.windTime = time
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float windTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 root = instanceMatrix[3].xz;
          float phase = windTime * .88 + dot(root, vec2(.097, .123));
          float bend = smoothstep(${shrub ? '-.68, 1.' : '.85, 4.'}, position.y);
          transformed.xz += bend * vec2(
            .075 * sin(phase) + .024 * sin(phase * 1.79),
            .048 * cos(phase * .82));
        #endif
      `)
  }
  material.customProgramCacheKey = () => shrub ? 'garden-shrub-sway' : 'crown-and-upper-limb-sway'
}

/** Measured façade modules, complete shells and authored planting share one placement plan. */
export class Neighborhood {
  readonly root=new Group()
  readonly layout:ReturnType<typeof createNeighborhoodLayout>
  readonly sources:Object3D[]=[]
  readonly audit:{name:string;min:number[];max:number[]}[]=[]
  private box=new BoxGeometry(1,1,1)
  private shrub = new IcosahedronGeometry(1, 1)
  private roofs = createResidentialRoofs()
  private batches=new Map<string,{geometry:BufferGeometry;material:Material;matrices:Matrix4[];shadow:boolean}>()
  private foliageLOD=new Map<BufferGeometry, BufferGeometry>()
  private readonly windTime: { value: number }
  private dummy=new Object3D()
  private facadeColors=[0xe6dfcf,0xc3baa7,0xc2c8c4,0x89958f,0xd7cec1,0x352e28].map(color=>new MeshStandardMaterial({color,roughness:.95}))
  private roofPalettes = [
    // Kuro-kawara: classic Japanese matte charcoal black ceramic
    { roof: new MeshStandardMaterial({ color: 0x24282c, roughness: 0.86 }), tile: new MeshStandardMaterial({ color: 0x1d2023, roughness: 0.78 }) },
    // Sekishu-kawara: warm earthy terracotta / red-brown ceramic
    { roof: new MeshStandardMaterial({ color: 0x76392a, roughness: 0.83 }), tile: new MeshStandardMaterial({ color: 0x5e2c1f, roughness: 0.76 }) },
    // Gin-guro: matte silver-grey glazed ceramic
    { roof: new MeshStandardMaterial({ color: 0x484d52, roughness: 0.80 }), tile: new MeshStandardMaterial({ color: 0x3a3e42, roughness: 0.74 }) },
    // Kappan: dark mossy bronze metal standing seam
    { roof: new MeshStandardMaterial({ color: 0x384136, roughness: 0.72 }), tile: new MeshStandardMaterial({ color: 0x2b3229, roughness: 0.70 }) },
    // Kurumi: deep warm cedar shake & dark slate
    { roof: new MeshStandardMaterial({ color: 0x423830, roughness: 0.88 }), tile: new MeshStandardMaterial({ color: 0x312720, roughness: 0.82 }) },
  ]
  private materials={
    plaster:new MeshStandardMaterial({color:0xe6dfcf,roughness:.95}),
    ivory:new MeshStandardMaterial({color:0xc9c6b6,roughness:.95}),
    yakisugi:new MeshStandardMaterial({color:0x2d2621,roughness:.92}),
    roof:new MeshStandardMaterial({color:0x282c30,roughness:.85}),
    tile:new MeshStandardMaterial({color:0x1e2124,roughness:.78}),
    wallCap:new MeshStandardMaterial({color:0x363a3d,roughness:.84}),
    wood:new MeshStandardMaterial({color:0x675441,roughness:.86}),
    cedar:new MeshStandardMaterial({color:0x856649,roughness:.85}),
    glass:new MeshStandardMaterial({color:0x68858b,roughness:.24,metalness:.3}),
    metal:new MeshStandardMaterial({color:0x455456,roughness:.65}),
    paving:new MeshStandardMaterial({color:0xaaa998,roughness:1}),
    white:new MeshStandardMaterial({color:0xe8e5d9,roughness:.8}),
    teal:new MeshStandardMaterial({color:0x28676b,roughness:.75}),
    postRed:new MeshStandardMaterial({color:0xb8382c,roughness:.7}),
    carportCanopy:new MeshStandardMaterial({color:0x8ba6b5,roughness:.35,metalness:.15}),
    carportFrame:new MeshStandardMaterial({color:0x42494c,roughness:.6}),
    hedge:new MeshStandardMaterial({color:0x476b3d,roughness:.98}),
    groundcover:new MeshStandardMaterial({color:0x677a43,roughness:.99}),
  }
  private readonly litGlass = this.materials.glass.clone()
  private road:RoadLoop
  private network?: RoadNetwork
  private town?: TownLayout
  constructor(road:RoadLoop, network?:RoadNetwork, town?:TownLayout, windTime = { value: 0 }) {
    this.road=road;this.network=network;this.town=town;this.layout=createNeighborhoodLayout(road,network)
    this.windTime = windTime
    this.litGlass.emissive.setHex(0xffc788)
    this.litGlass.emissiveIntensity = 0
    this.root.name='Japanese homes / measured modular neighborhood'
    sway(this.materials.hedge, windTime, true)
    sway(this.materials.groundcover, windTime, true)
  }
  private add(g:BufferGeometry,m:Material,matrix:Matrix4,shadow=true){
    const cell=this.foliageLOD.has(g)?`/${Math.floor(matrix.elements[12]!/72)}/${Math.floor(matrix.elements[14]!/72)}`:''
    const key=g.uuid+m.uuid+shadow+cell
    let b=this.batches.get(key);if(!b){b={geometry:g,material:m,matrices:[],shadow};this.batches.set(key,b)}b.matrices.push(matrix.clone())
  }
  private matrix(p:Plot|{x:number;z:number;yaw:number},x:number,y:number,z:number,sx=1,sy=1,sz=1,ry=0,rx=0){const q=localPoint(p,x,z);this.dummy.position.set(q.x,y,q.z);this.dummy.rotation.set(rx,p.yaw+ry,0,'YXZ');this.dummy.scale.set(sx,sy,sz);this.dummy.updateMatrix();return this.dummy.matrix.clone()}
  private block(p:Plot|{x:number;z:number;yaw:number},x:number,y:number,z:number,sx:number,sy:number,sz:number,m:Material,rx=0,shadow=true){this.add(this.box,m,this.matrix(p,x,y,z,sx,sy,sz,0,rx),shadow)}
  setNight(amount: number) { this.litGlass.emissiveIntensity = amount * .87 }
  private asset(source: Object3D, matrix: Matrix4, plaster?: Material, shadow = true, lit = false) {
    source.updateMatrixWorld(true)
    source.traverse(object => {
      if (!(object instanceof Mesh)) return
      if (Array.isArray(object.material)) throw Error('Expected single-material imported primitive')
      const material = plaster && object.material === this.materials.plaster ? plaster
        : lit && object.material === this.materials.glass ? this.litGlass : object.material
      this.add(object.geometry, material, new Matrix4().multiplyMatrices(matrix, object.matrixWorld), shadow)
    })
  }
  async load(baseURL:string,hillHeight:(x:number,z:number)=>number){
    const ids=[36400,36399,36403,36409,30080,36417],loader=new GLTFLoader()
    const assets=await Promise.all(ids.map(id=>loader.loadAsync(baseURL+'models/world/japan/'+id+'.glb').then(g=>g.scene)))
    this.sources.push(...assets)
    // Share material identities across exports and replace noisy placeholder plaster/glass.
    const shared=new Map<string,Material>()
    assets.forEach((a,i)=>{a.updateMatrixWorld(true);const b=new Box3().setFromObject(a);this.audit.push({name:String(ids[i]),min:b.min.toArray(),max:b.max.toArray()});a.traverse(o=>{if(!(o instanceof Mesh))return;const m=o.material as MeshStandardMaterial
      if(m.name==='concrete'||m.name==='render')o.material=this.materials.plaster
      else if(m.name==='glass')o.material=this.materials.glass
      else if(m.name==='darkwood')o.material=this.materials.wood
      else if(shared.has(m.name))o.material=shared.get(m.name)!
      else shared.set(m.name,m)
      if(o.material!==m){m.map?.dispose();m.dispose()}
    })})
    // This export has an exploded cabinet: its shell starts at y=.91 while its plinth
    // starts at zero. Reassemble measured rigid primitives in world/model space;
    // keep the immutable GLB, quantized attributes and original parent transforms.
    const vending=new Group(),offsets:Record<string,number>={'vending-machine_0':-.91,'vending-machine_1':0,'vending-machine_2':-.41,'vending-machine_3':-.41,'vending-machine_4':0,'vending-machine_5':-.41,'vend-flap_1':-.21}
    assets[4]!.traverse(o=>{if(!(o instanceof Mesh))return;if(!(o.name in offsets))throw new Error('Vending export hierarchy changed');const m=new Mesh(o.geometry,o.material);m.matrixAutoUpdate=false;m.matrix.copy(new Matrix4().makeTranslation(0,offsets[o.name]!,o.name==='vending-machine_4'?.1:0).multiply(o.matrixWorld));vending.add(m)})
    this.sources.push(vending);assets[4]=vending
    for(const p of this.layout.plots){
      this.block(p,0,-.04,0,p.width+.15,.08,p.depth+.15,this.materials.ivory)
      if(p.store){this.store(p,assets[4]!);this.asset(assets[5]!,this.matrix(p,4.65,-.06,1.5,1,1,1,Math.PI/2));continue}
      const floors=p.height>6?3:2,level=2.7
      const palette=this.roofPalettes[p.index%this.roofPalettes.length]!
      const family=residentialFamily(p.index)
      // Narrow detached homes and occasional three-storey apartments; all four sides finished.
      this.block(p,0,p.height/2,0,p.width-.3,p.height,p.depth-.3,p.index%3?this.materials.plaster:p.index%5===0?this.materials.yakisugi:this.materials.ivory)
      for(let f=0;f<floors;f++)for(const side of [0,1,2,3]){
        const front=side===0,back=side===2,width=front||back?p.width:p.depth
        const x=side===1?p.width/2:side===3?-p.width/2:0,z=front?p.depth/2:back?-p.depth/2:0
        if (front && f === 0) continue
        const balcony = front && (family.front === 'veranda' || family.front === 'window' && f === 1 || floors === 3 && f === 2)
        const source=f===0?assets[0]!:balcony?assets[2]!:assets[1]!
        this.asset(source,this.matrix(p,x,f*level,z,width/4,level/(f===0?3.2:2.8),1,side*Math.PI/2),this.facadeColors[(p.index+(f===0?1:0))%this.facadeColors.length], true, (p.index * 3 + f + side * 2) % 5 < 3)
      }
      this.frontage(p, palette.roof, assets[5]!)
      const roof = this.roofs[family.roof]
      const [width,depth,yaw] = family.transverse ? [p.depth,p.width,Math.PI / 2] : [p.width,p.depth,0]
      const canopy = this.matrix(p,0,p.height,0,width+.94,family.rise,depth+.84,yaw)
      this.add(roof.shell,palette.roof,canopy)
      this.add(roof.trim,palette.tile,canopy,false)
      if (roof.walls) this.add(roof.walls,this.materials.plaster,this.matrix(p,0,p.height-.045,0,width,family.rise-.03,depth,yaw))
      for(const side of [-1,1])this.block(p,side*(p.width/2+.12),p.height/2,-p.depth/2-.13,.09,p.height,.09,this.materials.metal)
      // Ground AC unit
      this.asset(assets[3]!,this.matrix(p,p.width/2+.28,-.06,-.8,.75,.65,.75,Math.PI/2))
      if(floors>2)this.asset(assets[3]!,this.matrix(p,-p.width/2-.24,level+.5,-.6,.7,.6,.7,-Math.PI/2))
      this.block(p,-p.width/2-.5,1.18,p.depth/2+.8,.45,.27,.2,this.materials.metal)
      this.block(p,-p.width/2-.5,.57,p.depth/2+.8,.065,1.14,.065,this.materials.metal)
      // Slim entrance screen, meter box and exterior siding joints.
      for(let x=-p.width/2+.05;x<-p.width/2+.42;x+=.12)this.block(p,x,1.25,p.depth/2+.32,.045,2.4,.06,this.materials.cedar)
      this.block(p,p.width/2+.15,1.6,1.7,.23,.38,.29,this.materials.ivory)
      for(let y=.4;y<2.6;y+=.26)this.block(p,0,y,-p.depth/2-.135,p.width,.015,.012,this.materials.ivory)
      // Red/metal Japanese home mailbox on entrance wall
      this.block(p,-p.width/4,1.05,p.depth/2+1.42,.26,.34,.14,p.index%3===0?this.materials.postRed:this.materials.metal)
      this.block(p,-p.width/4,.52,p.depth/2+1.42,.05,1.04,.05,this.materials.metal)
      // Flat paving continues through the gate
      this.block(p,p.width/4,.032,p.depth/2+1.3,p.width/2-.2,.015,1.8,this.materials.white)
      this.block(p,p.width/4,.045,p.depth/2+1.3,p.width/2-.27,.02,1.75,this.materials.paving)
      this.garden(p)
    }
    for(const s of this.layout.secondary)this.block(s,0,s.y,0,s.width,s.height,s.depth,this.materials.paving,s.pitch??0)
    for(const s of this.layout.solids){if(s.kind==='architecture'||s.kind==='bridge'||s.name.startsWith('Woodland retaining'))continue;const p={x:s.x,z:s.z,yaw:s.yaw}
      if(s.kind==='wall'){this.block(p,0,s.y,0,s.width,s.height,s.depth,this.materials.ivory);this.block(p,0,s.height+.03,0,s.width+.07,.08,s.depth+.07,this.materials.wallCap)
        const length=Math.max(s.width,s.depth);for(let t=-length/2+.3;t<length/2;t+=.6){if(s.width>s.depth)this.block(p,t,.55,.095,.014,1,.01,this.materials.paving);else this.block(p,.095,.55,t,.01,1,.014,this.materials.paving)}
      }else{this.block(p,0,.55,0,.09,1.1,.09,this.materials.metal);for(const y of [.42,1.08])this.block(p,0,y,0,.07,.07,s.depth,this.materials.metal)}
    }
    for (const bike of this.town?.bicycleParking ?? []) this.asset(assets[5]!, this.matrix(bike, 0, .02, 0), undefined, false)
    for (const shop of this.town?.buildings.filter(p => p.sign) ?? [])
      this.asset(vending, this.matrix(shop, shop.width / 2 + .52, -.05, shop.depth / 2 + .68, .78, .9, .8), undefined, false)
    await this.vegetation(baseURL,hillHeight)
    this.flush()
  }
  private frontage(p: Plot, roof: Material, bike: Object3D) {
    const family = residentialFamily(p.index), w = p.width, face = p.depth / 2
    const door = family.front === 'entry' ? -w * .218 : -w * .31
    this.block(p,0,1.25,face-.07,w-.06,2.5,.22,family.front === 'veranda' ? this.materials.yakisugi : this.materials.plaster)
    this.block(p,door,1.09,face+.055,1.01,2.16,.10,this.materials.wood)
    this.block(p,door+.3,1.1,face+.12,.05,.32,.055,this.materials.metal,0,false)
    this.block(p,door,2.33,face+.38,1.72,.12,.93,roof)
    for (const part of residentialAdditions(p.index,w,p.depth)) {
      const service = part.name === 'service wing'
      const surface = service ? this.materials.ivory : part.name === 'entry wing' ? this.materials.yakisugi : this.materials.carportFrame
      this.block(p,part.x,part.y,part.z,part.width,part.height,part.depth,surface)
      if (service) {
        this.block(p,part.x,2.28,part.z,part.width+.28,.13,part.depth+.35,roof,-.045)
        this.block(p,part.x,1.35,part.z-part.depth/2-.028,part.width*.56,.85,.055,this.materials.glass,0,false)
      }
    }
    if (family.front === 'garage') {
      this.block(p,w*.23,1.06,face+.08,w*.45,2.12,.16,this.materials.carportFrame)
      for (let y=.26;y<2;y+=.22)
        this.block(p,w*.23,y,face+.174,w*.43,.036,.045,this.materials.metal,0,false)
      this.block(p,w*.25,2.31,face+1.18,w*.5+.43,.10,2.24,this.materials.carportCanopy,-.034)
    } else {
      const double = family.front === 'window'
      for (const x of double ? [w*.06,w*.31] : [w*.21]) {
        const span = w * (double ? .2 : .42)
        this.block(p,x,1.45,face+.105,span+.14,1.41,.13,this.materials.wood)
        this.block(p,x,1.45,face+.179,span,1.26,.04,p.index % 3 ? this.litGlass : this.materials.glass,0,false)
        this.block(p,x,1.45,face+.206,.04,1.26,.03,this.materials.metal,0,false)
      }
      if (family.front === 'veranda') {
        this.block(p,w*.15,.16,face+.52,w*.59,.32,.98,this.materials.cedar)
        this.block(p,w*.15,.07,face+1.09,w*.5,.15,.27,this.materials.paving)
      }
    }
    // Set the bicycle parallel to the wall, on the garden side of the gate.
    if (p.index % 5 === 2 || p.index % 7 === 5)
      this.asset(bike,this.matrix(p,-w*.30,-.067,face+.83,.73,.73,.73),undefined,false)
  }
  private garden(p: Plot) {
    const x = -p.width / 2 - .56
    if (p.index % 3 !== 1) {
      this.block(p,x,-.058,-.53,.68,.045,3.6,this.materials.paving,0,false)
      for (let i=0;i<6;i++) {
        const size = .25 + (i+p.index)%3 * .046
        this.add(this.shrub,i%3===0?this.materials.groundcover:this.materials.hedge,
          this.matrix(p,x,.19+size*.13,-2.05+i*.59,size*.97,size*1.18,size*1.3,i*.8),false)
      }
    } else {
      for (let i=0;i<5;i++) this.block(p,x,-.045,-1.66+i*.73,.42,.064,.53,this.materials.ivory,0,false)
    }
    if (p.index % 4 !== 2) {
      const face = p.depth / 2
      this.block(p,-p.width*.39,.05,face+1.59,.92,.23,.42,this.materials.yakisugi,0,false)
      for (const offset of [-.24,0,.25]) this.add(this.shrub,this.materials.groundcover,
        this.matrix(p,-p.width*.39+offset,.22,face+1.59,.17,.19,.17),false)
      // Short slatted entrance screen over the protected half of the frontage.
      for (let i=0;i<5;i++) this.block(p,-p.width*.43+i*.145,1.19,face+1.3,.052,.30,.085,this.materials.cedar,0,false)
    }
  }
  private store(p:Plot,vending:Object3D){
    this.block(p,0,1.9,0,8,3.8,6,this.materials.plaster)
    this.block(p,0,3.87,0,8.7,.18,6.7,this.materials.roof)
    this.block(p,0,1.55,3.04,7.2,2.4,.09,this.litGlass)
    for(const x of [-3.5,-1.8,0,1.8,3.5])this.block(p,x,1.55,3.12,.065,2.45,.09,this.materials.white)
    this.block(p,0,.37,3.14,7.3,.3,.13,this.materials.teal)
    this.block(p,0,2.95,3.55,8.4,.13,1.2,this.materials.teal)
    for(const x of [-3.9,3.9])this.block(p,x,1.47,4.03,.08,2.94,.08,this.materials.metal)
    this.block(p,0,3.45,3.08,8.2,.8,.15,this.materials.teal)
    this.asset(vending,this.matrix(p,-4.7,-.06,2.3,.9,1,.9))
    // Recycling bin box beside vending machine (Japanese suburban fixture)
    this.block(p,-4.7,.42,3.3,.55,.82,.45,this.materials.teal)
    this.block(p,-4.7,.86,3.3,.57,.08,.47,this.materials.metal)
    // Loading shutters and service door keep the rear and sides complete.
    for(const x of [-2.5,1.8]){this.block(p,x,1.4,-3.03,2.3,2.7,.08,this.materials.metal);for(let y=.2;y<2.7;y+=.16)this.block(p,x,y,-3.09,2.2,.035,.035,this.materials.tile)}
  }
  private async vegetation(baseURL:string,hillHeight:(x:number,z:number)=>number){
    const map=await new TextureLoader().loadAsync(baseURL+'models/world/japan/leaf.png');map.colorSpace=SRGBColorSpace
    const leaf=new MeshStandardMaterial({map,alphaTest:.45,side:DoubleSide,roughness:.95,color:0xc4de94})
    const blossom=new MeshStandardMaterial({color:0xf1c5d4,side:DoubleSide,roughness:1})
    const bark=new MeshStandardMaterial({color:0x71604d,roughness:1})
    for (const material of [leaf, blossom, bark]) sway(material, this.windTime)
    let seed=781;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
    const trees:{trunk:BufferGeometry;crown:BufferGeometry}[]=[]
    for(let variant=0;variant<4;variant++){
      const wood:BufferGeometry[]=[],leaves:BufferGeometry[]=[],reduced:BufferGeometry[]=[]
      const branch=(a:Vector3,b:Vector3,r:number)=>{const delta=b.clone().sub(a),g=new CylinderGeometry(r*.5,r,delta.length(),7,1);g.applyMatrix4(new Matrix4().compose(a.clone().add(b).multiplyScalar(.5),new Quaternion().setFromUnitVectors(new Vector3(0,1,0),delta.normalize()),new Vector3(1,1,1)));wood.push(g)}
      branch(new Vector3(),new Vector3(.12,2.5,.05),.14)
      for(let limb=0;limb<11;limb++){const angle=limb*2.399+variant,base=new Vector3(.1,1.4+limb*.1,0),tip=new Vector3(Math.sin(angle)*(1.15+random()*.5),2.7+random()*1.4,Math.cos(angle)*(1.15+random()*.5));branch(base,tip,.055)
        for(let twig=0;twig<4;twig++){const end=tip.clone().add(new Vector3((random()-.5)*1.1,random()*.6,(random()-.5)*1.1));branch(tip,end,.018)
          for(let j=0;j<36;j++){const a=random()*Math.PI*2,r=Math.sqrt(random())*.65,pos=end.clone().add(new Vector3(Math.cos(a)*r,(random()-.5)*.65,Math.sin(a)*r)),g=variant===3?new CircleGeometry(.09,5):new PlaneGeometry(.32,.23);this.dummy.position.copy(pos);this.dummy.rotation.set(random()*Math.PI,random()*Math.PI,random()*Math.PI);this.dummy.scale.setScalar(.8+random()*.5);this.dummy.updateMatrix()
            if(j%4===0)reduced.push(g.clone().scale(1.78,1.78,1).applyMatrix4(this.dummy.matrix))
            g.applyMatrix4(this.dummy.matrix);leaves.push(g)
          }
        }
      }
      const trunk=mergeGeometries(wood)!,crown=mergeGeometries(leaves)!;wood.forEach(g=>g.dispose());leaves.forEach(g=>g.dispose());trees.push({trunk,crown})
      this.foliageLOD.set(crown,mergeGeometries(reduced)!)
      reduced.forEach(g=>g.dispose())
    }
    const points:number[][]=[[-19,-4],[19,0],[21,30],[35,7],[-20,40],[74,68],[90,64],[14,68],[-5,56],[-29,-35],[1,-47],[22,-42],[44,-34],[91,12]]
    // Organic Sakura Canal groves along both riverbanks
    for(let i=0;i<24;i++){
      const t=i/23, cx=50+t*18+(random()-.5)*8, cz=10+t*90+(random()-.5)*8
      if(riverDistance(cx,cz)>7&&riverDistance(cx,cz)<18) points.push([cx,cz])
    }
    // Hillside forest stands clustered around foothill draws and contours (no rigid grid)
    const hillClusters: [number, number, number][] = [[9, 74, 7], [43, 78, 7], [-10, 83, 9], [52, 99, 7], [2, 102, 9]]
    for(const [hcx, hcz, radius] of hillClusters){
      for(let k=0;k<14;k++){
        const angle=random()*Math.PI*2, r=Math.sqrt(random())*radius
        const x=hcx+Math.cos(angle)*r, z=hcz+Math.sin(angle)*r
        const height = hillHeight(x,z)
        if(height > .5 && height < 12) points.push([x,z])
      }
    }
    // Residential perimeter and neighborhood green pockets
    const neighborhoodPockets: [number, number][] = [[-32, 12], [-30, -18], [12, -25], [45, 2], [85, 30], [105, 50], [145, 25]]
    for(const [px, pz] of neighborhoodPockets){
      for(let k=0;k<6;k++){
        points.push([px+(random()-.5)*12, pz+(random()-.5)*12])
      }
    }
    let planted=0;const plantedCenters:{x:number;z:number}[]=[]
    const plant=(x:number,z:number,variant:number,scale:number,yaw:number,shadow:boolean)=>{
      const t=trees[variant]!,surface=hillHeight(x,z),height=surface>0?surface-.13:-.08,matrix=this.matrix({x,z,yaw},0,height,0,scale,scale,scale)
      this.add(t.trunk,bark,matrix,shadow);this.add(t.crown,variant===3?blossom:leaf,matrix,shadow)
      this.layout.solids.push({name:`Tree trunk ${planted}`,kind:'trunk',x,y:height+1.25*scale,z,width:.28*scale,height:2.5*scale,depth:.28*scale,yaw:0})
      plantedCenters.push({x,z});planted++
    }
    for (const [i,[x,z,variant]] of (this.town?.trees ?? []).entries()) plant(x,z,variant,.73+i%3*.075,i*2.4,false)
    const firstOriginal = planted
    const roads = this.network ?? this.road
    for(const [x,z] of points){if(roadDistance(this.road,x!,z!)<8.7||riverDistance(x!,z!)<8.9||Math.hypot(x!+10,z!-25)<12||(x!>16&&x!<41&&z!>44&&z!<81))continue
      if(roadDistance(roads,x!,z!)<8.7||this.town?.buildings.some(p=>inFootprint(p,x!,z!,3.5))||this.town?.secondary.some(p=>inFootprint(p,x!,z!,2.2)))continue
      if(this.layout.plots.some(p=>{const dx=x!-p.x,dz=z!-p.z,lx=dx*Math.cos(p.yaw)-dz*Math.sin(p.yaw),lz=dx*Math.sin(p.yaw)+dz*Math.cos(p.yaw);return Math.abs(lx)<p.width/2+3.3&&Math.abs(lz)<p.depth/2+3.7}))continue
      if(plantedCenters.some(p=>Math.hypot(p.x-x!,p.z-z!)<(hillHeight(x!,z!)<2?5:3.5)))continue
      const index=planted-firstOriginal
      // Near canal, feature flowering cherry blossom (variant 3); on slopes, use sturdy broadleaf
      const variant=riverDistance(x!,z!)<22?(index%2===0?3:2):index%11===0?3:index%3
      plant(x!,z!,variant,.78+random()*.22,random()*Math.PI*2,index<45)
    }
    for(const p of this.layout.plots){if(p.store||residentialFamily(p.index).front==='entry')continue
      const q=localPoint(p,-p.width/2+.8,p.depth/2+.62)
      this.block(p,-p.width/2+.8,.1,p.depth/2+.62,.65,.33,.65,this.materials.wood)
      this.add(trees[0]!.crown,leaf,this.matrix({x:q.x,z:q.z,yaw:p.yaw},0,-.02,0,.16,.13,.16),false)
      for(const z of [-1.8,0,1.8]){const q=localPoint(p,-p.width/2-.5,z);this.add(trees[1]!.crown,leaf,this.matrix({x:q.x,z:q.z,yaw:z},0,-.1,0,.16,.16,.23),false)}
    }
    // Low fern-like planting uses the same fine leaves rather than opaque sphere shrubs.
    for(let i=0;i<40;i++){const x=35+random()*35,z=10+random()*80;if(roadDistance(roads,x,z)<6.8||riverDistance(x,z)<7.5||this.layout.plots.some(p=>Math.hypot(p.x-x,p.z-z)<7)||this.town?.secondary.some(p=>inFootprint(p,x,z,1)))continue;const matrix=this.matrix({x,z,yaw:i},0,0,0,.18,.12,.18);this.add(trees[0]!.crown,leaf,matrix,false)}
  }
  private flush(){
    const nearbyFoliage = new Group()
    const distantFoliage = new Group()
    const wideBatches = new Map<BufferGeometry, { material: Material; matrices: Matrix4[] }>()
    const batch=(geometry:BufferGeometry,material:Material,matrices:Matrix4[],shadow:boolean)=>{
      const m=new InstancedMesh(geometry,material,matrices.length)
      matrices.forEach((matrix,i)=>m.setMatrixAt(i,matrix))
      m.castShadow=shadow;m.receiveShadow=true;m.computeBoundingSphere()
      m.name='Neighborhood shared geometry'
      return m
    }
    for(const b of this.batches.values()){
      const near=batch(b.geometry,b.material,b.matrices,b.shadow), farGeometry=this.foliageLOD.get(b.geometry)
      if(!farGeometry){this.root.add(near);continue}
      const far=batch(farGeometry,b.material,b.matrices,b.shadow), lod=new LOD()
      lod.name='Foliage detail by camera distance'
      lod.position.copy(near.boundingSphere!.center)
      near.position.copy(lod.position).negate();far.position.copy(near.position)
      lod.addLevel(near,0);lod.addLevel(far,62,.12);far.visible=false
      nearbyFoliage.add(lod)
      let wide=wideBatches.get(farGeometry)
      if(!wide){wide={material:b.material,matrices:[]};wideBatches.set(farGeometry,wide)}
      wide.matrices.push(...b.matrices)
    }
    for(const [geometry,{material,matrices}] of wideBatches) distantFoliage.add(batch(geometry,material,matrices,false))
    const overview = new LOD()
    overview.name = 'Foliage batching for wide views'
    overview.position.copy(new Box3().setFromObject(nearbyFoliage).getCenter(new Vector3()))
    nearbyFoliage.position.copy(overview.position).negate();distantFoliage.position.copy(nearbyFoliage.position)
    overview.addLevel(nearbyFoliage,0);overview.addLevel(distantFoliage,170,.1);distantFoliage.visible=false
    this.root.add(overview)
    this.batches.clear()
  }
}
