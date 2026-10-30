import assert from 'node:assert/strict'
import { Group, Vector3 } from 'three'
import { MiniatureCamera } from '../src/camera/MiniatureCamera.ts'

const results=[]
for(const fps of [30,60,120,144]) {
  const car=new Group(), camera=new MiniatureCamera();camera.reseed(car)
  for(let i=1;i<=fps*10;i++) {
    const t=i/fps
    car.position.set(3*Math.sin(t/2),t*.6+.02*Math.sin(t*30),t*12)
    car.rotation.y=.3*Math.sin(t/2)
    camera.update(1/fps,car)
  }
  assert.ok(camera.target.y>5.5,'follows sustained elevation')
  assert.ok(camera.target.distanceTo(car.position)<6,'bounded follow lag')
  results.push(camera.camera.position.clone())
  car.position.set(0,0,0);car.rotation.set(0,0,0);camera.reseed(car)
  assert.ok(camera.target.distanceTo(new Vector3(0,.6,0))<1e-9,'reset discards history')
  assert.ok(Math.abs(camera.camera.position.distanceTo(camera.target)-27)<1e-9)
  const before=camera.camera.position.clone().sub(camera.target)
  for(let i=1;i<=fps*3;i++){car.position.z=-i/fps*4;camera.update(1/fps,car)}
  const after=camera.camera.position.clone().sub(camera.target)
  assert.ok(before.angleTo(after)<1e-6,'reverse keeps orientation')
  for(const aspect of [.5,1,2]) {camera.resize(aspect);assert.equal(camera.perspective.aspect,aspect);assert.ok(Math.abs((camera.orthographic.right-camera.orthographic.left)/(camera.orthographic.top-camera.orthographic.bottom)-aspect)<1e-9)}
  camera.settings.heading='slow';camera.reseed(car)
  const p0=camera.camera.position.clone().sub(camera.target)
  car.rotation.y=Math.PI/2;camera.update(1/fps,car)
  assert.ok(p0.angleTo(camera.camera.position.clone().sub(camera.target))<=12*Math.PI/180/fps+1e-6)
  camera.resolveObstruction=(_target,desired)=>desired.y+=2
  camera.update(1/fps,car);assert.ok(Number.isFinite(camera.camera.position.y))
}
const differences=results.map(p=>p.distanceTo(results.at(-1)))
assert.ok(Math.max(...differences)<.08,`render-rate pose differences ${differences}`)
const car=new Group(),cam=new MiniatureCamera();cam.reseed(car);const heights=[]
for(let i=0;i<600;i++){car.position.y=.02*Math.sin(i/60*30);cam.update(1/60,car);if(i>300)heights.push(cam.target.y)}
assert.ok(Math.max(...heights)-Math.min(...heights)<.005,'suspension vibration attenuated')
console.log('PASS Miniature 30/60/120/144 FPS, elevation, vibration, reset, reverse, resize, heading rate and obstruction extension; max pose difference',Math.max(...differences))
