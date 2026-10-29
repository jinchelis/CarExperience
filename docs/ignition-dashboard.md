# Ignition phase 1 / dashboard investigation

Historical phase 1 findings: needle identity, extraction and animation are now resolved in [tachometer.md](tachometer.md).

Source: `public/models/cars/2010_mercedes-benz_sls_amg.glb`, unchanged SHA-256 `1baa25b8f5e71d6678b216d86157f52031f0337606bfd3ee751d9492afa29c71`.
Reproduce structural inspection with `node scripts/inspect-dashboard.mjs`. It reads the GLB, prints material definitions, local bounds and exact-position connected islands; no source writes.

## Verified structure

- `interior_5` is a parent node, not a material. Its children are Object_20 through Object_25.
- Object_20 uses material_11 and includes the previously extracted steering assembly alongside interior geometry. It is not a dedicated dashboard or button mesh.
- Object_24: one primitive, int_display, four disconnected islands with 2, 10, 4, 4 triangles. Position, normals, UV0 and UV1 are present. Base color and white emission use texture index 8. These are display/illumination candidates, not four verified independent instruments or warning indicators.
- Object_25: one primitive, int_needles, two disconnected islands of 18 triangles each (54 vertices each). Position, normals and UV0 are present. Material is red emissive with KHR_materials_emissive_strength = 10. Island 0 spans local X approximately 0.49860–0.53144; island 1 spans X 0.29604–0.32889, both near Y 0.837 / Z 0.188. They can be isolated without Blender, but their semantic identity, true pivot, angular zero and sweep are unverified. Bounds centers are not pivots.
- No explicitly named start/stop, button, gauge or interior warning-light nodes were found. Other light material names do not establish interior indicator identity. The display texture may contain baked indicators; no independently controlled warning indicators are claimed.

## Implemented behavior

CarState owns OFF → STARTING → RUNNING → STOPPING → OFF, RPM, throttle, zero speed and inactive lighting/indicator flags. E invokes the same reusable toggleEngine action intended for a future physical button. Transition-time presses are ignored; keyboard autorepeat is ignored. W revs only when running. Focus loss and visibility changes clear throttle; text/control editing does not trigger engine keys.

Default startup is 1.5 seconds, with cranking, a 1,300 RPM flare and settlement at configurable 800 RPM idle. Stationary throttle approaches configurable 6,500 RPM; release decays to idle. Shutdown takes 1.1 seconds and smoothly reaches exactly zero. Simulation consumes delta time in bounded substeps. There is no vehicle movement.

DashboardLighting clones only the verified int_display/int_needles materials. OFF removes emission and dims base color to 18%; startup fades to original appearance, shutdown fades off. Original textures, colors and intensity are retained and restored on disposal. No needle geometry is extracted or animated, and no fake dashboard is added.

EngineAudioController provides optional voice transition hooks (start/idle/stop) and continuous RPM/throttle updates for future rev response. No local audio assets exist; the default adapter remains silent. A future asset-backed voice must handle browser autoplay unlocking and playback failures.

F1 retains existing inspectors/calibration and adds a mesh selector for island inspection. Choose Object_25 / int_needles and cycle islands 0/1; choose Object_24 for display candidates. Identification still requires visual confirmation of tachometer vs speedometer, pivot/sweep, and the real Start button. A future invisible raycast hotspot should use a verified model-local button position and call CarState.toggleEngine; no guessed hotspot was added.

## Validation

- `npm run build`: passes; existing bundle-size advisory remains.
- `node scripts/test-engine.mjs`: ignition/flare/idle/rev/shutdown, repeated actions, 30/60/144 FPS, stationary speed, keyboard cleanup/editable controls, silent audio/voice transitions, dashboard material restoration and needle inspector restoration.
- `node scripts/test-steering.mjs`: existing extraction, attribute preservation, source GLB hash, inspection restoration, steering and frame-rate checks pass.
- Local headless Chrome with actual GLB: OFF 0, RUNNING 800, held W about 6,486 RPM, release/stop back to OFF 0. C entered cockpit; A rotated wheel and release returned to zero. F1 mesh selector opened Object_25 island 0 of 2. No Runtime exceptions. This verifies integration, not visual identification of needles, gauge sweep, button, or final lighting art direction. Existing calibration code remains intact; manual calibration interaction was not separately exercised.

No dependencies, commits, pushes, branches, issues or PRs added.
