# World Phase 1 — asset and layout foundation

Phase 1 establishes a finite, asset-based Japanese-suburban diorama foundation. It intentionally stops before finished-world materials, dense vegetation, clouds, water effects and decorative polish. The prior uncommitted Miniature camera work is preserved; the two player modes and driving tune are unchanged.

## Assets and identity

Kenney City Kit (Suburban) 2.0 is the primary kit; Kenney Nature Kit 2.1 is the only supplementary kit. Both archives contain CC0 1.0 notices. See `public/models/world/kenney/ATTRIBUTION.md`, the two original license files and `provenance.json` for official sources, author, redistribution/modification rights, hashes and original-to-repository mappings.

Four building GLBs, two tree GLBs and one 512×512 palette total **529,100 bytes**. No Blender, new dependencies or format conversions. Selected source files remain unchanged. Instanced runtime placements share geometry and building material; leaf/bark materials become nonmetallic green/pink variants. The import script is repeatable from the official extracted archives. Complete archives and previews were not added to the repository.

There are 19 representative low-rise plots, using four silhouettes at approximately 6.1–6.5× source scale. Houses are roughly 6–9 m across against the 4.84 m SLS. A few taller two/three-floor silhouettes establish neighborhood massing. This is deliberately a small reusable kit, not individually modeled buildings. Existing roofs/palettes are not the final Japanese art direction.

Current identity cues: compact verges, narrow plots, five utility poles, overhead sagging wires in one line buffer, a road-mirror placeholder, store awning/sign, vending-machine placeholder and bridge railings. Twenty-five tree placements include three pink accents. Future richer greenery belongs along the canal, foothills, plot boundaries and selected store corners.

## Layout and road contract

Terrain base: **152 × 170 m**, X −46…106 and Z −60…110. Backdrop hills extend the composition to approximately 192 m north–south. The authored route is approximately **293.14 m** in horizontal arc length, about 35–55 seconds at neighborhood speeds before stops/tight bends. Road width is **8 m**, with approximately 1.35 m verges on either side. The spawn occupies the left side of the route at progress 0.015.

The asymmetric route runs from the western residential street past JINCHELIS, through a green/landmark approach, across the northern bridge, down the eastern riverside and through the southern neighborhood to return. It includes long street sections, broad curves and tighter southwest bends. There is one loop, no streaming or procedural city generation.

`RoadLoop.ts` owns a closed, authored centripetal Catmull–Rom centerline. It exposes position, normalized forward tangent, signed horizontal curvature, elevation, normalized arc progress, width, advisory recommended speed, bridge flag and zone ID. `sample()` wraps positive/negative progress; `nearest()` supports diagnostics; `spawn()` provides a render-independent pose. Rendering samples this contract, not the other way round. Recommended speeds are advisory foundation values, not a validated autonomous driving policy; tight southwest bends need a complete manual comfort pass in Phase 2.

Zone IDs: `residential`, `jinchelis`, `green-transition`, `bridge`, `riverside`, `mountain-return`, `south-neighborhood`. The bridge flag overrides neighboring zone labels. F1 offers centerline/scenic markers, current zone/progress/elevation/speed advice, renderer statistics, and deliberate reset-to-zone controls. These are development tools, not an automatic driver.

## River, bridge and landmarks

- **Canal:** authored points (50,5), (58,22), (55,39), (54,54), (57,75), (67,106); approximately 9 m water width, 3.5 m sloping banks, water Y −1.15. It terminates inside the loop in a small basin and exits north, allowing exactly one road crossing. Simple opaque standard material; no fluid simulation or reflection pass.
- **Bridge:** centered near (54,53), progress approximately 0.30518. The 28 m deck follows the same road ribbon and has a 10.7 m overall width including verges, rail foundations and two supports. A smooth 54 m approach/crest/exit profile rises from Y 0.12 to 2.22. Maximum sampled grade approximately 12.1%. No vertical step joins. Railings/supports are visual foundations, not final engineering/detail.
- **Physics:** the old infinite flat collider is replaced with static triangle meshes made from the same road and canal-bed terrain geometry. Road: 1,024 triangles; terrain: 12,920 triangles. No per-frame collision rebuild. Vehicle suspension, controller, RWD force, braking, audio and interpolation are unchanged. Physics gains only configurable spawn/reset poses. Initial placement and all F1 relocations render the new pose before reseeding cameras.
- **Driveability proven:** safe settlement at ten route samples, four contacts on both bridge approaches/crest/exit samples, and short forward/braking/reverse maneuvers on the bridge. Actual browser native-key driving and reset pass. A complete manually steered lap has **not** been validated. Phase 2 must check tight-bend comfort, continuous bridge traversal, and off-road recovery/guardrails. Buildings and most props deliberately have no collision yet; neither scenic markers nor debug UI alter driving inputs.
- **JINDEV:** near foothill centered (24,−1,74), with two additional backdrop masses. Fictional lettering at (28,3,49), 10 m wide, faces south. Moved forward after the first Miniature review rather than retuning the approved camera. Placeholder supports and an emissive-capable material leave room for later real letters/night lighting.
- **JINCHELIS:** plot centered (−10,25), beside the western route, using a kit shell, cream awning and fictional teal sign facing the road. Sign center (−5.95,3.4,25). No interior. Storefront replacement/detail is a later visual build task; this location already supports approach/pass/leave compositions.

## Cameras and future systems

Miniature settings/behavior are unchanged. Its high diagonal view can read the car against the street, store and bridge; near-side buildings occasionally dominate framing, so Phase 2 should adjust individual setbacks before changing the camera. DEV Orbit's maximum range/far plane now accommodates the whole finite layout. C still switches only Cockpit and Miniature. Existing inspectors remain; the development grid is now opt-in with collider helpers.

Six planning-only scenic candidates are stored in `RoadLoop.ts`:

| Candidate | Camera position | Look target |
| --- | --- | --- |
| Across JINCHELIS | (13,5,17) | (−9,3,25) |
| Riverbank / bridge | (73,7,42) | (54,2,53) |
| Bridge three-quarter | (67,11,35) | (54,2,53) |
| Town / JINDEV | (63,35,23) | (28,10,66) |
| Residential roadside | (8,1.3,10) | (0,1,23) |
| Neighborhood overview | (22,32,−35) | (0,0,12) |

Future Auto Cruise should consume road samples and produce existing vehicle-control inputs; Rapier remains authoritative. No Auto Cruise or Scenic Director is implemented. The canal basin near (50,0,7) is reserved for future animals, with a proposed crossing near route progress 0.57. Later autonomy may yield there; manual driving must not auto-brake. No animals or obstacle logic exist now.

## Bright Day and performance

Baseline blue background, hemisphere/fill light, warm-neutral sun and existing PMREM reflections provide readable daytime evaluation. No fog, weather, post-processing or final atmosphere. The 2048² directional shadow footprint follows the car over a 70 m span; only selected world batches cast shadows. Future day/night work can modify SceneManager lighting and the shared road/water/sign materials without rebuilding road data. Future quality profiles can reduce DPR, shadow span/resolution and selected instance density; no profile/menu was added.

Approximate world geometry: **56k placed triangles** (including repeated instances); roughly **17 visible-world materials**, about **13 shadow-casting batches**. Kit geometry/materials are reused; wires use one buffer. The 512² palette plus three 1024×256 sign canvases require about **5.33 MiB RGBA8 including mipmaps**, excluding existing SLS textures, environment maps and shadows. No unnecessary 4K textures. The final sign renderer can pack these canvases later if useful.

Warm isolated Chrome at 1280×900 / DPR 1 sampled **101–121 FPS, 8.2–9.9 ms** across six route views. Approximately **387–408 renderer calls**, **793k–800k submitted triangles including shadow/render passes**, and **137 GPU geometry / 23 texture allocations** after warming the views. JINCHELIS had the most calls; the slowest view varied between runs. These are observations on this tool host, **not a representative laptop benchmark**. No expensive water/reflection/post-processing pass was introduced. The existing approximately 5 MB JS/WASM bundle warning remains.

## Validation, review and Phase-2 boundary

`test-world.mjs` covers route closure/wrapping, finite semantic values, up-facing road triangles, bridge/canal alignment, grade bounds, ten suspension-contact samples, bridge forward/braking/reverse/reset and exact external-asset hashes/size. All ten existing camera/vehicle suites pass. `npm run build` and `git diff --check` pass. Source SLS GLB hash remains unchanged through the extraction tests.

Browser review captured residential, JINCHELIS, green approach, canal/bridge, southern street, cockpit, driving and a wide DEV overview. Native controls and resets passed with zero runtime exceptions. The first bridge deck used overlapping flat blocks that intruded through the sloped asphalt; it was replaced with a continuous ribbon. The original Orbit distance clamped the overview; its DEV range was corrected. Inactive player-camera behavior was not redesigned. Header/footer contrast was corrected for bright backgrounds. Instanced buffers and loaded kit resources have explicit disposal.

The approved concept image was **not present** in the attachments or repository available to this session; its path was requested. Consequently this review compares against the user's written visual lock, not directly against the unseen image. The largest remaining gaps are intentionally Phase 2 work:

1. Generic kit silhouettes/green roofs still need a cohesive Japanese suburban restyle, apartment/store differentiation and selective facade details.
2. Sparse angular tree placeholders need layered foliage, shrubs/planters and controlled cherry-blossom accents; the current pale foundation palette needs richer saturation and daylight balance.
3. Hills are smooth massing shapes; the sky lacks clouds; water/banks are simple; no final environmental grounding or atmosphere is claimed.
4. Wide DEV overview exposes the rectangular terrain perimeter and empty inner plots. Buildings/greenery/hill transitions must conceal these in final player compositions; no giant boundary walls were added.
5. Bridge rails/supports, road markings, curb connections and prop collisions need completion. Off-map/water recovery and a full manual lap remain explicit validation work.
6. JINCHELIS and JINDEV locations are established, but final architecture/lettering and comfortable near-side building occlusion need visual judgment against the actual reference.

Do not interpret foundation screenshots as portfolio-ready art. The road/asset/layout contract is ready for the next visual build; Phase 2 was not started. No commits, pushes, branches, issues or PRs were created.

## Phase-1 files

- New `src/world/RoadLoop.ts`, `WorldSurfaces.ts`, `WorldFoundation.ts`.
- New `src/debug/WorldDiagnostics.ts`.
- New `scripts/import-world-assets.py`, `scripts/test-world.mjs`.
- New selected assets/licenses/provenance under `public/models/world/kenney/`.
- New `docs/world-phase-1.md`.
- Updated `src/core/Experience.ts`, `SceneManager.ts`, `Renderer.ts`; `src/car/VehiclePhysics.ts`; `src/debug/DrivingDiagnostics.ts`, `Overlay.ts`; `src/styles/main.css`.
- Earlier uncommitted camera files remain intact and should be reviewed as their separate milestone when committing later.
