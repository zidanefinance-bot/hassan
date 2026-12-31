"""lights.json for the light reel (positions in the 1242x2208 working picture)"""
import json,os,sys,numpy as np
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H); import tl
C3=(372,652)
P=lambda x,y:[round(x/576*1242),round(y/1024*2208)]
o=tl.ON1; C=dict(ncard=len([f for f in os.listdir(H+'/../e/b')]),ty=[-30,-30,-30,430],idx=dict(r1=[0,1],r2=[0,1],r3=[0,1],r4=[0,2]))
S1='r1b' if os.path.exists(H+'/../st/r1b.png') else 'r1'
C['r1']=dict(still=S1,pts=[P(376,650),P(410,475),P(123,640)],t=[o,o+.95,o+1.45],sig=34,off=[0,142],moon=.60,cam=[[-16,0,1.02,.0],[14,-6,1.095,.06]],boxes=[[*P(242,806),176,.30]],shade=.18,dust=44,bloom=[.16,.22])
# the lane: near to far, a hamper at the door and then its window; the string of lights comes last
S2='r2b' if os.path.exists(H+'/../st/r2b.png') else 'r2'; a=tl.S2+.34; g=.27
G=[[(160,1080),(110,1300),(90,900)],[(1118,1067),(1160,1300),(1160,900)],[(220,1764),(120,1700)],[(1026,1773),(1120,1700)],[(318,1172),(433,1013),(330,1290)],[(920,1229),(917,1016),(960,1290)],[(404,1490),(472,1388)],[(881,1511),(771,1339)],[(498,1005),(409,1238),(500,1230),(524,1290)],[(809,1078),(754,1269),(725,1212),(840,1180)],[(571,1141),(524,1118),(648,1156),(712,1139),(749,1118)]]
pts=[];t=[];N2=[]
for i,q in enumerate(G):
    k=a+g*i*(1-.018*i) if i<10 else a+g*10*(1-.018*10)+.10
    N2.append(round(k,3))
    for j,p in enumerate(q): pts.append(p); t.append(round(k+.02*j,3))
C['r2']=dict(notes=N2,still=S2,pts=pts,t=t,sig=22,off=[0,40],moon=.58,cam=[[0,0,1.0,.0],[0,-10,1.075,.22]],d0=.35,boxes=[[160,1700,118,a-.24,2.2],[1086,1700,118,a+g-.24,2.2],[334,1404,56,a+g*4-.30],[921,1395,54,a+g*5-.34]],shade=.20,dust=60,bloom=[.18,.24])
# the whole neighbourhood: a wave from one house outwards
r=np.random.default_rng(4)
if os.path.exists(H+'/r3_p.npy'):
    p=np.load(H+'/r3_p.npy')[:,:2]; c0=np.array(P(*C3)) if 'C3' in globals() else p[np.argmax(p[:,1])]; d=np.linalg.norm((p-c0)*[1,.85],axis=1); d/=d.max(); a=tl.S3+.10; t=a+3.05*d**.80+r.uniform(-.09,.09,len(p)); t[np.argmin(d)]=a
    C['r3']=dict(still='r3',pts=p.tolist(),t=np.round(t,3).tolist(),sig=6,off=[[0,150],[0,120]],moon=.50,cam=[[-6,0,1.20,.10],[6,6,1.055,.02]],shade=.62,dust=70,amb=1.08,bloom=[.22,.32])
if os.path.exists(H+'/r4_p.npy'):
    p=np.load(H+'/r4_p.npy')[:,:2]; t=np.where(r.uniform(0,1,len(p))<.72,tl.S4-1.,tl.S4+r.uniform(0,1.9,len(p))); p=np.vstack([p[p[:,1]>1100],[P(300,190),P(560,300),P(60,300)]]); t=np.append(t[:len(p)-3],[tl.S4-1.]*3); C['r4']=dict(hang=[*P(150,0),*P(462,330),*P(286,0),*P(289,112)],still='r4',pts=p.tolist(),t=np.round(t,3).tolist(),sig=5,off=[[0,40],[0,165]],moon=.72,cam=[[-10,0,1.03,.0],[12,0,1.06,.02]],shade=.10,dust=50,bloom=[.18,.26])
json.dump(C,open(H+'/lights.json','w')); print(list(C))
