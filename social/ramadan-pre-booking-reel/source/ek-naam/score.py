"""Ek Naam sound: narrator, the talk at the gate, street and kitchen sounds, score. writes mix.wav"""
import sys,json; R='/tmp/claude-0/s/889291220374/scratchpad/real/'; sys.path[:0]=[R,R+'snd',R+'a']
import numpy as np
from orch import *
import tl,master; E=tl.END; C=R+'a/'; PN,ST,FX,NA,TK=[Bus(E+2) for _ in range(5)]
for k in range(1,8): NA.put(np.load(f'{R}vo/{k}.npy').astype(float),getattr(tl,f'V{k}'))
TK.put(np.load(C+'ask.npy').astype(float)*.95,tl.ASK,1.,-.18); TK.put(np.load(C+'ans.npy').astype(float)*.88,tl.ANS,1.,.20)
voice=room(NA.a,.055,.55,.010,11,220,5200)*1.5+room(TK.a,.10,.35,.016,13,260,4200)*1.42
P=lambda q,t,d=1.8,v=.22: [piano(PN,note(x),t+i*.008,d,v,.9) for i,x in enumerate(q.split())]
def ch(t,d,lo,hi,v=.18,h=0.,att=1.2):
    pad(ST,chord(lo),t-.1,d,v*.6,att,1.8)
    for q in lo.split()[:2]: strings(ST,'cello',note(q),t-.1,d,v*1.6,att,1.8,hi=2300)
    for q in hi.split(): strings(ST,'viol',note(q),t,d,v*.64,att*1.1,1.8,hi=4000)
    if h: horn(ST,note(lo.split()[1]),t,d,h)
# places
FX.put(birds(tl.S2+.4,1.,5,26),0); FX.put(air(tl.S2+.6,150,1500,[(0,.7),(.9,.7),(1,0)],.16,4),0)
FX.put(latch(1.2),tl.S1B+.15,1.); FX.put(creak(1.9,.62,3),tl.S1B+.30); FX.put(creak(1.2,.30,8),tl.S1B+1.9)
FX.put(tea(3.3,.95),tl.S2+.15); FX.put(clink(1500,.30,3),tl.S2+3.55); FX.put(air(tl.S3-tl.S2+.3,120,900,[(0,0),(.1,.8),(.9,.8),(1,0)],.12,6),tl.S2-.1)
FX.put(air(tl.S4A-tl.S3+.3,140,1300,[(0,0),(.1,.8),(.9,.8),(1,0)],.18,7),tl.S3-.1)
FX.put(air(tl.S4-tl.S4A+.3,150,1500,[(0,0),(.1,.8),(.9,.8),(1,0)],.16,8),tl.S4A-.1); FX.put(pen(tl.W1-tl.W0,1.15,4,11),tl.W0); FX.put(tick(.6),tl.W1+.16)
FX.put(birds(tl.S6-tl.S5A,.7,9,12),tl.S5A); FX.put(air(tl.S6-tl.S5A+.4,150,1500,[(0,0),(.05,.8),(.92,.8),(1,0)],.15,9),tl.S5A-.1)
FX.put(air(tl.CARD-tl.S6+.6,90,600,[(0,0),(.1,.8),(.9,.8),(1,0)],.14,10),tl.S6-.2); FX.put(clink(1900,.28,5),tl.S6+.30)
FX.put(air(.8,250,3200,[(0,0),(.4,1),(1,0)],.42,12),tl.CARD-.05)
# score in C: a small tune that keeps coming back (E G C' B G)
ch(0,tl.S1B,'C3 G3 E4','E4',.13,0,.8); P('E5',.10,1.4,.22); P('G5',.55,1.4,.19); P('C5',1.55,1.2,.17)
a,b=tl.S1B,tl.S2; m=(a+b)/2; ch(a,m-a,'A2 E3 C4','C5 E4',.17,.07); ch(m,b-m,'F2 C3 A3','C5 F4',.18,.08); P('A4',a+.05,1.6,.2); P('C5',a+.62,1.4,.17); P('E5',a+1.2,1.4,.19); P('C5',m+.05,1.5,.18); P('F5',m+.75,1.4,.18)
a,b=tl.S2,tl.S3; m=(a+b)/2; ch(a,m-a,'C3 G3 E4','G4 E4',.16); ch(m,b-m,'G2 D3 B3','G4 B4',.17); P('E5',a+.05,1.4,.2); P('G5',a+.6,1.4,.18); P('C5',a+1.2,1.4,.17); P('B4',m+.05,1.4,.18); P('D5',m+.7,1.4,.18)
a,b=tl.S3,tl.S4A; m=(a+b)/2; ch(a,m-a,'A2 E3 C4','E5 C5',.22,.11); ch(m,b-m,'F2 C3 A3','F5 C5 A4',.25,.14); P('A3 E5',a+.02,1.5,.25); P('G5',a+.52,1.3,.22); P('A5',a+1.05,1.3,.22); P('F3 C6',m+.02,1.6,.25); P('A5',m+.6,1.3,.21); P('G5',m+1.15,1.3,.2)
a,b=tl.S4A,tl.S5A; d=(b-a)/3; ch(a,d,'A2 E3 C4','E4',.11); ch(a+d,d,'F2 C3 A3','A4',.14); ch(a+2*d,d,'G2 D3 B3','B4 D4',.19,.07); P('E5',a+.35,2.,.17); P('C5',a+1.3,2.,.14); P('A4',a+d+.1,2.,.16); P('F5',a+d+.8,1.8,.17); P('G5',a+2*d+.05,1.8,.22); P('D5',a+2*d+.8,1.6,.18)
a,b=tl.S5A,tl.S5B; ch(a,tl.ANS-a,'A2 E3 C4','E4',.10); P('E5',a+.12,2.2,.17); ch(tl.ANS,b-tl.ANS,'F2 C3 A3','A4 C5',.17,.05,.8); P('C5',tl.ANS+.1,2.,.15); P('F5',tl.ANS+1.45,1.4,.22)
a,b=tl.S5B,tl.S6; m=(a+b)/2; timp(FX,note('C2'),a,.16); ch(a-.08,m-a,'C3 G3 E4','G5 C5 E5',.36,.24,.45); ch(m,b-m,'G2 D3 B3','G5 D5 B4',.32,.20,.6); P('C3 G3 E5',a,2.,.34); P('G5',a+.45,1.6,.30); P('C6',a+.95,1.8,.33); P('G3 B5',m,1.8,.30); P('G5',m+.6,1.5,.25); P('D5',m+1.15,1.4,.2)
a,b=tl.S6,tl.CARD; d=(b-a)/2; ch(a,d,'A2 E3 C4','C5 E4',.19,.08); ch(a+d,d,'F2 C3 A3','A4 C5',.21,.10); P('A3 E5',a+.05,2.2,.21); P('C5',a+.9,2.,.17); P('F3 A4',a+d,2.2,.19); P('C5',a+d+.8,1.8,.17); P('F5',a+d+1.5,1.6,.18)
a=tl.CARD; d=(E-a)/3; bdrum(FX,a+.35,.12)
for i,(lo,hi,tn) in enumerate((('C3 G3 E4','G5 E5',(('E5',.02,.26),('G5',.5,.24),('C6',1.,.25))),('F2 C3 A3','F5 C5',(('A5',.0,.21),('F5',.6,.19))),('C3 G3 E4','E5 G4',(('E5',.0,.24),('G5',.45,.22),('C6',.95,.24),('E6',1.4,.16))))): ch(a+i*d,d+(1.1 if i==2 else .1),lo,hi,.23,.10); [P(q,a+i*d+t,2.,v) for q,t,v in tn]
mus=room(PN.a,.30,2.5,.022,21,160,5400)*1.15+room(ST.a,.28,2.8,.03,22,170,5400); fx=room(FX.a,.12,.8,.010,23,200,7500)
e_=np.sqrt(np.maximum(uf((voice**2).mean(1),int(.12*SR)),0)); act=uf(np.clip(e_/.045,0,1),int(.35*SR)); duck=1-.46*np.clip(act*1.25,0,1); n=int(E*SR); mix=(bp(mus,lo=42,o=1)*duck[:,None]*1.35+fx*1.1+voice*1.2)[:n]; f=int(.5*SR); mix[-f:]*=np.cos(np.linspace(0,np.pi/2,f))[:,None]
rms=lambda x,a,b: round(float(20*np.log10(np.sqrt((x[int(a*SR):int(b*SR)]**2).mean())+1e-9)),1)
for nm,a,b in [(n_,a,b) for n_,a,b in tl.SH]: print(nm.ljust(6),'music',rms(mus*duck[:,None]*1.35,a,b),'voice',rms(voice*1.2,a,b),'fx',rms(fx*1.1,a,b))
master.run(mix,C+'mix.wav')
