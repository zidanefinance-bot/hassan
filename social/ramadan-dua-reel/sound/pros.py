import sys,numpy as np,soundfile as sf
def f0(a,sr):
    o=[];h=int(.01*sr);n=int(.045*sr)
    for i in range(0,len(a)-n,h):
        w=a[i:i+n]*np.hanning(n); e=np.sqrt((w**2).mean()); c=np.fft.irfft(np.abs(np.fft.rfft(w,2*n))**2); lo,hi=int(sr/420),int(sr/65); j=lo+int(np.argmax(c[lo:hi])); o.append((sr/j if e>.008 and c[j]>.42*c[0] else 0,e))
    return np.array(o)
for f in sys.argv[1:]:
    a,sr=sf.read(f); q=f0(a,sr); v=q[:,0]>0; on=np.where(q[:,1]>.012)[0]; F=q[v,0]; m=np.median(F); st=12*np.log2(F/m); st=st[np.abs(st)<11]
    sp=(on[-1]-on[0])*.01; pk=np.abs(a).max(); hf=np.sqrt(np.mean(np.diff(a)**2)/np.mean(a**2)); print(f.split('/',1)[1][:-4].ljust(16),f'speech {sp:.2f}s  pitch {m:.0f}Hz  move {np.percentile(st,95)-np.percentile(st,5):.1f}st  end {np.median(st[-12:]):+.1f}st  peak {pk:.2f} bright {hf:.2f}')
