"""Players for the three reels: real horn, timpani, bass drum, piano and strings (VSCO-2 CE, CC0) plus made sounds (music box, phone buzz, soft pops, birds, tea, gate, pen)."""
import os,sys; DUA='/tmp/claude-0/s/889291220374/scratchpad/dua'; os.chdir(DUA); sys.path.insert(0,DUA)
import numpy as np,soundfile as sf,glob,re,functools
from inst import *
import inst
from scipy.signal import resample_poly
def note(n): m=re.match(r'([A-G])([#b]?)(-?\d)',n); return dict(C=0,D=2,E=4,F=5,G=7,A=9,B=11)[m[1]]+dict([('#',1),('b',-1),('',0)])[m[2]]+12*(int(m[3])+1)
def chord(s): return [note(x) for x in s.split()]
_f=lambda pat: sorted(glob.glob(f'{BASE}/*/package/VSCO-2-CE/{pat}'))
def f0(a,sr,lo,hi):
    a=a.mean(1) if a.ndim>1 else a; k=len(a)//3; x=a[k:k+int(.5*sr)]*np.hanning(int(.5*sr)); F=np.fft.rfft(x,1<<18); ac=np.fft.irfft(np.abs(F)**2); l,h=int(sr/hi),int(sr/lo); i=l+np.argmax(ac[l:h]); return sr/i
@functools.lru_cache(1)
def horns():
    B={}
    for f in _f('Brass/F Horn/sus/*_v1_1.wav'):
        a,sr=sf.read(f); q=f0(a,sr,40,800); B[69+12*np.log2(q/440)]=f
    return B
@functools.lru_cache(200)
def _horn(p):
    B=horns(); k=min(B,key=lambda q:abs(q-p)); a,sr=sf.read(B[k]); a=np.stack([a,a],-1) if a.ndim==1 else a; r=2**((p-k)/12)*sr/SR; n=int(len(a)/r)-2; x=np.arange(n)*r; i=x.astype(int); f=(x-i)[:,None]; o=a[i]*(1-f)+a[i+1]*f
    e=np.sqrt(np.maximum(uf((o**2).mean(1),2400),0)); s=np.argmax(e>.25*e.max()); o=o[max(0,s-1200):]; return o/(np.sqrt((o[int(.4*SR):int(1.6*SR)]**2).mean())+1e-9)*.1
def horn(bus,p,t,dur,v=.3,att=.5,rel=1.2,hi=1900):
    x=_horn(p); n=min(len(x),int((dur+rel)*SR)); x=x[:n].copy(); T=np.arange(n)/SR; e=ss(T/att)*ss((n/SR-T)/rel); bus.put(bp(x*e[:,None],hi=hi,o=2),t,v,pan=-.12)
def ss(x): x=np.clip(x,0,1); return x*x*(3-2*x)
@functools.lru_cache(4)
def _timp():
    f=_f('Percussion/Timpani/*3_Hit_v3_rr1*')[0]; a,sr=sf.read(f); a=np.stack([a,a],-1) if a.ndim==1 else a; return a,sr,69+12*np.log2(f0(a,sr,60,220)/440)
def timp(bus,p,t,v=.3):
    a,sr,k=_timp(); r=2**((p-k)/12)*sr/SR; n=int(len(a)/r)-2; x=np.arange(n)*r; i=x.astype(int); f=(x-i)[:,None]; o=a[i]*(1-f)+a[i+1]*f; o=o/np.abs(o).max()*.5; s=np.argmax(np.abs(o).max(1)>.05); bus.put(bp(o[max(0,s-100):],hi=900,o=1),t,v)
def bdrum(bus,t,v=.3,kind='mp_1'):
    f=_f(f'VSCO 1 Percussion/drums/bass/bdrum_{kind}.wav')[0]; a,sr=sf.read(f); a=np.stack([a,a],-1) if a.ndim==1 else a; a=resample_poly(a,SR,sr) if sr!=SR else a; a=a/np.abs(a).max()*.6; s=np.argmax(np.abs(a).max(1)>.04); bus.put(a[max(0,s-100):],t,v)
def box(bus,p,t,v=.4,dec=1.5,pan=0.,seed=0):
    """music box / celesta note"""
    r=np.random.default_rng(seed+int(p)); f=440*2**((p-69)/12); n=int(3.2*SR); T=np.arange(n)/SR; x=np.zeros(n)
    for m,a,d in ((1,1,1.),(2.0,.16,.55),(3.01,.10,.30),(4.17,.12,.16),(6.3,.05,.07)):
        if f*m<15000: x+=a*np.sin(2*np.pi*f*m*T*(1+r.uniform(-4e-4,4e-4))+r.uniform(0,.5))*np.exp(-T/(dec*d*(440/f)**.35))
    x*=np.minimum(T/.0016,1); k=bp(r.standard_normal(n)*np.exp(-T/.004),1800,7000)*.30; bus.put((x+k)*.085,t,v,pan=pan)
def pad(bus,ps,t,dur,v=.2,att=2.,rel=2.5,hi=1100,seed=3):
    r=np.random.default_rng(seed); n=int((dur+rel)*SR); T=np.arange(n)/SR; o=np.zeros((n,2))
    for p in ps:
        f=440*2**((p-69)/12)
        for d in (-.055,-.02,.02,.055):
            ph=2*np.pi*np.cumsum(f*2**((d+.02*np.sin(2*np.pi*r.uniform(.08,.2)*T+r.uniform(0,6)))/12))/SR+r.uniform(0,6); w=sum(np.sin(ph*h)/h**1.5 for h in (1,2,3,4)); a=.5+d*6; o+=w[:,None]*np.array([1-a,a])
    o*=(ss(T/att)*ss((n/SR-T)/rel))[:,None]/len(ps)*.045; bus.put(bp(o,hi=hi,o=2),t,v*4)
def buzz(g=1.,pulses=((0,.17),(.25,.20)),seed=2):
    """a phone shaking on a wooden table"""
    r=np.random.default_rng(seed); n=int(.62*SR); T=np.arange(n)/SR; e=np.zeros(n)
    for a,d in pulses: u=(T-a)/d; e+=np.where((u>0)&(u<1),np.minimum(u/.10,1)*np.minimum((1-u)/.14,1),0)
    f=172; s=np.sin(2*np.pi*f*T)+.55*np.sin(2*np.pi*2*f*T+.4)+.35*np.sin(2*np.pi*3*f*T+1.)+.22*np.sin(2*np.pi*5*f*T); g8=np.clip(np.sin(2*np.pi*f*T+.6),0,1)**3; rat=bp(r.standard_normal(n),420,2400)*g8*1.7; th=np.sin(2*np.pi*86*T)*.9; x=(np.tanh(s*.8)+rat+th)*e; return np.stack([x,x],-1)*.055*g
def pop(p=76,g=1.,seed=0):
    """soft message sound"""
    f=440*2**((p-69)/12); n=int(.5*SR); T=np.arange(n)/SR; k=f*(1+.45*np.exp(-T/.018)); x=np.sin(2*np.pi*np.cumsum(k)/SR)*np.exp(-T/.075)+.25*np.sin(2*np.pi*np.cumsum(k*2)/SR)*np.exp(-T/.03); x*=np.minimum(T/.002,1); return np.stack([x,x],-1)*.10*g
def tick(g=1.,seed=0):
    r=np.random.default_rng(seed); n=int(.09*SR); T=np.arange(n)/SR; x=bp(r.standard_normal(n)*np.exp(-T/.006),700,5200)*.5+np.sin(2*np.pi*420*T)*np.exp(-T/.010)*.4; return np.stack([x,x],-1)*.12*g
def birds(dur,g=1.,seed=5,n=9):
    """a few sparrows and a bulbul in the distance"""
    r=np.random.default_rng(seed); o=np.zeros((int((dur+1)*SR),2))
    for _ in range(n):
        t=r.uniform(0,dur); b=r.uniform(2600,4300); p=r.uniform(-.8,.8); a=r.uniform(.25,1)
        for q in range(r.integers(2,6)):
            d=r.uniform(.05,.11); m=int(d*SR); T=np.arange(m)/m; f=b*(1+r.uniform(-.12,.12))*(1+r.uniform(-.22,.28)*np.sin(np.pi*T*r.uniform(.6,1.4))); x=np.sin(2*np.pi*np.cumsum(f)/SR)*np.sin(np.pi*T)**1.3; i=int(t*SR); 
            if i+m<len(o): o[i:i+m]+=x[:,None]*a*np.array([1-p*.6,1+p*.6])*.5
            t+=d+r.uniform(.03,.09)
    return bp(o,lo=1800)*.035*g
def tea(dur,g=1.,seed=8):
    """tea poured into a glass: rising bubble tones over a thin stream"""
    r=np.random.default_rng(seed); n=int(dur*SR); T=np.arange(n)/SR; x=bp(r.standard_normal(n),900,5200)*.22; k=int(dur*95)
    for _ in range(k):
        t=r.uniform(0,dur-.06); f=(520+900*(t/dur)**.8)*r.uniform(.75,1.45); d=r.uniform(.012,.035); m=int(d*4*SR); q=np.arange(m)/SR; i=int(t*SR); w=np.sin(2*np.pi*f*q*(1+q*3.))*np.exp(-q/d)*np.minimum(q/.001,1); e=min(m,n-i); x[i:i+e]+=w[:e]*r.uniform(.1,.55)
    x*=ss(T/.12)*ss((dur-T)/.25); return np.stack([x,np.roll(x,37)],-1)*.075*g
def pen(dur,g=1.,seed=4,strokes=9):
    r=np.random.default_rng(seed); n=int(dur*SR); T=np.arange(n)/SR; e=np.zeros(n); t=0
    for _ in range(strokes):
        d=r.uniform(.10,.24); u=(T-t)/d; e+=np.where((u>0)&(u<1),np.sin(np.pi*np.clip(u,0,1))**.7,0)*r.uniform(.6,1); t+=d+r.uniform(.02,.09)
        if t>dur: break
    x=bp(r.standard_normal(n),1700,6500)*e*(1+.5*np.sin(2*np.pi*31*T)); return np.stack([x,x],-1)*.05*g
def phone(x,seed=1,noise=.0016,wet=.10):
    """how a voice message really sounds: small microphone, a little room, a little hiss"""
    r=np.random.default_rng(seed); x=np.asarray(x,float); x=x/(np.sqrt((x[np.abs(x)>.01]**2).mean())+1e-9)*.13; x=bp(bp(x,210,5200,2),180,5600,2); x=np.tanh((x+.35*bp(x,1700,3200,1))*2.1)/2.1; n=int(.28*SR); T=np.arange(n)/SR; ir=bp(r.standard_normal(n)*np.exp(-T/.055),300,4000,1); ir/=np.sqrt((ir**2).sum()); w=fftconvolve(x,ir)[:len(x)]; e=np.minimum(1,np.arange(len(x))/(.05*SR))*np.minimum(1,np.arange(len(x))[::-1]/(.08*SR)); return x+w*wet+bp(r.standard_normal(len(x)),250,5000,1)*noise*4*e
