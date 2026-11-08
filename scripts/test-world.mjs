import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { RoadLoop, riverDistance } from '../src/world/RoadLoop.ts'
import { createTerrainGeometry, installWorldSurfaces } from '../src/world/WorldSurfaces.ts'
import { VehiclePhysics } from '../src/car/VehiclePhysics.ts'
import { CarState } from '../src/car/CarState.ts'
import { canalLevel, createCanalWater } from '../src/world/CanalWater.ts'

const road=new RoadLoop(),terrain=createTerrainGeometry(),ribbon=road.ribbon()
assert.ok(road.length>250&&road.length<400)
assert.ok(road.sample(0).position.distanceTo(road.sample(1).position)<1e-9)
assert.ok(road.sample(-.01).position.distanceTo(road.sample(.99).position)<1e-9)
let maxGrade=0,maxCurvature=0
for(let i=0;i<1024;i++){const s=road.sample(i/1024);assert.ok(s.position.toArray().every(Number.isFinite));assert.ok(s.tangent.length()>.999);assert.ok(s.recommendedSpeed>2);maxGrade=Math.max(maxGrade,Math.abs(s.tangent.y));maxCurvature=Math.max(maxCurvature,Math.abs(s.curvature))}
assert.ok(maxGrade<.14)
assert.ok(riverDistance(road.sample(road.bridgeProgress).position.x,road.sample(road.bridgeProgress).position.z)<2)
const normals=ribbon.getAttribute('normal');for(let i=0;i<normals.count;i++)assert.ok(normals.getY(i)>.95,'road triangles point up')
const water = createCanalWater({ value: 0 })
const waterPosition = water.geometry.getAttribute('position')
const waterNormals = water.geometry.getAttribute('normal')
const edges = new Map()
for (let i = 0; i < water.geometry.index.count; i += 3) {
  const triangle = [0, 1, 2].map(j => water.geometry.index.getX(i + j))
  for (const [j, a] of triangle.entries()) {
    const b = triangle[(j + 1) % 3]
    const key = [Math.min(a, b), Math.max(a, b)].join('/')
    edges.set(key, (edges.get(key) ?? 0) + 1)
  }
}
assert.ok([...edges.values()].every(count => count === 1 || count === 2), 'one connected water ribbon without overlaps')
assert.equal(waterPosition.count - edges.size + water.geometry.index.count / 3, 1, 'a continuous canal surface without internal holes')
for (let i = 0; i < waterPosition.count; i++) {
  assert.ok(Math.abs(waterPosition.getY(i) - canalLevel) < 1e-6 && waterNormals.getY(i) > .99)
  assert.ok(riverDistance(waterPosition.getX(i), waterPosition.getZ(i)) < 4.75, 'miters stay below the bank slope')
}
water.geometry.dispose()
water.material.dispose()
const physics=await VehiclePhysics.create(),state=new CarState();installWorldSurfaces(physics,road,terrain)
const run=t=>{for(let i=0;i<t*60;i++)physics.update(1/60,state)}
for(const u of [.015,.085,.2,road.bridgeProgress-20/road.length,road.bridgeProgress,road.bridgeProgress+20/road.length,.48,.65,.78,.92]){
 physics.reset(state,road.spawn(u));run(3);assert.ok(physics.wheelState.every(w=>w.contact),`four contacts at ${u}`);assert.ok(Math.abs(physics.body.translation().y-road.sample(u).elevation)<.25,`ride height ${u}`)
}
physics.reset(state,road.spawn(road.bridgeProgress));run(2);state.toggleEngine();run(2);state.driveDemand=.35;run(1.5);assert.ok(state.speed>1);state.driveDemand=0;state.brake=1;run(2);assert.ok(Math.abs(state.speed)<.3);state.brake=0;state.direction='REVERSE';state.driveDemand=.4;run(1.5);assert.ok(state.speed< -1);assert.ok(physics.wheelState.every(w=>w.contact));physics.reset(state);run(2);assert.ok(physics.wheelState.every(w=>w.contact));assert.ok(Math.abs(state.speed)<.1);physics.dispose()
const manifest=JSON.parse(readFileSync('public/models/world/kenney/provenance.json','utf8'));let bytes=0
for(const pack of manifest){assert.equal(pack.license,'CC0 1.0 Universal');for(const f of pack.files){const path='public/models/world/kenney/'+f.derived;assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'),f.sha256);bytes+=statSync(path).size}}
assert.ok(bytes<600000)
terrain.dispose();ribbon.dispose()
console.log('PASS world seam/wrapping, normals, semantic fields, bridge alignment/grade, four contacts in 10 locations, bridge forward/brake/reverse/reset, asset hashes/size')
console.log({length:road.length,bridgeProgress:road.bridgeProgress,maxGrade,maxCurvature,assetBytes:bytes})
