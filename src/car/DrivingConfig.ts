export const drivingConfig = { mass: 1650, com: {x:0,y:.48,z:.02}, rest: .20, stiffness: 35, compression: 4.4, relaxation: 5.2, travel: .14, friction: 3, engineForce: 4200, brake: 85, groundY: -.0009676779732456734 }
export const roadWheels = [
 {id:'FL',node:'wheel.001_12',x:.848295,y:.349705,z:1.490264,radius:.34846},
 {id:'FR',node:'wheel_13',x:-.848295,y:.349705,z:1.490264,radius:.34846},
 {id:'RL',node:'wheel.003_0',x:.845728,y:.359774,z:-1.319730,radius:.36014},
 {id:'RR',node:'wheel.002_11',x:-.845728,y:.359774,z:-1.319730,radius:.36014},
]
export const chassisBoxes = [ {half:[.85,.30,.90],center:[0,.48,1.35]}, {half:[.85,.48,.675],center:[0,.70,-.225]}, {half:[.85,.335,.64],center:[0,.515,-1.54]} ]
export function roadSteering(input:number,speed:number) { const d=input*(28*Math.PI/180)/(1+Math.abs(speed)/12);if(Math.abs(d)<1e-6)return [0,0];const r=2.81/Math.tan(Math.abs(d)),inner=Math.atan(2.81/(r-1.697/2)),outer=Math.atan(2.81/(r+1.697/2));return d>0?[inner,outer]:[-outer,-inner] }
