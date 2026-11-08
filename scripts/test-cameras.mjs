import assert from 'node:assert/strict'
import { Box3, Group, Vector3 } from 'three'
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

const bounds = new Box3(new Vector3(-50, -2, -64), new Vector3(110, 25, 152))
const roadBounds = new Box3(new Vector3(-12, .12, -34), new Vector3(80, 2.22, 58))
cam.frameWorld(bounds, roadBounds, 2.5)
assert.equal(cam.minimumDistance, 7)
cam.zoom(-10000)
assert.equal(cam.settings.distance, cam.minimumDistance)
const beforeZoom = cam.camera.position.distanceTo(cam.target)
cam.update(1 / 60, car)
assert.ok(cam.camera.position.distanceTo(cam.target) < beforeZoom)
assert.ok(cam.camera.position.distanceTo(cam.target) > cam.minimumDistance, 'wheel zoom is damped')
cam.orbit(4000, 3000)
assert.equal(cam.settings.angle, 82)
assert.ok(cam.settings.azimuth < -1000, 'azimuth wraps freely')
cam.orbit(0, -3000)
assert.equal(cam.settings.angle, 15)
cam.zoom(10000)
assert.equal(cam.settings.distance, cam.maximumDistance)
car.position.copy(roadBounds.min)
for (const aspect of [.65, 16 / 9]) {
  cam.resize(aspect)
  cam.reseed(car, true)
  cam.camera.updateMatrixWorld()
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
    assert.ok(new Vector3(x, y, z).project(cam.camera).toArray().every(n => Math.abs(n) <= 1), 'wide zoom frames world')
  }
}
console.log('PASS damped/clamped wheel zoom, unrestricted azimuth, elevation limits, portrait and landscape world framing')
