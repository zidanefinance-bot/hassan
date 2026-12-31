"""Score + sound for the film. python music.py -> vo/bed.npy (music), vo/fx.npy (sounds), vo/say.npy (voice), mix.wav"""
import sys, numpy as np, soundfile as sf, subprocess
sys.path.insert(0, 'b')
import tl as L
from inst import *
DUR = L.END + .0
PN, ST, FX, VO, VA = Bus(DUR), Bus(DUR), Bus(DUR), Bus(DUR), Bus(DUR)
N = dict(C=0, Db=1, D=2, Eb=3, E=4, F=5, Gb=6, G=7, Ab=8, A=9, Bb=10, B=11)


def n(s): return N[s[:-1]] + 12 * (int(s[-1]) + 1)


r = np.random.default_rng(3)


def p(s, t, d, v):
    for i, q in enumerate(s.split()): piano(PN, n(q), t + i * .012 + r.uniform(-.006, .006), d, v * r.uniform(.94, 1.05))


# ---------------------------------------------------------------- one evening, then another (D minor, very sparse)
p('A5', .12, 3.2, .26); p('D4', .14, 3.6, .22)
p('D3 A3', 1.95, 2.2, .30); p('F4', 2.55, 1.5, .26); p('E4', 3.02, 1.2, .24)
G1 = L.GIVE1
p('Bb2 F3', G1[0][1], 1.3, .28); p('A4', G1[0][2], 1.0, .33)
p('F3 C4', G1[1][1] + .02, 1.0, .27); p('C5', G1[1][2], .9, .35)
p('G2 D3', G1[2][1] + .03, 1.5, .28); p('Bb4', G1[2][2], 1.6, .34)
p('A4', 7.02, .5, .24); p('G4', 7.36, .5, .22); p('E4', 7.72, 1.1, .24); p('A2 E3', 7.05, 1.6, .25)
p('D3 A3', L.B9 + .22, 1.5, .28); p('F4', L.ROTI[1] + .05, .8, .26); p('A4', L.ROTI[1] + .5, .7, .27); p('D5', L.ROTI[2], 1.2, .34); p('Bb2 F3', L.ROTI[2] - .1, 1.2, .26)
p('C5', 10.55, .7, .22)
p('G2 D3', L.B17 + .22, 1.6, .27); p('Bb4', L.LAST[1], 1.0, .27); p('A4', L.LAST[2] - .02, .9, .25); p('A2 E3', L.LAST[2], 1.2, .24)
p('D4 F4', L.LAST[3], 1.8, .31); p('D2 D3', L.LAST[3] + .02, 2.0, .30); p('A3', 14.62, 1.6, .19)
# a thread of cello under her
strings(ST, 'cello', n('D3'), 5.4, 2.4, .10, 1.2, 1.2, hi=1800); strings(ST, 'cello', n('D3'), 11.0, 3.0, .13, 1.6, 1.4, hi=1800); strings(ST, 'cello', n('A2'), 12.6, 1.6, .10, 1.2, 1.2, hi=1800)

# ---------------------------------------------------------------- the door: F major arrives with the light
D0 = L.DOOR0 + .12
for q, v in (('F2', .30), ('C3', .24), ('A3', .22)): strings(ST, 'cello', n(q), D0, 3.1, v, 1.0, 1.1, [(0, .7), (.4, 1), (1, .85)], 3000)
for q, v in (('C5', .13), ('A4', .14), ('F4', .12)): strings(ST, 'viol', n(q), D0 + .25, 2.9, v, 1.3, 1.2, [(0, .6), (.5, 1), (1, .8)], 4600)
for i, q in enumerate(('F3', 'C4', 'F4', 'A4', 'C5')): p(q, D0 + .16 + i * .17, 2.4, .30 + .02 * i)
p('F5', D0 + 1.12, 2.0, .34)
# ---------------------------------------------------------------- the full table
E = L.E
CH = [(E + .0, 'Bb2 F3', 'D4', ('Bb2', 'F3', 'D4'), ('F4', 'Bb4', 'D5')), (E + 1.45, 'A2 F3', 'C4', ('A2', 'F3', 'C4'), ('F4', 'A4', 'C5')), (E + 2.9, 'G2 D3', 'Bb3', ('G2', 'D3', 'Bb3'), ('G4', 'Bb4', 'D5')), (E + 4.2, 'C3 G3', 'E4', ('C3', 'G3', 'E4'), ('G4', 'C5', 'E5')), (E + 5.35, 'F2 C3', 'A3', ('F2', 'C3', 'A3'), ('A4', 'C5', 'F5'))]
for i, (t, lh, m, ce, vi) in enumerate(CH):
    d = (CH[i + 1][0] if i < 4 else L.F + .2) - t; p(lh, t, d * .95, .34); p(m, t + .36, d * .7, .26)
    for q in ce: strings(ST, 'cello', n(q), t - .12, d + .1, .25, .42, .55, hi=3200)
    for q in vi: strings(ST, 'viol', n(q), t - .12, d + .1, .135 + .012 * i, .45, .6, hi=5200)
for q, t, v in (('D5', .30, .36), ('F5', .72, .40), ('Bb5', 1.10, .40), ('A5', 1.55, .42), ('F5', 2.02, .36), ('C5', 2.45, .33), ('D5', 3.0, .38), ('G5', 3.42, .40), ('F5', 3.84, .37), ('E5', 4.28, .38), ('G5', 4.72, .37), ('C5', 5.05, .32), ('F5', 5.44, .43), ('A5', 5.86, .36)): p(q, E + t, 1.1, v)
# ---------------------------------------------------------------- night
F = L.F + .55
NT = [(F, 'Bb2 F3', ('Bb2', 'D3', 'F3'), ('D5',)), (F + 2.35, 'A2 F3', ('A2', 'C3', 'F3'), ('C5',)), (F + 4.45, 'G2 D3', ('G2', 'D3', 'Bb3'), ('Bb4',)), (F + 6.55, 'C3 G3', ('C3', 'E3', 'G3'), ('C5',))]
for i, (t, lh, ce, vi) in enumerate(NT):
    d = (NT[i + 1][0] if i < 3 else L.GG + .3) - t; p(lh, t, d, .25)
    for q in ce: strings(ST, 'cello', n(q), t - .3, d + .2, .115, 1.0, 1.0, hi=2200)
    for q in vi: strings(ST, 'viol', n(q), t - .3, d + .2, .065, 1.1, 1.1, hi=3600)
for q, t, v in (('F5', .1, .24), ('A5', .62, .22), ('D6', 1.3, .17), ('C6', 2.42, .20), ('A5', 3.0, .21), ('F5', 3.7, .20), ('G5', 4.5, .22), ('Bb5', 5.1, .20), ('A5', 5.75, .20), ('G5', 6.6, .23), ('E5', 7.3, .21), ('C5', 7.9, .20)): p(q, F + t, 1.4, v)
# ---------------------------------------------------------------- be someone's prayer
g = L.GG + .32; k = L.ph(8, 1)[0] - .06; e = L.LOGO - .05
for t, d, ce, vi, v in ((g, k - g, ('D3', 'F3', 'Bb3'), ('D5', 'F5'), .17), (k, e - k, ('C3', 'G3', 'C4'), ('E5', 'G4', 'C5'), .29), (e, L.END - e - 1.2, ('F2', 'C3', 'A3'), ('F5', 'A4', 'C5'), .36)):
    for q in ce: strings(ST, 'cello', n(q), t - .15, d + .1, v, .6, 1.3, hi=3000)
    for q in vi: strings(ST, 'viol', n(q), t - .15, d + .1, v * .52, .7, 1.4, hi=5000)
p('Bb2 F3', g, 1.4, .28); p('D5', g + .35, 1.0, .28); p('F5', g + .85, .9, .28); p('C3 G3', k, 2.0, .33); p('G5', k + .02, 1.0, .33); p('E5', k + .62, .9, .30); p('G5', k + 1.15, .8, .32); p('C6', k + 1.68, .7, .30)
p('F2 C3 F3', e, 3.0, .38); p('A4', e + .14, 2.4, .32); p('C5', e + .30, 2.4, .32); p('F5', e + .47, 2.4, .36); p('A5', e + 1.15, 2.0, .24); p('C6', e + 1.75, 1.6, .20)

# ---------------------------------------------------------------- sounds
for i, (a, l, d) in enumerate(G1): FX.put(bangles(3, 0.90, 10 + i), l - .10, pan=.15); FX.put(clink(1750 + 160 * i, .75, i), d, pan=(-.4, 0, .4)[i]); FX.put(bangles(4, 1.12, 20 + i), d + .03, pan=(-.3, 0, .3)[i])
FX.put(bangles(4, 0.90, 31), L.ROTI[1] - .05); FX.put(bangles(5, 1.08, 32), L.ROTI[2] + .02)
for i in range(3): FX.put(clink(900 + 90 * i, .35, 40 + i), L.ROTI[2] + [.0, -.08, .10][i], pan=(-.35, 0, .35)[i])
FX.put(bangles(2, 0.58, 33), L.LAST[1] - .06); FX.put(bangles(2, 0.40, 34), L.LAST[2] + .05); FX.put(clink(1900, .8, 9), L.LAST[3]); FX.put(bangles(4, 0.90, 35), L.LAST[3] + .05)
for t in (L.B9, L.B17): FX.put(air(1.5, 240, 2600, [(0, 0), (.42, 1), (.6, .8), (1, 0)], .42, int(t)), t - .72)
KN = Bus(DUR); [KN.put(knock(.82 if i == 0 else .70, 3 + i), t) for i, t in enumerate(L.KNOCK)]; KN.put(latch(1.), L.DOOR0 - .07); KN.put(creak(.85, .55), L.DOOR0 + .08)
FX.put(air(4.6, 160, 900, [(0, 0), (.18, 1), (.8, .8), (1, 0)], .34, 6), L.DOOR0)                                   # the lane outside
FX.put(bangles(3, 0.76, 36), L.HERS[1] - .02); FX.put(clink(1500, .45, 12), L.HERS[1] + .02); FX.put(bangles(4, 0.72, 37), L.HERS[1] + .42)
FX.put(bangles(5, 0.61, 38), L.DUA[0] + .55); FX.put(bangles(3, 0.43, 39), L.DUA[1] - .25)
FX.put(air(L.END + 1, 90, 520, [(0, .8), (.35, .8), (.385, 1), (.4, .8), (.95, .7), (1, 0)], .11, 8), 0)            # the room itself

# ---------------------------------------------------------------- voices
for kx, t in L.V.items():
    a = np.load(f"vo/f{str(kx)[0]}.npy").astype(float)
    if kx == '4a': a = a[:int((L.M[4][0][1] + .16) * SR)].copy(); a[-4000:] *= np.linspace(1, 0, 4000)
    if kx == '4b': s = int((L.M[4][1][0] - .045) * SR); a = a[s:].copy(); a[:900] *= np.linspace(0, 1, 900)
    (VA if kx == 1 else VO).put(a, t, 1.)
voice = room(VO.a, .055, .55, .010, 11, 220, 5200) + room(VA.a * .92, .17, 1.1, .022, 12, 260, 4200)
# ---------------------------------------------------------------- mix
music = room(PN.a * 1.0, .30, 2.4, .022, 21, 160, 5200) + room(ST.a * .92, .26, 2.8, .030, 22, 180, 5600); fx = room(FX.a, .22, 1.5, .012, 23, 300, 7000) + room(KN.a, .16, .8, .008, 24, 120, 3800)
e_ = np.sqrt(np.maximum(uf((voice ** 2).mean(1), int(.12 * SR)), 0)); act = np.clip(e_ / .045, 0, 1); act = uf(act, int(.35 * SR)); T_ = np.arange(len(act)) / SR; deep = .44 + .20 * np.clip((T_ - L.DR) / .8, 0, 1) * np.clip((L.F + .3 - T_) / .8, 0, 1) + .22 * np.clip((T_ - L.V[7] - .9) / .5, 0, 1) * np.clip((L.V[7] + 3.9 - T_) / .6, 0, 1); duck = 1 - deep * np.clip(act * 1.25, 0, 1)
MG, FG, VG = 1.55, .95, 1.55
bed = bp(music, lo=42, o=1) * duck[:, None] * MG; mix = bed + fx * FG + voice * VG; m = int(DUR * SR); f = int(.6 * SR); mix = mix[:m]; mix[-f:] *= np.cos(np.linspace(0, np.pi / 2, f))[:, None]
rms = lambda x, a, b: round(float(20 * np.log10(np.sqrt((x[int(a * SR):int(b * SR)] ** 2).mean()) + 1e-9)), 1)
for nm, a, b in (('open', .5, 3), ('gives', 3, 7.5), ('days', 8, 14), ('silence', 14.8, 16), ('door', 17.2, 20.5), ('table', 21, 27), ('night', 28, 36), ('end', 36.6, 42)): print(nm.ljust(8), 'music', rms(bed[:m], a, b), 'voice', rms(voice[:m] * VG, a, b), 'fx', rms(fx[:m] * FG, a, b))
sf.write('mix_raw.wav', mix * .6, SR, subtype='FLOAT')
AF = 'acompressor=threshold=-20dB:ratio=1.7:attack=18:release=220,volume=%.2fdB,alimiter=limit=0.84:attack=4:release=90:level=false'
def master(v): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', 'mix_raw.wav', '-af', AF % v, '-ar', '48000', 'mix.wav'], check=True); o = subprocess.run(['ffmpeg', '-hide_banner', '-i', 'mix.wav', '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr; t = o[o.rindex('Integrated'):]; return float(t.split('I:')[1].split()[0]), float(t.split('LRA:')[1].split()[0]), float(t.split('Peak:')[1].split()[0])
v = 4.; I, R, PK = master(v); v += -14.3 - I; I, R, PK = master(v); print('loudness', I, 'range', R, 'peak', PK, 'gain', round(v, 2))
