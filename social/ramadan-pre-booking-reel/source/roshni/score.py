"""Light reel sound: knock, one note for every window, score, narrator. writes mix.wav"""
import sys,json; R='/tmp/claude-0/s/889291220374/scratchpad/real/'; sys.path[:0]=[R,R+'snd',R+'r']
import subprocess,numpy as np,soundfile as sf
from orch import *
import tl,master; E=tl.END; C=R+'r/'; cfg=json.load(open(C+'lights.json'))
PN,ST,FX,NA,BX=[Bus(E+2) for _ in range(5)]
for k in range(1,6): NA.put(np.load(C+f'r{k}.npy').astype(float),getattr(tl,f'V{k}'))
voice=room(NA.a,.10,.9,.014,11,220,5400)*1.45
# night, then the knock, then the first window
r=np.random.default_rng(3); n=int(E*SR); T=np.arange(n)/SR; cr=np.zeros(n)
for f,a,q in ((4180,1,.0),(4420,.7,.35),(3950,.5,.6)): g=(np.sin(2*np.pi*(27+q*3)*T)>.1)*np.clip(np.sin(2*np.pi*(1.05+.11*q)*T+q*6),0,1)**.5; cr+=a*np.sin(2*np.pi*f*T+3*np.sin(2*np.pi*3*T))*g
cr=bp(np.stack([cr,np.roll(cr,900)],-1),2500,6500,1)*.0045*np.interp(T,[0,tl.S3,tl.S4,E],[1,.8,.25,.1])[:,None]; FX.put(cr,0); FX.put(air(E,90,480,[(0,.8),(.9,.6),(1,0)],.10,8),0)
for i,t in enumerate(tl.KNOCK): FX.put(knock(1.0-.12*i,3+i),t)
def lamp(t,g=1.): FX.put(air(.7,180,2200,[(0,0),(.10,1),(1,0)],.30*g,int(t*10)),t-.03)
lamp(tl.ON1,1.2)
def bx(q,t,v=.3,pan=0.): box(BX,note(q) if isinstance(q,str) else q,t,v,1.9,pan=pan)
def ch(t,d,lo,hi,v=.2,horns=0.,att=1.):
    pad(ST,chord(lo),t-.1,d,v*.7,att,1.8)
    for q in lo.split()[:2]: strings(ST,'cello',note(q),t-.1,d,v*1.5,att,1.8,hi=2300)
    for q in hi.split(): strings(ST,'viol',note(q),t,d,v*.66,att*1.1,1.8,hi=4200)
    if horns: horn(ST,note(lo.split()[1]),t,d,horns)
o=tl.ON1; pad(ST,chord('D2 A2'),0,o,.10,1.2,1.)
ch(o,tl.S2-o,'D2 A2 F#3','A4 D4',.17); bx('D6',o,.46); bx('A5',o+.02,.30); piano(PN,note('D4'),o,2.4,.22); piano(PN,note('A4'),o+.5,2.,.16); bx('F#6',o+1.15,.20); bx('A6',o+1.75,.16)
# ten windows, ten notes
L=cfg['r2']['notes']; S='D5 F#5 A5 B5 D6 E6 F#6 A6 B6 C#7 D7'.split()
for i,t in enumerate(sorted(L)): bx(S[min(i,10)],t,.42,pan=(-.35 if i%2 else .35)); lamp(t,.42)
m=(tl.S2+tl.S3)/2; ch(tl.S2,m-tl.S2,'G2 D3 B3','B4 D4',.18,.08); ch(m,tl.S3-m,'A2 E3 C#4','C#5 E4',.21,.10); piano(PN,note('G3'),tl.S2,2.,.18); piano(PN,note('A3'),m,2.,.20)
# the whole neighbourhood: a wave of notes
P=[note(q) for q in 'D5 E5 F#5 A5 B5 D6 E6 F#6 A6 B6 D7'.split()]; W=sorted(cfg['r3']['t']); r=np.random.default_rng(7); K=np.linspace(0,len(W)-1,54).astype(int)
for i,k in enumerate(K): u=i/len(K); q=P[int(np.clip(u*8+r.integers(-2,4),0,len(P)-1))]; bx(q,W[k]+r.uniform(0,.03),r.uniform(.14,.30),pan=r.uniform(-.8,.8))
m=(tl.S3+tl.S4)/2; ch(tl.S3,m-tl.S3,'B2 F#3 D4','D5 F#4',.24,.14); ch(m,tl.S4-m,'G2 D3 B3','D5 G4 B4',.30,.20); timp(FX,note('B2'),tl.S3+.05,.12); FX.put(air(tl.S4-tl.S3,300,5200,[(0,0),(.9,1),(1,.2)],.20,5),tl.S3)
# above the city
s=tl.S4; e=tl.CARD; d=(e-s)/2; timp(FX,note('D2'),s,.26); bdrum(FX,s,.22); ch(s,d,'D2 A2 F#3','A4 F#5 D5',.34,.24,.6); ch(s+d,d,'G2 D3 B3','B4 G5 D5',.30,.20)
for a,q,v in ((0,'F#5',.34),(.5,'A5',.32),(1.05,'D6',.34),(d,'B5',.30),(d+.55,'G5',.26),(d+1.1,'A5',.28)): piano(PN,note(q),s+a,1.8,v); bx(note(q)+12,s+a,.14)
c=tl.CARD; D=(E-c)/3
for i,(lo,hi,tn) in enumerate((('A2 E3 C#4','C#5 E5',(('E5',.0,.24),('A5',.55,.24))),('G2 D3 B3','D5 B4',(('B4',.0,.22),('D5',.5,.22))),('D2 A2 F#3','F#5 D5',(('D5',.0,.28),('F#5',.45,.26),('A5',.9,.24),('D6',1.35,.22))))): ch(c+i*D,D+(1. if i==2 else .1),lo,hi,.24,.12); [piano(PN,note(q),c+i*D+a,2.,v) for q,a,v in tn]
bx('D6',c+2*D+1.8,.22); bx('A6',c+2*D+2.1,.16)
mus=room(PN.a,.32,2.8,.022,21,160,5600)*1.1+room(ST.a,.30,3.0,.03,22,150,5400)+room(BX.a,.38,2.4,.02,24,400,9000)*1.25; fx=room(FX.a,.20,1.3,.010,23,150,7000)
e_=np.sqrt(np.maximum(uf((voice**2).mean(1),int(.12*SR)),0)); act=uf(np.clip(e_/.045,0,1),int(.35*SR)); duck=1-.44*np.clip(act*1.25,0,1); mix=(bp(mus,lo=40,o=1)*duck[:,None]*1.35+fx+voice*1.25)[:n]; f=int(.5*SR); mix[-f:]*=np.cos(np.linspace(0,np.pi/2,f))[:,None]
rms=lambda x,a,b: round(float(20*np.log10(np.sqrt((x[int(a*SR):int(b*SR)]**2).mean())+1e-9)),1)
for nm,a,b in (('knock',0,tl.ON1),('house',tl.V1,tl.e1),('lane',tl.V2,tl.e2),('city',tl.V3,tl.e3),('above',tl.V4,tl.e4),('card',tl.V5,E)): print(nm.ljust(6),'music',rms(mus*duck[:,None]*1.35,a,b),'voice',rms(voice*1.25,a,b),'fx',rms(fx,a,b))
master.run(mix,C+'mix.wav')
