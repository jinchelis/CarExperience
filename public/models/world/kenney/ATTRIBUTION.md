# Selected world foundation assets

Author: **Kenney** (https://kenney.nl).

| Pack | Original source | Archive version | Included selection |
| --- | --- | --- | --- |
| City Kit (Suburban) | https://kenney.nl/assets/city-kit-suburban | 2.0, archive license dated 2025-04-23 | building-type-a/e/l/u.glb; Textures/colormap.png |
| Nature Kit | https://kenney.nl/assets/nature-kit | 2.1 according to archive License.txt, dated 2020-04-29 | tree_detailed.glb; tree_oak.glb |

Both are **Creative Commons CC0 1.0 Universal**. The included original `License.txt` files and official pack pages identify the license. CC0 permits copying, modification and redistribution, including commercial use, without permission: https://creativecommons.org/publicdomain/zero/1.0/. Attribution is not mandatory; it is retained for provenance. No endorsement is implied.

Downloads came directly from Kenney's official page/download endpoint on 2026-10-30, not a repost. Signed archive URLs expire, so `provenance.json` records stable source pages, archive hashes, exact archive member paths, repository mappings, file hashes, byte sizes, rights and modifications.

Selection/import: `scripts/import-world-assets.py <extracted-archive-directory>`. Only the selected GLBs, their required shared 512×512 palette and license notices are copied. The GLBs are byte-for-byte originals. No format conversion, Blender step or source geometry modification was needed. `WorldFoundation.ts` applies scale, orientation and placement at runtime; tree leaf/bark materials are shared, nonmetallic and recolored green/pink. Phase 2 restyles a runtime copy of the palette to slate roofs, preserves planter greens with UV edits on cloned runtime geometry, and adds instance color variations. Tree trunks are reused with project-authored shared rounded crowns replacing kit leaf silhouettes. Original GLBs and the source palette remain byte-for-byte unchanged.

The road, terrain, river, bridge, hills, wires, landmark signage and layout are project-authored. JINCHELIS uses fictional teal/cream signage rather than a real store's branding. No other external environmental assets are included. Full downloads, previews and unused assets are outside the repository.

License re-verification: 2026-10-31. Both official source pages still identify CC0; the included archive notices and file hashes were checked. Phase 2 adds no external assets. All new details, sky texture, asphalt texture, water shader and canopy geometry are project-authored.
