# Engine audio

The audio subsystem is implemented, with a deliberately incomplete authentic sample bank. Press E, then hold/release W to hear the acceleration textures follow the same RPM that drives the tachometer. The available source does **not** establish stationary idle, starter or shutdown sounds. Those states remain silent; shutdown fades any playing loops. The tachometer and ignition calibration are unchanged.

## Provenance and assets

The original is **Mercedes-Benz SLS AMG.ogg**, by **Edvvc**, from [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Mercedes-Benz_SLS_AMG.ogg). The original description calls it the author's own recording of a 2010 SLS AMG pulling away at the Goodwood hillclimb on 3 July 2010. Commons API metadata and description revision 1234441305 independently establish the author, own-work origin and CC BY-SA 3.0 option. Those responses are archived beside the unchanged original. RevGuessr was only a research lead; no RevGuessr derivative or YouTube/game/mod audio was used. A search also surfaced a noncommercial Freesound recording; it was not downloaded or included.

CC BY-SA 3.0 permits modification and redistribution, including commercial use, subject to credit, source/license notice, change indication, ShareAlike and no additional restrictions. The source and edited audio contributions retain CC BY-SA 3.0. See [the license](https://creativecommons.org/licenses/by-sa/3.0/) and [the complete attribution](../public/audio/sls/ATTRIBUTION.md). A visible in-page credit links to that attribution; production assets include it. This is a recording provenance statement, not a claim of measured engine calibration or author endorsement.

| File | Size | Use |
| --- | ---: | --- |
| source/Mercedes-Benz_SLS_AMG.ogg | 233,748 bytes | Unchanged 9.4166 s stereo archive; never fetched by runtime |
| derived/low.ogg | 9,861 bytes | Early acceleration texture, source 0.65–1.45 s |
| derived/mid.ogg | 8,582 bytes | Acceleration texture, source 1.50–2.15 s |
| derived/high.ogg | 8,306 bytes | Stronger acceleration texture, source 2.30–2.95 s |

Production audio payload totals **26,749 bytes**, fetched only after a trusted input gesture. The public source archive is copied by Vite but never automatically loaded. Original SHA-256: `a515bc2834a5cf30251496bd361c1a160ee9d4e440daf4006e655dd35d9b34bf`.

## Rebuilding and source limits

Run `python scripts/process-sls-audio.py` from the repository root. It uses the available numpy, scipy and soundfile modules plus ffmpeg from PATH or the existing imageio_ffmpeg package; none is a runtime/app dependency. Processing verifies the original hash, mixes to mono, high-passes at 25 Hz, trims regions, applies 80 ms periodic overlap crossfades, adjusts conservative gain (-21 dBFS RMS target, maximum +6 dB boost, 0.45 peak ceiling), and encodes Vorbis quality 4. Original dynamics are retained within the passages; no compressor is applied. Temporary WAV files are isolated and removed. Exact measurements and output hashes are in derived/processing.json.

The recording's short length, moving source, changing load, distance and Doppler coloration limit realism. Low/mid/high are relative timbres, not measured RPM bands. Playback anchors 2000/3800/5800 RPM are provisional blend tuning only. No exact microphone placement, source RPM or load is claimed. No start.ogg, idle.ogg or stop.ogg was fabricated.

Browser Vorbis decoders can trim padding differently: Chrome testing exposed a large seam despite a small file-decoder endpoint step. EngineAudioLoop rebuilds the boundary after decode with a 25 ms overlap at the actual AudioContext sample rate, preserving the decoded channels. Browser-rendered repetitions are checked again after this repair.

## State consumer and mix

- EngineAudioController remains the adapter from authoritative CarState. WebAudioEngineVoice receives ignition transitions, RPM, provisional load from throttle, and a simple cockpit/exterior mix selection. It never changes engine state, tachometer data or throttle. Future physics can supply different RPM/load through the same interface.
- EngineAudioMix calculates linear adjacent-layer weights with total gain at most 1. Conservative rate modulation stays between 0.88 and 1.12; multiple layers cover the range instead of stretching one sample. Missing layers leave quieter gaps.
- Unsupported idle stays silent below 1400 RPM, with a 600 RPM fade-in above that floor. This is a documented source gap, not an authentic idle simulation. STARTING/STOPPING transient slots are supported but unset. Late-loaded transients are never replayed.
- Throttle subtly strengthens layer gain (0.65–1 factor) and opens the filter at similar RPM. Exterior cutoff is 6.5–10 kHz; cockpit cutoff 1.8–2.7 kHz and gain factor 0.72. Perspective changes are smoothed over 0.15 s.
- Central master defaults to 0.22 and is capped at 0.35. Layer/master gain smoothing uses 0.07/0.06 s time constants; rate smoothing uses 0.12 s. Q=0.5 avoids resonant boost. Equal targets do not queue redundant automation events each render frame.

## Lifecycle and diagnostics

The constructor attaches input/lifecycle handlers but creates no AudioContext, starts no fetch and blocks no 3D work. Trusted pointer/key input creates/resumes one context; synthetic input does not unlock it. Source loops persist during ignition instead of restarting each frame. STOPPING/OFF fade, stop and disconnect sources. Retiring voices remain tracked until ended so disposal also cleans up scheduled stops.

Blur/hidden pages fade and suspend; a later legitimate interaction resumes. Loading failures and decoding errors are isolated per sample. Missing optional assets leave silence and diagnostics; they cannot fail vehicle initialization. Disposal aborts fetches, ignores late decodes, removes listeners, disconnects nodes, clears buffers/timers and closes the context once.

F1 → **Engine audio / mix** exposes available assets, loading/context status, ignition, RPM/normalized RPM, throttle/load, active layers/gains/rates, master gain/mute, listening perspective and errors. Existing inspectors and cockpit interactions remain available.

## Validation and remaining review

`node scripts/test-engine-audio.mjs` checks bounded/continuous mix weights, missing idle, trusted-input gating, one-context behavior, ten minutes each of steady rev/idle updates without extra source nodes, 100 ignition cycles, fading/retiring cleanup, suspension/visibility, perspective filtering, gain/mute limits, partial/decode failures, optional transient cleanup, disposal while loading and listener cleanup. All seven pre-existing focused scripts are also run.

Chrome validation uses native E/W/C and other controls, actual Ogg decoding, an analyser connected to the live production graph, repeated ignition and OfflineAudioContext rendering of the prepared buffers. It measures output levels and loop seams, exercises missing-file failure, and checks runtime exceptions. Numerical seam/peak checks do not establish perceptual fidelity: final speaker/headphone listening remains a human review item. The source cannot satisfy the requested authentic idle/start/stop experience until more suitable licensed recordings are found.

No new npm dependencies, audio synthesis, driving physics, transmission, environment or GLB changes are included. Changes are confined to the audio adapter/new voice/mix/loop modules, Experience composition, F1 diagnostics, visible attribution link/styles, source/derived assets, processing/tests and documentation.

Final results: all eight focused scripts pass, as do `npm run build` and `git diff --check`. Vite retains its large-chunk warning (approximately 719 kB minified). Chrome decodes all three samples and produces live rev output (observed peak 0.0685, RMS 0.0222 at the default exterior gain). Repeated prepared-loop renders have maximum seam steps 0.00445–0.00517, below each sample's ordinary 99th-percentile waveform step. Native E/W/C, repeated ignition, missing-file simulation and the prior physical-cockpit/panel/inspector regression all pass without runtime exceptions. Headless Chrome still rejects pointer lock with WrongDocumentError; drag fallback passes. Production audio has not been auditioned through human speakers/headphones.

Self-review fixes included decoder-specific PCM seam repair, tracking fading voices until ended/disposal, suppressing redundant automation events for unchanged values, preserving the untouched source, documenting silent source gaps and exposing fetch/decode errors. Original audio and GLB hashes are unchanged. Work remains uncommitted on main.
