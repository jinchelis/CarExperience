import { BufferGeometry, Group, Line, LineBasicMaterial, Mesh, MeshBasicMaterial, SphereGeometry, Vector3, type WebGLRenderer } from 'three'
import type { WorldFoundation } from '../world/WorldFoundation.ts'
import { scenicCandidates } from '../world/RoadLoop.ts'

export class WorldDiagnostics {
  private element=document.createElement('details')
  private text=document.createElement('pre')
  private markers=new Group()
  private world:WorldFoundation
  private renderer:WebGLRenderer
  private elapsed=0
  constructor(panel:HTMLElement,world:WorldFoundation,renderer:WebGLRenderer,relocate:(progress:number)=>void){
    this.world=world;this.renderer=renderer;this.element.className='cockpit-calibration'
    const title=document.createElement('summary');title.textContent='World / Bright Day diorama';this.element.append(title)
    const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.onchange=()=>this.markers.visible=checkbox.checked
    const label=document.createElement('label');label.textContent='Road centerline + scenic candidates ';label.append(checkbox);this.element.append(label)
    const select=document.createElement('select')
    for(const [name,value] of [['Residential',.015],['JINCHELIS',.085],['Green street',.22],['Bridge',world.road.bridgeProgress],['Riverside',.48],['South neighborhood',.78]] as const){const option=document.createElement('option');option.textContent=name;option.value=String(value);select.append(option)}
    const button=document.createElement('button');button.textContent='Place vehicle at zone';button.onclick=()=>relocate(Number(select.value));this.element.append(select,button,this.text);panel.append(this.element)
    const line=new Line(new BufferGeometry().setFromPoints(Array.from({length:513},(_,i)=>world.road.sample(i/512).position.add(new Vector3(0,.1,0)))),new LineBasicMaterial({color:0xffd350}));this.markers.add(line)
    const sphere=new SphereGeometry(.5,8,6),material=new MeshBasicMaterial({color:0xff67bf})
    for(const candidate of scenicCandidates){const marker=new Mesh(sphere,material);marker.name=candidate.name;marker.position.fromArray(candidate.position);this.markers.add(marker)}
    this.markers.visible=false;world.root.add(this.markers)
  }
  update(position:Vector3){if(!this.element.open||this.element.parentElement?.hidden)return;if(++this.elapsed%20)return;const s=this.world.road.nearest(position),r=this.renderer.info,w=this.world.stats
    this.text.textContent=`BRIGHT_DAY / diorama\nLoop ${this.world.road.length.toFixed(1)} m / width ${s.width} m\n${s.zone} / ${(s.progress*100).toFixed(1)}% / bridge ${s.bridge}\nRecommended ${(s.recommendedSpeed*3.6).toFixed(0)} km/h / elevation ${s.elevation.toFixed(2)} m\nRender calls ${r.render.calls} / triangles ${r.render.triangles}\nEnvironment ${Math.round(w.triangles).toLocaleString()} triangles / ${w.materials} materials / ${w.shadowCasters} shadow batches\nGPU geometries ${r.memory.geometries} / textures ${r.memory.textures}\nDEV relocation is a reset, not Auto Cruise.`
  }
  dispose(){this.element.remove();this.markers.removeFromParent();this.markers.traverse(o=>{if(o instanceof Mesh||o instanceof Line){o.geometry.dispose();(o.material as MeshBasicMaterial).dispose()}})}
}
