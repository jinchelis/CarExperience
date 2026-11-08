# Phase 7 · Living canal, wildlife crossings, and right-hand traffic

Work started from a clean `main` at `d560ebd`. The local `origin/main` ref already pointed to the same Phase 6.1 commit. Phase 7 commits are local.

## Right-hand traffic

The right vector is the horizontal travel tangent crossed with world up. A car traveling along +Z therefore uses −X for its right. Reverse traversal reverses the offset and uses the opposite physical lane. The normal lane center sits 22% of the road width from the centerline, with at least 1.65 m reserved between the lane center and the edge.

| Road | Asphalt width | Nominal right offset | Measured forward offset | Measured reverse offset |
| --- | ---: | ---: | ---: | ---: |
| Main loop and bridge | 8.0 m | 1.76 m | 1.13–2.37 m | 1.21–2.53 m |
| East Bypass | 7.2 m | 1.58 m | 0.85–2.46 m | 0.82–1.92 m |
| Market Lane | 6.8 m | 1.50 m | 1.26–1.59 m | 1.07–1.70 m |

These measurements exclude the shared turning aprons and their tapers. Every sampled road position outside those areas was on the right. Lane centers ease toward the apron over 7 m and join with tangent-aligned Bézier connectors. The tight reverse entry at Market South uses a wider turning line within the shared apron and a lower approach speed. Recover Car prefers an available right-hand lane while retaining the nearby clearance search.

Across 12 Rapier circuits there were zero roadside-solid contacts and zero wheel samples outside asphalt. The maximum sampled deviation from the planned line was 0.88 m. The minimum sampled lateral margin at the chassis center, after allowing for half its width, was 0.29 m on the East Bypass. The cruise peak was 31.6 km/h. All 24 planned junction turns kept their Phase 6.1 signal direction and cancellation, including reverse traversal. Straight-through junctions and ordinary bends left the cruise signal clear.

## Water and vegetation

The canal is one joined mesh with mitered bends and integrated rounded ends. Its along-channel coordinates drive three procedural ripple scales, highlights, angle-dependent reflection response, and blue-green variation. Darker bank edges and small wakes use the existing six rock locations. The shader animates the surface at a fixed elevation below the bridge. The canal bed, bank collision, and bridge support continue to use the authored world geometry.

An instanced vertex shader bends the tree crowns, blossom clusters, upper limbs, and low shrubs. The base of each trunk remains fixed, and a shared time uniform drives the motion without per-plant CPU updates. Chrome captured the canal in two time-separated frames and measured raster changes with the camera held fixed. The foliage also changed with the water hidden.

## Wildlife and yielding

Five original procedural birds use shared plumage materials and model parts. A mallard and goose swim near Sakura Canal Walk, with turning, body bob, and light wakes. A second mallard and goose walk together across the canal-side main road at progress `.515`. A hen mallard uses the East Bypass garden crossing at `.565`. Each crossing has a roadside waiting point and an off-road resting point on both sides. No third-party wildlife assets or audio were added.

Birds walk to the waiting point and wait for either a long predicted clear interval or a cruise reservation. At a cruise approach, the existing 10 Hz obstacle scan checks the planned path against the crossing zone. Reservation distance scales with speed squared and includes scanning and brake-response margin. If the approach is too close to reserve safely, the birds stay at the verge. A reservation holds the route until the car is nearly stationary before the zone. Only then do the birds enter. The second bird follows at a staggered interval. Cruise holds until both have cleared and the usual obstacle clearance hysteresis has elapsed. Recover Car, manual takeover, route loss, and reservation timeout release a pending reservation. Birds already crossing continue toward shelter.

The crossing is a semantic obstacle with a bounded path query. It uses no bird colliders and issues no manual driving commands. With a manual driver approaching an occupied crossing, the birds speed up toward shelter. A driver can still enter the zone manually. The yield message is localized in English and Vietnamese.

| Rapier scenario | Detection speed | Minimum nose-to-zone gap | Peak deceleration | Clear to cruise release |
| --- | ---: | ---: | ---: | ---: |
| Canal-side pair | 15.2 km/h | 5.07 m | 2.35 m/s² | 0.93 s |
| East Bypass single, forward | 30.3 km/h | 8.75 m | 2.36 m/s² | 0.98 s |
| East Bypass single, reverse | 10.5 km/h | 3.49 m | 2.36 m/s² | 1.02 s |

The forward East Bypass run closed 16.2 m between detection and stop. Bird ground placement differed from Rapier's road, verge, and terrain queries by at most 1.2 cm in the sampled runs. Visibility rays from the stopped car found the crossing unobstructed. The test also covered too-close approaches, a canceled reservation, follower clearance, recovery, reacquisition, and two naturally scheduled yields across six uninterrupted scenic circuits.

## Chrome and regression

The Chrome crossing fixture drives the actual Rapier controller and records reservation, braking, full stop, two-bird occupancy, one-bird occupancy, clearance, and resumption. It checks Miniature framing, verifies rendered bird pixels from Cockpit, and uses the normal camera switch and Recover Car controls. Local screenshots and timing JSON are in `.phase7.local/chrome`.

| Equivalent wide view | Phase 6.1 | Phase 7 |
| --- | ---: | ---: |
| Mean frame time | 20.0 ms | 18.8 ms |
| 95th percentile frame time | 24.4 ms | 24.3 ms |
| Draw calls | 782 | 814 |
| Submitted triangles | 1,673,697 | 1,702,109 |
| GPU geometries | 212 | 221 |
| GPU textures | 36 | 36 |

The paired render sample attributed 2 draws and 80 submitted triangles to the canal. Its timing difference was within measurement noise. The birds added 34 draws and 28,608 submitted triangles, with a 1.2 ms paired synchronous render estimate. The shared ambient time update took less than 1 µs in a batched CPU sample. The vegetation shader cost is included in the wide-view comparison. The final Chrome crossing run measured roughly 0.017 ms per wildlife update, 0.005 ms per crossing scan, and 0.012 ms per navigation step with obstacle scans and wildlife updates excluded. These timings describe the sampled machine and view.

Production build, 19 Node suites, six Chrome suites, and `git diff --check` passed. Regression covered manual driving, lights and mirror repeaters, camera switching, Recover Car, the original road lap, expanded network traversal, JINDEV collision, and browser runtime errors.
