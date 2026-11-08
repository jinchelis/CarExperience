import RAPIER from '@dimforge/rapier3d-compat'
import { Vector3, Quaternion, type Object3D } from 'three'
import { drivingConfig as c, roadWheels, chassisBoxes, roadSteering } from './DrivingConfig.ts'
import type { CarState } from './CarState.ts'
let initialization:Promise<void>|undefined
export class VehiclePhysics {
 static async create(){await(initialization??=RAPIER.init());return new VehiclePhysics()}
 readonly world=new RAPIER.World({x:0,y:-9.81,z:0})
 readonly ground:RAPIER.Collider
 private spawnPose={position:new Vector3(0,.04,0),rotation:new Quaternion()}
 readonly body:RAPIER.RigidBody
 controller:RAPIER.DynamicRayCastVehicleController
 private accumulator=0
 private previousPosition=new Vector3()
 private previousRotation=new Quaternion()
 readonly wheelState=roadWheels.map(()=>({length:c.rest,steer:0,rotation:0,contact:false}))
 private previousWheels=this.wheelState.map(w=>({...w}))
 private driveWasActive=false
 poseRevision=0
 steering=0
 constructor(){
 this.world.timestep=1/60
 this.ground=this.world.createCollider(RAPIER.ColliderDesc.cuboid(1000,.1,1000).setTranslation(0,c.groundY-.1,0).setFriction(.8))
 this.body=this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0,.04,0).setLinearDamping(.12).setAngularDamping(.8).setCcdEnabled(true).setAdditionalMassProperties(c.mass,c.com,{x:750,y:2600,z:2400},{x:0,y:0,z:0,w:1}))
 for(const b of chassisBoxes)this.world.createCollider(RAPIER.ColliderDesc.cuboid(...b.half as [number,number,number]).setTranslation(...b.center as [number,number,number]).setDensity(0).setFriction(.4),this.body)
 this.controller=this.makeController();this.capture()
 }
 private makeController(){const v=this.world.createVehicleController(this.body);v.indexUpAxis=1;v.setIndexForwardAxis=2
 roadWheels.forEach((w,i)=>{v.addWheel({x:w.x,y:w.y+c.rest,z:w.z},{x:0,y:-1,z:0},{x:-1,y:0,z:0},c.rest,w.radius);v.setWheelSuspensionStiffness(i,c.stiffness);v.setWheelSuspensionCompression(i,c.compression);v.setWheelSuspensionRelaxation(i,c.relaxation);v.setWheelMaxSuspensionTravel(i,c.travel);v.setWheelMaxSuspensionForce(i,18000);v.setWheelFrictionSlip(i,c.friction);v.setWheelSideFrictionStiffness(i,1)})
 return v}
 private capture(){this.previousPosition.copy(this.body.translation());this.previousRotation.copy(this.body.rotation());this.previousWheels=this.wheelState.map(w=>({...w}))}
 update(delta:number,state:CarState,beforeStep?:(dt:number)=>void){this.accumulator+=Math.min(Math.max(delta,0),.1);let steps=0;while(this.accumulator>=1/60&&steps++<6){beforeStep?.(1/60);this.capture();this.step(state);this.accumulator=Math.max(0,this.accumulator-1/60)}}
 private step(s:CarState){const dt=1/60;s.driving=true;s.throttle=s.engineRunning?s.driveDemand:0;s.engineLoad=s.throttle;s.brakeLights=s.brake>0;s.reverseLights=s.direction==='REVERSE';this.steering+=(s.steeringInput-this.steering)*(1-Math.exp(-5*dt));s.steering=this.steering
 if(s.throttle>.05&&!this.driveWasActive)for(const panel of [s.leftDoor,s.rightDoor,s.hood,s.trunk])panel.targetOpen=false
 if(s.throttle>0||s.brake>0||Math.abs(s.steeringInput)>0)this.body.wakeUp()
 this.driveWasActive=s.throttle>.05
 const angles=roadSteering(this.steering,s.speed)
 for(let i=0;i<4;i++){this.controller.setWheelSteering(i,i<2?angles[i]!:0);const limit=s.direction==='FORWARD'?35:8;const force=s.throttle*c.engineForce*Math.max(0,1-Math.abs(s.speed)/limit)*(s.direction==='FORWARD'?1:-1);this.controller.setWheelEngineForce(i,i>=2?force:0);this.controller.setWheelBrake(i,s.brake*c.brake+(s.driveDemand===0&&Math.abs(s.speed)<.3?8:0))}
 // Query road (1), paving (4), terrain (8), excluding architecture/barriers (2).
 this.controller.updateVehicle(dt,undefined,0xffff000d,collider=>collider.parent()?.handle!==this.body.handle)
 this.world.step()
 // Catastrophic integrity guard only; use the existing authored safe spawn.
 if(this.body.translation().y < -8){this.reset(s);return}
 const forward=new Vector3(0,0,1).applyQuaternion(new Quaternion().copy(this.body.rotation()));s.speed=new Vector3().copy(this.body.linvel()).dot(forward)
 roadWheels.forEach((_,i)=>{const a=this.wheelState[i]!;a.length=this.controller.wheelSuspensionLength(i)??c.rest;a.steer=i<2?angles[i]!:0;a.contact=this.controller.wheelIsInContact(i);a.rotation=this.controller.wheelRotation(i)??a.rotation})
 s.drivingRpm=Math.min(s.options.maxRpm,Math.max(s.options.idleRpm,Math.abs(((this.wheelState[2]!.rotation-this.previousWheels[2]!.rotation)+(this.wheelState[3]!.rotation-this.previousWheels[3]!.rotation))/(2*dt))*60/(2*Math.PI)*6.5+s.throttle*1100));s.update(dt)
 }
 render(root:Object3D){const t=this.accumulator/(1/60);root.position.copy(this.previousPosition).lerp(this.body.translation(),t);root.quaternion.copy(this.previousRotation).slerp(new Quaternion().copy(this.body.rotation()),t);return this.wheelState.map((w,i)=>{const p=this.previousWheels[i]!;return{...w,length:p.length+(w.length-p.length)*t,steer:p.steer+(w.steer-p.steer)*t,rotation:p.rotation+(w.rotation-p.rotation)*t}})}
 setSpawn(pose:{position:Vector3;rotation:Quaternion}){this.spawnPose={position:pose.position.clone(),rotation:pose.rotation.clone()}}
 reset(state:CarState,pose=this.spawnPose){
  this.world.removeVehicleController(this.controller)
  this.body.setTranslation(pose.position,true);this.body.setRotation(pose.rotation,true)
  this.body.setLinvel({x:0,y:0,z:0},true);this.body.setAngvel({x:0,y:0,z:0},true)
  this.body.resetForces(true);this.body.resetTorques(true)
  this.world.propagateModifiedBodyPositionsToColliders()
  this.controller=this.makeController()
  this.accumulator=0;this.driveWasActive=false;this.steering=0
  state.speed=state.driveDemand=state.brake=state.steeringInput=state.steering=0
  state.throttle=state.engineLoad=0;state.drivingRpm=state.options.idleRpm
  state.brakeLights=state.reverseLights=false;state.direction='FORWARD'
  for(const w of this.wheelState)Object.assign(w,{length:c.rest,steer:0,rotation:0,contact:false})
  this.capture()
  this.poseRevision++
 }
 dispose(){this.world.removeVehicleController(this.controller);this.world.free()}
}
