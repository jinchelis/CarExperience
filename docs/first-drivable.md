# First drivable SLS baseline

Dependency: official @dimforge/rapier3d-compat 0.21.0 (Apache-2.0), inlined WASM initialized through a shared awaited promise. Vehicle behavior lives in VehiclePhysics; Three.js wheel visuals in RoadWheelAssembly; input in DrivingInput. CarState remains the sole published speed/RPM/ignition authority. No Rapier imports enter dashboard or audio.

## Physics and tuning

One dynamic chassis, three zero-density inset cuboids, explicit additional mass/inertia: 1650 kg, model-root COM (0,0.48,0.02), diagonal inertia (750,2600,2400), linear/angular damping 0.12/0.8, CCD enabled. These are gameplay tuning assumptions, not manufacturer data. Cuboid half-extents/centers are centralized in DrivingConfig: hood (0.85,0.30,0.90)/(0,0.48,1.35), cabin (0.85,0.48,0.675)/(0,0.70,-0.225), rear (0.85,0.335,0.64)/(0,0.515,-1.54). Static ground top matches studio Y=-0.000967678; physics ground spans 2 km. Spawn model-root Y=0.04, settling near -0.06383 under spring compression. Painted underbody remains clear; all four rays contact.

60 Hz fixed simulation with at most six catch-up steps and 0.1 s accumulated frame contribution. Previous/current poses and wheel values interpolate independently of render rate. Controller updates before world stepping. Inputs explicitly wake a sleeping chassis, fixing reverse/launch after braking to rest.

Four measured wheel connections use (x, centerY+0.20,z), cast -Y, axle -X as required for positive Rapier engine force to move +Z. Radii 0.34846 front / 0.36014 rear; centers remain those in driving-geometry.json. Suspension rest 0.20 m, max travel 0.14 m, stiffness 35, compression 4.4, relaxation 5.2, max force 18000 per wheel, friction slip 3, side stiffness 1. No artificial upright constraint, rigid wheel joints, ABS or traction-control simulation.

Rear wheels alone receive up to 4200 N each, tapered to zero at 35 m/s forward or 8 m/s reverse. All-wheel brake parameter 85; small near-rest hold brake 8 with no drive demand. Propulsion requires RUNNING. Steering approaches normalized input with a 5/s response, bicycle maximum 28 degrees divided by (1+abs(speed)/12), then Ackermann using 2.81 m wheelbase and 1.697 m track. Cockpit steering consumes the same smoothed normalized state directly.

## Controls and integration

E or physical Start/Stop controls ignition. W drives forward; S brakes when forward is selected. To reverse, release and repress S below 0.35 m/s. W uses the symmetric rule when reversing. A/D or left/right arrows steer. Held braking never switches direction automatically. Blur/visibility changes clear driving controls. F1 Driving / physics contains Reset vehicle; it resets pose, velocity, forces, direction, steering, wheel/controller history and interpolation.

First active propulsion request closes open panel targets once; existing smooth panel animations finish normally. Panels stay visual-only for collision. A panel deliberately reopened during an uninterrupted held throttle remains open until a subsequent propulsion request; no repeated toggle command is issued each frame.

Dedicated model-root wheel carriers apply suspension translation, front yaw and spin. Original mesh matrices, material/geometry references and right-side negative determinant transforms are preserved. Rapier wheelRotation drives visual spin directly. GLTFLoader strips periods from group names, so both raw fixture and sanitized runtime names are supported. Separate calliper/calliper_badge meshes are assigned by actual spatial quadrant to non-spinning carriers; wheel-group disc meshes spin with the rims and tires. This resolves the earlier brake ownership uncertainty without editing the GLB.

During driving, CarState bypasses stationary throttle-to-RPM and smooths a single target from mean absolute rear wheel angular speed, provisional ratio 6.5, idle floor and up to 1100 RPM throttle allowance, capped at existing maximum. Startup/stop envelopes remain intact. Audio receives the same authoritative RPM/throttle and camera mix; its missing authentic idle/start/stop samples remain silent. Standalone legacy state tests retain stationary mode. The speedometer needle remains at its original zero pending a separate verified speed calibration; numeric speed is available in F1.

Vehicle pose drives the existing studio vehicle wrapper. Orbit target and camera position translate by the rendered wrapper delta; cockpit source.localToWorld follows its full pitch/roll/yaw. Cameras update after pose interpolation. F1 can show collider wireframes, COM and suspension rays; contact states, steer/spin, speed/direction, throttle/brake and RPM/load appear in diagnostics. A DEV-only ground grid provides movement references. No production city/environment redesign.

## Verification and limits

New scripts/test-driving.mjs exercises actual Rapier settling, four contacts, ignition gate, rear-only force, braking, reverse, turn sign/stability, reset, panel closure, bounded catch-up, 30/60/144 FPS consistency, original/reflected mesh transforms/materials and restoration. Input checks cover brake-to-rest/repress and blur. Existing eight focused suites pass. Build passes with the expected larger bundle warning from inlined WASM (approximately 5.06 MB minified / 1.86 MB gzip).

Native-event headless Chrome checks cover OFF throttle rejection, RUNNING forward motion, turning, held braking, reverse repress, moving cockpit, Orbit following, panel close, F1 helpers/reset and no runtime exceptions. Settled, turning and cockpit screenshots were visually reviewed. This is a flat-ground baseline: slopes, curb impacts, obstacle collision quality, sustained high-speed handling and subjective controller feel need later tuning. No claim of realistic tire telemetry or manufacturer suspension parameters. Full physical cockpit clicking was covered by the existing focused interaction suite; the driving browser pass focuses on native keyboard motion and cameras.

Added: DrivingConfig, DrivingInput, VehiclePhysics, RoadWheelAssembly, DrivingDiagnostics, test-driving and this report. Updated: package/lockfile, CarState, EngineInput, SteeringController, Experience, camera hints and overlay hints. Source GLB and licensed audio assets are unchanged. No commit or push.
