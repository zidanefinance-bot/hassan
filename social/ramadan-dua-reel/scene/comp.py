"""Mixes the rendered light passes into the finished film.
python comp.py still <t> <out.jpg> [scale] | seg <k> <n> <out.mp4> | sheet <out.jpg> t t t ..."""
import sys, os, subprocess, functools, math
os.chdir(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, '.')
import numpy as np, cv2
import tl as L
from hand import pinch, pose, arm, shadow
import dua as DU
cv2.setNumThreads(1)
W, H, FPS = 1080, 1920, 30
SW, SH = 1166, 2074; U = SW / (6.2 * 1.08)
AM = (0., -1.15, 1.3); KID = [(-2.03, 1.35, .95), (0, 1.78, .95), (2.03, 1.35, .95)]
AMD = [(-.52, -1.16), (0, -.72), (.52, -1.16)]; KEND = [(-2.01, 1.33), (0, 1.78), (2.01, 1.33)]
SUN = np.array([.62, -.42]) / .70
CREAM = np.array([247, 244, 238], np.float32); INK = np.array([120, 28, 32], np.float32)
clip = lambda x, a=0., b=1.: min(b, max(a, x))
def ss(a, b, t): u = clip((t - a) / (b - a)); return u * u * (3 - 2 * u)
def io(a, b, t): u = clip((t - a) / (b - a)); return u ** 3 * (u * (6 * u - 15) + 10)
def eo(a, b, t): u = clip((t - a) / (b - a)); return 1 - (1 - u) ** 3
def sst(a, b, x): u = np.clip((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u)
def key(t, K):
    """eased keyframes [(time, value-tuple)]"""
    if t <= K[0][0]: return np.array(K[0][1], float)
    for (a, p), (b, q) in zip(K, K[1:]):
        if t <= b: return np.array(p, float) + (np.array(q, float) - np.array(p, float)) * io(a, b, t)
    return np.array(K[-1][1], float)

# ---------------------------------------------------------------- passes
def npy(f): return np.load(f'R/{f}.npy')[..., :3].astype(np.float32)
@functools.lru_cache(None)
def P(st, li):
    a = npy(f'{st}_{li}')
    if st in ('S0', 'eaten') or a.shape[0] != SH: return a
    b = P('S0', li); r = np.where(a[:, SW // 2].sum(-1) > 0)[0]; r0, r1 = r[0] + 2, r[-1] - 2; m = np.zeros(SH, np.float32); m[r0:r1] = 1
    m = np.minimum(1, np.minimum(np.clip((np.arange(SH) - r0) / 14, 0, 1), np.clip((r1 - np.arange(SH)) / 14, 0, 1)))[:, None, None].astype(np.float32); return b + (a - b) * m
@functools.lru_cache(None)
def ONE(li): a = npy(f'one_{li}') if os.path.exists(f'R/one_{li}.npy') else np.load('o_a.npy')[..., :3].astype(np.float32); return cv2.resize(a, (SW, SH), interpolation=cv2.INTER_AREA)
@functools.lru_cache(None)
def FE(li): return npy(f'feast_{li}')
YY, XX = np.mgrid[0:SH, 0:SW].astype(np.float32)
def s2w(cy=.55): return (XX - SW / 2) / U, cy - (YY - SH / 2) / U
def w2p(x, y, cy=.55): return SW / 2 + x * U, SH / 2 - (y - cy) * U

# ---------------------------------------------------------------- light through a carved window
@functools.lru_cache(None)
def window():
    """light that has come through an arched jaali, laid along the sun, in table units (16 x 20)"""
    n = 60.; w, h = 26., 26.; y, x = np.mgrid[0:int(h * n), 0:int(w * n)].astype(np.float32); x = x / n - w / 2; y = h / 2 - y / n
    e2 = np.array([.828, -.561]); e1 = np.array([.561, .828]); s = x * e1[0] + y * e1[1]; v = -(x * e2[0] + y * e2[1])
    c = 1.55; a, b = (s / c + .5) % 1 - .5, (v / (c * 1.12) + .5) % 1 - .5; d1 = np.maximum(abs(a), abs(b)); d2 = np.maximum(abs(a + b), abs(a - b)) / 1.4142; st = np.minimum(d1, d2) < .345; aa, bb = (s / c) % 1 - .5, (v / (c * 1.12)) % 1 - .5; st |= (abs(aa) + abs(bb)) < .17
    hw, top, bot = 3.55, 3.1, -5.2; inside = (abs(s) < hw) & (v > bot) & ((v < top) | (((s / hw) ** 2 + ((v - top) / 3.4) ** 2) < 1)); m = np.where(inside, np.where(st, 1., .50), .0).astype(np.float32); m = cv2.GaussianBlur(m, (0, 0), .062 * n); return m, n, w, h
def gobo(dx, dy, cy=.55, floor=.30, soft=1.):
    m, n, w, h = window(); k = n / U
    A = np.array([[k, 0, (0 - SW / 2) * k + (w / 2 - dx) * n], [0, k, (0 - SH / 2) * k + (h / 2 - cy + dy) * n]], np.float32); g = cv2.warpAffine(m, A, (SW, SH), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderValue=0)
    return floor + (1 - floor) * g

# ---------------------------------------------------------------- tone
_x = np.linspace(0, 1, 4096) ** 2 * 6 * .62; _y = _x * (2.51 * _x + .03) / (_x * (2.43 * _x + .59) + .14); LUT = (np.clip(_y, 0, 1) ** (1 / 2.2) * 255).astype(np.float32)
def tone(x):
    # a little glow around the brightest things
    s = cv2.resize(x, None, fx=.125, fy=.125, interpolation=cv2.INTER_AREA); s = np.maximum(s - .85, 0); s = cv2.GaussianBlur(s, (0, 0), 7) * .55 + cv2.GaussianBlur(s, (0, 0), 22) * .45; x = x + cv2.resize(s, (x.shape[1], x.shape[0])) * np.array([.42, .30, .20], np.float32)
    return LUT[(np.sqrt(np.clip(x, 0, 6) * (1 / 6)) * 4095).astype(np.int32)]
def night(x, k):
    """drain the red towards moonlight"""
    if k <= 0: return x
    l = x @ np.array([.40, .45, .15], np.float32); return x * (1 - .80 * k) + (l[..., None] * np.array([.50, .74, 1.36], np.float32)) * (.80 * k)
def cam(img, x, y, z, cy=.55, roll=0., free=False):
    """x,y table point placed at the centre of the frame, z zoom"""
    px, py = w2p(x, y, cy); lim = lambda c, half, full: min(max(c, half), full - half) if full > 2 * half else full / 2
    if not free: px = lim(px, W / 2 / z, img.shape[1]); py = lim(py, H / 2 / z, img.shape[0])
    c, s = math.cos(roll) / z, math.sin(roll) / z
    A = np.array([[c, -s, px - c * W / 2 + s * H / 2], [s, c, py - s * W / 2 - c * H / 2]], np.float32); o = cv2.warpAffine(img, A, (W, H), flags=(cv2.INTER_CUBIC if z > 1.02 else cv2.INTER_LINEAR) | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    return o if img.dtype != np.float32 else np.clip(o, 0, 255), lambda q, r: (W / 2 + (w2p(q, r, cy)[0] - px) * z, H / 2 + (w2p(q, r, cy)[1] - py) * z)

# ---------------------------------------------------------------- words
@functools.lru_cache(None)
def tx(k):
    if k == 'logo':
        a = cv2.imread('../wm.png' if os.path.exists('../wm.png') else 'wm.png', -1); a = a[..., 3] if a.shape[2] == 4 else a[..., 0]
    else: a = cv2.imread(f'tx/{k}.png', -1)[..., 3]
    ys, xs = np.where(a > 24); p = 60; a = cv2.copyMakeBorder(a[ys.min():ys.max() + 1, xs.min():xs.max() + 1], p, p, p, p, cv2.BORDER_CONSTANT, value=0).astype(np.float32) / 255; return a
def word(img, k, cx, cy, s=1., a=1., rev=1., col=CREAM, sh=.55, wide=None):
    """ink box centred on cx,cy; s=1 is the size it was set at (logo: px width via wide); rev reveals right to left"""
    if a <= .003 or rev <= 0: return
    m = tx(k); h, w = m.shape; q = (wide / (w - 120)) if wide else .5 * s; bw, bh = int(w * q) + 4, int(h * q) + 4; x0, y0 = cx - bw / 2, cy - bh / 2; ix, iy = math.floor(x0), math.floor(y0)
    src = m if q > .5 - 1e-6 else cv2.resize(m, None, fx=q / .5 if q > .25 else q, fy=q / .5 if q > .25 else q, interpolation=cv2.INTER_AREA); r = (w * q) / src.shape[1]
    A = np.array([[1 / r, 0, (src.shape[1] - 1) / 2 - (bw / 2 - .5 + (x0 - ix)) / r], [0, 1 / r, (src.shape[0] - 1) / 2 - (bh / 2 - .5 + (y0 - iy)) / r]], np.float32); g = cv2.warpAffine(src, A, (bw + 1, bh + 1), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP)
    if rev < 1: e = (bw + 160) * (1 - rev) - 80; g = g * sst(e - 80, e + 80, np.arange(bw + 1, dtype=np.float32))[None]
    X0, Y0, X1, Y1 = max(ix, 0), max(iy, 0), min(ix + bw + 1, W), min(iy + bh + 1, H)
    if X1 <= X0 or Y1 <= Y0: return
    g = g[Y0 - iy:Y1 - iy, X0 - ix:X1 - ix]
    if sh:
        pad = 40; xa, ya, xb, yb = max(X0 - pad, 0), max(Y0 - pad, 0), min(X1 + pad, W), min(Y1 + pad, H); b = np.zeros((yb - ya, xb - xa), np.float32); b[Y0 - ya:Y1 - ya, X0 - xa:X1 - xa] = g; b = np.clip(cv2.GaussianBlur(b, (0, 0), 5) * .8 + cv2.GaussianBlur(b, (0, 0), 16) * 1.3, 0, 1); img[ya:yb, xa:xb] *= (1 - sh * a * b)[..., None]
    R = img[Y0:Y1, X0:X1]; g = (g * a)[..., None]; R += (np.asarray(col, np.float32) - R) * g
def line(img, k, y, t, t0, t1, s=1., x=W / 2, d=.75, **kw):
    """a spoken phrase: written right to left while it is said, then lets go"""
    if t < t0 - .08 or t > t1 + .5: return
    word(img, k, x, y + 7 * (1 - eo(t0 - .08, t0 + .8, t)), s, 1 - ss(t1, t1 + .45, t), eo(t0 - .08, t0 - .08 + d, t) if d else 1, **kw)
def veil(img, k, y0=0, y1=620):
    """slightly darker top so the words read on a phone"""
    if k > 0: img[y0:y1] *= (1 - k * (1 - sst(.45, 1., np.arange(y1 - y0, dtype=np.float32) / (y1 - y0))))[:, None, None]

# ---------------------------------------------------------------- food that changes plates
@functools.lru_cache(None)
def sprites(st):
    """moving pieces of a state: alpha, colour in both lights, home region on her plate"""
    m = np.load(f'R/{st}_mask.npy')[..., 0].astype(np.float32); m = np.clip(m, 0, 1); n, lab, stt, cen = cv2.connectedComponentsWithStats((m > .5).astype(np.uint8)); ids = [i for i in range(1, n) if stt[i, 4] > 150]; ids.sort(key=lambda i: cen[i][0]); reach = lambda i: np.maximum.reduce([cv2.warpAffine((lab == i).astype(np.uint8), np.array([[1, 0, SUN[0] * .26 * U * q / 6], [0, 1, -SUN[1] * .26 * U * q / 6]], np.float32), (SW, SH), flags=cv2.INTER_NEAREST) for q in range(7)]); D = np.stack([cv2.distanceTransform(1 - reach(i), cv2.DIST_L2, 5) for i in ids]); own = D.argmin(0); X, Y = s2w(); plate = ((X - AM[0]) ** 2 + (Y - AM[1]) ** 2) < 1.42 ** 2; o = []
    for q, i in enumerate(ids):
        g = cv2.GaussianBlur(((own == q) & plate).astype(np.float32), (0, 0), 1.6); a = cv2.erode(m * (lab == i), np.ones((3, 3))) ; a = cv2.GaussianBlur(a, (0, 0), .7); a *= (cv2.dilate((lab == i).astype(np.uint8), np.ones((3, 3))) > 0); x, y, w, h = stt[i, :4]; p = 6; box = (max(x - p, 0), max(y - p, 0), x + w + p, y + h + p); al = a[box[1]:box[3], box[0]:box[2]]; o.append(dict(c=cen[i], home=g, a=al, box=box, amb=P(st, 'amb')[box[1]:box[3], box[0]:box[2]], key=P(st, 'key')[box[1]:box[3], box[0]:box[2]]))
    return o
@functools.lru_cache(None)
def kidreg(i): X, Y = s2w(); return cv2.GaussianBlur((((X - KID[i][0]) ** 2 + (Y - KID[i][1]) ** 2) < (KID[i][2] * 1.12) ** 2).astype(np.float32), (0, 0), 3)
def blit(dst, src, a, x, y, s=1.):
    """add a small image at a sub-pixel place (centre), alpha a"""
    h, w = a.shape; bw, bh = int(w * s) + 3, int(h * s) + 3; x0, y0 = x - bw / 2, y - bh / 2; ix, iy = math.floor(x0), math.floor(y0); A = np.array([[1 / s, 0, (w - 1) / 2 - (bw / 2 - .5 + x0 - ix) / s], [0, 1 / s, (h - 1) / 2 - (bh / 2 - .5 + y0 - iy) / s]], np.float32); f = cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP
    a = cv2.warpAffine(a, A, (bw + 1, bh + 1), flags=f); X0, Y0, X1, Y1 = max(ix, 0), max(iy, 0), min(ix + bw + 1, dst.shape[1]), min(iy + bh + 1, dst.shape[0])
    if X1 <= X0 or Y1 <= Y0: return
    a = a[Y0 - iy:Y1 - iy, X0 - ix:X1 - ix]
    if src is None: dst[Y0:Y1, X0:X1] = np.maximum(dst[Y0:Y1, X0:X1], a); return
    s_ = cv2.warpAffine(src, A, (bw + 1, bh + 1), flags=f, borderMode=cv2.BORDER_REPLICATE)[Y0 - iy:Y1 - iy, X0 - ix:X1 - ix]; R = dst[Y0:Y1, X0:X1]; R += (s_ - R) * a[..., None]
def transfer(sa, sb, moves, kids):
    """moves: per piece (progress 0..1, lift 0..1, dx, dy in units, present 0..1 of 'landed'). returns amb,key and shadow of flying pieces"""
    amb, ke = P(sa, 'amb').copy(), P(sa, 'key').copy(); S = sprites(sa); sh = np.zeros((SH, SW), np.float32); fly = []
    gone = sum(sp['home'][1037:1660] * mv[4] for sp, mv in zip(S, moves)); there = [None] * 3
    for q, mv in enumerate(moves):
        if mv[5] > 0: there[kids[q]] = kidreg(kids[q])[560:1140] * mv[5]
    for dst, l in ((amb, 'amb'), (ke, 'key')):
        b = P(sb, l)
        if any(mv[4] > 0 for mv in moves): dst[1037:1660] += (b[1037:1660] - dst[1037:1660]) * np.clip(gone, 0, 1)[..., None]
        for g in there:
            if g is not None: dst[560:1140] += (b[560:1140] - dst[560:1140]) * g[..., None]
    for sp, (u, z, dx, dy, off, land) in zip(S, moves):
        if off > 0 and land < 1: fly.append((sp, dx, dy, z, min(off, 1 - land)))
    for sp, dx, dy, z, a in fly:
        x, y = sp['box'][0] + (sp['box'][2] - sp['box'][0]) / 2 + dx * U, sp['box'][1] + (sp['box'][3] - sp['box'][1]) / 2 - dy * U; hz = .13 + z; blit(sh, None, cv2.GaussianBlur(sp['a'], (0, 0), 1.2 + 5 * z) * a * (1 - .25 * z), x + SUN[0] * hz * U, y - SUN[1] * hz * U, 1 + .03 * z)
    return amb, ke, sh, fly
def draw(amb, ke, fly, dim=0.):
    for sp, dx, dy, z, a in fly:
        x, y = sp['box'][0] + (sp['box'][2] - sp['box'][0]) / 2 + dx * U, sp['box'][1] + (sp['box'][3] - sp['box'][1]) / 2 - dy * U; s = 1 + .07 * z; blit(amb, sp['amb'], sp['a'] * a, x, y, s); blit(ke, sp['key'] * (1 - dim), sp['a'] * a, x, y, s)

@functools.lru_cache(None)
def _lab(k):
    m = tx(k); q = .5 * 1.45; m = cv2.resize(m, None, fx=q, fy=q, interpolation=cv2.INTER_AREA); x, y = w2p(0, .487); h, w = m.shape; o = np.zeros((SH, SW), np.float32); x, y = int(round(x - w / 2)), int(round(y - h / 2)); o[y:y + h, x:x + w] = m; c = [P('S0', l)[int(w2p(0, 1.78)[1]) - 30:int(w2p(0, 1.78)[1]) + 30, SW // 2 - 30:SW // 2 + 30].mean((0, 1)) for l in ('amb', 'key')]; return o, c, y, h
def cloth_label(amb, ke, k, a):
    m, c, y, h = _lab(k); g = (m[y:y + h] * a)[..., None]
    for d, q in ((amb, c[0]), (ke, c[1])): d[y:y + h] += (q * 1.02 - d[y:y + h]) * g

# ---------------------------------------------------------------- her hand, only a shadow
@functools.lru_cache(None)
def hands():
    v, tip, b = pinch(); P0, T = arm(v); v2, t2 = pose([(.46, .46, .26), (.60, .58, .32), (.46, .64, .34), (.34, .60, .34)], b.x + np.array([-.10, -.06, -.05, -.05])); P1, _ = arm(v2); return P0, P1, T, tip
def place(P_, tip, at, yaw, pitch):
    q = (P_ - tip) * 10; B = np.stack([(0, 0, -1.), (-1., 0, 0), (0, 1., 0)]); l = q @ B.T; f = np.array([0, np.cos(pitch), -np.sin(pitch)]); n = np.array([0, -np.sin(pitch), -np.cos(pitch)]); th = np.array([-1., 0, 0]); w = l @ np.stack([f, n, th]); c, s = np.cos(yaw), np.sin(yaw); return w @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]]) + np.asarray(at)
def handshadow(x, y, z, op=0., cy=.55):
    """pinch point above table point x,y"""
    P0, P1, T, tip = hands(); V = P0 + (P1 - P0) * op; yaw = -math.atan2(-x, y + 3.6) if False else math.atan2(-x, y + 3.6); Q = place(V, tip, (x, y, z), yaw, .72)
    m = shadow(Q, T, lambda q: np.stack([SW / 2 + q[:, 0] * U, SH / 2 - (q[:, 1] - cy) * U], -1), (SH, SW), ss=1); return cv2.GaussianBlur(m, (0, 0), 2.6 + 3.2 * z)
REST = (.5, -6.6, 1.0)

# ---------------------------------------------------------------- moon on her plate
def moon(phi, tilt, c=AM, cy=.55, R=1.30, soft=.10):
    """the plate lit like a moon: phi 180 new .. 0 full"""
    X, Y = s2w(cy); x, y = (X - c[0]) / R, (Y - c[1]) / R; r2 = x * x + y * y; z = np.sqrt(np.clip(1 - r2, 0, 1)); d = math.sin(phi) * (x * math.cos(tilt) + y * math.sin(tilt)) + z * math.cos(phi); return sst(-.02, soft, d) * sst(1.02, .985, np.sqrt(r2))

# ---------------------------------------------------------------- dust in the light, grain
G = np.random.default_rng(12); DU_ = G.random((90, 6)).astype(np.float32)
DOT = {r: (lambda k: (np.exp(-((np.mgrid[-k:k + 1, -k:k + 1] ** 2).sum(0)) / (2 * r * r))).astype(np.float32))(int(3 * r) + 1) for r in (1.2, 1.8, 2.6, 4.2, 7.)}
def dust(img, t, k, col=(255, 214, 160), n=60):
    if k <= .01: return
    for i in range(n):
        a, b, c, d, e, f = DU_[i]; r = (1.2, 1.8, 2.6, 4.2, 7.)[int(c * 4.99)]; x = (a * 1300 + 26 * t * (e - .3) + 26 * math.sin(t * .5 + f * 6)) % 1300 - 110; y = (b * 2100 - t * (8 + 20 * d) + 20 * math.sin(t * .37 + a * 9)) % 2100 - 90; g = DOT[r]; q = g.shape[0] // 2; x, y = int(x), int(y)
        if q <= x < W - q and q <= y < H - q: v = k * (.35 + .65 * math.sin(t * (.6 + e) + 6 * f) ** 2) * (.55 if r < 3 else .16); img[y - q:y + q + 1, x - q:x + q + 1] += g[..., None] * np.array(col, np.float32) * v
_g = [cv2.GaussianBlur(G.standard_normal((H, W)).astype(np.float32), (0, 0), .7) * 1.75 for _ in range(6)]
_v = (lambda y, x: 1 - .20 * sst(.55, 1.25, np.sqrt(((x - W / 2) / (W * .62)) ** 2 + ((y - H / 2) / (H * .60)) ** 2)))(*np.mgrid[0:H, 0:W].astype(np.float32))[..., None].astype(np.float32)
def finish(img, i, vig=1.): return np.clip(img * (1 - vig + vig * _v) + _g[i % 6][..., None] + .5, 0, 255).astype(np.uint8)

# ================================================================ scenes
WARM = np.array([1., 1., 1.], np.float32)
def mixl(amb, ke, ka, kk, g, sh, ca=(1, 1, 1), ck=(1, 1, 1)): return amb * (np.asarray(ca, np.float32) * ka) + ke * ((g * (1 - sh)) * kk)[..., None] * np.asarray(ck, np.float32)
def hold(t, a, b): return 1. if a <= t < b else 0.

def day(t):
    """evening after evening, seen from above"""
    # daylight level: opening bloom, two passing nights, dusk before the knock
    n1, n2 = ss(L.B9 - .42, L.B9 - .02, t) * (1 - ss(L.B9 + .02, L.B9 + .46, t)), ss(L.B17 - .42, L.B17 - .02, t) * (1 - ss(L.B17 + .02, L.B17 + .46, t)); op = ss(1.75, 3.05, t); dusk = ss(13.6, 15.9, t)
    lv = op * (1 - .93 * n1) * (1 - .93 * n2); ka = .56 * lv * (1 - .66 * dusk) + .010 * (t > 3); kk = 1.02 * ss(1.95, 3.2, t) * (1 - n1) * (1 - n2) * (1 - .93 * dusk)
    q = (t - 0) * .10
    if t < L.B9: gx = -.55 + .10 * t + 2.6 * ss(L.B9 - .55, L.B9, t) ** 1.5
    elif t < L.B17: gx = -2.9 * (1 - eo(L.B9, L.B9 + .75, t)) - .35 + .16 * (t - L.B9) + 2.6 * ss(L.B17 - .55, L.B17, t) ** 1.5
    else: gx = -2.9 * (1 - eo(L.B17, L.B17 + .75, t)) - .25 + .16 * (t - L.B17)
    g = gobo(gx * .83, -gx * .56); sh = np.zeros((SH, SW), np.float32); hp = None
    fr = lambda a, b: ss(a, b, t)
    if t < L.B9:
        mv = []; keys = [(L.GIVE1[0][0] - .75, REST + (0.,))]
        for i, (a, l, d) in enumerate(L.GIVE1):
            u = io(l + .04, d - .02, t); z = .85 * math.sin(math.pi * u) ** .8 if 0 < u < 1 else 0.; dx, dy = (KEND[i][0] - AMD[i][0]) * u, (KEND[i][1] - AMD[i][1]) * u; dx += .22 * math.sin(math.pi * u) * (1 if i == 1 else 0); mv.append((u, z, dx, dy, clip((t - l) / .07), clip((t - d) / .07)))
            keys += [(a, AMD[i] + (.36, .7)), (l, AMD[i] + (.20, 0.))]
        amb, ke, fs, fly = transfer('d1a', 'd1b', mv, [0, 1, 2]) if t < 6.6 else (P('d1b', 'amb').copy(), P('d1b', 'key').copy(), sh, [])
        act = next((i for i, (a, l, d) in enumerate(L.GIVE1) if t < d), None)
        for i, (a, l, d) in enumerate(L.GIVE1):         # the hand: pick, carry, set down, go for the next
            if l <= t < d: hp = (AMD[i][0] + mv[i][2], AMD[i][1] + mv[i][3], .20 + mv[i][1], 0.); break
            nxt = L.GIVE1[i + 1] if i < 2 else None; prev = L.GIVE1[i - 1] if i else None
            if i == 0 and t < l: u = io(a - .75, l - .05, t); hp = tuple(np.array(REST) * (1 - u) + np.array(AMD[0] + (.20,)) * u) + (.8 * (1 - ss(l - .18, l, t)),); hp = (hp[0], hp[1], max(.20, hp[2]), hp[3]); break
            if nxt and d <= t < nxt[1]: u = io(d + .02, nxt[1] - .02, t); hp = (KEND[i][0] + (AMD[i + 1][0] - KEND[i][0]) * u, KEND[i][1] + (AMD[i + 1][1] - KEND[i][1]) * u, .20 + .45 * math.sin(math.pi * u), min(1, 3 * u, 3 * (1 - u)) * .8); break
            if not nxt and t >= d: u = io(d + .05, d + 1.05, t); hp = tuple(np.array(KEND[2] + (.20,)) * (1 - u) + np.array((1.4, -6.9, 1.1)) * u) + (.8 * ss(d, d + .15, t),); break
    elif t < L.B17:
        a, l, d = L.ROTI; mv = []; PC = [(140, 260), (20, 140), (-100, 20)]; PE = [(-1.98, 1.25), (.02, 1.66), (2.01, 1.25)]; S = sprites('d9a'); ordr = [0, 1, 2]
        for q_, sp in enumerate(S):
            i = q_ if q_ == 0 else q_; k = [0, 1, 2][q_]; ang = sum(PC[k]) / 2 * math.pi / 180; sx, sy = math.cos(ang) * .065, AM[1] + math.sin(ang) * .065; ex, ey = PE[k][0] - math.cos(ang) * .42, PE[k][1] - math.sin(ang) * .42; dl = [.10, 0., .20][k]; u = io(l + dl, d + dl - .12, t); mv.append((u, .8 * math.sin(math.pi * u) if 0 < u < 1 else 0., (ex - sx) * u, (ey - sy) * u, clip((t - l - dl) / .07), clip((t - d - dl + .10) / .07)))
        amb, ke, fs, fly = transfer('d9a', 'd9b', mv, [0, 1, 2]); u = io(a - .35, l + .1, t); w = io(l + .15, d + .05, t); o = io(d + .10, d + .85, t)
        p0, p1, p2 = np.array(REST), np.array((0., -1.0, .25)), np.array((.02, 1.55, .30)); p = p0 * (1 - u) + p1 * u if t < l + .1 else p1 * (1 - w) + p2 * w if t < d + .05 else p2 * (1 - o) + np.array((.9, -6.9, 1.1)) * o; hp = (p[0], p[1], p[2] + (.75 * math.sin(math.pi * w) if 0 < w < 1 else 0), .5)
    else:
        a, l, m_, d = L.LAST; e = (.20, 1.74); s0 = (0., -1.10); up = io(l, l + .45, t); go = io(m_, d, t); wob = .035 * math.sin((t - l) * 5.2) * up * (1 - go); back = -.16 * io(l + .35, m_ - .05, t) * (1 - go)     # lifts it, almost keeps it, then gives it
        x, y = s0[0] + (e[0] - s0[0]) * go + wob, s0[1] + back + (e[1] - s0[1] - 0 * back) * go; z = .46 * up * (1 - go) + .85 * math.sin(math.pi * go) ** .9 * (go < 1) if go < 1 else 0.; z = .46 * up * (1 - go) + .62 * math.sin(math.pi * go) if go < 1 else 0.
        mv = [(go, z, x - s0[0], y - s0[1], clip((t - l) / .07), clip((t - d) / .07))]; amb, ke, fs, fly = transfer('d17a', 'd17b', mv, [1]) if t < d + .3 else (P('d17b', 'amb').copy(), P('d17b', 'key').copy(), sh, [])
        if t < l: u = io(a - .45, l - .05, t); p = np.array(REST) * (1 - u) + np.array(s0 + (.20,)) * u; hp = (p[0], p[1], max(.2, p[2]), .8 * (1 - ss(l - .18, l, t)))
        elif t < d: hp = (x, y, .20 + z, 0.)
        else: u = io(d + .08, d + 1.0, t); p = np.array(e + (.20,)) * (1 - u) + np.array((.6, -6.9, 1.1)) * u; hp = (p[0], p[1], p[2], .8 * ss(d, d + .15, t))
    if hp is not None and hp[1] > -6.3: hs = handshadow(*hp); sh = np.maximum(sh, hs)
    for k, t0, t1 in (('d1', 2.75, 4.9), ('d9', L.B9 + .16, L.B17 - .32), ('d17', L.B17 + .16, 13.5)):
        if t0 < t < t1 + .4: cloth_label(amb, ke, k, ss(t0, t0 + .35, t) * (1 - ss(t1, t1 + .3, t)))
    draw(amb, ke, fly, .45); sh = np.maximum(sh, fs) if fs is not None else sh
    x = mixl(amb, ke, ka, kk, g, sh * .94, ca=(1 - .30 * dusk, 1 - .12 * dusk, 1 + .30 * dusk)); x = x * (1 - .16 * cv2.GaussianBlur(cv2.resize(sh, None, fx=.25, fy=.25), (0, 0), 6).repeat(4, 0).repeat(4, 1)[:SH, :SW, None] if False else 1.)
    # the opening: a thin moon, which turns out to be her plate
    if t < 3.3:
        X, Y = s2w(); rr = np.sqrt((X - AM[0]) ** 2 + (Y - AM[1]) ** 2); x = x * sst(1.6 + 9 * op, 1.0 + 6.5 * op, rr)[..., None]
        ph = math.radians(150 - 7 * ss(0, 1.5, t)) * (1 - io(1.55, 2.85, t)); mm = moon(ph, math.radians(-38)) * (1 - ss(2.0, 2.9, t)); es = moon(0, 0) * .010 * (1 - ss(1.5, 2.2, t)); x = np.maximum(x, (P('d1a', 'amb') * (mm * 1.08)[..., None] + P('S0', 'amb') * es[..., None]) * (np.array([1.04, .97, .84], np.float32) * ss(-.3, .25, t)))
    x = night(x, .75 * dusk + .85 * max(n1, n2)); img = tone(x)
    # camera
    z = key(t, [(0, (0, AM[1] - 1.33, 1.56)), (1.55, (0, AM[1] - 1.33, 1.50)), (3.15, (0, .55, 1.0)), (5.25, (0, .50, 1.02)), (6.35, (0, -.55, 1.26)), (7.45, (0, -.60, 1.29)), (8.35, (0, .55, 1.0)), (13.3, (0, .50, 1.03)), (16.95, (0, -1.02, 1.62))])
    sk = 0.
    for kt in L.KNOCK:
        if t >= kt: sk += math.exp(-(t - kt) / .06) * math.sin((t - kt) * 75) * 3.2
    fr_, at = cam(img, z[0], z[1] + sk / U, z[2], free=t < 2.4); fr_ = np.ascontiguousarray(fr_); return fr_, at, lv, dusk

def overlay_day(img, t, at, lv, dusk):
    top = max(ss(2.1, 2.9, t) * (1 - ss(5.0, 5.4, t)), ss(L.V[2] - .1, L.V[2] + .4, t) * (1 - ss(10.2, 10.6, t)), ss(L.V[3] - .1, L.V[3] + .4, t) * (1 - ss(14.3, 14.8, t))); veil(img, .38 * top)
    a = L.ph(0, 0); line(img, 'l0a', 1165, t, a[0], 1.62, 1.35, d=1.0); line(img, 'l0b', 345, t, L.ph(0, 1)[0] + .12, 5.0, 1.04, d=2.2)
    # her words, on the plate where the food was
    m0, m1 = L.ph(1, 0);
    if m0 - .1 < t < 8.1:
        (cx, cy), z = at(AM[0], AM[1]), abs(at(1, 0)[0] - at(0, 0)[0]) / U; al = (1 - ss(7.45, 7.75, t));
        for k, dy, q in (('p1', -.30, 0), ('p2', .33, .42)): word(img, k, cx, cy + dy * U * z, z * 1.0, al * .94, eo(m0 - .05 + q, m0 + .55 + q, t), col=INK, sh=0)
    if 2.7 < t < 5.3:
        cx, cy = at(0, AM[1] - 1.62); word(img, 'ammi', cx, cy, 1.15, ss(2.7, 3.1, t) * (1 - ss(4.6, 5.1, t)), 1, sh=.5)
    line(img, 'l2', 345, t, L.ph(2, 0)[0], 10.25, 1.18); line(img, 'l3a', 284, t, L.ph(3, 0)[0], 13.86, 1.05); line(img, 'l3b', 430, t, L.ph(3, 1)[0], 13.86, 1.05)
    line(img, 'l4a', 1494, t, L.ph4(0)[0], 16.55, 1.10)
def op1(t): return ss(1.3, 2.4, t)

@functools.lru_cache(8)
def doorf(i):
    if i >= L.NDOOR - 1: a = npy('door_open')
    else: a = npy(f'dr/{i:02d}')
    return cv2.resize(a, (W, H), interpolation=cv2.INTER_CUBIC) if a.shape[1] != W else a
_edge = (1 - .80 * np.clip(sst(112, 62, np.arange(W, dtype=np.float32)) + sst(968, 1020, np.arange(W, dtype=np.float32)), 0, 1))[None, :, None].astype(np.float32)
def door(t):
    f = (t - L.DOOR0) * FPS; i = int(clip(f, 0, L.NDOOR - 1)); x = doorf(i)
    if i >= L.NDOOR - 6 and i < L.NDOOR - 1: pass
    x = x * 1.10 * _edge; img = tone(x); z = 1.0 + .075 * eo(L.DR, L.E + 1.2, t); sk = 0.
    c = (W / 2, H * .63); A = np.array([[1 / z, 0, c[0] - c[0] / z], [0, 1 / z, c[1] - c[1] / z]], np.float32); img = cv2.warpAffine(img, A, (W, H), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE); img = np.clip(img, 0, 255); dust(img, t, .30 * ss(L.DOOR0 + .4, L.DOOR0 + 1.4, t), n=70)
    a, b = L.ph4(1); veil(img, .25 * ss(a - .2, a + .3, t), 0, 760); line(img, 'l4b', 452, t, a, L.E - .35, 1.14, d=1.1); return img

def feast(t):
    T = t - L.E; y = -5.55 + (.55 + 5.55) * io(.35, 3.05, T); z = key(T, [(0, (1.10,)), (3.05, (1.0,)), (6.6, (1.055,))])[0]; H_ = FE('amb').shape[0]; cyT = -2.15; top = H_ / 2 - (y - cyT) * U - SH / 2; top = int(round(clip(top, 0, H_ - SH))); cy = cyT - (top + SH / 2 - H_ / 2) / U
    amb, ke = FE('amb')[top:top + SH], FE('key')[top:top + SH]; k = ss(*L.EATEN, t)
    if k > 0:                                   # the same evening, a little later: every plate finished
        X, Y = s2w(); s_ = X * .62 - (Y - .2) * .42; e = -4.6 + 9.2 * io(*L.EATEN, t); q = sst(e + .45, e - .45, s_)[..., None]; amb = amb + (P('eaten', 'amb') - amb) * q; ke = ke + (P('eaten', 'key') - ke) * q; band = 1 - .90 * np.exp(-((s_ - e) / 1.15) ** 2)[..., None]; amb = amb * band; ke = ke * band
    g = gobo(-.35 + .10 * T, .25 - .05 * T, cy, floor=.62); sh = np.zeros((SH, SW), np.float32); a, b, c = L.HERS
    if a - .1 < t < c + .7:
        u, v = io(a, b, t), io(b + .22, c + .6, t); p = np.array((.3, -6.9, 1.)) * (1 - u) + np.array((.18, -1.55, .22)) * u; p = p * (1 - v) + np.array((.4, -7.0, 1.2)) * v; sh = handshadow(p[0], p[1], max(p[2], .2), .5 * (1 - ss(b - .2, b, t)), cy)
    nf = ss(L.F - .75, L.F + .1, t); x = mixl(amb, ke, .60 * (1 - .92 * nf), 1.10 * (1 - nf), g, sh * .92, ca=(1.03, 1, .95)); x = night(x, .9 * nf); img = tone(x); img, at = cam(img, 0, y, z, cy); img = np.ascontiguousarray(img)
    dust(img, t, .16 * (1 - nf)); a0 = L.ph(5, 0)[0]; a5 = L.ph(5, 2)[0]; veil(img, .40 * ss(a5 - .2, a5 + .3, t) * (1 - ss(L.F - .5, L.F - .1, t)))
    fx_, fy_ = at(0, -3.98); word(img, 'l5a', fx_, fy_, 1.30 * z, 1 - ss(23.6, 24.0, t), eo(a0 - .08, a0 + 1.7, t), sh=.30); line(img, 'l5c', 350, t, L.ph(5, 2)[0], 24.70, 1.18); line(img, 'l5b', 350, t, L.ph(5, 3)[0], L.F - .45, 1.22); return img

ST = [(i * 1.24, j * 1.24) for i in (-2, -1, 0, 1, 2) for j in range(-7, 3)]
@functools.lru_cache(None)
def sky():
    r = np.random.default_rng(21); o = []
    for _ in range(170):
        x, y = r.uniform(-2.75, 2.75), r.uniform(-7.6, 2.8)
        if x * x + y * y > 1.5 ** 2: o.append((x, y, r.uniform(.5, 1.25), r.uniform(0, 6.3), r.uniform(.15, .8) ** 1.3))
    return o
def moonnight(t):
    T = t - L.F; full = io(L.V[8] + 1.35, L.V[8] + 3.2, t); inn = ss(-.05, 1.1, T); X, Y = s2w(-2.35); r = np.sqrt(X * X + Y * Y)
    ph = math.radians(150 - 8 * ss(0, 9, T)) * (1 - full); mm = moon(ph, math.radians(-38), (0, 0), -2.35)
    amb = ONE('amb'); glow = np.exp(-np.maximum(r - 1.3, 0) / 2.1).astype(np.float32); fl = (.120 + .30 * glow * (.62 + .70 * full)) * inn; plate = sst(1.315, 1.295, r)
    k = fl * (1 - plate) + plate * (.030 + mm * (1.30 + .10 * full)) * ss(.0, .7, T)
    sh = np.zeros((SH, SW), np.float32); up = io(*L.DUA, t); fade = 1 - ss(L.V[8] + .7, L.V[8] + 1.9, t)
    if up > 0 and fade > 0: sh = duash(round(1 - up, 3), t) * fade
    x = amb * (k * (1 - .80 * sh * (1 - plate)))[..., None]; w = .92 - .50 * full; y = night(x, w); x = y + (x * np.array([1.05, .97, .84], np.float32) - y) * plate[..., None]
    # stitched stars wake up
    s = np.zeros((SH, SW), np.float32); br = ss(.4, 1.9, T)
    for i, (a, b) in enumerate(ST):
        px, py = w2p(a, b, -2.35); tw = .55 + .45 * math.sin(t * 1.7 + i * 2.4);
        if a * a + b * b > 1.45 ** 2 and 14 < px < SW - 14 and 14 < py < SH - 14: g_ = DOT[4.2]; q = g_.shape[0] // 2; px, py = int(round(px)), int(round(py)); s[py - q:py + q + 1, px - q:px + q + 1] += g_ * .50 * tw
    for a, b, c, d, e in sky():
        px, py = w2p(a, b, -2.35); px, py = int(px), int(py); g_ = DOT[1.2]; q = g_.shape[0] // 2
        if q < px < SW - q and q < py < SH - q: s[py - q:py + q + 1, px - q:px + q + 1] += g_ * e * (.35 + .65 * math.sin(t * c + d) ** 2)
    x = x + (s * (1 - .85 * sh) * br * .80)[..., None] * np.array([1., .95, .86], np.float32); img = tone(x); z = 1.0 + .035 * io(0, 16, T); up_ = io(L.GG - .15, L.GG + 1.75, t); img, at = cam(img, 0, -2.35 + .10 * z - .72 * up_, z, -2.35, free=True); return np.ascontiguousarray(img)
def duash(low, t):
    """her two hands, raised"""
    br = .006 * math.sin((t - 32) * 1.5); m = DU.final((SH, SW), SW / 2, SH * .795 + low * 760 - br * 900, U * 10 * 1.0); return cv2.GaussianBlur(m, (0, 0), 4.2)
def ending(t):
    img = moonnight(t); a, b = L.ph(6, 0), L.ph(6, 1); e6 = L.V[7] - .50; line(img, 'l6a', 918, t, a[0], e6, 1.10, d=1.2); line(img, 'l6b', 1072, t, b[0], e6, 1.10)
    e7 = L.GG - .25; line(img, 'l7a', 925, t, L.ph(7, 0)[0], e7, 1.10); line(img, 'l7b', 1080, t, L.ph(7, 1)[0], e7, 1.0, d=1.3)
    e = 99; k = L.ph(8, 1)[0]; line(img, 'l8a', 734, t, L.ph(8, 0)[0], e, .95); line(img, 'l8b', 897, t, k, e, .93, d=.85); line(img, 'l8c', 1134, t, k + .66, e, .93, d=.8)
    g = L.LOGO; word(img, 'logo', W / 2, 1352, a=ss(g - .1, g + .7, t), wide=330, sh=.35); word(img, 'hamp', W / 2, 1467, 1.0, ss(g + .3, g + 1.0, t), sh=.35); word(img, 'tel', W / 2, 1543, .88, ss(g + .55, g + 1.25, t), sh=.35); return img

def frame(t, i=0):
    if t < L.DR: img, at, lv, du = day(t); dust(img, t, .13 * lv * (1 - du)); overlay_day(img, t, at, lv, du)
    elif t < L.E: img = door(t)
    elif t < L.F: img = feast(t)
    else: img = ending(t)
    if t > L.END - .55: img *= 1 - ss(L.END - .55, L.END - .05, t)
    return finish(img, i)
if __name__ == '__main__':
    a = sys.argv
    if a[1] == 'still': o = frame(float(a[2]), 0)[..., ::-1]; k = float(a[4]) if len(a) > 4 else 1; cv2.imwrite(a[3], cv2.resize(o, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) if k != 1 else o, [1, 92])
    if a[1] == 'sheet':
        o = [cv2.resize(frame(float(t))[..., ::-1], (360, 640), interpolation=cv2.INTER_AREA) for t in a[3:]]; n = min(6, len(o));
        while len(o) % n: o.append(np.zeros_like(o[0]))
        cv2.imwrite(a[2], np.vstack([np.hstack(o[i:i + n]) for i in range(0, len(o), n)]), [1, 90])
    if a[1] in ('seg', 'rng'):
        k, n = int(a[2]), int(a[3]); N = round(L.END * FPS); r = range(N * k // n, N * (k + 1) // n) if a[1] == 'seg' else range(k, n)
        p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', '30', '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', a[4]], stdin=subprocess.PIPE)
        for i in r: p.stdin.write(frame(i / FPS, i).tobytes())
        p.stdin.close(); p.wait(); print('SEG', k, len(r), flush=True)
