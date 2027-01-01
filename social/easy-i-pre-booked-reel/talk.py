"""Mouth movement: how open each mouth is, 60 times a second, taken from the recorded lines."""
import json, numpy as np, soundfile as sf
Z = json.load(open('timing.json')); N = int(Z['end']*60)+60; out = {}
for who, names in Z['who'].items():
    m = np.zeros(N)
    for n in names:
        a, sr = sf.read(f'vo/{n}.wav'); w = int(.022*sr); e = np.sqrt(np.convolve(a*a, np.ones(w)/w, 'same')); e = e/np.percentile(e, 97); i = np.arange(0, len(a), sr/60).astype(int); v = np.clip((e[i]-.08)/.8, 0, 1)**.75; k = int(round(Z['vo'][n]*60)); m[k:k+len(v)] = np.maximum(m[k:k+len(v)], v)
    f = np.zeros(N)
    for i in range(1, N): f[i] = f[i-1]+(m[i]-f[i-1])*(.62 if m[i] > f[i-1] else .34)
    out[who] = [round(float(x), 2) for x in f]
json.dump(out, open('assets/talk.json', 'w')); print({k: max(v) for k, v in out.items()})
