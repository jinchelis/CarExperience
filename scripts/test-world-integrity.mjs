import assert from 'node:assert/strict';
import {Vector3,Quaternion} from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import {VehiclePhysics} from '../src/car/VehiclePhysics.ts';
import {CarState} from '../src/car/CarState.ts';
import {RoadLoop,worldBounds} from '../src/world/RoadLoop.ts';
import {createTerrainGeometry,installWorldSurfaces} from '../src/world/WorldSurfaces.ts';
import {createNeighborhoodLayout,localPoint} from '../src/world/NeighborhoodLayout.ts';
import {installEnvironmentCollision} from '../src/world/EnvironmentCollision.ts';
import {hillHeight,perimeter} from '../src/world/WorldIntegrity.ts';
import {RoadNetwork} from '../src/world/RoadNetwork.ts';
import {createTownLayout} from '../src/world/TownLayout.ts';

const p=await VehiclePhysics.create(),state=new CarState(),road=new RoadLoop(),terrain=createTerrainGeometry(),network=new RoadNetwork(road),layout=createNeighborhoodLayout(road,network),town=createTownLayout(network);
const solids=[...layout.solids,...town.solids];
const {mountains}=installWorldSurfaces(p,network,terrain);const mountainHandles=new Set(mountains.map(c=>c.handle));const installed=installEnvironmentCollision(p,[...solids,...layout.secondary,...town.secondary]);
const run=n=>{for(let i=0;i<n;i++)p.update(1/60,state)};
const pose=(x,z,yaw=0,y=.2)=>({position:new Vector3(x,y,z),rotation:new Quaternion().setFromAxisAngle(new Vector3(0,1,0),yaw)});
try {
  // Broad support coverage includes yards, map corners, mountain backs and canal bed.
  p.world.step();let supported=0;
  for(let x=worldBounds.minX+1;x<worldBounds.maxX;x+=3)for(let z=worldBounds.minZ+1;z<worldBounds.maxZ;z+=3){
    const hit=p.world.castRay(new RAPIER.Ray({x,y:60,z},{x:0,y:-1,z:0}),65,true,undefined,0xffff000d,undefined,p.body);
    assert.ok(hit,`unsupported visible terrain ${x}/${z}`);supported++;
  }
  assert.ok(layout.solids.every(s=>[s.x,s.y,s.z,s.width,s.height,s.depth,s.yaw].every(Number.isFinite)&&s.width>0&&s.height>0&&s.depth>0));
  const additions = layout.solids.filter(s => /entry (wing|pier)|carport post|service wing/.test(s.name));
  assert.ok(additions.length >= 20);
  for (const solid of additions) for (const x of [-solid.width/2,solid.width/2]) for (const z of [-solid.depth/2,solid.depth/2]) {
    const corner = localPoint(solid,x,z), sample = network.nearest(new Vector3(corner.x,0,corner.z));
    assert.ok(Math.hypot(sample.position.x-corner.x,sample.position.z-corner.z)>sample.width/2+.3,solid.name);
  }
  for(const {solid,collider} of installed)assert.equal(collider.collisionGroups()>>>0,solid.kind==='secondary'?0x0004ffff:0x0002ffff);
  // Walls cannot become a wheel road, but must still register chassis contact (impact suite).
  const house=layout.solids.find(s=>s.name==='House 1');
  const ray=new RAPIER.Ray({x:house.x,y:30,z:house.z},{x:0,y:-1,z:0});
  const roadHit=p.world.castRay(ray,40,true,undefined,0xffff000d,undefined,p.body);
  assert.ok(roadHit.timeOfImpact>29,'suspension ignores house roof');
  const allHit=p.world.castRay(ray,40,true,undefined,undefined,undefined,p.body);
  assert.ok(allHit.timeOfImpact<26,'chassis query sees house');

  // The old code settled INSIDE the front hill at y=-.14 and fell to y=-67 behind it.
  // Start on each real surface, then drive into all hill faces from outside their bases.
  let mountainContacts=0, matchingSlopeProbes=0;
  for(let x=-42;x<=98;x+=2.73)for(let z=58;z<=146;z+=2.37){
    const height=hillHeight(x,z);
    if(height<.2)continue;
    const hit=mountains[0].castRay(new RAPIER.Ray({x,y:50,z},{x:0,y:-1,z:0}),52,true);
    assert.ok(hit>=0&&Math.abs(50-hit-height)<.012,`mesh/surface divergence ${x}/${z}`);
    matchingSlopeProbes++;
  }
  assert.ok(matchingSlopeProbes>750);
  const approaches = [
    [-6,77,12,82], [19,59,21,85], [39,59,37,86], [44,69,38,88],
    [27,135,25,103], [-43,102,-16,109], [-22,141,-16,108], [-43,125,-27,112],
    [90,139,71,126], [100,116,73,124], [50,141,61,117], [90,88,76,103],
  ];
  for(const [x,z,hx,hz] of approaches){
    p.reset(state,pose(x,z,Math.atan2(hx-x,hz-z),hillHeight(x,z)+.5));run(120);state.ignition='RUNNING';let touched=false;
    for(let i=0;i<720;i++){
      state.driveDemand=.65;p.update(1/60,state);
      for(let k=0;k<p.body.numColliders();k++)p.world.contactPairsWith(p.body.collider(k),c=>{if(mountainHandles.has(c.handle))touched=true});
      const t=p.body.translation(),surface=hillHeight(t.x,t.z);
      assert.ok(t.y> -2,`fell near mountain ${x}/${z}`);
      assert.ok(surface<1||t.y>surface-1.1,`inside mountain ${JSON.stringify(t)} vs ${surface}`);
    }
    if(touched)mountainContacts++;
  }
  assert.ok(mountainContacts>=6,'approaches exercised mountain surfaces');

  // Direct impacts at every perimeter segment and both sides of each joint.
  let boundaries=0;
  for(let i=0;i<perimeter.length;i++)for(const fraction of [.03,.5,.97]){
    const a=perimeter[i],b=perimeter[(i+1)%perimeter.length],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz),nx=-dz/length,nz=dx/length;
    const x=a[0]+dx*fraction,z=a[1]+dz*fraction;
    p.reset(state,pose(x+nx*7,z+nz*7,Math.atan2(-nx,-nz)));run(120);state.ignition='RUNNING';
    for(let j=0;j<480;j++){state.driveDemand=.8;p.update(1/60,state);const t=p.body.translation();assert.ok((t.x-x)*nx+(t.z-z)*nz>0,`escaped perimeter ${i}/${fraction}`);assert.ok(t.y> -2)}
    boundaries++;
  }
  // Adversarial off-road routes: both banks, behind plots, grass and mountain perimeter.
  // Count resets so the failsafe cannot conceal a fall in this test.
  let unintendedResets=0;const reset=p.reset.bind(p);p.reset=(...args)=>{unintendedResets++;return reset(...args)};
  let offroad=0;
  for(let x=-38;x<=worldBounds.maxX-6;x+=17)for(let z=-49;z<=139;z+=23){
    if(perimeter.some((a,i)=>{const b=perimeter[(i+1)%perimeter.length];return (b[0]-a[0])*(z-a[1])-(b[1]-a[1])*(x-a[0])<0}))continue;
    if(solids.some(s=>{const dx=x-s.x,dz=z-s.z;return Math.abs(dx*Math.cos(s.yaw)-dz*Math.sin(s.yaw))<s.width/2+3&&Math.abs(dx*Math.sin(s.yaw)+dz*Math.cos(s.yaw))<s.depth/2+3}))continue;
    const hit=p.world.castRay(new RAPIER.Ray({x,y:60,z},{x:0,y:-1,z:0}),65,true,undefined,0xffff000d,undefined,p.body);
    reset(state,pose(x,z,offroad*2.399,60-hit.timeOfImpact+.5));run(90);state.ignition='RUNNING';
    for(let i=0;i<360;i++){state.driveDemand=.6;state.steeringInput=Math.sin(i/130+offroad)*.25;p.update(1/60,state);assert.ok(p.body.translation().y> -3,`offroad fall from ${x}/${z}: ${JSON.stringify(p.body.translation())}`)}
    offroad++;
  }
  assert.equal(unintendedResets,0,'failsafe concealed an offroad hole');p.reset=reset;
  // Every retained ramp has physical support.
  let ramps=0;
  for(const ramp of layout.secondary.filter(s=>s.name.endsWith('driveway'))){
    const q=localPoint(ramp,0,0);p.reset(state,pose(q.x,q.z,ramp.yaw,1));run(180);
    assert.ok(p.body.translation().y>-.5,`driveway unsupported ${ramp.name}`);ramps++;
  }
  for(const name of ['Plot 1 driveway','Plot 2 driveway']){
    const ramp=layout.secondary.find(s=>s.name===name),q=localPoint(ramp,0,-ramp.depth/2-2.5);
    p.reset(state,pose(q.x,q.z,ramp.yaw));run(120);state.ignition='RUNNING';state.driveDemand=.3;run(240);
    const end=new Vector3().copy(p.body.translation());assert.ok(end.distanceTo(new Vector3(q.x,end.y,q.z))>2,`${name} entry snag`);
    state.direction='REVERSE';state.driveDemand=.3;run(180);
    assert.ok(new Vector3().copy(p.body.translation()).distanceTo(end)>2,`${name} exit snag`);
    assert.ok(p.wheelState.every(w=>w.contact),`${name} exit wheel support`);
  }
  p.reset(state,pose(24,120,0,30));run(300);assert.ok(p.body.translation().y>-.5,'mountain backside supported');
  p.reset(state,pose(0,0,0,-9));run(1);assert.ok(new Vector3().copy(p.body.translation()).distanceTo(road.spawn().position)<.01,'below-world safe fallback');run(180);assert.ok(p.wheelState.every(w=>w.contact));
  console.log('PASS world coverage, collision groups/filtering, mountain approaches, perimeter stress, driveway support, below-world reset',{supported,mountainContacts,matchingSlopeProbes,boundaries,ramps,offroad});
} finally {p.dispose();terrain.dispose()}
