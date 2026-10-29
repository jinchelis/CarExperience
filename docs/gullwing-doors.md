# SLS gullwing doors; hood and trunk investigation

## Controls, state and motion

Z independently toggles the driver's left gullwing (+X); V toggles the right (-X). Both may be open. CarState owns each targetOpen and current openness. DoorController applies the exact critically damped solution (response 6/s), preserving position and velocity when a command reverses mid-motion. It computes every pose from the fitted rest frame, never incrementally rotates meshes. Endpoints snap only below small position/velocity tolerances, so closed placement returns exactly and does not accumulate error. The default maximum is 78 degrees, positive for left and negative for right about each fitted +Z axis.

The cockpit camera remains attached to the original stationary Object_20 transform. Doors do not move, switch or reframe either camera. Vehicle keyboard editing/repeat/modifier guards remain in effect.

## Geometry and evidence

`node scripts/inspect-doors.mjs` prints source bounds in GLB scene-root space, materials, fitted hinges and extracted triangle counts. `node scripts/inspect-door-patches.mjs` compares position-edge and position+UV-edge connectivity in the merged interior. No asset writes are performed.

Left/right ownership was established from the actual paired painted shells, their cut lines, side-window shape and bounds, symmetry, material/UV charts, neighboring hardware and rendered views. Mesh names alone were not used. Original Body_19/Object_78 coordinates rotate through its imported parent; these are not interchangeable with interior local coordinates. All selection/fitting uses the actual transform chain.

| Source | Left (+X) | Right (-X) | Included components |
|---|---|---|---|
| Object_78 / paint | islands 9, 10 | islands 7, 8 | Complete painted gullwing shell, integrated roof extension/handle region, painted mirror housing. Each main shell is 3,080 triangles; each painted mirror is 2,950. |
| Object_9 / glasses | 2, 12 | 1, 10, 11 | Side window and outside mirror glass/detail. Front lamp cover islands owned by lighting remain separate. |
| Object_20 / material_11 | 2, 3, 5–25 plus identified interior charts/headliner | 26–38 plus identified interior charts/headliner | Door handles, inner panels, controls/icons, pockets/grilles/details and door-owned upper lining. Fixed dashboard, cabin switches, seats and bulkhead are excluded. |
| Object_23 / int_carbon_fiber | 4, 6 | 3, 5 | Lower inner trim and insert. Seat/console material regions remain fixed. |
| Object_45 / black | 37, 38 | 35, 36 | Window surrounds/seals and mirror backs. Wiper islands remain owned by their existing controller. |
| Object_27 / light_chrome | 28–41 | 14–27 | External mirror trim/LED element geometry; existing material appearance retained. No new mirror signal behavior is invented. |
| Object_41 / mirror | 2 | 1 | Reflective outside mirror surface; center rear-view mirror remains fixed. |

Object_20 island 4 is a 3,327-triangle position-connected cabin/door island. Its 27 shared-position-and-UV-edge charts isolate the complete side-panel surfaces from the dashboard. Whole side-panel charts at the verified door locations are extracted, rather than cutting a random AABB through the whole interior.

Upper lining remains connected to the fixed cabin within that same island. Its upper triangles are classified against the painted door-roof surface footprint in scene-root space. Only complete triangles whose vertices lie inside the actual upward-facing roof-panel footprint are selected; fixed roof/pillar border triangles remain in the source. The first centroid-only trial pulled stray border triangles upward; rendered inspection caught this, and whole-triangle containment removed those artifacts. The resulting trim surface is a model-specific partition, not a new inferred mesh name.

Final extracted triangle counts, including mirrors and lining:

| Source | Left | Right |
|---|---:|---:|
| Object_78 | 6030 | 6030 |
| Object_9 | 241 | 242 |
| Object_20 | 1785 | 1459 |
| Object_23 | 95 | 95 |
| Object_45 | 462 | 462 |
| Object_27 | 533 | 532 |
| Object_41 | 68 | 68 |

## Extraction and coexistence

DoorAssembly obtains retained original geometry for stable source island IDs. It maps current runtime triangles back to original IDs using all raw corner attributes, preserving the already-extracted lighting, wiper, steering and needle partitions. It removes only selected door triangles from each current remainder. Triangle-count and ID-set tests verify a disjoint, complete partition; no earlier extracted components are resurrected.

Each door has LeftDoorPivot/RightDoorPivot and a child rest frame. Geometry is copied with subsetGeometry, preserving every attribute, normalization, data type, normals, UV seams and material references. Positions are not baked/recentered. Each part retains its source-to-scene-root matrix. The composition is T(hinge) × R(angle) × T(-hinge) × sourceMatrix. It supports different imported body/interior transforms, future root movement/rotation/scale, and hinge calibration while maintaining exact closed alignment.

Original source geometry stays available to the F1 island inspector. Entering source inspection hides the extracted parts and shows original closed source islands; exiting restores the live runtime partitions. Disposal restores each previous partition in reverse ownership order. The GLB is unchanged.

## Hinges and calibration

The inner longitudinal roof seam was sampled from each actual painted door shell, excluding rounded end caps. Linear regression through 35 seam samples per side fits a point and fore/aft direction. These are sensible roof-seam hinge estimates, not a claim that hidden factory hinge pins were measured.

GLB scene-root coordinates (before studio placement):

| Side | Pivot | Unit axis |
|---|---|---|
| Left | (0.218594, 1.301074, -0.558409) | (-0.004546, -0.002899, 0.999985) |
| Right | (-0.218615, 1.301074, -0.558409) | (0.004546, -0.002899, 0.999985) |

F1 reports targets, openness, both hinge points/axes and the maximum angle. Its Gullwing hinge calibration section provides independent pivot/axis inputs, left/right test actions and a maximum-angle control. Changes are session-only; zero axes and unreasonable numeric ranges are rejected. No identification action is required from the user. Small art-direction/clearance adjustments remain possible through calibration.

## Hood findings — not animated

- Object_78 island 0 is the likely complete painted hood: 2,010 triangles, X about ±0.773, Z 0.436–2.300, Y 0.699–0.919 in model-root space.
- Object_45 island 48 is a matching hood underside/support candidate, with nearly the same X/Z footprint. It is a separate island.
- Hood vents include Object_16 islands 0/1, Object_45 islands 46/47, and Object_18 chrome pieces 25–28. These need a complete attachment check before motion; the engine itself should remain fixed.
- A likely hinge edge is the transverse rear hood edge near Z 0.436 at the cowl. It should be fitted from the actual edge/hardware in the next phase, not from the hood center.
- Runtime extraction appears practical; moderate complexity because of multiple vent/trim materials and underlying engine detail. No hood geometry is included in the door selections.

## Trunk findings — not animated

- Object_78 island 4 is the likely painted rear lid: 2,966 triangles, X about ±0.741, Z -2.317 to -1.418, Y 0.669–1.014.
- Object_45 island 49 is a matching separate black inner/support region. Rear badges in Object_18 and Object_45 need attachment verification.
- The spoiler already has its own spoiler_14 hierarchy (Object_62–64), while Object_78 islands 11–13 occupy the spoiler/recess neighborhood. Moving all of that correctly with a lid needs an explicit ownership pass.
- A likely transverse hinge region is the forward lid edge near Z -1.418, behind the cabin/rear glass. It is not yet a fitted pivot.
- Extraction appears practical, with moderate additional complexity for badges, spoiler/recess and clearance. Tail lamps, rear window and high brake light must not be moved just because they are nearby. No trunk/spoiler motion was implemented.

## Validation

- npm run build passes, with the existing bundle-size advisory.
- test-doors.mjs passes on the full GLB hierarchy with lights, wipers, steering and needles already extracted. It verifies exact corner attributes/material references, triangle-ID partitions, original transforms, independent and simultaneous doors, 30/60/144 FPS, reversal, 100 complete cycles/no drift, calibrated closed transforms, source inspection/restoration, moved/scaled/rotated vehicle roots, keyboard guards, disposal and unchanged source SHA-256.
- Existing vehicle-controls, engine, dashboard and steering tests pass.
- Actual GLB browser views were inspected from front-left, side, rear three-quarter, front-right, elevated and cockpit positions. Windows, mirrors, inner panels and the identified lining move with the shells; no obvious stationary door duplicate or unrelated moving body panel remains in those views. The source trim is low-detail in places; no new interior surfaces were fabricated.
- Final browser regression passes actual Z/V keyboard events for independent opening/closing, simultaneous opening, mid-motion reversal and exact closed endpoints. It verifies unchanged cockpit position while opening/closing, existing E/W engine/tachometer behavior, A steering/return, L/Q/R/H lamp actions, brake/reverse test state, X wiper modes/parking, C cockpit/orbit switching, original Object_78 island inspection and resize. No runtime exceptions were captured. Calibration controls are session-only; hidden hardware/factory clearances are not certified.

Added: DoorGeometry.ts, DoorAssembly.ts, DoorController.ts, debug/DoorCalibration.ts; inspect-doors.mjs, inspect-door-patches.mjs, read-car-fixture.mjs and test-doors.mjs. Updated: CarState.ts, VehicleInput.ts, Experience.ts and debug/Overlay.ts. No dependencies, original asset modifications, issues, branches, PRs, commits or pushes.
