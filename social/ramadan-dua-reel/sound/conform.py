"""put a better take on the timing the picture already has: python conform.py"""
import numpy as np, json, soundfile as sf
import voice as V
SR = V.SR; R = json.load(open('vo/f.json'))
NEW = {5: ('vo/e/5_c1.wav', .6, 1.06, 4), 7: ('vo/e/7_a1.wav', -.4, 1.0, 2)}
for k, (f, st, tp, n) in NEW.items():
    a = V.load(f, tp, st); a = V.sosfilt(V.butter(2, 70, 'highpass', fs=SR, output='sos'), a); a = a * .1 / np.sqrt((a[V.env(a, .05) > .02] ** 2).mean()); S = V.segs(a)[:n]; M = R[str(k)]['marks']; assert len(S) == len(M) == n
    pre, post = int(.045 * SR), int(.13 * SR); out = np.zeros(int((max(R[str(k)]['dur'], M[-1][0] + (S[-1][1] - S[-1][0]) / SR + .16)) * SR) + 10)
    for (s, e), (m0, m1) in zip(S, M):
        x = a[max(0, s - pre):min(len(a), e + post)].copy(); j = int(.02 * SR); x[:j] *= np.linspace(0, 1, j); q = int(.10 * SR); x[-q:] *= np.linspace(1, 0, q) ** 1.4; i = int(m0 * SR) - min(pre, s); out[i:i + len(x)] += x[:len(out) - i]; print(k, 'phrase at', m0, 'length', round((e - s) / SR, 2), 'was', round(m1 - m0, 2))
    o = V.sosfilt(np.r_[V.sos('low', 160, g=1.0), V.sos('peak', 330, 1.0, -2.0), V.sos('peak', 2900, .9, 2.2), V.sos('high', 9500, g=1.5)], out); o = V.level(V.deess(o)); np.save(f'vo/f{k}.npy', o.astype(np.float32)); sf.write(f'vo/chk_f{k}.wav', o / np.abs(o).max() * .8, SR)
