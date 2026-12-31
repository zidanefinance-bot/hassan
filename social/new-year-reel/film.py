"""Night turning into morning. usage: film.py <textdir> <out.mp4> <first> <last>   or   film.py <textdir> still <sec> <png> ..."""
import sys, numpy as np, cv2, subprocess
cv2.setNumThreads(1)
W, H, FPS, DUR = 1080, 1920, 30, 27.0      # DUR is scene time; the film runs 22 s
T = sys.argv[1]; hx = lambda h: np.array([int(h[i:i+2], 16)/255 for i in (1, 3, 5)], np.float32)**2.2
sm = lambda a, b, x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a), 0, 1))
def fbm(h, w, seed, base, octs=6, ax=1.0, gain=.52):
    """tileable in x"""
    r = np.random.default_rng(seed); o = np.zeros((h, w), np.float32); a = 1
    for k in range(octs):
        n = base*2**k; m = max(2, int(n*h/w*ax)); g = r.random((m+3, n)).astype(np.float32); g = np.concatenate([g[:, -2:], g, g[:, :2]], 1)
        cw = w/n; o += a*cv2.resize(g, (int(round(cw*(n+4))), int(h*(m+3)/m)), interpolation=cv2.INTER_CUBIC)[:h, int(round(cw*2)):int(round(cw*2))+w]; a *= gain
    return (o-o.min())/(o.max()-o.min())
SW, SH = 540, 960                                       # sky is soft: work at half size
cl1, cl2, mi = fbm(SH, 2160, 3, 5, 7, 3.4), fbm(SH, 2160, 8, 9, 7, 4.2), fbm(420, 2160, 5, 7, 6, 5)
yy, xx = np.mgrid[0:SH, 0:SW].astype(np.float32); y = yy/SH; x = xx/SW
rng = np.random.default_rng(2); ST = [(rng.integers(0, W), int(rng.random()**1.3*1050), rng.random()**4, rng.random()*6.28) for _ in range(420)]
KEY = [(0.0, '#04060f', '#0a1024', '#161d38', '#262c4a'), (.35, '#070c1e', '#141d3c', '#33355a', '#7a4f62'),
       (.62, '#0d1834', '#2a3159', '#7a5570', '#e0835f'), (1.0, '#1b3560', '#52557f', '#c07a72', '#ffc27a')]
def sky(p):
    for a, b in zip(KEY, KEY[1:]):
        if p <= b[0]: break
    k = (p-a[0])/(b[0]-a[0]); c = [hx(u)*(1-k)+hx(v)*k for u, v in zip(a[1:], b[1:])]; o = np.zeros((SH, SW, 3), np.float32)
    for c0, c1, y0, y1 in ((c[0], c[1], 0, .30), (c[1], c[2], .30, .52), (c[2], c[3], .52, .67)):
        t = sm(y0, y1, y)[..., None]; o = c0*(1-t)+c1*t if y0 == 0 else o*(1-t)+c1*t
    return o, c
def ridge(seed, base, amp, rough):
    r = np.random.default_rng(seed); X = np.arange(2400)/2400; o = np.zeros(2400)
    for k in range(9): f = 2**k*1.35; o += amp*rough**k*np.interp(X*f*2+r.random()*9, np.arange(1600), r.random(1600)*2-1) if k > 3 else amp*rough**k*np.sin(X*f*6.283+r.random()*6.283)
    return base+cv2.GaussianBlur(o.astype(np.float32)[None], (0, 0), 2.2)[0]
RG = [(ridge(21, 1235, 34, .50), .80, 1.02), (ridge(34, 1325, 50, .52), .60, 1.04), (ridge(47, 1440, 62, .53), .38, 1.07), (ridge(58, 1585, 74, .54), .17, 1.11), (ridge(66, 1765, 70, .55), .03, 1.17)]
Y = np.arange(H, dtype=np.float32)[:, None]
TX = []
for i in range(6):
    im = cv2.imread(f'{T}/t{i}.png', -1).astype(np.float32)/255; TX.append(im[..., 3])
CUE = [(-.6, 3.35, .8), (3.7, 7.0, .9), (7.3, 10.6, .9), (10.9, 14.1, .9), (14.4, 99, 1.2), (16.6, 99, 1.4)]
G = [np.random.default_rng(i).normal(0, .011, (H, W, 1)).astype(np.float32) for i in range(6)]
def frame(n):
    clock = n/FPS; t = min(clock*1.25, 27.0); p = float(np.interp(t, [0, 3.6, 10.8, 18, 22, 27], [.0, .10, .44, .84, .96, 1.0])); s, c = sky(p); hor = c[3]
    sx, sy = .5, float(np.interp(t, [0, 9.5, 18, 27], [.80, .705, .622, .592])); on = sm(9.0, 18.5, t)
    d2 = ((x-sx)*.5625)**2+(y-sy)**2; pre = sm(1.0, 11, t)
    s = s+hx('#ff9a5a')*pre*.55*np.exp(-(((x-sx)/.62)**2+((y-.665)/.085)**2))[..., None]
    s = s+hx('#ffb56b')*(.85*on)*np.exp(-d2/.030)[..., None]+hx('#ffe2b0')*(1.1*on)*np.exp(-d2/.0035)[..., None]
    # clouds: catch the light from below as the sun nears
    for tex, v, lo, hi, a in ((cl1, 5.0, .50, .80, .85), (cl2, 9.0, .52, .82, .65)):
        o = t*v; i = int(o); f = o-i; q = (np.take(tex, np.arange(i, i+SW) % 2160, 1)*(1-f)+np.take(tex, np.arange(i+1, i+SW+1) % 2160, 1)*f)
        q = sm(lo, hi, q)*sm(.02, .20, y)*(1-sm(.60, .70, y))*a; near = np.exp(-(((x-sx)/.75)**2+((y-sy)/.30)**2)); lit = hx('#ff9d6e')*(.10+1.0*near[..., None])*pre+hx('#46507a')*(.10+.25*p)
        s = s*(1-q[..., None]*.62)+lit*q[..., None]*.72
    im = cv2.resize(s, (W, H), interpolation=cv2.INTER_CUBIC)
    stars = np.zeros((H, W), np.float32); vis = 1-sm(3, 9.5, t)
    if vis > 0:
        for a, b, m, ph in ST: stars[b, a] = (.25+m*1.5)*(.75+.25*np.sin(t*1.7+ph))
        im += (cv2.GaussianBlur(stars, (0, 0), 1.05)*5*vis)[..., None]*hx('#e8ecff')
    r = 47+5*on; yy2, xx2 = np.ogrid[0:H, 0:W]; dist = np.sqrt((xx2-sx*W)**2+(yy2-sy*H)**2); disc = np.clip((r-dist)/1.5+.5, 0, 1)*sm(8.5, 11, t); im = im*(1-disc[..., None])+hx('#fff3d6')*1.5*disc[..., None]
    z = 1+.05*t/DUR
    for k, (h, far, par) in enumerate(RG):              # hills, back to front, with drifting mist in the valleys
        zz = 1+(z-1)*par*2.2; xs = (np.arange(W)-W/2)/zz+1200+t*(1.2+k*1.5); top = np.interp(xs, np.arange(2400), h); top = 1300+(top-1300)*zz
        m = np.clip(Y-top[None]+.5, 0, 1); dep = np.clip((Y-top[None])/250, 0, 1); haze = (hor*.55+c[2]*.45)
        base = hx('#03050c')*(1-far)+haze*far*.62; mist = haze*(.30+.42*far)+hx('#ffb070')*.10*on*far
        o = int(t*(7+k*5))+k*300; q = cv2.resize(np.take(mi[(k*60) % 180:(k*60) % 180+240], np.arange(o, o+540) % 2160, 1), (W, H), interpolation=cv2.INTER_LINEAR)
        col = base[None, None]*(1-dep[..., None]*.0)+mist*(dep*(.45+.9*q)*(.95-.55*k/4))[..., None]
        rim = np.exp(-((Y-top[None])/5)**2)*np.exp(-((np.arange(W)[None]-sx*W)/300)**2)*on*far
        im = im*(1-m[..., None])+(col+hx('#ffc890')*(rim*.55)[..., None])*m[..., None]
    b = cv2.GaussianBlur(cv2.resize(np.clip(im-.55, 0, 2), (270, 480), interpolation=cv2.INTER_AREA), (0, 0), 13); im += cv2.resize(b, (W, H))*.55
    im *= (1-.42*np.clip(((np.arange(W)[None]/W-.5)**2*1.5+(Y/H-.5)**2*1.15), 0, 1))[..., None]
    im = 1-np.exp(-im*1.35); 
    sh = 1-.30*np.exp(-((Y/H-.36)/.13)**2)*sm(9, 18, t); im *= sh[..., None]      # keeps the words readable once it is bright
    im = np.clip(im, 0, 1)**(1/2.2)
    for a, (t0, t1, fd) in zip(TX, CUE):
        if not t0 <= clock < t1: continue
        i = sm(t0, t0+fd, clock); o = i*(1-sm(t1-.6, t1, clock)); bl = (1-i)*9; a2 = a if bl < .3 else cv2.GaussianBlur(a, (0, 0), bl)
        dy = (1-i)*22; a2 = cv2.warpAffine(a2, np.float32([[1, 0, 0], [0, 1, dy]]), (W, H)); sd = cv2.GaussianBlur(a, (0, 0), 22)*o*.55
        im = im*(1-np.clip(sd*.6, 0, .5)[..., None]); im = im*(1-(a2*o)[..., None])+np.array([.984, .961, .918], np.float32)*(a2*o)[..., None]
    im = im+G[n % 6]*(.6+.4*(1-p)); im *= 1-sm(21.3, 21.97, clock)
    return (np.clip(im, 0, 1)*255+.5).astype('uint8')
if sys.argv[2] == 'still':
    for s in sys.argv[4:]: cv2.imwrite(f'{sys.argv[3]}/s{float(s):05.1f}.png', frame(int(float(s)*FPS))[..., ::-1])
else:
    a, b = int(sys.argv[3]), int(sys.argv[4]); e = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10', '-pix_fmt', 'yuv420p', sys.argv[2]], stdin=subprocess.PIPE)
    for n in range(a, b): e.stdin.write(frame(n).tobytes())
    e.stdin.close(); e.wait()
