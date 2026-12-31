"""red silk + words landing with the voice. usage: join.py <workdir> <first> <last> <out.mp4>"""
import sys, json, numpy as np, cv2, subprocess
cv2.setNumThreads(1); D, a, b, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]; W, H = 1080, 1920
VO = [(.5, 3.45, 4.0), (4.3, 1.49, 7.1), (7.4, 2.66, 10.6), (10.9, 2.12, 14.2), (14.45, 1.5, 99)]   # voice start, length, line leaves
sm = lambda p, q, x: (lambda t: t*t*(3-2*t))(min(1, max(0, (x-p)/(q-p)))); eo = lambda t: 1-(1-min(1, max(0, t)))**4
WD = []
for i, n in enumerate(json.load(open(f'{D}/words.json'))):
    s, d, e = VO[i]
    for k in range(n):
        m = cv2.imread(f'{D}/w{i}_{k}.png', -1)[..., 3]; ys, xs = np.where(m > 0); y0, y1, x0, x1 = max(0, ys.min()-70), min(H, ys.max()+70), max(0, xs.min()-6), min(W, xs.max()+6)
        logo = i == 4 and k == n-1; t0 = 16.3 if logo else s-.12+(d*.92)*k/n
        if i == 0 and k == 0: t0 = -.2                       # something to read on the very first frame
        WD.append((m[y0:y1, x0:x1].astype(np.float32)/255, y0, x0, t0, e, logo))
cap = subprocess.Popen(['ffmpeg', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', f'{D}/bg.txt', '-vf', f'trim=start_frame={a}:end_frame={b}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', '30', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '15', '-pix_fmt', 'yuv420p', out], stdin=subprocess.PIPE)
for n in range(a, b):
    t = n/30; im = np.frombuffer(cap.stdout.read(W*H*3), np.uint8).reshape(H, W, 3).astype(np.float32)
    for m, y0, x0, t0, e, logo in WD:
        if not t0 <= t < e: continue
        i = eo((t-t0)/.75); o = min(1, (t-t0)/.35)*(1-sm(e-.35, e, t)); dy = (1-i)*(0 if logo else 58)-sm(e-.35, e, t)*26
        q = cv2.warpAffine(m, np.float32([[1, 0, 0], [0, 1, dy]]), (m.shape[1], m.shape[0]))*o; r = im[y0:y0+m.shape[0], x0:x0+m.shape[1]]; r[:] = r*(1-q[..., None])+255*q[..., None]
    enc.stdin.write((im*(1-sm(19.4, 19.97, t))).clip(0, 255).astype('uint8').tobytes())
enc.stdin.close(); enc.wait()
