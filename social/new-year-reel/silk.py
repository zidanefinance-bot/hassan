"""Zidane-red flowing silk, 8-bit frames to stdout-free mp4. usage: silk.py out.mp4 first last | silk.py still out.png sec"""
import sys, numpy as np, cv2, subprocess
cv2.setNumThreads(1); W, H, w, h, FPS = 1080, 1920, 360, 640, 30
hx = lambda s: np.array([int(s[i:i+2], 16)/255 for i in (1, 3, 5)], np.float32)**2.2
y, x = np.mgrid[0:h, 0:w].astype(np.float32); x = x/w*1.0; y = y/h*1.78
RED, DEEP, HI = hx('#c22a2f'), hx('#6d1216'), hx('#f0565a')
G = [np.random.default_rng(i).normal(0, .008, (H, W, 1)).astype(np.float32) for i in range(6)]
def frame(n):
    t = n/FPS*.42
    u = x*.80+y*.55; v = -x*.55+y*.80                     # folds run diagonally
    u2 = u+.13*np.sin(v*2.1+t*.9)+.06*np.sin(v*4.3-t*1.1+1.7); v2 = v+.10*np.sin(u*2.6-t*.6)
    z = .50*np.sin(u2*5.2+t*.8+.7*np.sin(v2*1.6+t*.5))+.26*np.sin(u2*9.4-t*.7+1.3*np.sin(v2*1.9-t*.4)+2)+.10*np.sin(u2*17+v2*2.4+t*1.2)
    gx, gy = np.gradient(z, axis=1)*w*.078, np.gradient(z, axis=0)*w*.078; k = 1/np.sqrt(gx*gx+gy*gy+1)
    lx, ly, lz = -.52, -.48, .707; d = np.clip((-gx*lx-gy*ly+lz)*k, 0, 1); s = np.clip((-gx*lx*.6-gy*ly*.6+.93)*k, 0, 1)**26
    c = DEEP*(1-d[..., None])*.75+RED*(d[..., None]**1.15)*1.12+HI*(s*.16)[..., None]
    c = cv2.resize(c, (W, H), interpolation=cv2.INTER_CUBIC); Y = np.linspace(0, 1, H, dtype=np.float32)[:, None, None]; X = np.linspace(0, 1, W, dtype=np.float32)[None, :, None]
    calm = np.exp(-((Y-.45)/.22)**2)*.42; c = c*(1-calm)+hx('#b0252a')*calm       # quieter behind the words
    c = c*(1-.55*np.clip((X-.5)**2*1.3+(Y-.47)**2*1.7, 0, 1))
    return (np.clip(np.clip(c, 0, 1)**(1/2.2)+G[n % 6], 0, 1)*255+.5).astype('uint8')
if sys.argv[1] == 'still': cv2.imwrite(sys.argv[2], frame(int(float(sys.argv[3])*FPS))[..., ::-1])
else:
    a, b = int(sys.argv[2]), int(sys.argv[3]); e = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', '30', '-i', '-', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv420p', sys.argv[1]], stdin=subprocess.PIPE)
    for n in range(a, b): e.stdin.write(frame(n).tobytes())
    e.stdin.close(); e.wait()
