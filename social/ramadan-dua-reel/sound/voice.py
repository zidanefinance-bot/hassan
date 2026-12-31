"""Voice track: chosen takes -> trimmed, pauses tightened, evened out, split into phrases with exact start/end times."""
import numpy as np, subprocess, json, sys
from scipy.signal import butter, sosfilt, sosfiltfilt
from scipy.ndimage import uniform_filter1d as uf
SR = 48000
# line: file, pitch shift (semitones), tempo, wanted pause lengths (None = leave)
TAKES = {
    0: ('vo/d/0m_omar_2.wav', 0.0, 1.03, .50),
    1: ('vo/m/1s2_maya.wav', 0.0, 0.97, None),
    2: ('vo/d/2u_omar_2.wav', 0.0, 1.0, None),
    3: ('vo/e/3_b2.wav', -.4, 1.0, .50),
    4: ('vo/e/4_b1.wav', -.4, 1.0, None),
    5: ('vo/e/5_c2.wav', 0.6, 1.06, .55),
    6: ('vo/e/6_c1.wav', 0.0, 1.0, .55),
    7: ('vo/e/7_b2.wav', -.4, 1.0, .55),
    8: ('vo/e/8_b1.wav', 0.6, 1.03, .60),
}


def load(f, tempo=1., semi=0.):
    p = ['ffmpeg', '-v', 'error', '-i', f, '-af', f'aresample={SR}:resampler=soxr,rubberband=tempo={tempo}:pitch={2 ** (semi / 12)}:transients=smooth:formant=preserved:pitchq=quality:channels=together', '-ac', '1', '-f', 'f32le', '-']
    r = subprocess.run(p, capture_output=True)
    if r.returncode: p[6] = p[6].replace('aresample=48000:resampler=soxr', 'aresample=48000'); r = subprocess.run(p, capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).astype(np.float64).copy()


def env(a, w=.014): return np.sqrt(np.maximum(uf(a ** 2, int(w * SR), mode='constant'), 0))


def sos(k, f, q=None, g=None):
    """RBJ biquad"""
    w = 2 * np.pi * f / SR; A = 10 ** ((g or 0) / 40); c, s = np.cos(w), np.sin(w); al = s / 2 / (q or .707)
    if k == 'peak': b = [1 + al * A, -2 * c, 1 - al * A]; a = [1 + al / A, -2 * c, 1 - al / A]
    if k == 'high':
        r = 2 * np.sqrt(A) * al; b = [A * ((A + 1) + (A - 1) * c + r), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - r)]; a = [(A + 1) - (A - 1) * c + r, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - r]
    if k == 'low':
        r = 2 * np.sqrt(A) * al; b = [A * ((A + 1) - (A - 1) * c + r), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - r)]; a = [(A + 1) + (A - 1) * c + r, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - r]
    return np.array([[*b, *a]]) / a[0]


def deess(a, f0=5200, th=.035, ratio=3.):
    h = sosfiltfilt(butter(2, f0, 'highpass', fs=SR, output='sos'), a); e = env(h, .006); g = np.where(e > th, (e / th) ** (1 / ratio - 1), 1.); g = uf(g, 240); return a - h + h * g


def level(a, target=.105):
    """slow levelling so quiet word endings stay audible, then set loudness"""
    e = env(a, .30); s = e > .012; m = np.median(e[s]); g = np.clip((m / np.maximum(e, .012)) ** .35, .7, 1.6); g = uf(g, 4800); a = a * g; q = env(a, .05); return a * target / np.sqrt((a[q > .02] ** 2).mean())


def segs(a, th=.012, gap=.17, w=.02):
    """speech spans separated by pauses"""
    e = env(a, w) > th; on = np.where(e)[0]; o = [[on[0], on[0]]]
    for i in on:
        if i - o[-1][1] > gap * SR: o.append([i, i])
        o[-1][1] = i
    return [s for s in o if s[1] - s[0] > .05 * SR]


def build(k):
    f, st, tp, pw = TAKES[k]; a = load(f, tp, st); a = sosfilt(butter(2, 70, 'highpass', fs=SR, output='sos'), a); a = a * .1 / np.sqrt((a[env(a, .05) > .02] ** 2).mean())
    S = segs(a); pre, post = int(.045 * SR), int(.13 * SR); parts = []; marks = []; t = 0.; out = np.zeros(0)
    for i, (s, e) in enumerate(S):
        x = a[max(0, s - pre):min(len(a), e + post)].copy(); n = int(.02 * SR); x[:n] *= np.linspace(0, 1, n); m = int(.10 * SR); x[-m:] *= np.linspace(1, 0, m) ** 1.4
        if i:
            g = (s - S[i - 1][1]) / SR; g = min(g, pw) if pw else g; q = np.zeros(max(0, int(g * SR) - pre - post)); out = np.r_[out, q]
        marks.append([len(out) / SR + pre / SR, 0]); out = np.r_[out, x]; marks[-1][1] = len(out) / SR - post / SR
    a = out
    if k == 1: a = sosfilt(np.r_[sos('low', 220, g=-1.5), sos('peak', 3000, 1.0, 1.0), sos('high', 9000, g=1.0)], a)
    else: a = sosfilt(np.r_[sos('low', 160, g=1.0), sos('peak', 330, 1.0, -2.0), sos('peak', 2900, .9, 2.2), sos('high', 9500, g=1.5)], a)
    return level(deess(a)), marks


if __name__ == '__main__':
    R = {}
    for k in TAKES:
        a, m = build(k); np.save(f'vo/f{k}.npy', a.astype(np.float32)); R[k] = dict(dur=round(len(a) / SR, 3), marks=[[round(x, 3) for x in q] for q in m]); print(k, R[k], 'peak', round(np.abs(a).max(), 2))
    json.dump(R, open('vo/f.json', 'w'))
