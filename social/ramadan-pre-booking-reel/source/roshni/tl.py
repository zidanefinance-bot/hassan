"""Light reel: one timeline (seconds) for picture and sound"""
import json,os
H=os.path.dirname(os.path.abspath(__file__)); V=json.load(open(H+'/voice.json')) if os.path.exists(H+'/voice.json') else {}
d=lambda k,x:V[k]['dur'] if k in V else x
m=lambda k,i,x:V[k]['marks'][i] if k in V else x
# r1: one house. knock, light, the line
KNOCK=(1.05,1.33); ON1=1.95
V1=2.35; e1=V1+d('r1',3.2)
S2=e1+.35; V2=S2+.30; e2=V2+d('r2',3.2)
S3=max(e2+.35,S2+3.6); V3=S3+.35; e3=V3+d('r3',3.2)
S4=max(e3+.55,S3+4.0); V4=S4+.85; e4=V4+d('r4',4.4)
CARD=e4+.75; V5=CARD+.75; END=V5+d('r5',4.4)+1.9
if __name__=='__main__': print({k:round(v,2) for k,v in globals().items() if isinstance(v,float)})
