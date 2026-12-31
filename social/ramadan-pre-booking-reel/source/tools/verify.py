"""final checks on a finished reel: python verify.py file.mp4 [t1,t2,...]  -> facts + contact sheet file.jpg"""
import sys,subprocess as sp,numpy as np,cv2,json,re
f=sys.argv[1]; q=json.loads(sp.run(['ffprobe','-v','error','-show_streams','-show_format','-of','json',f],capture_output=True,text=True).stdout); v=[s for s in q['streams'] if s['codec_type']=='video'][0]; a=[s for s in q['streams'] if s['codec_type']=='audio'][0]
print('video',v['width'],v['height'],v['r_frame_rate'],v['pix_fmt'],'frames',v.get('nb_frames'),'dur',round(float(v['duration']),2),'| audio',a['codec_name'],a['sample_rate'],round(float(a['duration']),2),'| MB',round(int(q['format']['size'])/1e6,1))
l=sp.run(['ffmpeg','-hide_banner','-nostats','-i',f,'-af','ebur128=peak=true','-f','null','-'],capture_output=True,text=True).stderr; s=l[l.rfind('Summary'):]; print('loudness',re.findall(r'I:\s+(-?[\d.]+) LUFS',s),'range',re.findall(r'LRA:\s+([\d.]+)',s)[:1],'peak',re.findall(r'Peak:\s+(-?[\d.]+)',s))
c=cv2.VideoCapture(f); n=int(v['nb_frames']); fps=eval(v['r_frame_rate']); P=None; blk=[]; frz=0; best=(0,0); T=[float(x) for x in sys.argv[2].split(',')] if len(sys.argv)>2 else list(np.linspace(.2,n/fps-.6,18)); K={int(round(t*fps)):t for t in T}; S=[]; run=0; jump=[]
for i in range(n):
    ok,x=c.read()
    if not ok: print('unreadable at',i); break
    g=cv2.resize(cv2.cvtColor(x,cv2.COLOR_BGR2GRAY),(108,192),interpolation=cv2.INTER_AREA).astype(np.float32)
    if g.mean()<6: blk.append(round(i/fps,2))
    if P is not None:
        d=np.abs(g-P).mean(); run=run+1 if d<.02 else 0
        if run>best[0]: best=(run,round(i/fps,2))
        if d>18: jump.append((round(i/fps,2),round(float(d))))
    P=g
    if i in K: y=cv2.resize(x,(300,533),interpolation=cv2.INTER_AREA); cv2.putText(y,f'{K[i]:.1f}',(8,24),0,.7,(0,255,255),2); S.append(y)
print('black',blk[:12],'longest still',best,'cuts',jump)
while len(S)%6: S.append(np.zeros_like(S[0]))
cv2.imwrite(f.rsplit('.',1)[0]+'.jpg',np.vstack([np.hstack(S[i:i+6]) for i in range(0,len(S),6)]),[1,88])
