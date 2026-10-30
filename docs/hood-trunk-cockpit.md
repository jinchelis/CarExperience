# Hood, trunk and physical cockpit controls

`B` toggles the hood, `N` the trunk. Existing controls remain available. In cockpit mode (`C`), release pointer lock with Escape, then select **Interact with cockpit controls**. Left-click a physical control; right-drag to look. **Return to look** restores ordinary mouse-look interaction. A small hover label shows the action and authoritative state. F1 inspection suppresses cockpit clicks.

## Geometry ownership and hinges

Runtime extraction preserves every source attribute and material, retains imported source transforms, and removes moving triangles from stationary geometry. No source GLB edits. The engine, front emblem on the bumper, headlights and body-mounted rear lamps stay fixed.

| Assembly | Sources and island ownership | Triangles |
| --- | --- | ---: |
| Hood | Object_78: 0 (paint); Object_45: 46–48 (underside/vent backing); Object_16: 0–1 (grilles); Object_18: 25–28 (chrome vent trim) | 3,382 |
| Trunk | Object_78: 4,11–13 (lid/spoiler recess); Object_45: 49–57,71 (underside, badge backing, spoiler housing); Object_18: 10–18 (badges); Object_62: 0 (spoiler paint); Object_63: all 10 (metal mechanism); Object_64: all 34 (black mechanism) | 31,594 |

Coordinates below are imported model-root units, before studio placement. Hinges regress Y/Z against X along the actual painted shell seam: rear edge for hood, forward edge for trunk. They use 16/34 unique edge samples, respectively. These are fitted visible hinge regions; the asset does not establish factory hinge-pin coordinates.

| Panel | Pivot X,Y,Z | Fitted axis X,Y,Z | Full-open rotation |
| --- | --- | --- | --- |
| Hood | -0.00000938, 0.91506159, 0.43861337 | 1, -1.55e-9, -8.42e-7 | -55° |
| Trunk | -0.00001088, 0.97069153, -1.42554091 | 1, -2.40e-9, 3.19e-10 | +65° |

Dedicated HoodPivot/TrunkPivot frames rotate rigid assemblies. An exact critically damped step preserves velocity on reversal, is frame-rate independent, and snaps only at the settled endpoint. Closed transforms are reconstructed without accumulated deltas. F1 exposes both pivots, axes and maximum angles. Spoiler components travel with the lid; there is no independent spoiler deployment or articulated hinge simulation.

## Identified cockpit controls

All four enabled controls use small invisible spherical hotspots over existing real geometry. None requires destructive extraction or replacement geometry. Identification uses printed symbols in the embedded material_11 atlas and barycentric UV-to-surface mapping. The headlight collider is centered on the actual rotary knob (Object_21 island 28); the wiper collider is fitted to the outer endcap of the same stalk body (island 93).

| Control | Symbol evidence | Radius | Action |
| --- | --- | ---: | --- |
| Start/Stop | Object_20 island 59, UV 0.658/0.393 | 0.022 | Same engine transition as E |
| Hazards | Object_21 island 236, UV 0.952/0.105 | 0.019 | Same action as H |
| Headlights | Object_21 island 203, UV 0.78/0.705 | 0.033 | Same action as L |
| Wiper endcap | Object_21 island 263 glyph, UV 0.735/0.655; body 93 | 0.014 | OFF → LOW → HIGH → OFF, same action as X |

A separate indicator marking candidate (Object_21 island 281, UV 0.92/0.70) remains **disabled by default**: its distinct click region is occluded/unreliable from the current eye position. Q/R remain functional. Later visual calibration can establish a separate reliable region; it does not block the implemented controls. No physical stalk animation or hazard-button illumination was added; its atlas material is shared with unrelated controls.

Hotspots respect opaque geometry occlusion, so clicks cannot pass through the steering wheel. Transparent window glass does not block them. A movement threshold cancels click gestures, right-drag never activates controls, and blur/Orbit exits interaction mode. F1 exposes wireframes, action/state, source evidence, position, radius and enable flags.

## Architecture and changed files

CarState remains authoritative. VehicleActions provides one shared registry per state; EngineInput, VehicleInput and CockpitControls use the same callbacks. Generic CockpitInteraction handles picking, hover, gestures and cleanup without owning vehicle transitions. Car behavior remains independent of camera/environment.

- Added car modules: BodyPanelAssembly, BodyPanelController, GeometryExtraction, PanelMotion, VehicleActions, InputGuards, CockpitControls, CockpitInteraction.
- Added debug modules: BodyPanelCalibration, CockpitHotspotInspector.
- Updated: CarState, DoorAssembly/Controller (shared extraction/motion), EngineInput, VehicleInput, Experience, CameraManager, Overlay and main.css.
- Added scripts: inspect-body-panels.mjs, inspect-cockpit-controls.mjs, test-body-panels.mjs, test-cockpit-interaction.mjs; this document.
- No dependencies, source assets, environment design, audio assets or driving behavior were added.

Regenerate exact source IDs, fitted values and hotspot placements with `node scripts/inspect-body-panels.mjs` and `node scripts/inspect-cockpit-controls.mjs`.

## Self-review and validation

Review fixes: replaced the occluded wiper glyph collider with the exposed endcap of its actual stalk; disabled the unreliable separate indicator zone; shared editable-input guards so a focused interaction button does not swallow E; blocked stale pointer-lock movement during interaction; avoided repeated hover text DOM writes; preserved inspector visibility and reverse-order geometry restoration.

Focused checks: test-steering, test-engine, test-dashboard, test-vehicle-controls, test-doors, test-body-panels and test-cockpit-interaction. New checks cover exact triangle partition and attributes, source/material preservation, closed matrices, transformed roots, 30/60/144 FPS, reversals, 100 cycles without drift, all-four-open coexistence, inspectors, callback parity, input suppression, occlusion and listener/resource cleanup. Source GLB SHA-256 is unchanged: `1baa25b8f5e71d6678b216d86157f52031f0337606bfd3ee751d9492afa29c71`.

Visual browser review uses the real GLB with native keyboard and pointer events: hood/trunk from multiple exterior angles, all four panels open, closing in different orders, real cockpit hover and control clicks, engine/tachometer flare and rev/stop, keyboard parity, F1 helpers, pointer lock, Orbit and resize. Captured images are reviewed separately from state assertions. Existing texture quality and low-detail engine/boot surfaces remain limitations of the source model. Hidden mechanical kinematics are not simulated.

The production build passes with Vite's large-chunk warning (approximately 710 kB minified). Headless Chrome rejects actual pointer-lock acquisition with `WrongDocumentError: The root document of this element is not valid for pointer lock`; normal drag fallback is exercised instead. Real pointer-lock acquisition/release still needs a headed browser review. Interaction mode explicitly releases lock and gates pointer-lock movement while active.

Final result: all seven focused scripts pass; `npm run build` and `git diff --check` pass. The native-event browser pass completes without runtime exceptions, including normal drag fallback, right-drag in interaction mode, Escape, returning to controls, keyboard E with the mode button focused, Orbit and resize. Multi-angle panel and cockpit hover screenshots were inspected. Work remains uncommitted on main.
