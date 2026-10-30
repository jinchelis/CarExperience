# Cockpit / Miniature camera milestone

The player starts in Miniature. C (or the camera button) toggles only Miniature and Cockpit. Orbit is an explicit F1 inspection tool. No chase camera, world art, roads, bridge, weather, Auto Drive, collision system, dependencies, or source-model changes were added.

## Ownership and lifecycle

`Experience` advances physics, applies `VehiclePhysics.render()` to the vehicle wrapper, then updates cameras. `MiniatureCamera` observes that wrapper's world position/quaternion. It does not import physics, CarState, input, RPM, or road data. Its speed estimate comes from render-pose displacement and is used only for composition. Camera changes cannot change vehicle controls.

`CameraManager` owns mode switching and the existing cockpit look/interaction lifecycle. Cockpit retains its calibrated eye, 64-degree FOV, pointer lock, drag fallback, steering/dashboard view and physical controls. Mode changes release pointer lock and use direct cuts, avoiding a flight through the body. Miniature re-entry reseeds its position, heading, velocity estimate and look-ahead history at the current pose.

The development reset action resets physics, immediately renders the reset pose/wheels, then calls `CameraManager.reseed()`. Future reset entry points must use that same ordering. Cockpit retains the user's look preference; Miniature discards old follow history. Orbit's target is rebased at the current vehicle on entry/reset. Leaving Orbit restores the last player mode. OrbitControls is disabled and never updated outside Orbit; driving no longer moves its dormant camera from Experience.

## Production Miniature tuning

| Setting | Value |
| --- | --- |
| Projection | Perspective |
| Vertical FOV | 36 degrees, constant |
| Distance from target | 27 model units at rest |
| Downward angle | 43 degrees |
| Elevation above target | approximately 18.41 units |
| Horizontal radius | approximately 19.75 units |
| World azimuth | 135 degrees |
| Heading strategy | Fixed world orientation |
| Target base height | vehicle render Y + 0.6 |
| Moving look-ahead | up to 2.5 units along body forward; signed for reverse |
| Horizontal response | 8 / second |
| Vertical response | 2 / second |
| Speed and look-ahead response | 2 / second |
| Speed widening | up to 12% at 35 units/second; no FOV animation |
| Near / far | 0.1 / 1500 |
| DEV Orthographic span | 19 units on the shorter viewport dimension |
| DEV slow heading | 0.45 / second, capped at 12 degrees/second |

At landscape aspect, the car occupies a small portion of the frame, with room for future scenery. Portrait expands distance to preserve horizontal coverage; Orthographic preserves its shorter dimension. Both projection matrices update on resize. Look-ahead eases through zero during braking/reverse; orientation never flips to travel direction.

Position uses the exact exponential filter for piecewise-linear input samples, rather than a frame-count lerp. Vertical filtering attenuates small suspension movements but follows ramps/elevation. A separately damped forward offset preserves sustained pitch without making the camera roll with the chassis. Large elevation changes are not clamped to studio ground. Updates reuse vectors/quaternions and do not allocate geometry or create event listeners per frame.

## Visual comparison and choice

Both projections were captured with the real SLS driving the same forward/turn sequence, using fixed, slow and direct heading strategies. Additional temporary boxes in the browser provided depth/scale references; they are not application assets or colliders.

| Comparison | Perspective | Orthographic |
| --- | --- | --- |
| Diorama character | High diagonal view retains miniature scale with gentle depth | Strong diagram/model-table feeling |
| SLS proportions | Recognizable long hood and cabin, mild foreshortening | Consistent scale, flatter depth |
| Driving/environment reading | Ground convergence and changing apparent distance help distinguish near/far | Very stable scale but parallel ground lines make distance less apparent |
| Future bridges/elevation | Perspective size/parallax will help reveal elevated structures | Elevation is supported but needs stronger occlusion/shadow cues |
| Future atmosphere | Natural distance cues complement fog, rain and depth effects | Technically compatible, but weaker visual depth cues |

Perspective is the production choice. This is a judgment from the test ground and simple references, not validation against a finished bridge or weather system. Orthographic remains a useful F1 comparison.

Direct heading follow visibly rotates the grid with steering and keeps a rear-relative composition; it reads too much like a driving/chase view. Slow follow reduces the rate but still rotates the world after turns. Fixed world orientation was the calmest comparison and preserves spatial bearings; it is the production default. Slow/direct options remain in development tooling, not the C cycle. Long-session comfort remains a subjective user review item.

## F1 calibration

Open **Miniature camera / DEV Orbit**. Controls expose projection, heading strategy, distance, downward angle, azimuth, look-ahead, horizontal/vertical/heading damping, heading-rate cap, speed adaptation, FOV and Orthographic scale. Elevation is derived from distance and downward angle, so contradictory values cannot be entered. Projection/heading changes reseed. Values are session-only; ordinary UI shows no calibration controls. Existing component inspectors remain available.

## Future extensions (not implemented)

- **Auto Drive:** an input producer should supply desired throttle/brake/steering to the same vehicle-control/physics path. The camera observes the resulting interpolated pose without knowing whether input came from keyboard, cockpit or autonomy.
- **Limited user influence:** bounded cruise-speed preference and slower/faster requests belong to the autonomous planner; route preferences can be accepted at safe decision points. Optional viewing azimuth adjustments belong to camera preferences. Do not combine conflicting manual steering with an autonomous steering command.
- **Road/path contract:** expose route/lane centerline samples, forward direction, curvature, target speed, intersection/decision identifiers, elevation/grade, bridge segment metadata and zone/environment metadata. Camera code should not depend on their storage representation. A future optional composition adapter may provide a look-ahead hint, while render pose remains the base follow input.
- **Journey zones:** framing leaves room for dense streets and open scenery, rather than assuming city blocks. Zone-specific composition can later adjust validated tuning gradually; it should not teleport the target or change physics.
- **Bridges:** camera Y and pitch-aware look-ahead already consume 3D render pose. Test real bridge geometry, silhouettes, overpasses and occlusion when that milestone exists; this phase tested synthetic vertical motion, not bridge driving.
- **Weather:** use the active camera returned by CameraManager for camera-local rain, depth reconstruction and exposure work. Perspective and Orthographic have different depth reconstruction rules; account for the projection when supporting the DEV alternative. Tune fog range, clip planes and nighttime exposure with the future world. No fixed-ground or clear-weather constraint is embedded in the follower.
- **Obstructions:** `MiniatureCamera.resolveObstruction(target, desiredPosition, delta)` runs after composition and before applying the camera pose. A future world-owned resolver can raycast, adjust desired position inward/upward, and retain its own delta-time recovery state. It must not change physics or the follow target. No collision logic runs today.

## Validation and limits

- `node scripts/test-cameras.mjs`: 30/60/120/144 FPS equivalents, sustained elevation, suspension attenuation, reset/reseed, reverse orientation, portrait/landscape matrices, slow-heading rate limit and obstruction callback. Maximum sampled position difference between frame rates: approximately 0.000754 units.
- Existing driving, steering, engine, dashboard, vehicle-controls, doors, body-panels, cockpit-interaction and engine-audio tests pass, including source GLB hash checks.
- Actual Chrome native-key driving covered straight/turning, low/higher speed, brake/repress reverse, stationary/moving C switches, both player-mode resets, Orbit return and resize. Captured and inspected both projections and all three heading strategies, low/high speed, empty surroundings, moving cockpit and portrait views. Browser scripts/screenshots stay outside the repository in the task artifact directory.
- Additional browser checks exercise the F1 Orbit button, unchanged inactive Orbit pose, cockpit mouse drag/manual driving, gentle turn, temporary depth-reference blocks and a synthetic 5-unit rise applied only to render pose.
- Build and whitespace validation: `npm run build`, `git diff --check`. The existing large Rapier/WASM bundle warning remains; no camera dependency was added.

Self-review removed the old external Orbit-follow mutation, preserved dormant controls, corrected normal UI instructions, reused cockpit vector scratch storage, and avoided frame-dependent positional lag. Reset/re-entry explicitly discard stale history. No raw physics pose is used by cameras. The studio's existing fog/lighting and shadow coverage are unchanged; driving beyond its original shadow area is an environment limitation, not a camera feature. Finished-world composition, real bridge occlusion, weather readability, native pointer-lock behavior on the user's desktop and long-session comfort still require their relevant environment/user review.

## Files

- `src/camera/MiniatureCamera.ts`: projection, render-pose follow, filtering and obstruction hook.
- `src/camera/CameraManager.ts`: two player modes, DEV Orbit lifecycle and cockpit preservation.
- `src/debug/MiniatureCalibration.ts`: F1 comparison/tuning.
- `src/core/Experience.ts`: composition order and reset wiring.
- `src/debug/DrivingDiagnostics.ts`: reset callback ownership.
- `src/debug/Overlay.ts`: player-facing camera instructions.
- `scripts/test-cameras.mjs`: deterministic camera regression checks.
- `docs/miniature-camera.md`: decisions, validation and extension contracts.
