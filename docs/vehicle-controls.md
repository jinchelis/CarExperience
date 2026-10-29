# Vehicle lamps and wipers

## Controls and state

CarState remains the authority; vehicle controllers have no camera or studio dependencies.

- L toggles headlights and rear running lamps; the left and right projector/beam channels are independent internally.
- Q/R toggle left/right, cancel the opposite side and exit hazards. Selecting the same side again cancels it.
- H toggles synchronized hazards and clears individual indicators. Switching hazards off leaves all indicators off.
- The shared CarState blink clock uses a configurable 0.375-second half period (80 flashes/minute). Activation resets it to ON. Front/rear lamps on each side read the exact same phase.
- X cycles OFF / LOW / HIGH. LOW takes 1.65 seconds per complete out-and-back cycle, HIGH 0.85 seconds. Smooth cosine motion preserves phase when changing speed. OFF finishes the current cycle at its previous rate and parks at exactly the original pose.
- brakeLights/reverseLights are independent booleans ready for future brake and transmission inputs. F1 has stationary test checkboxes; no normal driving shortcuts, fake gears or movement were added.
- Keyboard actions ignore autorepeat, modifier shortcuts and editable controls. Vehicle shortcuts remain active on focused buttons and non-text inputs such as the dusk checkbox; previously a camera/inspector button silently swallowed L. Engine E/W behavior is unchanged. Hints appear beneath the car title, and detailed states/components remain in F1.

## Model evidence

Reproduce geometry/material/bounds and shaft fitting with `node scripts/inspect-vehicle-controls.mjs`. It does not write assets. Model coordinates have +Z at the nose and +X at the driver's left, corroborated by the steering/cockpit location. Imported wrapper transforms are retained.

| Source | Material | Findings / use |
|---|---|---|
| Object_29 | head | Two 180-triangle circular projector regions at X ±0.783, Y 0.658, Z 2.005. Independent warm white emitters and two restrained 6,000-candela spotlights, attached to the vehicle and aimed forward/down. |
| Object_30 | material_19 | Twenty lower front white LED islands, ten per side, below the projectors. Controlled with headlights. |
| Object_31 | run_2 | Twenty-six upper headlamp LED islands, thirteen per side. Their actual strip shape and front placement support white position lighting with amber turn-signal priority. |
| Object_33 | tail | Two red rear regions, 56 triangles each. Dim running illumination with a brighter brake response. |
| Object_34 | tail_run | Two lower rear red running strips, 25 triangles each. |
| Object_35 | break | One 26-triangle red light high at the rear window, around Y 1.245 / Z -1.066. High brake lamp, independently testable. |
| Object_36 | revers | Two islands forming the central low rear white reverse assembly, around Z -2.28 / Y 0.33. They form one central channel rather than invented left/right lamps. |
| Object_37 | signal | Two 28-triangle rear indicator strips at X ±0.768, Z -1.905, above the red tail regions. |

The readable light atlas and neighboring glass/lamp bodies corroborate these roles. Front LED behavior is a practical dual-purpose mapping, not a claim that the export contains factory signal metadata. Mirror repeaters were not separately identified or modified.

Each lamp channel gets an attribute-preserving runtime geometry subset and cloned material; its source remainder excludes the extracted triangles. Original materials and source geometry remain untouched and available for inspection. On disposal the originals are restored. Base textures are retained; the projector retains its dark-blue emission atlas at intensity 65, with neutral-white emission and a short-range housing light to preserve lens detail. OFF removes baked emission to represent an inactive light; it is not the export's permanently glowing default.

### Glass visibility correction

Browser checks exposed black-tinted transmission materials masking the real emitters. Only verified exterior cover islands are partitioned into cloned runtime materials: Object_10 islands 0/1 rear, 2/3 projectors, 6 reverse; Object_9 islands 4–9 front LED covers. Active channels clear that black tint to white transmission; OFF restores the original tint. Opacity, roughness and transmission parameters stay as imported. Gauge glass, windshield, side windows and mirror glass remain in the original remainder and are not cleared. This compensates for the export's material behavior without drawing fake lamps over the car or disabling depth tests.

## Real wipers

Object_45 / black contains both wipers as disconnected islands. Blades 12 and 11 align with their arm/hinge assemblies, shaft locations and the windshield base in the actual browser view:

- Assembly 0: islands 7, 8, 12, 13, 15, 16, 17, 18, 25, 26, 27, 29 (638 triangles).
- Assembly 1: islands 9, 10, 11, 14, 19, 20, 21, 22, 23, 24, 28, 30 (614 triangles).
- Shafts 31/32 remain stationary. The lowest eight unique vertices of each shaft form its octagonal end ring. Fit the ring plane and use its centroid as a point on the rotation axis; these are not arbitrary blade/AABB pivots.

Object_45 local fitted values:

| Assembly | Pivot | Axis |
|---|---|---|
| 0 | (0.673364, 0.822095, 0.621247) | (-0.093016, 0.926386, 0.364906) |
| 1 | (-0.196415, 0.836375, 0.711500) | (-0.202123, 0.935490, 0.289835) |

Ring residuals are approximately 0.000110 and 0.000073 model units, reflecting the source geometry. Topology/ring guards reject unsupported changes. The existing plane eigensolver is shared with steering fitting; no math dependency was added.

`WiperAssembly` extracts moving arms, blades and trim, excludes all 1,252 moved triangles from the source and retains every attribute/material. Both pivots preserve the exact rest pose. Configurable negative sweeps of 60/66 degrees are conservative model fits, reduced after rendered clearance checks against Object_9 windshield island 3. They are not claimed as factory sweep specifications. The controller consumes delta time and owns motion phase only; CarState owns the selected mode. Original-source island inspection temporarily hides the extracted copies and restores runtime geometry on exit.

## Validation and limits

- `npm run build` passes; existing bundle-size advisory remains.
- `node scripts/test-vehicle-controls.mjs` covers side mapping, source partitions, original attributes, cloned/off materials, all lighting actions, shared blink timing at 30/60/144 FPS, hazard cancellation, wiper rate changes and parking, extracted attributes, sweep envelope, keyboard coexistence/cleanup, inspectors, disposal and unchanged GLB SHA-256.
- Existing engine, dashboard and steering test scripts pass.
- Final headless Chrome checks pass for L/Q/R/H/X through real keyboard events; front/rear view changes; F1 brake/reverse controls; LOW/HIGH/OFF parking; E startup and W beyond 6,000 RPM; A steering/return; C cockpit/orbit switching; Object_45 island inspection; and resize to 1000×750. No runtime exceptions were captured. Saved exterior and cockpit screenshots were visually inspected for real illumination, moving arms/blades, resting duplicates and upper-edge clearance. Pointer-lock input and continuous curved-glass contact were not independently validated in headless Chrome; the existing camera handlers are untouched. No source GLB modifications or new dependencies.

The visible assemblies have been identified; no user identification is required. Sweeps, brightness and blink timing can be tuned later for final art direction. This phase does not simulate flexible blade contact with the curved windshield or certify factory photometry/kinematics.

Files added: src/car/VehicleInput.ts, ExteriorLights.ts, WiperAssembly.ts, WiperController.ts; src/debug/VehicleDiagnostics.ts; scripts/inspect-vehicle-controls.mjs, test-vehicle-controls.mjs; this report. Files updated: CarState.ts, SteeringRimFit.ts (export shared plane fitter), Experience.ts, debug/Overlay.ts and main.css.

No issues, branches, PRs, commits, pushes, city, rain, physics, movement, transmission or audio assets were added.


## Headlight visibility correction

The original browser check did not adequately establish visual contrast. Two actual defects were addressed:

1. VehicleInput ignored all BUTTON targets, so clicking a camera/inspector button could prevent L from reaching CarState. A real browser focused-button test and repeated keyboard tests now cover this case. Editable fields still suppress shortcuts.
2. The former 18-candela beams were far below useful automotive output relative to this studio. The small projector at intensity 2 and running lamps at 0.35 were too subtle; the temporary untextured projector also lost surface detail. The studio had no useful darker preview.

Object_29's two 180-triangle circular projector regions remain the correct real headlamp emitters, distinct from the Object_30 lower LEDs and Object_31 upper strips. The source model is unchanged. Retained texture maps and unlit housing/trim keep this from becoming a flat glowing panel.

Current default settings in ExteriorLights.options:

- Master lamp multiplier: 1.
- Projector emission: 65, through the original dark emissive texture, color #f4f6ff. Base texture also retained.
- Lower LED emission: 3; upper white position-light emission: 0.6. Amber signal priority remains unchanged.
- Forward beam: 6,000 candela each, 45 m distance, 0.28-radian half-angle, penumbra 1, inverse-square decay 2. Target is 10 local metres forward and 0.7 m lower. These are useful preview settings, not certified factory photometry or a simulated low-beam cutoff.
- Local projector/housing spill: 3 candela each, 0.5 m cutoff, color #f4f6ff. No bloom or billboard glow.
- Rear running emission: 1.1. Brake/reverse and hazard behavior unchanged.

F1 → Headlight comparison / dusk preview supplies a dusk checkbox, L-equivalent button, and numeric controls for lamp multiplier, projector emission, beam candela and beam distance. The preview reduces studio key/fill/hemisphere light to 0.25/0.1/0.18 and environment intensity to 0.12, with background #111824. Turning it off restores the original studio values. Renderer exposure is unchanged. The UI is instantiated only in development, and calibration is session-only; vehicle lamps remain independent of the preview/environment.

Validation after the correction:

- Actual L events toggle CarState while a camera button has focus.
- Repeated OFF/ON/OFF screenshot sequences were visually inspected at the default Orbit framing, a closer front view, the rear, and in the dusk cockpit. White projector/LED illumination, housing detail, rear red running lamps and light reaching the ground ahead are visible in their ON images, and return inactive in their second OFF images. This visual review supplements, rather than substitutes with, state assertions.
- No runtime exceptions in the comparison run. Build, vehicle-control, engine, dashboard and steering tests pass. New tests cover focused-button L, repeated toggles, retained emission map, useful approximate road illuminance, beam tuning and normal field-editing guards.

Additional files: src/debug/HeadlightCalibration.ts. Updated for this fix: ExteriorLights.ts, VehicleInput.ts, SceneManager.ts, Experience.ts and test-vehicle-controls.mjs. No dependencies, GLB writes, commits or pushes.
