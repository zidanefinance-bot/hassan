"""Sound for "Dear 6.": voice, tip-toe pizzicato, the drop, then dhol. All original. usage: audio.py <soundfont.sf2> <workdir> <out.wav>"""
import sys, subprocess, numpy as np, soundfile as sf, mido
from scipy.signal import butter, sosfilt, lfilter, fftconvolve
FONT, WD, OUT = sys.argv[1:4]; SR = 48000; b = 60/104; S0 = 11.75; B = lambda n: S0+n*b; END = 23.0; N = int(END*SR); rng = np.random.default_rng(6); T = lambda d: np.arange(int(d*SR))/SR; PI = np.pi
bus = {k: np.zeros((N+4*SR, 2)) for k in ('voice', 'fx', 'dhol', 'mus')}
def put(k, x, t, g=1., pan=0.):
    i = max(0, int(t*SR)); bus[k][i:i+len(x)] += np.stack([x*np.cos((pan+1)*PI/4), x*np.sin((pan+1)*PI/4)], 1)*g*1.414
bp = lambda x, lo, hi: sosfilt(butter(2, [lo, hi], 'band', fs=SR, output='sos'), x); hp = lambda x, f: sosfilt(butter(2, f, 'high', fs=SR, output='sos'), x); lp = lambda x, f: sosfilt(butter(2, f, 'low', fs=SR, output='sos'), x)
nz = lambda t: rng.standard_normal(len(t)); tone = lambda f: np.sin(2*PI*np.cumsum(f)/SR)
# ---- instruments
def dha(f=60, d=.55): t = T(d); w = f+95*np.exp(-t/.018)+9*np.exp(-t/.12); x = tone(w)*np.exp(-t/.17)+.35*tone(1.59*w)*np.exp(-t/.07)+.5*bp(nz(t), 200, 1800)*np.exp(-t/.012); return np.tanh(1.8*x)
def tak(d=.16): t = T(d); return np.tanh(1.5*(.9*bp(nz(t), 1800, 7500)*np.exp(-t/.016)+.5*np.sin(2*PI*415*t)*np.exp(-t/.035)+.35*np.sin(2*PI*655*t)*np.exp(-t/.028)+.2*np.sin(2*PI*1010*t)*np.exp(-t/.02)))
def clap(): t = T(.22); e = sum(np.exp(-np.clip(t-o, 0, None)/.008)*(t >= o) for o in (0, .011, .023))+.6*np.exp(-np.clip(t-.034, 0, None)/.06)*(t >= .034); return bp(nz(t), 900, 3800)*e
def pluck(m, d=.42): f = 440*2**((m-69)/12); n = round(SR/f-.5); x = np.zeros(int(d*SR)); x[:n] = rng.uniform(-1, 1, n); a = np.zeros(n+2); a[0] = 1; a[n] = -.4975; a[n+1] = -.4975; y = lfilter([1], a, x); return bp(y, 700, 6500)*np.exp(-T(d)[:len(y)]/.16)
def blip(f0, f1, d=.09): t = T(d); return tone(np.geomspace(f0, f1, len(t)))*np.sin(PI*np.clip(t/d, 0, 1))**.6
def whoosh(d, lo=500, hi=3500): t = T(d); u = t/d; x = nz(t); return (bp(x, lo, lo*3)*(1-u)+bp(x, hi/2, hi*1.6)*u)*np.sin(PI*u)**2
def boom(d=2.0): t = T(d); return np.tanh(2.2*(tone(30+95*np.exp(-t/.09))*np.exp(-t/.5)+.55*lp(nz(t), 900)*np.exp(-t/.07)+.3*bp(nz(t), 1500, 6000)*np.exp(-t/.03)))
def boing(d=.5): t = T(d); return tone(190+120*np.exp(-t/.05)+38*np.sin(2*PI*17*t)*np.exp(-t/.2))*np.exp(-t/.15)
# ---- effects, timed to the picture
for t in (1.42, 11.12, B(7.33)): put('fx', blip(420, 980), t, .16, .3)
t = T(.5); put('fx', lp(np.sign(tone(np.linspace(95, 210, len(t)))), 700)*np.sin(PI*t/.5)**.7, 2.92, .17)                       # it puffs up
put('fx', boom(1.0), 4.36, .34); [put('fx', boing(.35), 4.40+i*.03, .10, -.5+.3*i) for i in range(3)]                              # the stomp
for i, t0 in enumerate(np.arange(9.75, S0-.3, b/2)): put('fx', bp(nz(T(.03)), 1800 if i % 2 else 2500, 5200)*np.exp(-T(.03)/.004), t0, .55+.06*i)  # clock
t = T(.82); u = t/.82; put('fx', (tone(np.geomspace(1750, 420, len(t))*(1+.012*np.sin(2*PI*7*t)))+.12*bp(nz(t), 900, 4000))*u**1.3*np.clip((.82-t)/.02, 0, 1), S0-.84, .20)  # something is falling
put('fx', boom(), S0, 1.25); put('fx', whoosh(.5), S0+.02, .5, .4); put('fx', whoosh(.5), S0+.36, .35, -.3); put('fx', whoosh(.45), B(3), .30, -.4); put('fx', whoosh(.45), B(3.75), .28, .2)
for n, p in ((4, -.3), (5, .3)): put('fx', boom(.5), B(n), .38, p); put('fx', blip(300, 620, .12), B(n), .12, p)
put('fx', whoosh(.4, 700, 2500), B(6.35), .35); put('fx', boom(.7), B(7), .5, -.2); put('fx', boing(.6), B(7)+.02, .22, -.2); put('fx', whoosh(.55), B(11), .5, -.4); put('fx', boom(1.), B(11), .55); put('fx', boom(2.), B(17), .8)
# ---- dhol: dagga (bass) and tilli (cane), swung in threes
hum = lambda: rng.normal(0, .003)
def groove(a, c, g=1.):
    for n in range(int(a*3), int(c*3)):
        k = (n-int(a*3)) % 12; at = B(n/3)+hum(); fill = n >= c*3-3 and c-a >= 6
        if k in (0, 5, 6, 11): put('dhol', dha(58 if k in (0, 6) else 66), at, g*(.62 if k in (0, 6) else .46), -.12)
        if k in (0, 2, 3, 5, 6, 8, 9, 11) or fill: put('dhol', tak(), at, g*(.42 if k in (3, 9) else .24)*rng.uniform(.85, 1.1), .22)
        if k in (3, 9): put('dhol', clap(), at, g*.30, -.35); put('dhol', clap(), at+.009, g*.24, .4)
def roll(a, c, g0, g1, d=6):
    m = int(round((c-a)*d))
    for i in range(m): put('dhol', tak(), B(a+i/d)+hum(), g0+(g1-g0)*i/m, .22)
put('dhol', dha(46, .9), S0, .9); roll(.5, 1, .12, .4); groove(1, 7); roll(10, 11, .06, .42); [put('dhol', dha(66), B(10+i/3), .2+.1*i) for i in range(3)]; groove(11, 17); put('dhol', dha(50, .9), B(17), .95); put('dhol', tak(), B(17), .5)
for i in range(7, 11): put('dhol', clap(), B(i+.5), .14, .3)
RA, RB = [74, 74, 78, 74, 81, 78, 74, 76], [74, 74, 78, 74, 71, 74, 76, 74]                                                          # tumbi-style riff
for a, c in ((1, 7), (11, 17)):
    for q in range(a, c):
        for h in (0, 1): j = (q-a)*2+h; put('mus', pluck((RA if j//8 % 2 == 0 else RB)[j % 8]), B(q+h*2/3)+hum(), .34 if h == 0 else .25, .35)
# ---- orchestra (General MIDI)
M = mido.MidiFile(ticks_per_beat=480); ev = []; tick = lambda s: int(round(s*960))
def note(ch, ps, t, d, v): [ev.extend([(tick(t), 1, mido.Message('note_on', channel=ch, note=p, velocity=int(v))), (tick(t+d), 0, mido.Message('note_off', channel=ch, note=p))]) for p in np.atleast_1d(ps).tolist()]
for ch, pr, vol in ((0, 45, 112), (1, 33, 100), (2, 48, 84), (3, 61, 92), (4, 0, 92), (5, 9, 84), (6, 44, 100)): ev += [(0, 0, mido.Message('program_change', channel=ch, program=pr)), (0, 0, mido.Message('control_change', channel=ch, control=7, value=vol))]
e = b/2; low = [50, 0, 0, 0, 45, 0, 0, 0, 49, 0, 0, 0, 45, 0, 0, 0]; up = [0, 0, [57, 62, 65], 0, 0, 0, [57, 62, 65], 0, 0, 0, [57, 61, 64], 0, 0, 0, [57, 61, 64], 0]; hi = [0, 0, 0, 0, 0, 74, 76, 77, 0, 0, 0, 0, 76, 0, 73, 0]
for i in range(23):
    k = i % 16; t = i*e
    if low[k]: note(0, low[k], t, .2, 98); note(1, low[k]-12, t, .25, 66)
    if up[k]: note(0, up[k], t, .15, 74)
    if hi[k]: note(0, hi[k], t, .15, 80)
note(2, [43, 55, 59, 62, 67], 6.72, 1.45, 66); note(2, [42, 57, 62, 66, 69], 8.15, .95, 72); note(2, [38, 50, 57, 62, 66, 74], 9.08, .75, 70)
for i, p in enumerate((59, 62, 67, 71)): note(4, p, 6.75+i*e, .9, 58)
for i, p in enumerate((62, 66, 69, 74, 78)): note(4, p, 8.2+i*e, 1.1, 64+i*2)
note(6, [38, 45, 51], 10.35, 1.38, 104)
for i in range(29): ev.append((tick(10.3+i*.05), 0, mido.Message('control_change', channel=6, control=11, value=18+int(i*3.7))))
CH = {'D': (38, [62, 66, 69, 74]), 'G': (43, [62, 67, 71, 74]), 'A': (45, [61, 64, 69, 73])}
for a, seq in ((1, 'DGA'), (11, 'DGA')):
    for i, c in enumerate(seq):
        r, ch = CH[c]
        for q in (0, 1): t = a+i*2+q; note(1, r, B(t), .26, 104); note(1, r+(12 if q else 0), B(t+2/3), .13, 88)
        note(3, ch, B(a+i*2), .20, 100); note(3, ch, B(a+i*2+2/3), .12, 78); note(3, ch, B(a+i*2+5/3), .13, 92); note(2, ch, B(a+i*2), 2*b*.96, 64)
for i in range(7, 11): note(0, [50, 45, 50, 45][i-7], B(i), .2, 84); note(0, [62, 66, 69], B(i+.5), .15, 62)
note(3, [50, 62, 66, 69, 74], S0, .5, 118); note(3, [50, 57, 62, 66, 69, 74], B(17), .9, 116); note(2, [38, 50, 62, 66, 69, 74], B(17), 1.35, 86); note(1, 38, B(17), 1.2, 108)
for i, p in enumerate((86, 90, 93, 98)): note(5, p, 19.27+i*.07, .8, 78)
for t, v in ((S0, 122), (B(1), 84), (B(5), 78), (B(11), 112), (B(17), 122)): note(9, 49, t, 1.5, v)
for a, c in ((1, 7), (11, 17)): [note(9, 54, B(n/3), .08, 58 if n % 3 else 44) for n in range(a*3, c*3) if n % 3 != 1]
tr = mido.MidiTrack(); M.tracks.append(tr); ev.sort(key=lambda x: x[:2]); last = 0
for t, _, m in ev: tr.append(m.copy(time=t-last)); last = t
M.save(f'{WD}/m.mid'); subprocess.run(['fluidsynth', '-ni', '-g', '.7', '-r', str(SR), '-R', '0', '-C', '0', '-F', f'{WD}/m.wav', FONT, f'{WD}/m.mid'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
m, _ = sf.read(f'{WD}/m.wav'); m = m[:len(bus['mus'])]; bus['mus'][:len(m)] += m*1.5
# ---- voices
def vo(name, t, level=.115, pan=0., k='voice', wide=False):
    a, sr = sf.read(f'vo/{name}.wav'); a = np.interp(np.arange(0, len(a)-1, sr/SR), np.arange(len(a)), a); a = hp(a, 85); a += .28*bp(a, 2400, 5600); act = np.abs(a) > .02*np.abs(a).max()*5; a *= level/np.sqrt(np.mean(a[act]**2)); env = np.sqrt(lfilter([1-np.exp(-1/(.03*SR))], [1, -np.exp(-1/(.03*SR))], a*a)); env = np.maximum(env, np.roll(env, -int(.02*SR))); a /= (1+(env/level)**2)**.25; put(k, a, t, 1.19*(.80 if t < S0 else 1.12), pan); return t+len(a)/SR
for n, t in (('0', .10), ('1', 2.08), ('2', 4.05), ('3', 5.45), ('4', 6.80), ('5', 8.20), ('6', 9.75), ('7', B(1)), ('8', B(11)+.02)): print(n, round(t, 2), '->', round(vo(n, t), 2))
print('me', vo('me', 1.42, .10, .15), 'uhoh', vo('uhoh', 11.14, .11, .1), 'see', vo('see', 15.98, .115, -.1))
for t in (B(5), B(6), B(17)): [vo(f'hey{i}', t-.03+rng.uniform(0, .025), .035, -.8+.2*i, 'fx') for i in range(9)]
# ---- mix
ir = T(1.1); IR = np.stack([hp(nz(ir), 260)*np.exp(-ir/.21) for _ in range(2)], 1); IR /= np.sqrt((IR**2).sum(0))
wet = lambda x, g: x+g*np.stack([fftconvolve(x[:, c], IR[:, c])[:len(x)] for c in (0, 1)], 1)
for t0, t1, g in ((0, 6.6, 1.5), (6.6, 9.72, 3.4)): bus['mus'][int(t0*SR):int(t1*SR)] *= g
v = bus['voice']*1.35; en = np.abs(v).max(1); en = lfilter([1-np.exp(-1/(.02*SR))], [1, -np.exp(-1/(.02*SR))], en)
gate = np.clip(lfilter([1-np.exp(-1/(.11*SR))], [1, -np.exp(-1/(.11*SR))], (en > .012).astype(float)), 0, 1)[:, None]
lev = dict(fx=.50, dhol=.62, mus=.50); duck = dict(fx=.35, dhol=.79, mus=.73); mix = wet(v, .07); parts = {'voice': mix.copy()}
for k in ('fx', 'dhol', 'mus'): parts[k] = wet(bus[k], dict(fx=.16, dhol=.13, mus=.18)[k])*lev[k]*(1-duck[k]*gate); mix = mix+parts[k]
mix = mix[:N]*.7; mix[-int(.5*SR):] *= np.linspace(1, 0, int(.5*SR))[:, None]**1.5; sf.write(OUT, mix, SR, subtype='PCM_24')
db = lambda x: round(float(20*np.log10(np.sqrt(np.mean(x**2))+1e-9)), 1)
for nm, a, c in (('dear', .1, 1.4), ('tested', 4.05, 5.2), ('thank', 8.2, 9.3), ('2027', B(1), 14.6), ('see', 16, 17.6), ('happy', B(11), 21.0)): i, j = int(a*SR), int(c*SR); rest = sum(parts[k][i:j] for k in ('fx', 'dhol', 'mus')); sp = lambda x: db(bp(x[:, 0], 350, 4500)); print(nm, 'voice', db(parts['voice'][i:j]), 'rest', db(rest), '| speech band', sp(parts['voice'][i:j]), sp(rest))
