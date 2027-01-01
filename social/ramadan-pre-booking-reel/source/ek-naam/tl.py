"""Ek Naam: one timeline (seconds) for picture and sound"""
import json,os
H=os.path.dirname(os.path.abspath(__file__)); V={int(k):v for k,v in json.load(open(H+'/../vo/marks.json')).items()}; X=json.load(open(H+'/talk.json')) if os.path.exists(H+'/talk.json') else {'ask':dict(dur=1.7,marks=[[.05,1.5]]),'ans':dict(dur=2.3,marks=[[.05,.7],[1.0,2.2]])}
d=lambda k:V[k]['dur']
S1=0.; V1=.55
S1B=V1+d(1)+.22; V2=S1B+.22
S2=V2+d(2)+.12; V3=S2+.22
S3=V3+d(3)+.12; V4=S3+.22
S4A=V4+d(4)+.25; V5=S4A+.40
S4=V5+V[5]['marks'][2][0]-.22; W0=S4+.42; W1=W0+2.05        # the pen starts and stops writing
S5A=V5+d(5)+.80; ASK=S5A+.95; ANS=ASK+X['ask']['dur']+.18
S5B=ANS+X['ans']['dur']+.10
S6=S5B+3.5; V6=S6+.55
CARD=V6+d(6)+.85; V7=CARD+1.0; END=V7+d(7)+1.6
SH=[('s1',S1,S1B),('s1b',S1B,S2),('s2',S2,S3),('s3',S3,S4A),('s4a',S4A,S4),('s4',S4,S5A),('s5a',S5A,S5B),('s5b',S5B,S6),('s6',S6,CARD),('card',CARD,END)]
if __name__=='__main__':
    for n,a,b in SH: print(n.ljust(5),round(a,2),round(b,2),'long',round(b-a,2),'frames',round((b-a)*30))
