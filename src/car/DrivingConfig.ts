export interface WheelSpec {
  id: 'FL' | 'FR' | 'RL' | 'RR'
  node: string
  x: number
  y: number
  z: number
  radius: number
}

export interface ChassisBoxSpec {
  half: [number, number, number]
  center: [number, number, number]
}

export interface VehiclePhysicsSpec {
  id: 'sls-amg' | 'vios-trainer'
  mass: number
  com: { x: number; y: number; z: number }
  rest: number
  stiffness: number
  compression: number
  relaxation: number
  travel: number
  friction: number
  engineForce: number
  brake: number
  groundY: number
  wheelbase: number
  trackWidth: number
  maxSteerDeg: number
  /** Wheel steering turns lock-to-lock (half-range in degrees, e.g., 540 = 1.5 turns each side). */
  steeringWheelMaxDeg: number
  /** Front-wheel drive for compact sedan trainer, rear-wheel drive for SLS AMG. */
  driveAxle: 'rear' | 'front'
  wheels: readonly WheelSpec[]
  chassisBoxes: readonly ChassisBoxSpec[]
}

export const drivingConfig = {
  mass: 1650,
  com: { x: 0, y: .48, z: .02 },
  rest: .20,
  stiffness: 35,
  compression: 4.4,
  relaxation: 5.2,
  travel: .14,
  friction: 3,
  engineForce: 4200,
  brake: 85,
  groundY: -.0009676779732456734,
}

export const roadWheels: WheelSpec[] = [
  { id: 'FL', node: 'wheel.001_12', x: .848295, y: .349705, z: 1.490264, radius: .34846 },
  { id: 'FR', node: 'wheel_13', x: -.848295, y: .349705, z: 1.490264, radius: .34846 },
  { id: 'RL', node: 'wheel.003_0', x: .845728, y: .359774, z: -1.319730, radius: .36014 },
  { id: 'RR', node: 'wheel.002_11', x: -.845728, y: .359774, z: -1.319730, radius: .36014 },
]

export const chassisBoxes: ChassisBoxSpec[] = [
  { half: [.85, .30, .90], center: [0, .48, 1.35] },
  { half: [.85, .48, .675], center: [0, .70, -.225] },
  { half: [.85, .335, .64], center: [0, .515, -1.54] },
]

export const slsSpec: VehiclePhysicsSpec = {
  id: 'sls-amg',
  ...drivingConfig,
  wheelbase: 2.81,
  trackWidth: 1.697,
  maxSteerDeg: 28,
  steeringWheelMaxDeg: 450,
  driveAxle: 'rear',
  wheels: roadWheels,
  chassisBoxes,
}

/**
 * Authentic Toyota Vios (XP150 / B-class Vietnam driving exam sedan) dimensions & geometry:
 * Length 4.425m, Width 1.73m, Height 1.475m, Wheelbase 2.55m, Track 1.50m,
 * 185/60R15 tires (r = 0.305m), ~5.1m curb-to-curb turning radius (36° max steer lock).
 */
export const viosSpec: VehiclePhysicsSpec = {
  id: 'vios-trainer',
  mass: 1180,
  com: { x: 0, y: .45, z: .04 },
  rest: .20,
  stiffness: 32,
  compression: 4.5,
  relaxation: 5.4,
  travel: .14,
  friction: 3.1,
  engineForce: 3050,
  brake: 74,
  groundY: 0,
  wheelbase: 2.546,
  trackWidth: 1.48,
  maxSteerDeg: 36,
  steeringWheelMaxDeg: 540,
  driveAxle: 'front',
  wheels: [
    { id: 'FL', node: 'vios_wheel_FL', x: .74, y: .3095, z: 1.253, radius: .3095 },
    { id: 'FR', node: 'vios_wheel_FR', x: -.74, y: .3095, z: 1.253, radius: .3095 },
    { id: 'RL', node: 'vios_wheel_RL', x: .74, y: .3095, z: -1.293, radius: .3095 },
    { id: 'RR', node: 'vios_wheel_RR', x: -.74, y: .3095, z: -1.293, radius: .3095 },
  ],
  chassisBoxes: [
    { half: [.82, .28, .75], center: [0, .48, 1.38] },
    { half: [.82, .50, .86], center: [0, .74, -.08] },
    { half: [.82, .30, .60], center: [0, .52, -1.52] },
  ],
}

export function roadSteering(input: number, speed: number, spec: VehiclePhysicsSpec = slsSpec): [number, number] {
  const maxRad = spec.maxSteerDeg * Math.PI / 180
  // In low-speed parking, preserve full steering lock; attenuate smoothly at higher speeds.
  const d = input * maxRad / (1 + Math.abs(speed) / (spec.id === 'vios-trainer' ? 16 : 12))
  if (Math.abs(d) < 1e-6) return [0, 0]
  const r = spec.wheelbase / Math.tan(Math.abs(d))
  const halfTrack = spec.trackWidth / 2
  const inner = Math.atan(spec.wheelbase / Math.max(0.35, r - halfTrack))
  const outer = Math.atan(spec.wheelbase / (r + halfTrack))
  return d > 0 ? [inner, outer] : [-outer, -inner]
}
