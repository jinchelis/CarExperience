import assert from 'node:assert/strict';
import {Vector3,Quaternion} from 'three';
import {VehiclePhysics} from '../src/car/VehiclePhysics.ts';
import {CarState} from '../src/car/CarState.ts';
import {RoadLoop,riverDistance} from '../src/world/RoadLoop.ts';
import {createTerrainGeometry,installWorldSurfaces} from '../src/world/WorldSurfaces.ts';
import {createNeighborhoodLayout,localPoint} from '../src/world/NeighborhoodLayout.ts';
import {installEnvironmentCollision} from '../src/world/EnvironmentCollision.ts';
const road=new RoadLoop(),terrain=createTerrainGeometry(),layout=createNeighborhoodLayout(road);
assert.equal(layout.plots.length,26);
const scenarios=[
 {name:'house from road through driveway',solid:layout.solids.find(s=>s.name==='House 1'),axis:'z',sign:1,lateral:1.5},
 {name:'residential entrance wall',solid:layout.solids.find(s=>s.name==='Plot 1 entrance wall'),axis:'z',sign:1},
 {name:'JINCHELIS approach',solid:layout.solids.find(s=>s.name==='JINCHELIS shell'),axis:'z',sign:1},
 {name:'bridge railing at crest',solid:layout.solids.find(s=>s.name==='Bridge rail 1/0'),axis:'x',sign:-1},
 {name:'riverbank fence',solid:layout.solids.find(s=>s.kind==='riverbank'&&s.z>75&&s.z<81&&s.x>60),axis:'x'},
 {name:'major trunk (foliage remains passable)',solid:{name:'trunk fixture',kind:'trunk',x:20,y:1.25,z:0,width:.28,height:2.5,depth:.28,yaw:0},axis:'z',sign:1},
];
const results=[];
for(const test of scenarios){
 const physics=await VehiclePhysics.create(),state=new CarState();installWorldSurfaces(physics,road,terrain);
 const s=test.solid;assert.ok(s);const axis=test.axis,extent=(axis==='x'?s.width:s.depth)/2;
 let sign=test.sign;if(!sign){const a=localPoint(s,5,0),b=localPoint(s,-5,0);sign=riverDistance(a.x,a.z)>riverDistance(b.x,b.z)?1:-1}
 // All real obstacles are present, plus the isolated trunk fixture for the cylinder path.
 const installed=installEnvironmentCollision(physics,[...layout.solids,...layout.secondary,...(s.kind==='trunk'?[s]:[])]);
 const start=localPoint(s,axis==='x'?sign*(extent+5):(test.lateral??0),axis==='z'?sign*(extent+5):0);
 const yaw=s.yaw+(axis==='x'?Math.PI/2:0)+(sign>0?Math.PI:0),ground=s.kind==='bridge'?road.sample(road.bridgeProgress).elevation:.05;
 physics.reset(state,{position:new Vector3(start.x,ground+.12,start.z),rotation:new Quaternion().setFromAxisAngle(new Vector3(0,1,0),yaw)});
 for(let i=0;i<180;i++)physics.update(1/60,state);state.toggleEngine();for(let i=0;i<120;i++)physics.update(1/60,state);
 let closest=Infinity,up=1,hit=false;const target=installed.find(r=>r.solid===s).collider;
 for(let i=0;i<360;i++){state.driveDemand=.24;physics.update(1/60,state);for(let k=0;k<physics.body.numColliders();k++)physics.world.contactPair(physics.body.collider(k),target,()=>hit=true);const p=physics.body.translation(),dx=p.x-s.x,dz=p.z-s.z,coordinate=axis==='x'?dx*Math.cos(s.yaw)-dz*Math.sin(s.yaw):dx*Math.sin(s.yaw)+dz*Math.cos(s.yaw);closest=Math.min(closest,coordinate*sign-extent);up=Math.min(up,new Vector3(0,1,0).applyQuaternion(new Quaternion().copy(physics.body.rotation())).y)}
 assert.ok(closest>1.5,`${test.name}: vehicle center passed barrier: ${closest}`);assert.ok(hit,`${test.name}: no contact with intended obstacle`);assert.ok(closest<3.1,`${test.name}: fixture never reached obstacle: ${closest}`);assert.ok(up>.75,`${test.name}: flipped`);
 results.push({name:test.name,closest,up});physics.dispose();
}
// Open grass and secondary paving retain wheel support, with no asphalt-edge wall.
for(const [name,x,z] of [['open grass',20,0],['shop forecourt',-5.2,25]]){const physics=await VehiclePhysics.create(),state=new CarState();installWorldSurfaces(physics,road,terrain);installEnvironmentCollision(physics,[...layout.solids,...layout.secondary]);physics.reset(state,{position:new Vector3(x,.2,z),rotation:new Quaternion()});for(let i=0;i<180;i++)physics.update(1/60,state);assert.ok(physics.wheelState.every(w=>w.contact),name);assert.ok(Math.abs(physics.body.translation().x-x)<.2,name);physics.dispose()}
terrain.dispose();console.log('PASS physical approaches, open grass/forecourt, stable impacts',results);
