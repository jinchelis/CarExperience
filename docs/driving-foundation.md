# Driving foundation

## Measured frame and dimensions

Model-root coordinates apply the complete imported ancestor chain before studio placement. Forward +Z is verified by engine/hood/headlight geometry; rear -Z by trunk/rear lamps; up +Y by roof versus tires; left +X by the driver position. Sketchfab_model rotates -90 degrees around X, canceled downstream. Left wheel cumulative linear transforms are identity; right wheels reflect X (determinant -1). Preserve that reflection below future orthonormal animation pivots.

One model unit = one meter is a useful working convention, not GLB metadata or a manufacturer specification. Closed render dimensions are 2.186990 wide, 1.305827 high, 4.838390 long. Wheelbase is 2.809994. Tire-center tracks are front 1.696589 and rear 1.691456. Dimensions are internally plausible at meter scale; do not silently rescale to brochure values.

| Wheel | Actual group | Meshes | Center X,Y,Z | Outer radius | Width |
| --- | --- | --- | --- | --- | --- |
| FL | wheel.001_12 | Object_52 through 55 | 0.848295,0.349705,1.490264 | 0.34846 | 0.30550 |
| FR | wheel_13 | Object_57 through 60 | -0.848295,0.349705,1.490264 | 0.34846 | 0.30550 |
| RL | wheel.003_0 | Object_4 through 7 | 0.845728,0.359774,-1.319730 | 0.36014 | 0.31574 |
| RR | wheel.002_11 | Object_47 through 50 | -0.845728,0.359774,-1.319730 | 0.36014 | 0.31574 |

Centers fit a circle in the actual tire YZ plane; X is the sidewall bounds midpoint, not a claimed hub hardpoint. Rounded shoulders produce mean fitted radii 0.34390/0.35543 with RMS residuals 0.0029/0.0030. Use the larger outer envelope for initial contact, not the mean fit. Width includes sidewalls. Front node origins are (+/-0.87,0.35,1.49); rear (+/-0.84,0.36,-1.32). Their tracks 1.74/1.68 differ from tire geometry. Full matrices and mesh bounds are in driving-geometry.json.

Front axle center: (0,0.349705,1.490264); rear: (0,0.359774,-1.319730). All rolling axes are model X. Positive spin around common +X rolls toward +Z. Front steering yaw about +Y turns toward +X/left. Kingpin caster/camber is not established.

Bounds min (-1.093500,-0.000412,-2.377288), max (1.093490,1.305415,2.461101); midpoint approximately (0,0.652502,0.041907) is a visual reference, not COM. Main paint minimum Y=0.143105 suggests 0.1435 painted-body clearance after placement, not a guaranteed minimum for every underbody accessory.

Experience translates the placement wrapper by (0.000005,0.000412,-0.041907) with no scale. Studio ground Y=-0.000968. Tire bottoms in source space: front 0.001203, rear -0.000412. Rendered ground gaps are about 2.58 mm front and 0.97 mm rear under the meter convention. The model is nearly grounded, not exactly coplanar. For future spawning, query the actual surface under all wheels, solve center height from radius and rest suspension extension, verify chassis clearance, then settle from a small positive margin. Do not spawn a body-centered collider at ground Y.

## Wheel ownership and steering

Tire, two rim/material meshes, and disc-material geometry are separate children. Disc geometry contains many islands; names alone cannot separate every caliper/fastener. Initially spin only verified tire/rim children, keeping brake geometry on the steering carrier until ownership is resolved. No source extraction or pivot changes were made here.

Recommended hierarchy: authoritative vehicle pose / suspension translation / front steering pivot / rolling pivot / preserved source transforms. Rear wheels omit steering. Brake carriers sit outside spin. Dedicated pivots are required because existing node origins differ from tire centers; compensate source transforms so neutral pose stays exact. Right-side reflections must remain below common root-space pivots to avoid reversed yaw/spin.

Retain normalized steering [-1,1], positive left. Current cockpit angle reaches +/-135 degrees with separate easing. Future a common steering command should feed both visuals and physics; do not derive physical steer from a mesh quaternion. Start with a tunable 28-degree bicycle angle, tapering lock with speed. This is a handling proposal, not measured steering lock; fender sweep clearance still needs testing.

Ackermann is worthwhile at low speed: R=L/tan(abs(delta)), inner=atan(L/(R-track/2)), outer=atan(L/(R+track/2)). At 28 degrees this gives approximately 32.4/24.6 degrees; swap sides for right turns, explicitly handle zero, and blend toward parallel steer at speed. Existing 135-degree cockpit travel implies a compressed visual ratio near 4.8:1, not a factory steering ratio. Preserve current behavior until the driving implementation.

## Physics choice

| Approach | Advantages | Costs |
| --- | --- | --- |
| Rapier body + raycast suspension | City collisions, ramp contact, wheel travel, existing vehicle API | Suspension/grip tuning; single rays miss sharp curb edges |
| Rapier body + custom arcade forces | Collisions and simple initial handling | Must maintain ground adhesion, lateral grip, slopes and wheel travel ourselves |
| Custom kinematic movement | Cheapest flat-ground prototype | Collision sliding, curbs and slopes become a custom physics engine |

Recommend Rapier dynamic chassis plus four raycast contacts with forgiving tuning and rear-wheel propulsion. Later use @dimforge/rapier3d-compat, async initialization, and the vanilla World.createVehicleController(chassis) API. No package was installed. Set up axis 1 and forward axis 2 explicitly: current JS API uses indexUpAxis and the unusually named setter setIndexForwardAxis. Verify the installed API and positive-force/axle sign with a one-meter forward test before tuning. Suspension casts down (0,-1,0), excluding the chassis. Drive rear wheels; brake all four. Use a fixed step, a tested controller/world stepping order and interpolated rendering.

Official references: https://rapier.rs/javascript3d/classes/DynamicRayCastVehicleController.html and https://rapier.rs/javascript3d/classes/World.html . Ray suspension adds useful contact on gentle ramps without rigid-wheel joint complexity. Use moderate springs/damping and limited travel; evaluate anti-roll assistance only after testing. Rays cannot guarantee smooth sharp-curb traversal: bevel curb collision or later add wider sampling. Do not build a racing tire/drivetrain model for chill cruising.

## Collider, COM and panel policy

Use three inset compound cuboids rather than render-mesh collision. Initial model-root bounds for later visualization: hood x +/-0.85,y 0.18..0.78,z 0.45..2.25; cabin x +/-0.85,y 0.22..1.18,z -0.90..0.45; rear x +/-0.85,y 0.18..0.85,z -2.18..-0.90. These are proposed tuning bounds, not a verified collision shell. Exclude mirrors and wheel contact regions; test seams/corner snagging later.

Initial tunable COM proposal (0,0.48,0.02) is about 0.48 above ground and slightly rearward of axle midpoint Z=0.0853. This is a stability estimate, not manufacturer data or a mass-derived result. Keep a documented fixed model-to-chassis offset so colliders, wheel connections and render root share the same frame.

Keep open panels visual-only with the closed-body collider initially. On deliberate drive input, request closure once through existing actions and allow driving, avoiding a separate blocking ritual. Never toggle panels every frame. Policy is not implemented here.

## State, input and cameras

W requests throttle; S brakes while moving forward, then release/repress near rest selects reverse. W similarly brakes reversing before selecting forward. This prevents held braking input from unexpectedly launching backward. Space can later be a stronger service brake; handbrake/drift behavior is unnecessary initially.

Future state: throttle, brake, normalized steer, signed speed in m/s, wheel angular speed in rad/s, RPM, engine load and simple forward/neutral/reverse direction. CarState currently fixes speed=0 and integrates stationary W-to-RPM; brakeLights/reverseLights already exist. Replace that RPM provider explicitly for driving rather than allowing two writers. Use rear-wheel speed, a provisional effective ratio and idle floor, retaining ignition startup/stop envelopes; propulsion only while RUNNING. Brake lamps follow brake demand; reverse lamps follow selected reverse. Audio and tachometer keep consuming CarState and never import Rapier. Missing authentic idle/start/stop recordings remain an independent audio limitation.

Physics pose drives a dedicated render wrapper using interpolation; imported transforms and a model-to-body offset remain below it. Contact/travel/yaw/spin drive wheel pivots. Cockpit already uses source.localToWorld, so wrapper movement can carry it. Orbit target is currently static and must become vehicle-relative. Future chase/isometric cameras consume interpolated pose, velocity, forward/up and use delta-time smoothing; they must not own physics transforms. No camera or driving behavior changed.

## Tooling and uncertainties

node scripts/inspect-driving-geometry.mjs --write regenerates docs/driving-geometry.json; without --write it prints only. Report includes source SHA-256, part bounds, local/cumulative matrices, reflection determinants, tire fit residuals, tracks, axles, body bounds and placement. No runtime F1 overlay was necessary for this offline investigation.

Remaining uncertainty: absolute unit metadata, suspension hardpoints, loaded radius, exact caliper island ownership, steering sweep clearance, mass/COM and final collision fit. None requires user identification to proceed with a tire/rim prototype. Resolve with future contact/sweep visualization, not invented precision. Application and GLB remain untouched; no physics, dependency, movement, city, collision or camera implementation was added.

Validation: report regenerated identically; wheel identities, wheelbase and immutable source hash checked. Production build and all eight existing focused scripts pass. Existing Vite large-chunk warning remains. No application code changed, so no new browser rendering behavior was introduced.
