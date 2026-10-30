# World Phase 2 â€” Bright Day suburban diorama

Validated on 2026-10-31 (Asia/Saigon). Work stops at the Phase 2 checkpoint; nothing was pushed.

## Checkpoint A: recovered foundation

Started on `main` at `aacec9a` (`feat: add first drivable vehicle physics`), with eight modified tracked files and untracked Miniature camera, world, asset, documentation and test files. Existing work was inspected and preserved. No interruption damage or vehicle regression was found. No reset, revert, clean, destructive checkout, branch, issue or PR was used.

The recovered foundation contains the 293.14 m semantic closed road, seven road zones, smooth bridge elevation, canal-bed terrain, static Rapier triangle colliders, 19 initial building plots, 25 tree placements, JINCHELIS/JINDEV, utility-wire blockout and F1 relocation/road diagnostics. Camera work was separable through index-only staging; working files were not overwritten.

- `6bcb5d7` â€” `feat: add Miniature follow camera`
- `0931d4b` â€” `feat: add Japanese suburban world foundation`

Before the foundation checkpoint: production build, all eleven then-existing `test-*.mjs` scripts and `git diff --check` passed. Browser spawn had four suspension contacts; trusted keyboard acceleration reached 6.25 m/s, braking reached effectively zero, and reverse reached âˆ’3.58 m/s. No page exceptions. World tests verified ten road placements, bridge entry/crest/exit contacts and forward/brake/reverse/reset maneuvers.

## Asset/license verification

The official [Kenney City Kit (Suburban)](https://kenney.nl/assets/city-kit-suburban) and [Nature Kit](https://kenney.nl/assets/nature-kit) pages both identify CC0. Author: Kenney. Exact license: [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/), permitting modification and redistribution, including commercial use. Original archive license notices, archive/file SHA-256 records and mappings remain in `public/models/world/kenney/`.

Only four building GLBs, two tree GLBs and their shared source palette are included: 529,100 bytes. Source files and the original SLS GLB remain unchanged. Phase 2 introduces **no additional external assets, archives or dependencies**. Sky, asphalt, water treatment, signage, crowns and street details are project-authored. Attribution/provenance now describes runtime palette changes, cloned UV adjustments, instance tints and replacement foliage crowns accurately.

## Visual build

- **City:** 28 low-rise plots from the existing four shells. Slate roof palette, warm/neutral instance tints, balconies, slender rails, boundary walls, compact awnings, AC units, planters and clipped hedges create a more consistent suburban frontage. Green planter foliage is preserved separately from roof palette edits.
- **JINCHELIS:** original teal/cream fascia and projecting market flag; recessed glazing, mullions, lower trim, canopy posts, detailed vending display/cans, bicycle and planters. No interior or real-chain trade dress. Signs retain emissive-capable materials.
- **JINDEV:** moved to a clear opening in the forested hillside, with a slim support ledge. Hills were moved back to avoid swallowing buildings; vegetation heights are sampled from the same authored hill equations. The sign reads from the bridge/mountain view without dominating street views.
- **River:** opaque teal standard material with bounded, delta-time-driven analytic normal ripples; sky/environment specular response; repeated stone revetment and planted banks. No fluid simulation, planar reflection or extra per-frame water pass.
- **Bridge:** rail posts, capstones, end piers, deck fascias and bank connections. Duplicate center deck surface removed to eliminate distant depth shimmer. The original continuous road profile and all road/terrain collider geometry remain unchanged.
- **Road:** subtle generated 128Â² asphalt grain, continuous edge lines, two zebra crossings, curb joints and drains. Marking depth offsets keep the crossings visible above the road. Props remain visual-only.
- **Vegetation:** shared rounded two-tone crowns replace the kit's angular leaf silhouettes while retaining imported trunks. Riverbank shrubs, perimeter groves, hillside forest, hedges, a small inner-block garden and restrained pink accents add depth. Dense foliage reuses geometry/materials and does not add hundreds of dynamic shadow casters.
- **Japanese cues:** narrow setbacks, compact walls, balconies, AC units, vending machine, bicycle, road mirror, roadside lamps, utility poles, transformers and connected sagging overhead wires. Wires use a single line buffer instead of tube meshes.
- **Sky/light:** generated 2048Ã—1024 blue sky with soft white cloud clusters, cool sky/warm ground hemisphere lighting, neutral daylight key and fill. Existing 2048Â² car-following PCF shadow budget retained.
- **SLS reflections:** one 128 px cubemap capture of the loaded world, excluding the car, filtered through PMREM. The SLS reflects sky, street facades and greenery without six new renders every frame. This remains a static local probe, not exact moving reflections.
- **Boundary treatment:** perimeter planting, shifted hills, atmospheric distance fog and a visual landscape apron conceal the old rectangular ground edge. The apron is not new drivable terrain; simulation bounds are unchanged.

## Visual review and fixes

Eleven final screenshots were inspected: residential SLS, store pass, store approach, riverside, bridge SLS, bridge/river composition, JINDEV, developer wide overview, actual Miniature camera at a temporary 280 m distance, cockpit, and Bright Day hero.

The review corrected pale/mint roofs, sparse greenery, trees embedded in hills, obscured JINDEV lettering, harsh finite ground edges, duplicate bridge surfaces, recolored planter foliage, an asphalt atlas-edit artifact and crossing depth ordering. Original concept imagery was unavailable; the supplied written visual specification was authoritative. No pixel-level comparison is claimed.

The miniature scene reads as a small stylized district rather than a metropolitan environment. The imported building silhouettes remain visibly simplified and repeated. The closest follow view keeps the SLS readable; far views naturally make it small. Camera input and framing behavior have not been redesigned.

## Validation

Production build and all twelve `scripts/test-*.mjs` scripts pass. These cover body panels, cameras, cockpit interactions, dashboard, doors, driving, engine audio, engine, steering, vehicle controls, world foundation and the new continuous-lap fixture. Original asset hashes are checked. `git diff --check` passes.

`test-world-lap.mjs` drives the real Rapier vehicle continuously around the road using a test-only input fixture at approximately 4 m/s. It completed a lap with zero lost wheel contacts and maximum centerline distance 1.81 m (including the initial 1.8 m lane offset). The bridge was crossed continuously for 450 simulation steps. This is not a player Auto Cruise feature or a manual high-speed comfort test.

The browser harness checks all view placements, console/page exceptions, keyboard start/throttle/brake/reverse, reset contacts and disposal. No runtime errors. Final keyboard results are in the saved profile. No vehicle tuning or road elevation changes were made.

The existing Vite warning for the approximately 5.1 MB minified bundle remains; this is chiefly the pre-existing Three.js/Rapier application bundle. Desktop steady-state profiling does not establish cold-load performance on slow connections.

## Reproduce browser evidence

Start `npm run dev`, then run `node scripts/inspect-world-browser.mjs` with an externally available Playwright installation. Optional environment variables:

- `PLAYWRIGHT_MODULE`: package name or file URL of an installed Playwright module.
- `CHROME_PATH`: optional installed Chrome executable; otherwise Playwright's browser is used.
- `WORLD_URL`: defaults to `http://127.0.0.1:5173`.
- `WORLD_REPORT_DIR`: defaults to ignored `.world-review.local`.

The harness attaches its inspection hook through interception of Vite's development entrypoint, without exposing a production global. It writes eleven PNGs and a JSON profile, and always closes its own browser. The recorded profile is also checked in as `docs/world-phase-2-profile.json`.

## Roadmap readiness

- **Wheel zoom:** existing distance setting supports the tested wide composition; smooth wheel input and distance constraints remain future work.
- **Right-drag orbit:** azimuth/angle settings and DEV Orbit exist; player gesture handling remains future work.
- **Recover Here:** semantic nearest-road/tangent/elevation data and configurable reset poses are available. Safe prop clearance, obstruction checks and recovery UI are not implemented.
- **Auto Cruise:** closed route, curvature, zones and speed advice remain available. The test fixture is not a production control or safety system.
- **Animals:** the reserved river habitat/crossing metadata is preserved. No animals, sensing or automatic braking were added.
- **Night/Rain:** signs support emissive intensity and materials are centrally owned. Night lighting, changing environment probes, wet materials and weather transitions remain unimplemented.

## Meaningful limitations

Static reflection probe; simplified/repeated architecture; dark imported cockpit glazing/interior; no prop/building collision or off-road recovery; visual apron outside the finite simulation bounds; no manual high-speed full lap; one-machine browser measurements rather than a cross-device benchmark; original reference image unavailable. Wheel zoom, orbit gestures, recovery and all later milestones remain untouched.

## Performance

Measured with headless Chrome at 1280×900, device pixel ratio 1, ANGLE/D3D11 on an NVIDIA GeForce RTX 3050 Ti Laptop GPU. Each final view contains 175 measured requestAnimationFrame intervals after warmup. These are short browser observations, not guaranteed hardware benchmarks or GPU timer queries.

Environment: **328,233 triangles, 30 geometries, 29 mesh materials, 13 shadow-casting mesh batches**. Whole scene: **549,291 geometry triangles, 90 mesh materials, 101 shadow-casting meshes/batches**. Render counters include shadow/additional rendering work and therefore exceed the unique scene triangle total.

| View | Mean ms | Approx FPS | P95 ms | Draw calls | Rendered triangles |
| --- | ---: | ---: | ---: | ---: | ---: |
| residential | 7.44 | 134 | 8.20 | 440 | 1,350,250 |
| store | 7.31 | 137 | 8.10 | 452 | 1,350,638 |
| store-approach | 7.44 | 134 | 8.20 | 448 | 1,350,426 |
| river | 7.43 | 135 | 8.20 | 427 | 1,349,522 |
| bridge | 7.43 | 135 | 8.20 | 429 | 1,353,938 |
| bridge-river | 7.91 | 126 | 8.20 | 430 | 1,353,940 |
| mountain | 7.43 | 135 | 8.20 | 432 | 1,355,304 |
| overview | 7.42 | 135 | 8.20 | 465 | 1,360,336 |
| miniature-wide | 10.08 | 99 | 8.10 | 464 | 1,359,272 |
| cockpit | 7.52 | 133 | 8.20 | 365 | 1,242,828 |
| hero | 7.29 | 137 | 8.10 | 444 | 1,349,462 |

The wide developer overview has the highest submitted draw/triangle count. The wide Miniature sample has the highest mean frame time because of one 487 ms outlier; bridge/river includes a 51 ms outlier. All sampled P95 values are 8.1–8.2 ms. The earlier store-approach sample also showed a transient stall, which did not repeat in its final short sample. The cause is not established; these outliers are retained in the raw report rather than omitted.

Renderer memory counters: **146 geometries, 27–28 textures**. Nineteen material-referenced textures estimate **37.9 MiB** assuming RGBA8 plus mipmaps; the 2048×1024 sky adds approximately **10.7 MiB**, and the 384×512 RGBA16F PMREM target approximately **1.5 MiB**. Roughly **50 MiB** for those tracked image resources; this excludes shadow/depth buffers, internal background caches, geometry buffers and driver overhead. It is not a measured total VRAM figure.

Optimizations: instanced geometry/material reuse; one utility line buffer; a small generated asphalt texture and one shared building atlas; one-time environment capture; no transparent water/volumetric clouds/per-frame reflection pass; controlled shadow casters; no per-frame water allocations. Replacing redundant kit foliage with lower-resolution shared crowns reduced an intermediate environment from about 549k to 328k triangles without removing the richer planting.

A longer repeat (1,195 measured intervals per view) found **wide Miniature 7.38 ms mean / 8.20 ms P95 / 8.80 ms maximum**, and **store approach 7.46 ms mean / 8.20 ms P95 / 16.30 ms maximum**. The large stalls did not repeat; there is no evidence here of a sustained view-specific bottleneck. Both repeat runs also passed native driving/reset/disposal with no errors.

## Git checkpoint

Phase 2 is committed locally as `feat: build Japanese suburban diorama`, after the separate camera and foundation commits above. No push or later gameplay milestone was performed. Final status was checked after committing; screenshots remain outside the repository in the Codex visualization output, with raw metrics retained here.
