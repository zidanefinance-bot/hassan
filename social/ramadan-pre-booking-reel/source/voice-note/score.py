"""Voice-note reel sound: voice messages, phone sounds, score. writes mix.wav"""
import sys,json; R='/tmp/claude-0/s/889291220374/scratchpad/real/'; sys.path[:0]=[R,R+'snd',R+'c']
import vox,subprocess,numpy as np,soundfile as sf
from orch import *
import tl; T=tl.T; E=T['end']; C=R+'c/'
PN,ST,FX,VO,NA,CH=[Bus(E+2) for _ in range(6)]
def p(s,t,d=1.6,v=.2):
    for q in s.split(): piano(PN,note(q),t+np.random.default_rng(int(t*100)).uniform(0,.012),d,v,.85)
# ---- voices
for k in ('n1','n2','n3'): VO.put(phone(np.load(C+k+'.npy'),seed=ord(k[1])),T[k],1.,pan=0)
for k in ('n4','n7'): NA.put(np.load(C+k+'.npy').astype(float),T[k])
voice=VO.a*1.22+room(NA.a,.07,.7,.012,11,220,5200)*1.45
# ---- phone
FX.put(buzz(1.5),T['buzz1']); FX.put(tick(.9),T['tap1']); FX.put(buzz(1.2,seed=3),T['b2']); FX.put(tick(.9),T['b2']+.95); FX.put(buzz(1.2,seed=4),T['b3']); FX.put(tick(.9),T['b3']+.95)
for k,a in (('p1',79),('p2',81),('p3',79)): FX.put(pop(a,.75),T[k])
for k in ('e1','e2','e3'): FX.put(pop(86,.5),T[k]+.12)
FX.put(air(.8,300,3500,[(0,0),(.5,1),(1,0)],.22,3),T['out']-.05)
SC=[note(q) for q in 'G5 B5 D6 E6 D6 G6 B6 A6 D6 E6 G6 B6'.split()]
for i,t in enumerate(T['stack']): FX.put(buzz(max(.25,.95-.09*i),seed=10+i),t) if i<7 else None; FX.put(pop(SC[i],.80),t,pan=[-.4,.4,-.2,.3][i%4]); box(PN,SC[i],t+.02,.34,1.6,pan=[-.4,.4,-.2,.3][i%4])
FX.put(buzz(1.1,seed=30),T['msg']); FX.put(pop(83,.9),T['msg']+.02); FX.put(tick(1.),T['card']-.06); FX.put(air(1.,250,3800,[(0,0),(.35,1),(1,0)],.45,9),T['card']-.1)
FX.put(air(E,90,520,[(0,.7),(.9,.7),(1,0)],.07,8),0)
# ---- the duas, overlapping
D=[('d1_maya',0),('d3_jon',2),('d2_sofia',3),('d5_aliya',4),('d7_sam',5),('d6_nina',6),('d9_omar',8),('d4_bob',9),('d8_maya',10)]
for n,(f,i) in enumerate(D):
    x,_=vox.edit(f+'_1',1.,0,[.2,.2]); CH.put(phone(x,seed=40+n),T['stack'][i]+.10,.62,pan=(-.75,.7,-.35,.45,-.6,.6,-.2,.25,.8)[n])
chor=room(CH.a,.25,1.4,.02,31,220,4800)
# ---- score: G, warm and simple; it grows with the messages
def ch(t,d,lo,hi,v=.17,tune=()):
    pad(ST,chord(lo),t-.1,d,v*.85,1.3,1.8)
    for q in lo.split()[:2]: strings(ST,'cello',note(q),t-.1,d,v*1.5,1.3,1.8,hi=2200)
    for q in hi.split(): strings(ST,'viol',note(q),t,d,v*.62,1.4,1.8,hi=3600)
    for q,a,w in tune: p(q,t+a,1.6,w)
a=T['n1']; ch(0,a-.2,'G2 D3 B3','D4',.10,[('D5',.25,.15),('G5',.80,.14)])
e=T['e1']; m=(a+e)/2; ch(a,m-a,'G2 D3 B3','D4',.13,[('B4',.1,.13),('D5',1.5,.12)]); ch(m,T['b2']-m,'E2 B2 G3','B4',.14,[('G4',.1,.14),('E5',1.3,.14),('D5',2.4,.12)])
a=T['n2']; e=T['e2']; m=(a+e)/2+.3; ch(T['b2']+.3,a-T['b2']-.3,'C3 G3 E4','E4',.13,[('E5',.5,.14)]); ch(a,m-a,'C3 G3 E4','G4',.15,[('G4',.1,.13),('C5',1.4,.12)]); ch(m,T['b3']-m,'D3 A3 F#4','A4',.16,[('F#5',.1,.14),('A5',1.2,.15)])
a=T['n3']; e=T['e3']; m=(a+e)/2+.2; ch(T['b3']+.3,a-T['b3']-.3,'E3 B3 G4','B4',.15,[('G5',.4,.14)]); ch(a,m-a,'E3 B3 G4','B4',.16,[('B4',.1,.14),('E5',1.5,.13)]); ch(m,T['out']-m,'C3 G3 E4','G4 C5',.19,[('E5',.1,.17),('G5',1.1,.18)])
o=T['out']; L=T['line']; g=(L-o)/4
for i,(lo,hi) in enumerate((('C3 G3 E4','E4 G4'),('D3 A3 F#4','F#4 A4'),('E3 B3 G4','G4 B4'),('D3 A3 D4','A4 D5'))): ch(o+i*g,g+.15,lo,hi,.17+.05*i,[(hi.split()[1].replace('4','5'),.0,.20+.03*i)]); horn(ST,note(lo.split()[1]),o+i*g,g,.09+.035*i)
n=T['n4']; w2=T['w2']+.08; p('G2 D3 G3',L+.02,2.2,.20); ch(w2-.05,T['card']-w2+.2,'C3 G3 E4','E5 G4',.26,[('G5',.0,.24),('E5',.7,.20),('D5',1.35,.20)]); horn(ST,note('G3'),w2,2.2,.18)
c=T['card']; timp(FX,note('G2'),c,.20); bdrum(FX,c,.16)
for i,(lo,hi,tn) in enumerate((('G2 D3 B3','D5 G4',[('G5',.0,.30),('B5',.42,.26),('D6',.84,.28)]),('C3 G3 E4','E5 C5',[('E5',.0,.24),('G5',.5,.24)]),('G2 D3 B3','D5 B4',[('D5',.0,.26),('G5',.55,.28)]))): d=(E-c-.2)/3; ch(c+i*d,d+(1.2 if i==2 else .1),lo,hi,.27,tn); horn(ST,note(lo.split()[1]),c+i*d,d,.16)
# ---- mix
mus=room(PN.a,.32,2.6,.022,21,160,5600)*1.15+room(ST.a,.28,2.8,.03,22,150,5200)*1.0; fx=room(FX.a,.13,.8,.009,23,180,7500)
e_=np.sqrt(np.maximum(uf((voice**2).mean(1),int(.12*SR)),0)); act=uf(np.clip(e_/.045,0,1),int(.35*SR)); duck=1-.46*np.clip(act*1.25,0,1); n=int(E*SR)
G=dict(m=1.45,f=1.05,c=1.25); mix=(bp(mus,lo=42,o=1)*duck[:,None]*G['m']+fx*G['f']+chor*G['c']+voice*1.25)[:n]; f=int(.5*SR); mix[-f:]*=np.cos(np.linspace(0,np.pi/2,f))[:,None]
rms=lambda x,a,b: round(float(20*np.log10(np.sqrt((x[int(a*SR):int(b*SR)]**2).mean())+1e-9)),1)
for nm,a,b in (('lock',0,T['tap1']),('note1',T['n1'],T['e1']),('note2',T['n2'],T['e2']),('note3',T['n3'],T['e3']),('pile',T['out'],T['line']),('words',T['n4'],T['msg']),('card',T['card'],E)): print(nm.ljust(6),'music',rms((mus*duck[:,None]*G['m']),a,b),'voice',rms(voice*1.25,a,b),'fx',rms(fx*G['f'],a,b),'duas',rms(chor*G['c'],a,b))
import master; master.run(mix,C+'mix.wav')
