"""try takes of line 7 in the real mix: python try7.py <tag> <wav> <semitones> <lift dB on the last word>"""
import sys, re, json, numpy as np, voice as V
tag, f, st, lift = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]); SR = V.SR; R = json.load(open('vo/f.json')); k = '7'; n = 2
a = V.load(f, 1.0, st); a = V.sosfilt(V.butter(2, 70, 'highpass', fs=SR, output='sos'), a); a = a * .1 / np.sqrt((a[V.env(a, .05) > .02] ** 2).mean()); S = V.segs(a)[:n]; M = R[k]['marks']; assert len(S) == n
pre, post = int(.045 * SR), int(.13 * SR); out = np.zeros(int((max(R[k]['dur'], M[-1][0] + (S[-1][1] - S[-1][0]) / SR + .16)) * SR) + 10)
for (s, e), (m0, m1) in zip(S, M):
    x = a[max(0, s - pre):min(len(a), e + post)].copy(); j = int(.02 * SR); x[:j] *= np.linspace(0, 1, j); q = int(.10 * SR); x[-q:] *= np.linspace(1, 0, q) ** 1.4; i = int(m0 * SR) - min(pre, s); out[i:i + len(x)] += x[:len(out) - i]
o = V.sosfilt(np.r_[V.sos('low', 160, g=1.0), V.sos('peak', 330, 1.0, -2.0), V.sos('peak', 2900, .9, 2.2), V.sos('high', 9500, g=1.5)], out); o = V.level(V.deess(o))
end = int((M[1][0] + (S[1][1] - S[1][0]) / SR) * SR); t = (np.arange(len(o)) - (end - .62 * SR)) / (.22 * SR); o = o * 10 ** (lift * np.clip(t, 0, 1) / 20)
np.save(f'vo/f7{tag}.npy', o.astype(np.float32))
s = open('music.py').read().replace('mix.wav', f'mix_{tag}.wav').replace('mix_raw.wav', f'mixraw_{tag}.wav').replace('vo/f{str(kx)[0]}.npy', 'vo/f{str(kx)[0] if str(kx)[0] != "7" else "7' + tag + '"}.npy')
s = s.replace("* np.clip((L.F + .3 - T_) / .8, 0, 1); duck", "* np.clip((L.F + .3 - T_) / .8, 0, 1) + .22 * np.clip((T_ - L.V[7] - .9) / .5, 0, 1) * np.clip((L.V[7] + 3.9 - T_) / .6, 0, 1); duck"); assert '+ .22 *' in s
open(f'music_{tag}.py', 'w').write(s)
