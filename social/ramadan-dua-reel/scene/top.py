"""top view of the dastarkhwan.  python top.py <state> <light> <scale> <spp> <out> [threads]"""
import sys; sys.path.insert(0,'.')
import kit as K, math, bpy, time
from math import pi
KIDS=[(-2.03,1.35,.95),(0,1.78,.95),(2.03,1.35,.95)]; AM=(0,-1.15,1.3)
VIEW=(0,.55); W=6.2; OVER=1.08
Z=.10
def mv(f):
    def g(*a,**k): o=f(*a,**k); o.name='mv'; return o
    return g
def dates3(cx,cy,r,seed,n=3,s=1.):
    for i in range(n):
        a=pi/2+i*2*pi/3+.12*math.sin(seed*3+i); K.date(cx+r*math.cos(a),cy+r*math.sin(a),Z+.10,a+pi/2+.35*math.sin(seed*5+i*2),s,seed+i)
KEND=[(-2.03+.02,1.35-.02),(0,1.78-.0),(2.03-.02,1.35-.02)]        # where Ammi's date lands
AMD=[(-.52,-1.16),(0,-.72),(.52,-1.16)]                                     # her three dates, one for each child
def ammi_dates(which): 
    for i in which: mv(K.date)(AMD[i][0],AMD[i][1],Z+.10,[.55,1.45,2.45][i],1.0,40+i)
def given(which):
    for i in which: K.date(KEND[i][0],KEND[i][1],Z+.10,[.55,1.45,2.45][i],1.0,40+i)
RP=[(100,220),(-20,100),(220,340)]; RP=[(p,q) for p,q in RP]
PIECE=[(140,260),(20,140),(-100,20)]                                         # left, top-right, bottom-right thirds
PEND=[(-2.03+.05,1.35-.10),(0.02,1.78-.12),(2.03-.02,1.35-.10)]
def piece(i,x,y,z=Z+.045): return K.roti(x,y,z,.86,0,PIECE[i][0]*pi/180+.02,PIECE[i][1]*pi/180-.02,seed=5+i)
POFF=[(math.cos((p+q)/2*pi/180)*.05,math.sin((p+q)/2*pi/180)*.05) for p,q in PIECE]
def base(small=False):
    K.cloth('cloth.png',calm=[(x,y,r*1.25) for x,y,r in KIDS+[AM]]); 
    for i,(x,y,r) in enumerate(KIDS): K.plate(x,y,r,rot=i)
    K.plate(*AM[:2],AM[2],rot=.3); st=K.steel(); K.tumbler(-1.98,-.62,.40,1.0,mat=st); K.tumbler(1.98,-.62,.40,1.0,mat=st)
def state(s):
    if s=='S0': return
    if s in('d1a','d1b'):
        for i,(x,y,r) in enumerate(KIDS): 
            for j,a in enumerate((90,210,330)): 
                a=a*pi/180+[.2,0,-.2][i]; K.date(x+.52*math.cos(a),y+.52*math.sin(a),Z+.10,a+pi/2+[.3,-.2,.25][(i+j)%3],.98,10*i+j)
        (ammi_dates if s=='d1a' else given)(range(3))
    if s in('d9a','d9b'):
        for i,(x,y,r) in enumerate(KIDS): K.roti(x,y+.02,Z+.02,.66,i*1.9,seed=20+i)
        for i in range(3):
            if s=='d9a': mv(piece)(i,AM[0]+POFF[i][0]*1.3,AM[1]+POFF[i][1]*1.3)
            else: x,y=PEND[i]; piece(i,x-math.cos(sum(PIECE[i])/2*pi/180)*.42,y-math.sin(sum(PIECE[i])/2*pi/180)*.42,Z+.10)
    if s in('d17a','d17b'):
        for i,(x,y,r) in enumerate(KIDS): K.date(x+(0 if i!=1 else -.17),y+(0 if i!=1 else .06),Z+.10,[.4,1.5,2.6][i],1,60+i)
        if s=='d17a': mv(K.date)(0,-1.10,Z+.10,1.45,1.0,41)
        else: K.date(.20,1.74,Z+.10,1.45,1.0,41)
def light(l):
    if l=='amb': K.sky_soft()
    else: K.world((0,0,0),0)
    if l=='key': K.sun((.62,-.42,-.70),(1,.76,.48),5.2,.035)       # low evening sun from the upper left
    if l=='moon': K.sun((-.93,.10,-.33),(.62,.76,1.),3.4,.02)       # low cool light from the right: a crescent on every plate
    if l=='door': K.sun((-.12,-.90,-.42),(1,.70,.40),5.2,.05)       # warm light from the open door, above
def run(st,l,scale,spp,out,thr=4,view=None):
    K.reset(); base(); state(st); light(l if l!='mask' else 'none'); cx,cy,w,rx,ry=view or(VIEW[0],VIEW[1],W*OVER,round(1080*OVER*scale),round(1920*OVER*scale))
    if l=='mask': K.maskmode('mv')
    K.camera(cx,cy,w,rx,ry); K.setup(spp,l!='mask',thr)
    if st!='S0':   # only the part of the frame that changes
        r=bpy.context.scene.render; r.use_border=True; r.use_crop_to_border=False; h=w*ry/rx; r.border_min_x,r.border_max_x=0,1; r.border_min_y,r.border_max_y=(-2.75-cy)/h+.5,(2.95-cy)/h+.5
    t=time.time(); K.shoot(out); print('RENDER',st,l,rx,ry,round(time.time()-t,1),flush=True)
if __name__=='__main__':
    a=sys.argv; run(a[1],a[2],float(a[3]),int(a[4]),a[5],int(a[6]) if len(a)>6 else 4)
