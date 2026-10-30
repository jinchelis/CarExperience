"""Rebuild CC BY-SA 3.0 acceleration textures; no idle/start/stop is fabricated.
Requires the already available numpy/scipy/soundfile plus ffmpeg (PATH or imageio_ffmpeg).
"""
from pathlib import Path
import hashlib, json, shutil, subprocess, tempfile
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt
ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'public/audio/sls'
SOURCE = BASE / 'source/Mercedes-Benz_SLS_AMG.ogg'
assert hashlib.sha256(SOURCE.read_bytes()).hexdigest() == 'a515bc2834a5cf30251496bd361c1a160ee9d4e440daf4006e655dd35d9b34bf'
ffmpeg = shutil.which('ffmpeg')
if not ffmpeg:
    import imageio_ffmpeg
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
x, sr = sf.read(SOURCE)
x = x.mean(axis=1)  # Mono avoids preserving the moving source's stereo pan.
x = sosfilt(butter(2, 25, fs=sr, btype='highpass', output='sos'), x)
# Relative acceleration timbres only. Anchors in the runtime are UI tuning, not measured RPM.
regions = [('low', .65, 1.45), ('mid', 1.50, 2.15), ('high', 2.30, 2.95)]
report = {'sourceSha256': hashlib.sha256(SOURCE.read_bytes()).hexdigest(), 'sampleRate': sr,
          'missing': ['startup', 'stationary idle', 'shutdown'], 'layers': []}
(BASE / 'derived').mkdir(exist_ok=True)
with tempfile.TemporaryDirectory() as tmp:
    for name, begin, end in regions:
        a = x[round(begin*sr):round(end*sr)].copy()
        n = round(.08*sr)
        w = np.sin(np.linspace(0, np.pi/2, n, endpoint=False))**2
        y = np.concatenate((a[n:-n], a[-n:]*(1-w)+a[:n]*w))
        rms = np.sqrt(np.mean(y*y))
        gain = min(10**(6/20), 10**(-21/20)/max(rms, 1e-9), .45/max(abs(y)))
        y *= gain
        wav = Path(tmp) / (name+'.wav')
        sf.write(wav, y, sr, subtype='PCM_24')
        out = BASE / 'derived' / (name+'.ogg')
        subprocess.run([ffmpeg, '-y', '-hide_banner', '-loglevel', 'error', '-i', str(wav), '-c:a', 'libvorbis', '-q:a', '4', str(out)], check=True)
        decoded, dsr = sf.read(out)
        assert dsr == sr and np.max(abs(decoded)) < .55
        report['layers'].append({'id': name, 'sourceSeconds': [begin,end], 'crossfadeSeconds': .08,
            'gainDb': float(20*np.log10(gain)), 'duration': len(decoded)/sr, 'bytes': out.stat().st_size,
            'peak': float(max(abs(decoded))), 'seamStep': float(abs(decoded[0]-decoded[-1])),
            'typicalStep99': float(np.quantile(abs(np.diff(decoded)),.99)),
            'sha256': hashlib.sha256(out.read_bytes()).hexdigest()})
(BASE / 'derived/processing.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report,indent=2))
