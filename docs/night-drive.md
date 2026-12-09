# Weather and night driving

## Phase 8.2 — Rain

Rain dims direct sunlight, changes the sky and fog, and changes asphalt color and roughness. The airborne rain follows the active camera. Cockpit droplets use the verified windshield geometry, and coverage clears along the path between successive blade positions, then builds up again. The car keeps its existing road grip and collision surfaces in rain.

Open **Options** and use **Rain** to change the weather and the **Wipers** dropdown to choose Auto, Off, Low or High. In Auto, the wipers run at Low after rain starts and finish their current cycle when rain stops. **X** and the cockpit control select a manual speed. Selecting Auto restores the weather request.

## Phase 9 — Night lighting and sound

Selected residential and shop windows emit warm light at night. Street fixtures and low bridge-rail lights use a batched set of emitters and a single set of light pools shaped to the asphalt. They fade with Night mode. This keeps the night view legible from Cockpit and Miniature without adding a light source to every fixture.

Under **Options**, **Music** starts or pauses the radio. The track menu offers *Sincerely*, *Chill Wave* and *Clear Air* by Kevin MacLeod. The radio plays the next track when one ends. It stays off until clicked, loads only the selected track, and becomes quieter as the engine load increases. See [track attribution](../public/audio/radio/ATTRIBUTION.md). The drive and street art are original to CarExperience, with [Starry Nightrider](https://starrynightrider.com/) as a reference for the pace of a night ride.

The SLS recordings still drive the mid/high RPM sound. A procedural cross-plane V8 layer supplies the previously silent lower RPM range and follows the existing ignition and RPM state. It is a synthesized layer, with no new recording of this SLS at idle, start or stop. See [engine recording attribution](../public/audio/sls/ATTRIBUTION.md).

The production browser regressions are `scripts/test-rain-browser.mjs` and `scripts/test-day-night-browser.mjs`. Use the project’s usual `WORLD_URL`, `CHROME_PATH` and `PLAYWRIGHT_MODULE` settings.
