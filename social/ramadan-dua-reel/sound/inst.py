"""Small sampler: real upright piano, cello and violin sections (VSCO-2 CE, CC0), plus a few hand-made sounds."""
import numpy as np, soundfile as sf, glob, re, functools
from scipy.ndimage import uniform_filter1d as uf
from scipy.signal import resample_poly, butter, sosfilt, fftconvolve, sosfiltfilt
SR = 48000
BASE = glob.glob('m/inst/*/package/VSCO-2-CE/')[0].rsplit('/package', 1)[0].rsplit('/', 1)[0]
_find = lambda pat: sorted(glob.glob(f'{BASE}/*/package/VSCO-2-CE/{pat}'))
PIANO = {21 + 2 * int(re.findall(r'_(\d+)\.wav', f)[0]): f for f in _find('Keys/Upright Piano/*.wav')}
NOTE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'A': 9, 'B': 11}


def _pit(n): m = re.match(r'([A-G]#?)(\d)', n); return NOTE[m[1]] + 12 * (int(m[2]) + 2)


CELLO = {_pit(re.findall(r'susvib_(.*?)_v1', f, re.I)[0]): f for f in _find('Strings/Cello Section/susvib/*_v1_1.wav')}
VIOL = {_pit(re.findall(r'susvib_(.*?)_v1', f, re.I)[0]): f for f in _find('Strings/Violin Section/susVib/*_v1.wav')}


def bp(a, lo=None, hi=None, o=2):
    if lo and hi: s = butter(o, [lo, hi], 'bandpass', fs=SR, output='sos')
    elif lo: s = butter(o, lo, 'highpass', fs=SR, output='sos')
    else: s = butter(o, hi, 'lowpass', fs=SR, output='sos')
    return sosfilt(s, a, axis=0)


@functools.lru_cache(400)
def tone(bank, p):
    """stereo sample transposed to midi note p"""
    B = dict(piano=PIANO, cello=CELLO, viol=VIOL)[bank]; k = min(B, key=lambda q: (abs(q - p), q)); a, sr = sf.read(B[k])
    if a.ndim == 1: a = np.stack([a, a], -1)
    r = 2 ** ((p - k) / 12) * sr / SR; n = int(len(a) / r); x = np.arange(n) * r; i = np.minimum(x.astype(int), len(a) - 2); f = (x - i)[:, None]; o = a[i] * (1 - f) + a[i + 1] * f
    if bank == 'piano':
        e = np.abs(o).max(1); s = np.argmax(e > .12 * e.max()); o = o[max(0, s - 160):]; o[:60] *= np.linspace(0, 1, 60)[:, None]; o = o / (np.sqrt((o[:SR // 2] ** 2).mean()) + 1e-9) * .1
    else:
        e = np.sqrt(np.maximum(uf((o ** 2).mean(1), 2400), 0)); s = np.argmax(e > .25 * e.max()); o = o[max(0, s - 2400):]; o = o / (np.sqrt((o[SR:4 * SR] ** 2).mean()) + 1e-9) * .1
    return o


class Bus:
    def __init__(s, dur): s.a = np.zeros((int(dur * SR) + 8 * SR, 2))
    def put(s, x, t, g=1., pan=0.):
        if x.ndim == 1: x = np.stack([x, x], -1)
        i = int(t * SR)
        if i < 0: x = x[-i:]; i = 0
        x = x[:max(0, len(s.a) - i)]; l, r = np.cos((pan + 1) * np.pi / 4) * 1.414, np.sin((pan + 1) * np.pi / 4) * 1.414; s.a[i:i + len(x)] += x * g * np.array([l, r])


def piano(bus, p, t, dur, v=.5, soft=1.):
    """v 0..1; softer notes are darker, pedal gives a long release"""
    x = tone('piano', p)[:int((dur + 2.6) * SR)].copy(); n = int(dur * SR); m = len(x) - n
    if m > 0: x[n:] *= (np.exp(-np.arange(m) / SR / .75))[:, None]
    fc = 900 + 4200 * v ** 1.3 * soft; x = bp(x, hi=min(9000, fc * 1.5), o=1); x[-400:] *= np.linspace(1, 0, 400)[:, None] if len(x) > 400 else 1; bus.put(x, t, v, pan=(p - 62) / 90)


def strings(bus, bank, p, t, dur, v=.4, att=1.2, rel=1.6, swell=None, hi=4200):
    x = tone(bank, p); n = int((dur + rel) * SR)
    if len(x) < n:                      # long notes: overlap two bows
        k = len(x) - int(1.2 * SR); f = np.linspace(0, 1, int(1.0 * SR))[:, None]; y = np.zeros((n + SR, 2)); y[:k] = x[:k]; q = k - int(1.0 * SR); z = x[int(.8 * SR):int(.8 * SR) + n + SR - q]; y[q:k] = x[q:k] * (1 - f) ** .5 + z[:k - q] * f ** .5; y[k:q + len(z)] = z[k - q:]; x = y
    x = x[:n].copy(); T = np.arange(n) / SR; e = np.clip(T / att, 0, 1); e = e * e * (3 - 2 * e); r = np.clip((dur + rel - T) / rel, 0, 1); e *= r * r * (3 - 2 * r)
    if swell: e *= np.interp(T / dur, [q[0] for q in swell], [q[1] for q in swell])
    x = bp(x * e[:, None], hi=hi, o=1); bus.put(x, t, v, pan=(-.25 if bank == 'cello' else .25))


# ---- made sounds
G = np.random.default_rng(5)


def bangles(n=5, g=1., seed=0):
    """glass chooriyan: a few thin inharmonic pings close together"""
    r = np.random.default_rng(seed); L = int(1.1 * SR); o = np.zeros((L, 2)); T = np.arange(L) / SR; t = 0
    for i in range(n):
        f0 = r.uniform(3100, 4700); x = np.zeros(L); s = int(t * SR); q = T[:L - s]
        for m, a, d in ((1, 1, .11), (1.483, .6, .08), (2.17, .45, .055), (2.71, .25, .04), (.52, .2, .05)):
            f = f0 * m * r.uniform(.985, 1.015); x[s:] += a * np.sin(2 * np.pi * f * q + r.uniform(0, 6)) * np.exp(-q / (d * r.uniform(.7, 1.4))) * (f < 15000)
        c = np.minimum(q / .0012, 1); x[s:] *= c; p = r.uniform(-.35, .35); o += x[:, None] * r.uniform(.35, 1) * np.array([1 - p, 1 + p]); t += r.uniform(.028, .10)
    return bp(o, lo=1800) * .05 * g


def clink(f=1850, g=1., seed=0):
    """something small set down on a china plate"""
    r = np.random.default_rng(seed); L = int(.7 * SR); T = np.arange(L) / SR; x = np.zeros(L)
    for m, a, d in ((1, 1, .10), (1.63, .7, .07), (2.41, .4, .05), (3.3, .25, .03), (.41, .5, .035)): x += a * np.sin(2 * np.pi * f * m * T + r.uniform(0, 6)) * np.exp(-T / d)
    x *= np.minimum(T / .0015, 1); th = bp(r.standard_normal(L) * np.exp(-T / .012), 200, 1100) * 5; return np.stack([x * .035 + th * .05] * 2, -1) * g


def knock(g=1., seed=0):
    """knuckles on an old wooden door, heard from inside"""
    r = np.random.default_rng(seed); L = int(.9 * SR); T = np.arange(L) / SR; x = np.zeros(L)
    for f, a, d in ((92, 1., .10), (148, .9, .085), (231, .75, .06), (352, .5, .042), (517, .32, .03), (806, .18, .018), (1240, .10, .010)): x += a * np.sin(2 * np.pi * f * r.uniform(.98, 1.02) * T * (1 + .02 * np.exp(-T / .02))) * np.exp(-T / d)
    x *= np.minimum(T / .0012, 1); x += bp(r.standard_normal(L), 300, 2600) * np.exp(-T / .006) * .55; x = np.tanh(x * .9); return np.stack([x, x], -1) * .30 * g


def air(dur, lo, hi, env, g=1., seed=0):
    r = np.random.default_rng(seed); n = int(dur * SR); x = bp(np.stack([r.standard_normal(n), r.standard_normal(n)], -1), lo, hi, 1); e = np.interp(np.linspace(0, 1, n), [q[0] for q in env], [q[1] for q in env]); return x * e[:, None] * .1 * g


def latch(g=1.):
    L = int(.35 * SR); T = np.arange(L) / SR; x = np.zeros(L)
    for t0, f, a in ((0, 1450, 1), (.055, 980, .8)):
        s = int(t0 * SR); q = T[:L - s]; x[s:] += a * (np.sin(2 * np.pi * f * q) * np.exp(-q / .012) + .7 * np.sin(2 * np.pi * f * 2.3 * q) * np.exp(-q / .007) + .5 * np.sin(2 * np.pi * 210 * q) * np.exp(-q / .03))
    return np.stack([x, x], -1) * .06 * g


def creak(dur=.9, g=1., seed=3):
    """old hinge: a slow, low, breathy friction tone"""
    r = np.random.default_rng(seed); n = int(dur * SR); T = np.arange(n) / SR; u = T / dur; f = 210 + 90 * np.sin(np.pi * u) + 25 * np.sin(2 * np.pi * 3.1 * T); ph = np.cumsum(f + 14 * bp(r.standard_normal(n), hi=30)) / SR
    saw = 2 * (ph % 1) - 1; x = bp(saw * (.6 + .4 * bp(r.standard_normal(n), hi=60) * 6), 380, 1700); x *= np.sin(np.pi * np.clip(u, 0, 1)) ** 1.2; return np.stack([x, x], -1) * .05 * g


def room(x, wet=.18, rt=1.6, pre=.018, seed=1, lo=180, hi=5200):
    """soft room / hall tail"""
    r = np.random.default_rng(seed); n = int(rt * 1.3 * SR); T = np.arange(n) / SR; ir = np.stack([r.standard_normal(n), r.standard_normal(n)], -1) * np.exp(-6.9 * T / rt)[:, None]; ir[:int(.004 * SR)] = 0; ir = bp(ir, lo, hi, 1); ir /= np.sqrt((ir ** 2).sum(0)); p = int(pre * SR)
    w = np.stack([fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in (0, 1)], -1); w = np.r_[np.zeros((p, 2)), w[:len(x) - p]]; return x + w * wet
