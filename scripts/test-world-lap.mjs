import assert from 'node:assert/strict';
// Test-only steering fixture. No autonomous driver is installed in the experience.
import {VehiclePhysics} from '../src/car/VehiclePhysics.ts';
import {CarState} from '../src/car/CarState.ts';
import {RoadLoop} from '../src/world/RoadLoop.ts';
import {createTerrainGeometry,installWorldSurfaces} from '../src/world/WorldSurfaces.ts';
import {createNeighborhoodLayout} from '../src/world/NeighborhoodLayout.ts';
import {installEnvironmentCollision} from '../src/world/EnvironmentCollision.ts';
import {Vector3,Quaternion} from 'three';
import {RoadNetwork} from '../src/world/RoadNetwork.ts';
import {createTownLayout} from '../src/world/TownLayout.ts';
const road=new RoadLoop(),terrain=createTerrainGeometry(),physics=await VehiclePhysics.create(),state=new CarState(),network=new RoadNetwork(road);installWorldSurfaces(physics,network,terrain);const layout=createNeighborhoodLayout(road,network),town=createTownLayout(network);installEnvironmentCollision(physics,[...layout.solids,...layout.secondary,...town.solids,...town.secondary]);physics.reset(state);for(let i=0;i<180;i++)physics.update(1/60,state);state.toggleEngine();for(let i=0;i<120;i++)physics.update(1/60,state);
let last=.015,total=0,maxError=0,missing=0,bridge=0;
for(let i=0;i<9000&&total<1;i++){
 const p=new Vector3().copy(physics.body.translation()),s=road.nearest(p),q=new Quaternion().copy(physics.body.rotation()),forward=new Vector3(0,0,1).applyQuaternion(q);let diff=s.progress-last;if(diff<-.5)diff++;if(diff>.5)diff--;total+=diff;last=s.progress;
 const look=road.sample(s.progress+5/road.length).position.sub(p),angle=Math.atan2(forward.z*look.x-forward.x*look.z,forward.x*look.x+forward.z*look.z),steer=Math.atan2(2*2.81*Math.sin(angle),5);
 state.steeringInput=Math.max(-1,Math.min(1,steer/(28*Math.PI/180)*(1+Math.abs(state.speed)/12)));const target=4;state.driveDemand=Math.max(0,Math.min(.5,(target-state.speed)*.5));state.brake=Math.max(0,Math.min(.3,(state.speed-target)*.15));physics.update(1/60,state);
 const error=Math.hypot(p.x-s.position.x,p.z-s.position.z);maxError=Math.max(maxError,error);if(!physics.wheelState.every(w=>w.contact))missing++;if(s.bridge)bridge++;
}
assert.ok(total>=1,'complete continuous lap');assert.ok(maxError<2,'car remains on road');assert.equal(missing,0,'four suspension contacts throughout');assert.ok(bridge>100,'continuous bridge entry/crest/exit');console.log('PASS continuous simulated lap at 4 m/s, all four contacts, bridge traversal', {total,maxError,missing,bridge});physics.dispose();terrain.dispose();
