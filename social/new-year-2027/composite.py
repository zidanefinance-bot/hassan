"""Night sky + coloured smoke + fireworks render + glow + ration bag. Usage: python composite.py fireworks.png out.jpg"""
import sys, numpy as np
from PIL import Image, ImageFilter
fw = Image.open(sys.argv[1]).convert('RGBA'); W, H = fw.size; k = W/1080
rng = np.random.default_rng(4); yy, xx = np.mgrid[0:H, 0:W]/k
f = np.asarray(fw).astype(np.float32)/255
def fbm(seed, base=5):
    r = np.random.default_rng(seed); o = np.zeros((H, W), np.float32); a = .5
    for i in range(6):
        n = base*2**i; g = Image.fromarray((r.random((int(n*1.25)+2, n+2))*255).astype('uint8')).resize((W, H), Image.BICUBIC)
        o += a*np.asarray(g)/255; a *= .55
    return (o-o.min())/(o.max()-o.min())
def glow(x, y, r): return np.exp(-(((xx-x)**2+(yy-y)**2)/(r*r)))[..., None]
hexc = lambda h: np.array([int(h[i:i+2], 16)/255 for i in (1, 3, 5)], np.float32)
t = np.clip(yy/1350, 0, 1)[..., None]
bg = hexc('#0b0508')*(1-t)+hexc('#260a0d')*t
bg = bg+hexc('#c22a2f')*.24*glow(545, 860, 520)
for (x, y, r, c, a, s) in ((550, 350, 430, '#d97a18', .42, 1), (215, 300, 300, '#c2202a', .55, 2), (890, 250, 300, '#b79c7c', .34, 3), (930, 610, 250, '#cf3d14', .40, 5), (145, 640, 240, '#5c7f1e', .34, 6), (545, 700, 260, '#ff8a2a', .50, 7)):
    n = np.clip((fbm(s)-.30)*1.9, 0, 1)[..., None]; bg = bg+hexc(c)*a*.68*n*glow(x, y, r)      # powder smoke lit by each shell
sm = np.clip((fbm(9, 4)-.45)*1.8, 0, 1)[..., None]
bg = bg+hexc('#7a2a22')*.12*sm
img = bg*(1-f[..., 3:])+f[..., :3]*f[..., 3:]
def bloom(im, th, rad, amt):
    b = np.clip(im-th, 0, 1); q = Image.fromarray((np.clip(b, 0, 1)*255).astype('uint8')).filter(ImageFilter.GaussianBlur(rad*k)); return np.asarray(q)/255*amt
def screen(a, b): return 1-(1-np.clip(a, 0, 1))*(1-np.clip(b, 0, 1))
img = screen(img, bloom(img, .50, 6, .45)); img = screen(img, bloom(img, .48, 32, .55))
for x, y, r, c in ((550, 350, 62, '#ffd890'), (215, 300, 48, '#ff9a6a'), (890, 250, 46, '#fff0d8'), (930, 610, 34, '#ffb080'), (145, 640, 32, '#e6ffb0')):
    img = screen(img, hexc(c)*.85*glow(x, y, r))
# the real ration bag cutout, relit from above by the fireworks
bw = int(720*k); src = Image.open('assets/ration-bag-cutout.png').convert('RGBA'); bag = src.resize((bw, int(bw*853/1280)), Image.LANCZOS)
al = bag.getchannel('A').point(lambda v: 0 if v < 70 else min(255, int((v-70)*1.38))); bag.putalpha(al)
x0, y0 = int(192*k), int(612*k); b = np.asarray(bag).astype(np.float32)/255; bh = b.shape[0]
g = np.linspace(0, 1, bh)[:, None, None]; rgb = b[..., :3]
rgb = np.clip((rgb-.5)*1.08+.5, 0, 1)*(1.06-.38*g)*np.array([1, .95, .90]); rgb = screen(rgb, hexc('#ff8a30')*.30*np.clip(1-g*2.3, 0, 1))
base = y0+bh-int(26*k)                                       # pouches stand on this line
refl = rgb[::-1]; ra = b[::-1, :, 3:]*np.clip(.26-np.linspace(0, 1, bh)[:, None, None]*1.6, 0, 1)
y1 = base-int(6*k); h = min(bh, H-y1); s = np.s_[y1:y1+h, x0:x0+bw]; img[s] = img[s]*(1-ra[:h])+refl[:h]*ra[:h]
img = img*(1-.72*np.exp(-(((xx-552)/370)**2+((yy-base/k)/20)**2))[..., None])
img = img*(1-.45*np.clip((yy-1020)/200, 0, 1)[..., None])       # calm floor for the headline
s = np.s_[y0:y0+bh, x0:x0+bw]; img[s] = img[s]*(1-b[..., 3:])+rgb*b[..., 3:]
img = screen(img, hexc('#ff9a3c')*.42*glow(548, 742, 95))
v = 1-.30*np.clip((((xx-540)/760)**2+((yy-640)/930)**2)-.35, 0, 1)[..., None]
img = np.clip(img*v+rng.normal(0, .006, (H, W, 1)), 0, 1)
Image.fromarray((img*255).astype('uint8')).save(sys.argv[2], quality=96, subsampling=0)
