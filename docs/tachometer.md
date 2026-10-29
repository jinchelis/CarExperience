# Real tachometer integration

## Identity and evidence

`Object_25 / int_needles` island **1 is the tachometer** and island **0 is the speedometer**. This is based on the actual embedded images and UVs, not island order or assumptions about driver-side layout:

- Material `material_11` uses texture index 5. Viewing its embedded PNG upright shows a readable `x1000/min` dial with 0–9 markings and a separate `km/h` dial.
- `Object_20` gauge island 87 has its center near local X 0.334 and atlas UV (0.22632, 0.68628), in the RPM patch. Its rim surrounds needle island 1.
- Gauge island 88 centers near X 0.537 and UV (0.22986, 0.23096), in the km/h patch. Its rim surrounds needle island 0.
- Runtime cockpit screenshots confirm the driver's right-hand gauge reads RPM and moves; the left-hand km/h gauge remains at zero.

`node scripts/inspect-dashboard.mjs` reproduces structure and fitted geometry diagnostics. Raw image UV orientation must be respected: the embedded atlas appears vertically inverted when opened directly.

## Extraction and fitting

`src/car/NeedleAssembly.ts` reuses the attribute-preserving `subsetGeometry` helper. Both red needles (18 triangles each) are extracted from Object_25, leaving an empty stationary remainder. Browser inspection revealed that Object_20 islands 0 (450 triangles) and 1 (452 triangles) contain the black needle housings and hub caps. These now move with their corresponding red strips. They are excluded from Object_20 alongside the existing steering extraction: the stationary remainder excludes the union of both selections. No duplicate stationary arms remain.

Materials are shared with the existing runtime sources, retaining dashboard illumination and the original imported appearance. All geometry attributes are copied without welding or recomputing normals. Local transforms are verified before combining primitives. Retained original geometry remains available to island inspection; disposal restores the previous runtime partitions before steering restores the original geometry. The source GLB stays unchanged.

The circular outer gauge geometry supplies a fitted center. Projecting that center onto the corresponding needle's triangle-area-fitted plane establishes the pivot at the hub end, outside the red strip itself. This avoids the strip AABB center and Object_25 origin. Axis signs face the seated driver.

Object_25 local values:

| Component | Pivot | Axis | Rotation from imported pose to zero |
|---|---|---|---|
| RPM / island 1 | (0.334496, 0.837733, 0.188401) | (0.019465, 0.225529, -0.974042) | -89.302421 degrees |
| km/h / island 0 | (0.536833, 0.837834, 0.188622) | (-0.001966, 0.307914, -0.951412) | -88.726530 degrees |

Maximum needle-plane fit residuals are 0.00000385 and 0.00000852 model units respectively. Rotation preserves depth relative to that fitted plane and distance to the hub.

## RPM mapping and calibration

`DashboardController` reads authoritative `CarState.rpm` directly; it introduces no second RPM simulation or frame-dependent interpolation. Startup flare, idle, rev response, release and shutdown all inherit engine state behavior.

The printed dial has zero at the bottom, 3 at the left, 6 at the top and 9 at the right: a 270-degree clockwise sweep to 9,000 RPM. Against the fitted driver-facing axis, the default mapping is:

`angleDegrees = -89.302421 - 270 * clamp(rpm / 9000, 0, 1)`

At idle this is -113.302421 degrees; at 6,500 RPM it is -284.302421 degrees. The speedometer is held at its geometry-derived zero; no speed simulation is added. Its separate pivot is ready for future mapping to CarState speed.

F1 includes identity, RPM, angle, local pivot/axis and mapping values. Its Tachometer calibration section exposes zero angle, maximum angle (absolute endpoint), and dial maximum RPM, with a copy-config action. Adjustments are session-only. Exact hub/printed-tick alignment may benefit from small visual tuning, but no semantic identification remains required.

## Validation

- `npm run build`: passes, with the existing bundle-size advisory.
- `node scripts/test-dashboard.mjs`: red and black geometry partitions, all attributes, immutable source hash, 30/60/144 FPS, startup/idle/throttle/release/stop, repeated actions, stationary speedometer, plane/radius invariants, material disposal, both source inspectors, and composition/restoration with steering.
- `node scripts/test-engine.mjs` and `node scripts/test-steering.mjs`: pass.
- Local headless Chrome: actual GLB loaded, screenshots compared at idle and held W. Needle and housing visibly move together from about 800 to 6,500 RPM; speedometer stays at zero and no duplicate arm or visible z-fighting remains in those views. E returns to OFF; C cockpit switching, A/D steering/return and F1 needle-island selection work. Runtime exception capture is empty. Automated geometry tests check that motion remains in the fitted plane. Existing cockpit calibration code is untouched; manual calibration adjustment was not separately exercised.

Files introduced: NeedleAssembly.ts, DashboardController.ts, GaugeCalibration.ts, test-dashboard.mjs and this report. Updated: Experience.ts, SteeringAssembly.ts (inspection geometry registration), DashboardLighting.ts (status), inspect-dashboard.mjs and the historical phase 1 report.

No audio assets, dependencies, vehicle motion, physics, GLB writes, branches, commits or pushes were added.
