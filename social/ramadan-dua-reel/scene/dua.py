"""two hands raised in dua, as a shadow"""
import numpy as np,cv2
from hand import *
def dua_mesh(sp=(-.05,.0,.075,.15),th=(.62,.10,.10,.12),curl=1.):
    fl=[(.26,.26,.14),(.26,.28,.16),(.28,.30,.18),(.32,.32,.20)]; fl=[tuple(curl*x for x in q) for q in fl]; v,tip=pose(fl,th,sp); return arm(v)
M0=None
def silhouette(shape,cx,cy,k,gap=.0,yaw=-.20,roll=.55,lift=0.,pitch=.35,P=None,fore=.32):
    """from the front; pinky edges together, forearms falling away to the sides. k = px per metre"""
    global M0
    if M0 is None: M0=dua_mesh()
    P,T=P or M0; q=P-np.array([.030,-.050,.045]); up,side,dep=-q[:,2],q[:,1],-q[:,0]      # pivot: pinky side of the wrist
    cr,sr=np.cos(roll),np.sin(roll); s2=side*cr-dep*sr; d2=side*sr+dep*cr; y=up*np.cos(pitch)+d2*np.sin(pitch); m=np.zeros((shape[0]*2,shape[1]*2),np.uint8)
    low=np.clip(-up-.02,0,None); s2=s2+low*fore        # elbows apart
    for sg in(-1,1):
        ca,sa=np.cos(yaw*sg),np.sin(yaw*sg); x=sg*(gap+.012+s2); X=x*ca+y*sa; Y=-x*sa+y*ca; px=(np.stack([cx+X*k,cy-(Y+lift)*k],-1)*32).astype(np.int32)
        for t in px[T]: cv2.fillConvexPoly(m,t,255,cv2.LINE_8,4)
    return cv2.resize(m,(shape[1],shape[0]),interpolation=cv2.INTER_AREA).astype(np.float32)/255
F0=None
def final(shape,cx,cy,k):
    """the pose used in the film: little fingers touching, palms open, elbows apart"""
    global F0
    if F0 is None: F0=dua_mesh(sp=(.0,.015,.035,.055),th=(-.15,.10,-.05,-.05),curl=1.10)
    return silhouette(shape,cx,cy,k,-.009,.33,.52,0,.78,F0,.92)
