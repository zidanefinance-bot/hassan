"""python feast.py <set: feast|eaten> <light> <scale> <spp> <out> [threads]"""
import sys; sys.path.insert(0,'.')
import kit as K,food as F,top as T,bpy,math,time
from math import pi
BX=(0,-6.15)
def full(x,y,R,seed,big=False):
    k=R/1.3; z=T.Z-.02
    F.rice(x-.18*k,y+.22*k,z,.60*k*1.12,.30*k,int(2700*k*k),seed)
    K.roti(x+.40*k,y-.36*k,z+.05,.62*k,.5+seed,.15,.15+pi*.98,seed=30+seed); K.roti(x+.43*k,y-.33*k,z+.10,.60*k,.62+seed,.15,.15+pi*.98,seed=31+seed)
    F.pakora(x-.52*k,y-.40*k,z,.17*k*1.1,seed,1.); F.pakora(x-.26*k,y-.62*k,z,.16*k*1.1,seed+3,2.2)
    K.date(x-.80*k if big else x-.74*k,y-.04*k,z+.10,1.25,.82*k+.1,70+seed); 
    if big: K.date(x+.12,y-.82,z+.10,.25,.95,75+seed)
def scene(s):
    calm=[(x,y,r*1.3) for x,y,r in T.KIDS+[T.AM]]+[(0,-6.15,3.4)]; K.cloth('cloth.png',calm=calm,h=27.,ny=1300) if s=='feast' else K.cloth('cloth.png',calm=calm)
    for i,(x,y,r) in enumerate(T.KIDS): K.plate(x,y,r,rot=i)
    K.plate(*T.AM[:2],T.AM[2],rot=.3); st=K.steel(); sh=K.lin('#b01230')
    if s=='feast':
        for i,(x,y,r) in enumerate(T.KIDS): full(x,y,r,i+1)
        full(*T.AM[:2],T.AM[2],7,True)
        K.tumbler(-2.02,-.55,.38,1.0,mat=st,col=sh); K.tumbler(2.02,-.55,.38,1.0,mat=st,col=sh); F.bowl(-1.98,-1.85,.60,.34,seed=2); F.bowl(1.98,-1.85,.60,.34,seed=5)
        Z=F.carton(*BX); g=[('p1',-1.36,.66,.12,1.50),('p5',.02,.74,-.05,1.52),('p6',1.38,.66,-.12,1.44),('p2',-1.02,-.66,-.09,1.78),('p4',1.02,-.66,.08,1.86)]
        fill=K.pbr('shade',K.lin('#6b4a2e'),.9)[0]; K.mesh('fill',[(BX[0]-2.1,BX[1]-1.5,.95),(BX[0]+2.1,BX[1]-1.5,.95),(BX[0]+2.1,BX[1]+1.5,.95),(BX[0]-2.1,BX[1]+1.5,.95)],[(0,1,2,3)],fill,smooth=False)
        for i,(p,dx,dy,r,w) in enumerate(g): F.pack(f'../img/{p}.png',BX[0]+dx,BX[1]+dy,1.05+.10*(i%2)+(.22 if i>2 else 0),w,r)
    else:
        for i,(x,y,r) in enumerate(T.KIDS):
            for j in range(3): F.seed_(x+.35*math.cos(j*2.2+i),y+.35*math.sin(j*2.2+i),T.Z,j*1.3+i)
        crumbs(*T.AM[:2]); K.tumbler(-1.98,-.62,.40,1.0,mat=st,fill=.3); K.tumbler(1.98,-.62,.40,1.0,mat=st,fill=.3)
def crumbs(x,y):
    import numpy as np; g=np.random.default_rng(4); v,f=F.ell(.062,.0155,.0145,8,6); m=K.pbr('riceE',K.lin('#efdcb4'),.5,sss=.2)[0]
    P=[(x+.30+g.normal(0,.20),y+.18+g.normal(0,.16)) for _ in range(17)]+[(x+g.normal(0,.45),y+g.normal(0,.4)) for _ in range(7)]; F.merge('riceE',v,f,[F.xf((a,b,T.Z+.02),0,g.random()*6,0,1) for a,b in P],m)
    for a,b,r in((-.42,-.20,.5),(-.28,-.36,1.5),(-.52,-.42,2.5)): F.seed_(x+a,y+b,T.Z,r,1.1)
    K.roti(x+.52,y-.42,T.Z+.0,.34,1.1,.2,1.25,seed=44); 
    # a wiped smear of daal
    a=np.linspace(0,1,60); pts=np.stack([x-.35+.95*a,y+.52+.16*np.sin(2.4*a+.4)-.22*a],-1); wd=.075*np.sin(np.pi*np.clip(a*1.02,0,1))**.5*(1+.5*K.vn(np.stack([a*9,0*a,0*a],-1),1,3)); V=np.concatenate([np.c_[pts[:,0],pts[:,1]+wd,0*a+T.Z-.008],np.c_[pts[:,0],pts[:,1]-wd,0*a+T.Z-.008]]); m2=K.pbr('smear',K.lin('#dba23c'),.25,coat=.5,alpha=.62)[0]; K.mesh('smear',V,[(i,60+i,61+i,i+1) for i in range(59)],m2)
VIEWS={'feast':(0,2.75,6.2*T.OVER,1.0,None)}
if __name__=='__main__':
    a=sys.argv; s,l,sc,spp,out=a[1],a[2],float(a[3]),int(a[4]),a[5]; K.reset(); scene(s); T.light(l)
    if s=='feast': w=6.2*T.OVER; ppu=1080*T.OVER*sc/w; hh=17.6; K.camera(0,-2.15,w,round(1080*T.OVER*sc),round(hh*ppu),dist=34)
    else: K.camera(T.VIEW[0],T.VIEW[1],6.2*T.OVER,round(1080*T.OVER*sc),round(1920*T.OVER*sc))
    K.setup(spp,True,int(a[6]) if len(a)>6 else 4); t=time.time(); K.shoot(out); print('RENDER',s,l,round(time.time()-t,1),flush=True)
