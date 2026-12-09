import assert from 'node:assert/strict'
import { MeshStandardMaterial, PerspectiveCamera } from 'three'
import { RainWeather } from '../src/world/RainWeather.ts'
import { CarState } from '../src/car/CarState.ts'

// Test 1: Weather conditions (sunny / cloudy / rain) & smooth transitions
const road = new MeshStandardMaterial({ color: 0x39454b, roughness: 0.94, metalness: 0 })
const weather = new RainWeather(road)
const camera = new PerspectiveCamera()

assert.equal(weather.condition, 'sunny')
assert.equal(weather.autoWeather, false)
assert.equal(weather.amount, 0)
assert.equal(weather.cloudAmount, 0)
assert.equal(weather.wipersRequested, false)

// Transition to Cloudy: clouds rise smoothly, rain stays 0, asphalt stays dry
weather.setCondition('cloudy')
for (let i = 0; i < 30; i++) weather.update(0.1, camera, false)
assert.equal(weather.condition, 'cloudy')
assert.ok(weather.cloudAmount > 0.8, `expected cloudAmount > 0.8, got ${weather.cloudAmount}`)
assert.equal(weather.amount, 0)
assert.equal(weather.wipersRequested, false)
assert.ok(Math.abs(road.roughness - 0.94) < 0.001, 'cloudy keeps dry asphalt roughness')

// Transition to Rain: rain rises smoothly, asphalt becomes wet, wipers engage at >= 0.35
weather.setCondition('rain')
for (let i = 0; i < 3; i++) weather.update(0.1, camera, false) // amount = 0.255 < 0.35
assert.equal(weather.wipersRequested, false, 'wipers should stay off below 0.35 threshold')
for (let i = 0; i < 3; i++) weather.update(0.1, camera, false) // amount = 0.51 >= 0.35
assert.equal(weather.wipersRequested, true, 'wipers should engage above 0.35 threshold')
for (let i = 0; i < 20; i++) weather.update(0.1, camera, false)
assert.equal(weather.amount, 1)
assert.ok(Math.abs(road.roughness - 0.37) < 0.001, 'full rain lowers asphalt roughness to 0.37')
assert.ok(road.metalness > 0.09 && road.metalness < 0.15, 'wet road adds restrained specular sheen')

// Hysteresis check: rain dropping from 1 -> ~0.25 keeps wipers ON until <= 0.15
weather.setCondition('sunny')
while (weather.amount > 0.26) weather.update(0.05, camera, false)
assert.ok(weather.amount > 0.15 && weather.amount < 0.30)
assert.equal(weather.wipersRequested, true, 'hysteresis keeps wipers on between 0.15 and 0.35')
while (weather.amount > 0.05) weather.update(0.05, camera, false)
assert.equal(weather.wipersRequested, false, 'wipers disengage cleanly once below 0.15')

// Test 2: Auto Weather cycles through sunny -> cloudy -> rain and stops on manual selection
weather.setCondition('sunny')
weather.setAutoWeather(true)
assert.equal(weather.autoWeather, true)
const seen = new Set([weather.condition])
for (let i = 0; i < 900; i++) {
  weather.update(0.1, camera, false)
  seen.add(weather.condition)
}
assert.ok(seen.has('sunny') && seen.has('cloudy') && seen.has('rain'), `Auto weather should visit all 3 states, saw ${[...seen].join(',')}`)
weather.setCondition('cloudy')
assert.equal(weather.autoWeather, false, 'manual weather selection disables autoWeather')

// Test 3: CarState auto vs manual priority (no fighting)
const car = new CarState()
assert.equal(car.headlightMode, 'AUTO')
car.setEnvironmentHeadlights(true)
assert.equal(car.headlights, true)
car.toggleHeadlights() // manual OFF via L
assert.equal(car.headlightMode, 'OFF')
assert.equal(car.headlights, false)
car.setEnvironmentHeadlights(true) // auto requests ON, must NOT fight manual OFF
assert.equal(car.headlights, false)
car.headlightMode = 'AUTO'
assert.equal(car.headlights, true)

assert.equal(car.wiperControl, 'AUTO')
car.setEnvironmentWipers('LOW')
assert.equal(car.wiperMode, 'LOW')
car.cycleWipers() // LOW -> HIGH manual override via X
assert.equal(car.wiperControl, 'HIGH')
car.setEnvironmentWipers('OFF') // auto requests OFF, must NOT fight manual HIGH
assert.equal(car.wiperMode, 'HIGH')
car.wiperControl = 'AUTO'
assert.equal(car.wiperMode, 'OFF')

weather.dispose()
console.log('PASS weather conditions, auto weather cycle, wiper hysteresis and auto/manual priority')
