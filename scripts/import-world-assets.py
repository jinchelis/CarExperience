"""Select assets from official extracted Kenney archives; retain hashes and licenses.
Usage: python scripts/import-world-assets.py <directory containing both extracted kits>
No GLB topology changes. Runtime adaptations are documented in the manifest.
"""
import hashlib
import json
import shutil
import sys
from pathlib import Path

source = Path(sys.argv[1])
target = Path(__file__).resolve().parents[1] / 'public/models/world/kenney'
packs = [
    ('city-kit-suburban', 'suburban', 'Models/GLB format', [f'building-type-{v}.glb' for v in ['a', 'e', 'l', 'u']] + ['Textures/colormap.png']),
    ('nature-kit', 'nature', 'Models/GLTF format', ['tree_detailed.glb', 'tree_oak.glb']),
]
manifest = []
for pack, folder, models, names in packs:
    destination = target / folder
    destination.mkdir(parents=True, exist_ok=True)
    license_text = (source / pack / 'License.txt').read_text(encoding='utf-8-sig')
    assert 'creativecommons.org/publicdomain/zero/1.0/' in license_text
    shutil.copy2(source / pack / 'License.txt', destination / 'License.txt')
    files = []
    for name in names:
        original = source / pack / models / name
        output = destination / name
        output.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(original, output)
        files.append({'original': f'{models}/{name}', 'derived': f'{folder}/{name}', 'bytes': output.stat().st_size, 'sha256': hashlib.sha256(output.read_bytes()).hexdigest()})
    manifest.append({'pack': pack, 'author': 'Kenney', 'source': f'https://kenney.nl/assets/{pack}', 'license': 'CC0 1.0 Universal', 'licenseURL': 'https://creativecommons.org/publicdomain/zero/1.0/', 'rights': 'Modification and redistribution permitted; attribution not required.', 'archiveSHA256': hashlib.sha256((source / f'{pack}.zip').read_bytes()).hexdigest(), 'modifications': 'Selected files copied byte-for-byte. Runtime: scale/rotation/placement; vegetation shared nonmetallic materials, green/pink palette. No source topology edits.', 'files': files})
(target / 'provenance.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
print('Selected asset bytes:', sum(f['bytes'] for p in manifest for f in p['files']))
