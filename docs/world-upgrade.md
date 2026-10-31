# Japanese suburban environment upgrade — 2026-10-31

This continuation preserves the interrupted upgrade and records actual verification. No new asset search or later gameplay/camera milestone was performed. The referenced user screenshot was not included in the attachment received by this chat; the screenshot-specific white-object diagnosis remains unverified.

## Requested 40-point audit

1. **Starting Git state:** `main`, HEAD `f894db2` (`feat: build Japanese suburban diorama`), tracking `origin/main`. Seven tracked files were modified; neighborhood/collision code, Japan assets, tests and this draft report were untracked. `.upgrade.local/` was ignored. Inspected the diff, new code, assets, provenance and scratch tools before editing. No reset, revert, clean, checkout-overwrite or history rewrite.
2. **Interrupted Astra work:** verified and retained measured Japanese façade modules, complete shells, 26 plots (25 homes plus JINCHELIS), finer foliage, deterministic tree spacing, vending reassembly, plot-derived solids, ramps, continuous handrails, native suspension query filtering and debug collision display. The previous draft's unmeasured/final-success claims were replaced by the results below.
3. **Large white geometry:** **not reproduced, exact root cause unverified**. Only the task text arrived, not the referenced screenshot. Nineteen final views show no malformed white mass. Inspected all 5,571 neighborhood instances using transformed geometry bounds: finite transforms and no unexpectedly oversized upright imported/foliage instance. The sole >15m extent is a legitimate shallow driveway: X 60.38–76.31, Y −0.165–0.120, Z −10.04–−0.57. No random hiding was used. This is not evidence that the absent screenshot defect was fixed.
4. **Roadside clearance:** reusable rule: nearest semantic road-center distance must be at least road half-width + full prop radius + 0.65m. Poles use a conservative 1.4m accessory envelope and a 6.5m offset; placement rejects nearby bends, buildings and canal conflicts. Mirror: 0.45m envelope at 6.5m. The 8m road exceeds three SLS model widths (2.187m each); clearance reserves shoulder/steering space. Bridge rails remain outside asphalt at 5.1m.
5. **Prop/building intersections:** retained measured vending offsets, façade/balcony dimensions, eave-aware plots, relocated opposite-shop house and wire/building rejection. Pole checks now cover accessories. Canal bends now use shared mitered endpoints and overlapping fence segments rather than separated ends.
6. **Vegetation:** retained the selected pack/texture and authored geometry, 115 trunks, 5m flat-ground/3.5m slope minimum tree spacing, 8.7m road and 8.9m canal center clearances, expanded plot reservations and clear shop/JINDEV corridors. Crowns remain non-solid; trunks use cylinders. No replacement pack imported.
7. **River:** existing inexpensive animated normal shader retained. Muted green-blue base replaces cyan; roughness .23→.32, metalness .28→.12. No new water architecture or transparency sorting.
8. **Riverbank:** darker stone, lower/submerged pieces, longer nearly continuous sections and small height variation soften bright repeated blocks. Decorative bank pieces do not replace physical fences.
9. **Ground:** one shared 128² low-contrast tonal canvas texture adds lawn variation. Existing simple terrain remains a 2m grid; no extra render pass or dependency.
10. **JINCHELIS:** readable fascia, canopy, glazing, aligned vending and bicycle preserved. Shop collision, forecourt support and powered ramp entry/reverse exit pass. Front, rear, close, overhead and opposing azimuths reviewed; no major hero-area clipping observed.
11. **JINDEV visuals:** original sign, hill forms and open lettering corridor retained. Wide/front/approach/backside views inspected; no redesign.
12. **Mountain root cause:** three hills were render-only; physical terrain ended at Z=110 while visible hills reached approximately Z=146. The apron also had no physics. Reproduction: (24,80) settled inside the hill at Y≈−0.143; (24,120) and (66,140) fell to Y≈−67.188 after 240 fixed steps with no wheel contacts.
13. **Mountain fix:** shared hill transforms and warp now drive rendering, planting and three closed simplified 32×16 triangle shells (2,880 collision triangles total). Chassis and suspension contact them; visible 48×24 geometry is retained. Twelve directional hill approaches pass; ten contact an actual mountain collider. No below-surface entry or fall occurred. Overlapping hills can block some approaches before their nominal target hill.
14. **Terrain coverage:** shared render/collision terrain expanded to X −50…110 and Z −64…152, still at 2m resolution. 3,816 downward suspension-mask samples cover yards, canal bed, grass, corners and hill backs; every sample has support.
15. **World perimeter:** eight-segment visible stone retaining boundary outside hill bases, matching simple box colliders and overlapping joints. It follows an irregular landscape footprint; no invisible wall encloses the road. Twenty-four powered approaches test segment centers and both sides of joints without escape. The distant apron is scenery beyond the wall.
16. **Below-world failsafe:** after each fixed physics step, body Y<−8 invokes the existing authored safe-spawn reset, clearing motion/input and rebuilding the vehicle controller. Catch-up accumulation is clamped following reset. No per-frame recovery search and no Recover Here feature. Forced Y=−9 resets and settles with four contacts.
17. **Collision architecture:** road=1, solids=2, secondary paving/verges=4, terrain/hills=8; chassis contacts all. Houses/walls/rails use boxes, trunks cylinders, terrain/roads/hills simple surfaces. Foliage/wires/tiny decoration remain visual. Canal fences now join at bends, close both ends and leave only the road/bridge crossing opening.
18. **VehiclePhysics filtering:** native suspension mask `0xffff000d` includes 1|4|8, excludes 2; self-body predicate retained. Explicit query above House 1 ignores its roof with the suspension mask and sees it with the chassis query. Intended obstacle impacts register chassis contact. Browser resets/disposal produce no Rapier error.
19. **Driveway ramps:** all 22 retained ramps have support. Residential Plot 1 and shop ramp fixtures pass powered entry and reverse exit (>2m movement each direction; four exit contacts). House/shop impacts also exercise their approaches. Beveled verges retain the former overhang-snag fix; invalid back-lot and canal-crossing driveways remain omitted.
20. **Adversarial findings:** fixed render-only hills, unsupported backsides, absent perimeter, canal bend gaps and uncapped ends. Sixty-three deterministic powered off-road routes cover grass, banks, back lots and mountain areas; zero failsafe resets and no fall below Y=−3. Teleport fixtures outside the irregular accessible boundary are excluded. These sampled routes do not prove every conceivable high-speed stunt.
21. **Sixteen required integrity checks:** each is listed separately in the next table.
22. **Temporary tooling:** removed `.upgrade.local/preview.html`, `preview.mjs`, host-specific `run-world.mjs`/`run-sustained.mjs`, `collision-backup.mjs` and `test-collision.tmp`. Research inputs remain ignored under existing `*.local`; no scratch files staged. Maintainable browser inspection/profiling scripts use environment variables.
23. **Asset source/author/license/files:** publisher/contributor **3D Assets**, **CC0 1.0 Universal**: `36400.glb` wall bay, `36399.glb` upper bay, `36403.glb` balcony, `36409.glb` AC, `30080.glb` vending, `36417.glb` bicycle. **Rico Cilliers / Poly Haven**, **CC0 1.0 Universal**: diffuse/alpha inputs cropped/combined into `leaf.png`; no Poly Haven mesh. Six GLBs total 445,772 bytes. Exact individual URLs, author/license records, dimensions and hashes: [provenance](../public/models/world/japan/provenance.json), [license](../public/models/world/japan/LICENSE.md).
24. **Public redistribution:** included assets have CC0 declarations allowing modification and raw redistribution. All six existing source pages returned HTTP 200 with CC0 declarations during this audit; hashes match. [Poly Haven's license](https://polyhaven.com/license) also expressly allows redistribution. No restricted-use imports added.
25. **Full loop:** 1.000625 laps at a test-only 4m/s target, maximum centerline error 1.8102m, zero frames losing any wheel contact; 450 bridge steps. Forward, held braking, deliberate reverse and reset pass. No gameplay autonomous driver installed.
26. **Obstacle collision:** house, property wall, JINCHELIS, trunk, canal fence and bridge rail fixtures require actual intended-collider contact, no pass-through and no flip. Loaded-browser tests repeat house/wall/actual placed trunk/canal/bridge. Mountain and all perimeter segments/joints pass separate powered stress tests.
27. **Geometry:** environment inventory 1,089,468 triangles; visible scene inventory including car 1,310,526. Counts include each instance once. Per-frame submitted triangles include shadows/material passes and appear separately below.
28. **Draw calls:** 539–649 for the six representative world views below, including shadows/additional material passes. Low near-hill views cull more geometry. Full raw measurements are committed with this report.
29. **Materials:** 42 environment material identities, 103 visible-scene identities.
30. **Textures/memory:** 18 material-referenced textures, approximately 34.10 MiB RGBA+mipmap estimate; renderer reports 26 GPU textures. Estimate excludes sky/probe/render targets/driver allocation and source compression. Sky 2048×1024; reflection uses one 128px cube capture at load.
31. **FPS/frame time:** approximately 165 FPS/6.06ms; sustained residential and overview p95 6.2ms. Headless Chrome, 1280×900, NVIDIA RTX 3050 Ti Laptop GPU. This is a measured machine/result, not a guarantee for other laptops; RAF/display pacing can cap the result.
32. **Heaviest view:** overview by submitted calls/triangles (649 / 3,276,145). Tiny frame-mean differences within the RAF cap do not establish a bottleneck. Overview without shadows: 485 calls / 2,624,005 triangles; shadows add 164 calls / 652,140 submitted triangles in that view.
33. **Screenshots:** 19 final camera captures and five loaded-scene collision captures saved locally under the visualization directory `world-upgrade/`. Residential, store/approach/rear, river, bridge/bridge-river, JINDEV, hill approach/backside, west perimeter, hero SLS, cockpit, wide Miniature, overview and four opposing azimuths inspected directly. Missing user screenshot could not be angle-matched.
34. **Visual fixes:** preserved stronger Japanese buildings/vending/foliage; widened systematic furniture clearance; muted water; reduced bank repetition; subtle lawn variation; visible perimeter matching physics. No malformed huge upright geometry observed in final captures.
35. **Meaningful limitations:** screenshot-specific white mass remains unidentified; low developer-Orbit views can still be occluded by normal foreground buildings. House repetition, opaque interiors, simple hills, broad lawns and visible retaining boundary remain stylized. No camera obstruction system or new controls added.
36. **Verification:** production build, all 15 `scripts/test-*.mjs` scripts, browser keyboard driving/impacts/reset/disposal, and `git diff --check` pass. Steering/car GLB source hash preserved. Browser console/page errors empty. Existing Vite large-chunk advisory remains.
37. **Files:** world foundation/surfaces/details/road bounds; new neighborhood/layout/environment collision/integrity modules; vehicle physics and world debug; asset/collision/integrity/lap/browser/profile scripts; six GLBs, foliage texture and provenance/license; this report and measured JSON. Exact file list is available in the final local Git diff/commit.
38. **Commit:** requested message `feat: upgrade Japanese suburban environment`; final Git outcome/hash is reported in the delivery chat. Previous commits are untouched.
39. **Final Git state:** reported after the final Git check in the delivery chat. Ignored research/cache inputs stay local.
40. **Push/scope:** nothing pushed. No branch/PR/Issue or later camera/recovery/cruise/traffic/weather/powertrain milestone.

## Required sixteen world-integrity results

| # | Requirement | Result/evidence |
|---|---|---|
| 1 | Intended road loop works | PASS — 1.000625 lap, four contacts throughout |
| 2 | Cannot drive through mountain | PASS — twelve directional approaches, ten actual mountain contacts |
| 3 | Cannot fall through mountain base | PASS — closed hill shells, underlying terrain, approaches |
| 4 | Cannot escape through mountain backside | PASS — expanded terrain and perimeter stress |
| 5 | Terrain near JINDEV supported | PASS — support grid, hill surfaces, backside settlement |
| 6 | Major buildings block vehicle | PASS — shared footprint registrations, house/shop impacts |
| 7 | Major walls consistent | PASS — common solid group and wall impacts |
| 8 | River boundaries consistent | PASS — joined/capped banks, intended-fence impacts and bank stress routes |
| 9 | Bridge railings consistent | PASS — intended rail contact, loaded-browser repeat |
| 10 | No obvious perimeter escape | PASS — eight segments/joints, 24 powered impact routes |
| 11 | No obvious solid-looking terrain hole | PASS — 3,816 support samples, matching terrain positions/indices |
| 12 | Grass does not drop car through world | PASS — open-grass fixture and 63 off-road routes |
| 13 | Catastrophic fall safe fallback | PASS — Y=−9 reset and four-contact settlement |
| 14 | New colliders do not block loop | PASS — full loop with layout solids/paving and hills installed |
| 15 | Suspension ignores walls/buildings | PASS — explicit native-mask query and contact regressions |
| 16 | Chassis still contacts solids | PASS — intended-collider contact required in obstacle suites |

Results apply to the stated fixtures/routes, not a mathematical proof of every possible trajectory. Off-road tests count resets to prevent the failsafe from concealing holes.

## Retained asset investigation

The interrupted run compared Preflight Foundry Japanese Suburban Homes (raw redistribution disallowed; not imported), INDIEPLAY Japanese Buildings 09 v3 (account-gated; not imported), Grab3D Japanese House (wrong architectural direction; not imported), 3D Assets alley/street modules (selected compact façade/prop primitives), and Poly Haven Tree Small 02 (textures only; high-resolution mesh not imported). Its downloaded blob-like tree candidates were rejected. This continuation did not repeat that search.

The selected façade/prop packs are disclosed original AI-generated assets published by [3D Assets](https://3dassets.dev/packs/izakaya-alley-and-ramen-shop), with vending from its [Japanese street pack](https://3dassets.dev/packs/japanese-school-and-city-street). Foliage texture source is [Tree Small 02](https://polyhaven.com/a/tree_small_02). Source GLBs remain unchanged; quantized attributes and imported parent transforms are retained. Vending rigid mesh offsets are corrected at runtime. Existing Kenney files and the original car GLB are untouched.

## Reproducing validation

Run `npm run build`, each `scripts/test-*.mjs`, and `git diff --check`. Start Vite and run `scripts/inspect-world-browser.mjs` and `scripts/profile-world-sustained.mjs` with `WORLD_URL`, `WORLD_REPORT_DIR`, `PLAYWRIGHT_MODULE` and optionally `CHROME_PATH`. Playwright is external test tooling, not a runtime dependency. Request interception exposes the experience only inside the test page; production code gains no global test handle.

The browser report records exact imported bounds, placement counts, per-instance audit, keyboard speeds, obstacle contacts, GPU, geometry/texture/material counts and per-view timings. See `world-upgrade-profile.json` and `world-upgrade-sustained.json`.

## Final measurements

| View | Submitted calls | Submitted triangles | Mean ms | p95 ms | FPS (RAF) |
|---|---:|---:|---:|---:|---:|
| residential | 562 | 3,171,807 | 6.061 | 6.20 | 165.0 |
| store | 577 | 3,176,329 | 6.199 | 6.20 | 161.3 |
| river | 539 | 3,184,351 | 6.062 | 6.20 | 165.0 |
| bridge | 540 | 3,188,765 | 6.061 | 6.20 | 165.0 |
| mountain | 557 | 3,269,747 | 6.061 | 6.20 | 165.0 |
| overview | 649 | 3,276,145 | 6.061 | 6.20 | 165.0 |
| miniature-wide | 629 | 3,273,927 | 6.094 | 6.20 | 164.1 |

Sustained 15-second windows: residential: 6.060ms mean / 6.20ms p95 / 6.40ms maximum (2472 samples), overview: 6.060ms mean / 6.20ms p95 / 6.60ms maximum (2471 samples). Both browser error lists are empty.

## Follow-up after riverside location clarification

The user clarified that the unavailable screenshot showed the right edge of an external Miniature view beside/behind the river, and authorized reporting the mass as not reproduced without speculative changes. Ten additional Miniature captures cover route progress .27, .31, .35, .40, .44, .48, .52 and .56 at the normal 135° azimuth, plus opposing 315° views at .35/.48. The large white mass was not reproduced.

Expanded the audit from the neighborhood to all visible renderable scene instances: 6,168 checked, with no non-finite bounds. Intentionally empty retained car source meshes were excluded after checking that they have no positions. Large world-space objects are accounted for: terrain, road/edge/verge ribbons, canal water, bridge fascias/handrails, the three authored hills, landscape apron, shallow paving and visible perimeter walls. Their transforms/materials match their purpose. The sky is a 2048×1024 texture, with no cloud meshes. This does not establish the cause of the absent screenshot artifact.

The sweep did verify a smaller, separate riverbank defect: fixed-length stone pieces centered on segment starts overshot bend endpoints and formed visible pale spurs into the canal. Bank sections now use shared miter points, segment-centered placement and lengths fitted to each span. Recaptured views confirm those spurs are gone; no unrelated objects were hidden. Collision geometry and its registrations remain unchanged. Build, integrity stress suite, full road lap and whitespace checks pass again; browser errors are empty. The one-off follow-up runner was removed, with ten screenshots and the detailed bounds audit retained in the local visualization `riverside-followup/` directory.
