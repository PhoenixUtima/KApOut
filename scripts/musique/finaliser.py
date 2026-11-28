# normalise le volume de tous les morceaux, limite les crêtes, coupe le silence final, fondu, encode en OGG
import soundfile as sf, numpy as np, glob, os, sys
dst = sys.argv[1]; os.makedirs(dst, exist_ok=True)
CIBLE = 0.13
for f in sorted(glob.glob('projets/*.wav')):
    x, sr = sf.read(f)
    m = np.abs(x).max(1); fin = len(m) - np.argmax(m[::-1] > 1e-3)
    x = x[:min(len(x), fin + sr // 4)]
    g = CIBLE / np.sqrt((x ** 2).mean())
    y = x * g
    y = np.tanh(y * 1.1) / np.tanh(1.1) * 0.95          # limiteur doux
    y = y * (CIBLE / np.sqrt((y ** 2).mean()))
    y = np.clip(y, -0.98, 0.98)
    n = int(sr * 1.5); y[-n:] *= np.linspace(1, 0, n)[:, None] ** 2
    y[:int(sr * .01)] *= np.linspace(0, 1, int(sr * .01))[:, None]
    o = os.path.join(dst, os.path.basename(f).replace('.wav', '.ogg'))
    with sf.SoundFile(o, 'w', sr, y.shape[1], format='OGG', subtype='VORBIS', compression_level=0.55) as w:
        y = y.astype(np.float32)
        for i in range(0, len(y), 8192): w.write(y[i:i + 8192])
    print(f'{os.path.basename(o):22} gain {g:.2f}  {len(y)/sr:.0f}s  {os.path.getsize(o)/1e6:.1f} Mo')
