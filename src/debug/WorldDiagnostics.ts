import { BoxGeometry, BufferGeometry, CylinderGeometry, Group, Line, LineBasicMaterial, Mesh, MeshBasicMaterial, SphereGeometry, Vector3, type WebGLRenderer } from 'three'
import type { WorldFoundation } from '../world/WorldFoundation.ts'
import { scenicCandidates } from '../world/RoadLoop.ts'

export class WorldDiagnostics {
  private element=document.createElement('details')
  private text=document.createElement('pre')
  private markers=new Group()
  private collision=new Group()
  private world:WorldFoundation
  private renderer:WebGLRenderer
  private elapsed=0
  constructor(panel:HTMLElement,world:WorldFoundation,renderer:WebGLRenderer,relocate:(pose:ReturnType<WorldFoundation['network']['spawn']>)=>void){
    this.world=world;this.renderer=renderer;this.element.className='cockpit-calibration'
    const title=document.createElement('summary');title.textContent='World / Bright Day diorama';this.element.append(title)
    const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.onchange=()=>this.markers.visible=checkbox.checked
    const label=document.createElement('label');label.textContent='Road centerline + scenic candidates ';label.append(checkbox);this.element.append(label)
    const collisionToggle=document.createElement('input');collisionToggle.type='checkbox';collisionToggle.onchange=()=>this.collision.visible=collisionToggle.checked
    const collisionLabel=document.createElement('label');collisionLabel.textContent='Environment collision (blue paving / orange solids) ';collisionLabel.append(collisionToggle);this.element.append(collisionLabel)
    const box=new BoxGeometry(1,1,1),trunk=new CylinderGeometry(.5,.5,1,12),solidMaterial=new MeshBasicMaterial({color:0xff9c48,wireframe:true}),surfaceMaterial=new MeshBasicMaterial({color:0x57bbff,wireframe:true})
    for(const s of [...world.neighborhood.layout.solids,...world.neighborhood.layout.secondary,...world.town.solids,...world.town.secondary]){const m=new Mesh(s.kind==='trunk'?trunk:box,s.kind==='secondary'?surfaceMaterial:solidMaterial);m.name=s.name;m.position.set(s.x,s.y,s.z);m.rotation.set(s.pitch??0,s.yaw,0,'YXZ');m.scale.set(s.width,s.height,s.depth);this.collision.add(m)}
    this.collision.visible=false;world.root.add(this.collision)
    const select=document.createElement('select')
    const zones = [{name:'Residential', route:world.road, progress:.015}, {name:'Bridge', route:world.road, progress:world.road.bridgeProgress},
      {name:'South neighborhood',route:world.road,progress:.78}, ...world.town.destinations]
    zones.forEach(({name},i)=>{const option=document.createElement('option');option.textContent=name;option.value=String(i);select.append(option)})
    const button=document.createElement('button');button.textContent='Place vehicle at zone'
    button.onclick=()=>{const zone=zones[Number(select.value)]!;relocate(world.network.spawn(zone.route,zone.progress))}
    this.element.append(select,button,this.text);panel.append(this.element)
    for(const route of world.network.routes){
      const line=new Line(new BufferGeometry().setFromPoints(Array.from({length:513},(_,i)=>route.sample(i/512).position.add(new Vector3(0,.1,0)))),new LineBasicMaterial({color:route.closed?0xffd350:0xa5e7e7}));this.markers.add(line)
    }
    const sphere=new SphereGeometry(.5,8,6),material=new MeshBasicMaterial({color:0xff67bf})
    for(const candidate of scenicCandidates){const marker=new Mesh(sphere,material);marker.name=candidate.name;marker.position.fromArray(candidate.position);this.markers.add(marker)}
    this.markers.visible=false;world.root.add(this.markers)
  }
  update(position:Vector3){if(!this.element.open||this.element.parentElement?.hidden)return;if(++this.elapsed%20)return;const s=this.world.network.nearest(position),r=this.renderer.info,w=this.world.stats
    this.text.textContent=`BRIGHT_DAY / diorama\n${s.route.id} ${s.route.length.toFixed(1)} m / width ${s.width} m\n${s.zone} / ${(s.progress*100).toFixed(1)}% / bridge ${s.bridge}\nRecommended ${(s.recommendedSpeed*3.6).toFixed(0)} km/h / elevation ${s.elevation.toFixed(2)} m\nRender calls ${r.render.calls} / triangles ${r.render.triangles}\nEnvironment ${Math.round(w.triangles).toLocaleString()} triangles / ${w.materials} materials / ${w.shadowCasters} shadow batches\nGPU geometries ${r.memory.geometries} / textures ${r.memory.textures}`
  }
  dispose(){this.element.remove();for(const root of [this.markers,this.collision]){root.removeFromParent();root.traverse(o=>{if(o instanceof Mesh||o instanceof Line){o.geometry.dispose();(o.material as MeshBasicMaterial).dispose()}})}}
}
