import { readGeometry } from './read-glb-geometry.mjs'
import { analyzeIslands } from '../src/debug/GeometryIslands.ts'
import { fitSteeringRim } from '../src/car/SteeringRimFit.ts'
const {geometry}=readGeometry(),{islands}=analyzeIslands(geometry)
console.log('attributes',Object.keys(geometry.attributes),'indexed',!!geometry.index)
const fit=fitSteeringRim(geometry,islands[68].triangles)
console.log('RIM FIT',fit)
const pos=geometry.getAttribute('position')
const signature=t=>[0,1,2].map(c=>{const i=geometry.index?.getX(t*3+c)??t*3+c;return [pos.getX(i),pos.getY(i),pos.getZ(i)].join(',')}).sort().join('|')
const a=new Set(islands[68].triangles.map(signature))
console.log('68/163 identical triangles:',islands[163].triangles.filter(t=>a.has(signature(t))).length)
console.log('163',islands[163].center,islands[163].size)
