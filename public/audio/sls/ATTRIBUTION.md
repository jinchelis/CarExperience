# SLS AMG engine recording and derived acceleration textures

Original title: **Mercedes-Benz SLS AMG.ogg** (Commons display title: Mercedes-Benz SLS AMG).
Author: **Edvvc**, https://commons.wikimedia.org/wiki/User:Edvvc
Original source: https://commons.wikimedia.org/wiki/File:Mercedes-Benz_SLS_AMG.ogg
Stable description revision: https://commons.wikimedia.org/w/index.php?oldid=1234441305
Original binary: https://upload.wikimedia.org/wikipedia/commons/2/2c/Mercedes-Benz_SLS_AMG.ogg

License selected: **Creative Commons Attribution-ShareAlike 3.0 Unported (CC BY-SA 3.0)**.
License: https://creativecommons.org/licenses/by-sa/3.0/
Legal terms: https://creativecommons.org/licenses/by-sa/3.0/legalcode
The original also offers GFDL; this project uses its CC BY-SA option.

The author describes their own recording as a 2010 Mercedes-Benz SLS AMG pulling away from the start of the Goodwood Festival of Speed hillclimb on 3 July 2010. Microphone placement, measured RPM and exact load are not established. RevGuessr's credits supplied a research lead; its derivative was not downloaded or used.

## Included material

- `source/Mercedes-Benz_SLS_AMG.ogg`: untouched original, 233,748 bytes, 9.4166 seconds, stereo 44.1 kHz. SHA-256: `a515bc2834a5cf30251496bd361c1a160ee9d4e440daf4006e655dd35d9b34bf`.
- `source/commons-metadata.json`: original API metadata with author, own-work statement, license, URL and original SHA-1.
- `source/commons-description.json`: source-page revision and explicit self-license declaration.
- `derived/low.ogg`: acceleration texture, source 0.65–1.45 s.
- `derived/mid.ogg`: acceleration texture, source 1.50–2.15 s.
- `derived/high.ogg`: acceleration texture, source 2.30–2.95 s.
- `derived/processing.json`: exact processing measurements, gains, durations, sizes and derived checksums.

The three edited recordings and these audio contributions are distributed under **CC BY-SA 3.0**. Credit Edvvc, retain the title/source/license, and indicate subsequent modifications when reusing them. This attribution does not imply endorsement by the author or Mercedes-Benz. No additional restrictions or DRM are imposed on these recordings. Repository code has not been relicensed by this notice.

## Changes

Edits for this CarExperience implementation: selected short acceleration passages; averaged stereo to mono; removed sub-25 Hz content with a second-order high-pass filter; created periodic 80 ms overlap crossfades; applied conservative per-region gain toward -21 dBFS RMS (boost limited to +6 dB, peak limited to 0.45 before encoding); encoded Ogg Vorbis quality 4. No dynamic compressor, unrelated recording, generated starter or fabricated idle/shutdown is included. The original remains intact. All edits can be reproduced with `python scripts/process-sls-audio.py` from the repository root using the dependencies documented in that script.

At playback, `EngineAudioLoop.ts` applies a further 25 ms overlap crossfade to decoded PCM. This repairs endpoint differences caused by browser Vorbis padding/trimming; derived files remain unchanged. Playback uses modest rate modulation (0.88–1.12), smooth layer gains, and perspective filtering.

The low/mid/high names describe relative acceleration timbres. Runtime RPM anchors are estimated playback tuning, **not measured source RPM**. This short moving-source recording contains changing load, distance and Doppler coloration; it is not a calibrated engine sound bank. Stationary idle, startup and shutdown samples remain unavailable and silent. Do not describe these assets as authentic recordings of those missing states.
