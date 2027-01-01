"""Sound for "Easy. I pre-booked.": two cartoon voices, a sneaky pizzicato start, one phone call, then santoor, daf, claps and brass. All original. usage: audio.py <soundfont.sf2> <workdir> <out.wav>"""
import sys, json, subprocess, numpy as np, soundfile as sf, mido
from scipy.signal import butter, sosfilt, lfilter, fftconvolve
FONT, WD, OUT = sys.argv[1:4]; Z = json.load(open('timing.json')); SR = 48000; b = 60/Z['bpm']; D0 = Z['drop']*b; B = lambda n: n*b; D = lambda n: D0+n*b; END = Z['end']; N = int(END*SR); rng = np.random.default_rng(27); PI = np.pi; T = lambda d: np.arange(int(d*SR))/SR
bus = {k: np.zeros((N+5*SR, 2)) for k in ('voice', 'fx', 'drum', 'mus', 'crowd')}
def put(k, x, t, g=1., pan=0.):
    i = max(0, int(t*SR)); x = x[:len(bus[k])-i]; bus[k][i:i+len(x)] += np.stack([x*np.cos((pan+1)*PI/4), x*np.sin((pan+1)*PI/4)], 1)*g*1.414
bp = lambda x, lo, hi, o=2: sosfilt(butter(o, [lo, hi], 'band', fs=SR, output='sos'), x); hp = lambda x, f: sosfilt(butter(2, f, 'high', fs=SR, output='sos'), x); lp = lambda x, f: sosfilt(butter(2, f, 'low', fs=SR, output='sos'), x)
nz = lambda t: rng.standard_normal(len(t)); tone = lambda f: np.sin(2*PI*np.cumsum(f)/SR); hz = lambda m: 440*2**((m-69)/12)
# ---- made instruments
def kick(d=.34): t = T(d); return np.tanh(2.*(tone(46+120*np.exp(-t/.022))*np.exp(-t/.13)+.25*bp(nz(t), 1200, 5000)*np.exp(-t/.006)))
def daf(f=92, d=.5): t = T(d); return np.tanh(1.7*(tone(f+46*np.exp(-t/.02))*np.exp(-t/.15)+.32*tone(1.59*f*np.ones(len(t)))*np.exp(-t/.07)+.5*bp(nz(t), 250, 2200)*np.exp(-t/.014)+.16*bp(nz(t), 5200, 11000)*np.exp(-t/.07)*(1+.6*np.sin(2*PI*31*t))))
def tek(d=.14): t = T(d); return np.tanh(1.5*(.9*bp(nz(t), 2200, 8200)*np.exp(-t/.013)+.45*np.sin(2*PI*520*t)*np.exp(-t/.028)+.3*np.sin(2*PI*815*t)*np.exp(-t/.022)))
def clap(): t = T(.24); e = sum(np.exp(-np.clip(t-o, 0, None)/.008)*(t >= o) for o in (0, .010, .021))+.6*np.exp(-np.clip(t-.031, 0, None)/.065)*(t >= .031); return bp(nz(t), 950, 4200)*e
def snap(): t = T(.12); return bp(nz(t), 1600, 4200)*np.exp(-t/.010)+.5*np.sin(2*PI*1750*t)*np.exp(-t/.012)
def shaker(d=.07): t = T(d); return bp(nz(t), 5200, 12500)*np.sin(PI*np.clip(t/d, 0, 1))**1.4
def santoor(m, d=1.1):
    t = T(d); x = np.zeros(len(t))
    for k in range(1, 9):
        f = hz(m)*k*(1+.00035*k*k)
        if f < 16000: x += sum(np.sin(2*PI*f*(1+c)*t+rng.uniform(0, 6)) for c in (-.0011, .0009))*(1/k**.95)*np.exp(-t/(.42/k**.6))
    return (x*.3+.5*bp(nz(t), 2500, 9000)*np.exp(-t/.004))*np.minimum(t/.0008, 1)
def marimba(m, d=.5): t = T(d); f = hz(m); return np.sin(2*PI*f*t)*np.exp(-t/.12)+.35*np.sin(2*PI*3.93*f*t)*np.exp(-t/.03)+.25*bp(nz(t), 800, 3000)*np.exp(-t/.004)
def bell(m, d=1.8): t = T(d); f = hz(m); return sum(a*np.sin(2*PI*f*r*t)*np.exp(-t/q) for r, a, q in ((1, 1, .6), (2.76, .45, .35), (5.4, .25, .18), (8.9, .12, .09)))
def blip(f0, f1, d=.09): t = T(d); return tone(np.geomspace(f0, f1, len(t)))*np.sin(PI*np.clip(t/d, 0, 1))**.6
def whoosh(d, lo=500, hi=3500): t = T(d); u = t/d; x = nz(t); return (bp(x, lo, lo*3)*(1-u)+bp(x, hi/2, hi*1.6)*u)*np.sin(PI*u)**2
def boom(d=2.0): t = T(d); return np.tanh(2.2*(tone(30+95*np.exp(-t/.09))*np.exp(-t/.5)+.55*lp(nz(t), 900)*np.exp(-t/.07)+.3*bp(nz(t), 1500, 6000)*np.exp(-t/.03)))
def thud(d=.28, f=70): t = T(d); return np.tanh(1.8*(tone(f+70*np.exp(-t/.03))*np.exp(-t/.07)+.5*bp(nz(t), 300, 1800)*np.exp(-t/.018)))
def boing(d=.5): t = T(d); return tone(190+120*np.exp(-t/.05)+38*np.sin(2*PI*17*t)*np.exp(-t/.2))*np.exp(-t/.15)
def knock(): t = T(.12); return (np.sin(2*PI*310*t)*np.exp(-t/.018)+.6*np.sin(2*PI*540*t)*np.exp(-t/.011)+.5*bp(nz(t), 600, 2600)*np.exp(-t/.006))
def cricket(): t = T(.42); g = sum(np.exp(-((t-c)/.022)**2) for c in (.05, .12, .19, .26)); return np.sin(2*PI*4350*t)*g*(.75+.25*np.sin(2*PI*55*t))
# ---- sound effects, all timed to the picture
for t in (.06, .20, .34, .72, .86): put('fx', knock(), t, .55, -.1)
put('fx', blip(300, 520, .1), 1.34, .14, -.3)
put('fx', boing(.3), 2.36, .10, .4); put('fx', whoosh(.42, 500, 2600), 2.50, .26, .4); put('fx', boom(1.1), B(6), .62, .1)                       # the jump
for i, m in enumerate((86, 90, 93, 95, 98, 102, 105)): put('fx', bell(m-12, 1.6), B(6)+.06+i*.055, .055, -.7+.23*i)                         # lanterns light up
t = T(1.3); put('fx', bp(nz(t), 6500, 14000)*np.exp(-t/.5)*np.minimum(t/.1, 1)*(1+.7*np.sin(2*PI*23*t)), B(6)+.05, .05)
put('fx', blip(380, 1500, .16), B(8)+.04, .22, -.3); put('fx', boing(.5), B(8)+.05, .18, -.2)                                                # the hat pops off
for i in range(7): put('fx', blip(900+70*i, 1300+70*i, .03), 5.68+i*.06, .07, -.2+.07*i)                                                   # the outline draws itself
put('fx', blip(420, 760, .16), 6.03, .15)
put('fx', cricket(), 6.52, .085, .5); put('fx', cricket(), 6.98, .075, .5); put('fx', marimba(50), 7.06, .22, -.3)
put('fx', whoosh(.26, 700, 3000), B(15)+.02, .16, .2); t = T(.13); put('fx', (np.sin(2*PI*941*t)+np.sin(2*PI*1336*t))*np.minimum(t/.005, 1)*np.minimum((.13-t)/.01, 1), 8.08, .075, .2)   # tap
t = T(.34); put('fx', (np.sin(2*PI*400*t)+np.sin(2*PI*450*t))*.5*np.minimum(t/.01, 1)*np.minimum((.34-t)/.02, 1), 8.20, .06, .25)                                   # ringing
u = T(D0-8.55)/(D0-8.55); put('fx', (bp(nz(u), 600, 2600)*(1-u)+bp(nz(u), 2500, 9000)*u)*u**2.2, 8.55, .36); put('fx', tone(np.geomspace(140, 880, len(u)))*u**3*.5*(1+.3*np.sin(2*PI*(6+12*u)*u*3)), 8.55, .10)   # tension
t = T(.48); u = t/.48; put('fx', tone(np.geomspace(1900, 430, len(t))*(1+.012*np.sin(2*PI*8*t)))*u**1.1*np.clip((.48-t)/.015, 0, 1), D0-.49, .17)           # something is falling
put('fx', boom(2.2), D0, 1.25); put('fx', whoosh(.5), D0+.02, .5, .4); put('fx', whoosh(.5), D0+.3, .3, -.4); put('fx', thud(), D0+.6, .5, -.4); put('fx', thud(), D0+.69, .5, .4)
VT = Z['vo']; SC = [74, 76, 78, 81, 83, 86, 88]
for m, n in zip(SC, (2, 2.5, 3, 3.5, 4, 4.5, 5)): put('fx', marimba(m), D(n), .42, -.5+.17*(m-74)/2); put('fx', blip(500+30*(m-74), 1100+60*(m-74), .07), D(n)-.05, .12); put('fx', thud(.18, 95), D(n), .22)
put('fx', whoosh(.34, 500, 4000), D(5.6), .42)
for m, n, p in zip((74, 78, 81, 83, 86, 88, 90), (6.5, 7, 7.25, 7.5, 7.75, 8, 8.25), (-.4, .4, 0, -.3, .4, 0, .2)): put('fx', marimba(m), D(n), .34, p); put('fx', thud(.2, 82), D(n), .42, p)
put('fx', whoosh(.3, 400, 2000), D(8.45), .3); put('fx', boom(.7), D(9), .85); put('fx', thud(.3, 120), D(9), .6); put('fx', boing(.35), D(9.35), .13); put('fx', thud(), D(9.92), .45)
t = T(2*b); u = t/(2*b); put('fx', bp(nz(t), 1800, 7500)*(.35+.65*np.abs(np.sin(2*PI*(3+7*u)*t)))*np.sin(PI*u)**.7, D(10.1), .24)                            # ribbon running round
put('fx', whoosh(.5, 400, 3000), D(10), .34, -.3); put('fx', whoosh(.5, 500, 3600), D(11), .30, .3)
for i, m in enumerate((86, 90, 93, 98)): put('fx', bell(m, 1.5), D(12)+i*.045, .085, -.3+.2*i)
put('fx', blip(300, 900, .12), D(12)-.03, .2); put('fx', thud(.2, 130), D(12.5), .35); put('fx', whoosh(.3, 300, 1800), D(12.85), .3); put('fx', boom(.9), D(13.3), .6)
for i in range(26): n = 14.5+3.2*(i/26)**.72; put('fx', thud(.16, rng.uniform(75, 130)), D(n), .20+.10*(i/26), rng.uniform(-.8, .8))                          # boxes, boxes, boxes
for i, n in enumerate(np.arange(14, 18, .5)): put('fx', marimba([74, 78, 81, 86, 78, 81, 86, 90][i]), D(n), .28, -.4+.1*i)
put('fx', whoosh(.55, 400, 4200), D(18)-.05, .42)
put('fx', blip(260, 700, .2), Z['vo']['whoa']-.05, .12, .3); put('fx', bell(98, 1.2), D(24), .10, -.2); put('fx', bell(103, 1.2), D(24)+.07, .09, -.1); put('fx', blip(900, 420, .09), D(24)-.04, .12, -.2)   # glasses down, wink
put('fx', whoosh(.14, 800, 4000), D(25)-.13, .25, -.2); put('fx', thud(.34, 62), D(25), 1.1, -.2); put('fx', boom(.6), D(25), .55, -.15); put('fx', knock(), D(25), .5, -.2)                         # BOOKED
for i in range(7): put('fx', bell([86, 90, 93, 95, 98, 93, 102][i], 1.1), D(28)+.05+i*.115, .045, .1+.1*i); put('fx', blip(500+60*i, 900+80*i, .07), D(28)+i*.11, .07, .1+.1*i)
put('fx', whoosh(.45, 400, 2600), VT['g4']+.60, .2); put('fx', whoosh(.5, 500, 3800), D(31)-.28, .42); put('fx', boom(1.1), D(31), .6)
VT = Z['vo']
for n, g in ((VT['g4']-.06, .10), (VT['g4']+.98, .10), (VT['g4']+1.10, .10), (VT['g4']+1.24, .08)): put('fx', blip(420, 980), n, g)
# ---- drums
hum = lambda: rng.normal(0, .0025)
def groove(a, c, g=1., full=True):
    for n in np.arange(a, c-1e-6, .25):
        k = int(round((n-a)*4)) % 16; at = D(n)+hum()
        if k % 4 == 0 and full: put('drum', kick(), at, .78*g)
        if k in (0, 3, 6, 8, 11, 14): put('drum', daf(88 if k in (0, 8) else 112), at, g*(.50 if k in (0, 8) else .34), -.15)
        if k in (2, 4, 5, 7, 10, 12, 13, 15): put('drum', tek(), at, g*(.30 if k in (4, 12) else .17)*rng.uniform(.85, 1.1), .28)
        if k in (4, 12): put('drum', clap(), at, .42*g, -.3); put('drum', clap(), at+.011, .34*g, .35)
        put('drum', shaker(), at, g*(.10 if k % 4 == 2 else .055), .5)
def roll(a, c, g0, g1, d=8, pan=.2):
    m = int(round((c-a)*d))
    for i in range(m): put('drum', tek(), D(a+i/d)+hum(), g0+(g1-g0)*i/m, pan); put('drum', daf(120, .2), D(a+i/d)+hum(), (g0+(g1-g0)*i/m)*.6, -pan)
for n in range(1, 6, 2): put('drum', snap(), B(n), .55, .25)
for n in (11, 13): put('drum', snap(), B(n), .42, .25)
for n in np.arange(15, 18.5, 1): put('drum', snap(), B(n+.5), .5, .25); put('drum', kick(), B(n), .42)
roll(-1.5, -.02, .05, .42, 8)
put('drum', daf(70, .9), D0, .9); put('drum', clap(), D(1), .4, -.3); put('drum', clap(), D(1.5), .4, .3); put('drum', kick(), D(1), .6); roll(1.5, 2, .2, .4)
groove(2, 8.5); roll(8.25, 9, .12, .46, 8); groove(10, 13.25); put('drum', kick(), D(13.3), .8); groove(14, 18); roll(15.5, 18, .05, .44, 8)
for n in (19, 21, 23): put('drum', snap(), D(n), .55, .2)
for n in (18, 20, 22): put('drum', kick(), D(n), .5)
put('drum', clap(), D(24), .4); roll(24.25, 25, .1, .36, 8); groove(25, 31, .78); groove(31, 42.5, .86); roll(41.75, 43, .1, .46, 8); put('drum', daf(62, 1.), D(43), 1.); put('drum', kick(), D(43), .9); put('drum', clap(), D(43), .6)
# ---- santoor hook
HK = [(0, 74), (.5, 78), (.75, 81), (1.25, 79), (1.5, 78), (2, 76), (2.5, 74), (2.75, 76), (3.25, 78), (3.5, 74)]; HK2 = [(0, 72), (.5, 76), (.75, 79), (1.25, 78), (1.5, 76), (2, 74), (2.5, 72), (2.75, 74), (3.25, 76), (3.5, 81)]; HK3 = [(0, 71), (.5, 74), (.75, 79), (1.25, 78), (1.5, 76), (2, 74), (2.5, 76), (2.75, 78), (3.25, 81), (3.5, 83)]
def hook(a, H, g=1., c=99):
    for o, m in H:
        if a+o < c: put('mus', santoor(m), D(a+o)+hum(), .17*g, .32); put('mus', santoor(m-12), D(a+o)+hum()+.004, .10*g, -.3)
hook(2, HK); hook(6, HK2, c=9); hook(10, HK3, c=13.3); hook(14, HK)
for a, H, g in ((25, HK, .55), (29, HK3[:5], .55), (31, HK, .72), (35, HK2, .62), (39, HK3, .68)): hook(a, H, g)
# ---- orchestra (General MIDI)
M = mido.MidiFile(ticks_per_beat=480); ev = []; tick = lambda s: int(round(s*960))
def note(ch, ps, t, d, v): [ev.extend([(tick(t), 1, mido.Message('note_on', channel=ch, note=int(p), velocity=int(min(127, v)))), (tick(t+d), 0, mido.Message('note_off', channel=ch, note=int(p)))]) for p in np.atleast_1d(ps).tolist()]
for ch, pr, vol in ((0, 45, 116), (1, 33, 104), (2, 48, 84), (3, 61, 96), (4, 46, 96), (5, 52, 70), (6, 44, 92), (7, 11, 92), (8, 58, 90)): ev += [(0, 0, mido.Message('program_change', channel=ch, program=pr)), (0, 0, mido.Message('control_change', channel=ch, control=7, value=vol))]
e = b/2; lo = [50, 0, 0, 0, 57, 0, 0, 0, 53, 0, 0, 0]; up = [0, 0, [62, 65, 69], 0, 0, 0, [62, 65, 69], 0, 0, 0, [61, 64, 69], 0]; hi = [0, 0, 0, 74, 0, 0, 0, 77, 76, 0, 0, 0]                                   # tip-toe
for i in range(12):
    if i*e > 2.4: break
    if lo[i]: note(0, lo[i], i*e, .2, 100); note(1, lo[i]-12, i*e, .25, 70)
    if up[i]: note(0, up[i], i*e, .15, 76)
    if hi[i]: note(0, hi[i], i*e, .15, 84)
for i, p in enumerate((50, 57, 62, 66, 69, 74, 78, 81, 86, 90, 93)): note(4, p, B(6)+i*.042, 1.2, 84)
note(2, [50, 57, 62, 66, 69, 76], B(6)+.02, B(2)-.06, 84); note(5, [62, 66, 69, 74], B(6)+.02, B(2)-.06, 78); note(7, [86, 90], B(6)+.5, .6, 66)
note(3, [57, 61, 64, 68], B(8)+.03, .16, 92); note(6, [57, 60], B(8)+.25, .6, 84)
for i in range(6): t = B(10)+i*e; note(0, [50, [62, 65, 69], 57, [62, 65, 69], 53, [61, 64, 69]][i], t, .16, 88 if i % 2 == 0 else 68)
note(0, 50, 6.02, .2, 92)
for q, p in ((15, 38), (15.75, 41), (16, 43), (16.5, 38), (17, 38), (17.75, 41), (18, 43), (18.5, 44), (19, 45)): note(1, p, B(q), .22, 104); note(0, p+12, B(q), .14, 84)
note(6, [45, 52, 57, 61], B(18), B(2)-.05, 96); [ev.append((tick(B(18)+i*.05), 0, mido.Message('control_change', channel=6, control=11, value=40+int(i*4.3)))) for i in range(20)]
CH = {'D': (38, [62, 66, 69, 74]), 'C': (36, [60, 64, 67, 72]), 'G': (43, [62, 67, 71, 74]), 'A': (45, [61, 64, 69, 73]), 'Bm': (47, [62, 66, 71, 74])}
def bar(a, c, g=1., L=4., brass=True, c1=99):
    r, ch = CH[c]
    for o, p, d, v in ((0, r, .30, 112), (.75, r, .16, 92), (1.5, r+12, .16, 100), (2, r, .26, 108), (2.75, r+7, .16, 92), (3.25, r+12, .14, 96), (3.5, r+10, .14, 90)):
        if o < L and a+o < c1: note(1, p, D(a+o), d, v*g)
    if brass: [note(3, ch, D(a+o), d, v*g) for o, d, v in ((0, .18, 106), (.75, .11, 84), (1.5, .12, 96), (2.75, .11, 84), (3.5, .15, 98)) if o < L and a+o < c1]
    note(2, ch, D(a), min(L, 4)*b*.96, 66*g)
note(3, [50, 57, 62, 66, 69, 74], D0, .55, 122); note(2, [38, 50, 62, 66, 69, 74], D0, 1.0, 92); note(3, [60, 64, 67, 72], D(1), .14, 100); note(3, [62, 66, 69, 74], D(1.5), .14, 110)
bar(2, 'D'); bar(6, 'C', c1=8.6); note(3, [62, 67, 71, 74, 79], D(9), .3, 116); note(1, 43, D(9), .4, 112); bar(10, 'G', c1=12.9); note(3, [57, 61, 64, 69], D(12), .2, 100); note(3, [50, 57, 62, 66, 69, 74], D(13.3), .5, 112); note(1, 38, D(13.3), .5, 112)
bar(14, 'D', L=2); bar(16, 'A', L=2, brass=False); [note(3, [61+i, 64+i, 69+i], D(16+i*.5), .14, 92+i*6) for i in range(4)]; [note(2, [69+i*2, 73+i*2], D(16+i*.5), .24, 84+i*6) for i in range(4)]
note(3, [50, 57, 62, 66, 69, 74], D(18), .45, 120); note(2, [62, 66, 69, 74, 78], D(18), .4, 80); note(1, 38, D(18), .5, 112)
for q, p in ((20, 38), (20.75, 41), (21, 43), (21.5, 44), (22, 45), (22.75, 48), (23, 50)): note(1, p, D(q), .2, 96); note(0, p+12, D(q), .14, 78)
note(3, [62, 66, 69, 72, 78], D(24), .32, 104); note(7, [86, 93], D(24), .5, 84)
for a, c, L in ((25, 'D', 3), (28, 'G', 3)): bar(a, c, .72, L, False)
for i, p in enumerate((62, 67, 71, 74, 79, 83)): note(4, p, D(28)+i*.06, .9, 78)
for a, c, L in ((31, 'D', 4), (35, 'C', 4), (39, 'G', 2), (41, 'A', 2)): bar(a, c, .80, L, a < 35)
note(3, [50, 57, 62, 66, 69, 74], D(43), .8, 120); note(2, [38, 50, 62, 66, 69, 74, 78], D(43), 1.0, 96); note(1, 38, D(43), .9, 114); note(7, [86, 90, 93], D(43)+.05, .8, 84)
for t, v in ((D0, 124), (D(2), 84), (D(6), 84), (D(10), 78), (D(14), 88), (D(18), 112), (D(25), 84), (D(31), 104), (D(43), 122)): note(9, 49, t, 1.5, v)
for t in (D(9), D(13.3)): note(9, 55, t, .6, 92)
for a, c in ((2, 8.5), (10, 13.25), (14, 18), (31, 42.5)): [note(9, 54, D(n), .08, 52 if (n*2) % 2 else 40) for n in np.arange(a, c, .5)]
tr = mido.MidiTrack(); M.tracks.append(tr); ev.sort(key=lambda x: x[:2]); last = 0
for t, _, m in ev: tr.append(m.copy(time=t-last)); last = t
M.save(f'{WD}/m.mid'); subprocess.run(['fluidsynth', '-ni', '-g', '.7', '-r', str(SR), '-R', '0', '-C', '0', '-F', f'{WD}/m.wav', FONT, f'{WD}/m.mid'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
m, _ = sf.read(f'{WD}/m.wav'); m = m[:len(bus['mus'])]; bus['mus'][:len(m)] += m*1.5
# ---- voices
def vo(name, t, level=.115, pan=0., k='voice', bright=.28):
    a, sr = sf.read(f'vo/{name}.wav'); a = np.interp(np.arange(0, len(a)-1, sr/SR), np.arange(len(a)), a); a = hp(a, 90); a += bright*bp(a, 2400, 5600); act = np.abs(a) > .1*np.abs(a).max(); a *= level/np.sqrt(np.mean(a[act]**2)); env = np.sqrt(lfilter([1-np.exp(-1/(.03*SR))], [1, -np.exp(-1/(.03*SR))], a*a)); env = np.maximum(env, np.roll(env, -int(.02*SR))); a /= (1+(env/level)**2)**.25; put(k, a, t, 1.19, pan); return t+len(a)/SR
pn = {'wake': .22, 'ram': .22, 'hampers': .22, 'whoa': .22, 'huh': -.2, 'already': -.05, 'sec': -.08, 'hello': -.05, 'easy': -.14}
for n, t in Z['vo'].items(): print(n, round(t, 2), '->', round(vo(n, t, .155 if n == 'g5' else .142 if n[0] == 'g' else dict(whoa=.178, already=.158, easy=.172, huh=.16).get(n, .145), pn.get(n, 0)), 2), end=' | ')
print()
for w, n in (('pick', 2), ('pack', 6), ('ribbon', 10), ('repeat', 14)): vo('lead_'+w, D(n)+.03, .19, 0, 'voice', .5); [vo(f'{w}{i}', D(n)+.02+rng.uniform(0, .018), .062 if i < 4 else .05, -.75+.21*i, 'crowd', .2) for i in range(8)]
for n in (1.5, 5, 13.3, 18, 31, 43): [vo(f'hey{i}', D(n)-.02+rng.uniform(0, .02), .034, -.8+.2*i, 'crowd') for i in range(9)]
# ---- mix
ir = T(1.0); IR = np.stack([hp(nz(ir), 280)*np.exp(-ir/.19) for _ in range(2)], 1); IR /= np.sqrt((IR**2).sum(0))
wet = lambda x, g: x+g*np.stack([fftconvolve(x[:, c], IR[:, c])[:len(x)] for c in (0, 1)], 1)
bus['mus'][int(0*SR):int((B(20)-.02)*SR)] *= 1.55
for k in ('mus', 'drum'): bus[k][int((VT['g3']-.05)*SR):int((VT['g5']+1.5)*SR)] *= .78
vb = bus['voice']*1.35; en = np.abs(vb).max(1); en = lfilter([1-np.exp(-1/(.02*SR))], [1, -np.exp(-1/(.02*SR))], en)
gate = np.clip(lfilter([1-np.exp(-1/(.10*SR))], [1, -np.exp(-1/(.10*SR))], (en > .012).astype(float)), 0, 1)[:, None]
lev = dict(fx=.52, drum=.50, mus=.50, crowd=1.55); duck = dict(fx=.35, drum=.66, mus=.70, crowd=.3); mix = wet(vb, .07); parts = {'voice': mix.copy()}
for k in ('fx', 'drum', 'mus', 'crowd'): parts[k] = wet(bus[k], dict(fx=.15, drum=.10, mus=.16, crowd=.14)[k])*lev[k]*(1-duck[k]*gate); mix = mix+parts[k]
mix = mix[:N]*.7; mix[-int(.35*SR):] *= np.linspace(1, 0, int(.35*SR))[:, None]**1.5; sf.write(OUT, mix, SR, subtype='PCM_24')
db = lambda x: round(float(20*np.log10(np.sqrt(np.mean(x**2))+1e-9)), 1); sp = lambda x: db(bp(x[:, 0], 350, 4500))
for nm, t in Z['vo'].items(): i = int(t*SR); j = i+int(sf.info(f'vo/{nm}.wav').duration*SR); rest = sum(parts[k][i:j] for k in ('fx', 'drum', 'mus', 'crowd')); print(f'{nm}: voice over the rest in the speech band {sp(parts["voice"][i:j])-sp(rest):+.1f} dB', end=' | ')
print(); print('sections:', {nm: db(mix[int(a*SR):int(c*SR)]) for nm, a, c in (('start', 0, B(6)), ('lanterns', B(6), B(8)), ('phone', B(15), D0-.1), ('drop', D0, D(2)), ('montage', D(2), D(18)), ('reveal', D(18), D(25)), ('tagline', D(25), D(31)), ('end', D(31), END-.4))})
