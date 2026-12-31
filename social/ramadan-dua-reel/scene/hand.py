"""Ammi's hand, only ever as a shadow. Skinned in numpy, projected along the sun onto the cloth."""
import numpy as np, cv2
from scipy.optimize import minimize
D=np.load('hand.npz'); V0,W0,T0=D['v'],D['w'],D['t']; G=list(D['g']); JN=list(D['jn']); JP={n:D['j'][i] for i,n in enumerate(JN)}
FG=['index-finger','middle-finger','ring-finger','pinky-finger']
def R(ax,a):
    ax=np.asarray(ax,float); ax=ax/np.linalg.norm(ax); K=np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]]); return np.eye(3)+np.sin(a)*K+(1-np.cos(a))*K@K
def pose(flex,thumb,spread=(0,0,0,0)):
    """flex: 4x3 radians, thumb: (swing, fold, bend1, bend2)"""
    M={n:np.eye(4) for n in G}
    def rot(p,r,par): m=np.eye(4); m[:3,:3]=r; m[:3,3]=p-r@p; return par@m
    for f,(a,b,c),s in zip(FG,flex,spread):
        q=rot(JP[f+'-phalanx-proximal'],R((0,1,0),a)@R((1,0,0),s),np.eye(4)); M[f+'-phalanx-proximal']=q
        q=rot(JP[f+'-phalanx-intermediate'],R((0,1,0),b),q); M[f+'-phalanx-intermediate']=q
        q=rot(JP[f+'-phalanx-distal'],R((0,1,0),c),q); M[f+'-phalanx-distal']=q; M[f+'-tip']=q
    d=JP['thumb-phalanx-proximal']-JP['thumb-metacarpal']; d/=np.linalg.norm(d); fold=np.cross(d,(-1,0,0)); 
    q=rot(JP['thumb-metacarpal'],R((1,0,0),thumb[0])@R((0,0,1),thumb[1]),np.eye(4)); M['thumb-metacarpal']=q
    q=rot(JP['thumb-phalanx-proximal'],R((1,.0,0),thumb[2])@R((0,1,0),thumb[2]*.5),q); M['thumb-phalanx-proximal']=q
    q=rot(JP['thumb-phalanx-distal'],R((1,.0,0),thumb[3])@R((0,1,0),thumb[3]*.5),q); M['thumb-phalanx-distal']=q; M['thumb-tip']=q
    A=np.stack([M[n] for n in G]); h=np.c_[V0,np.ones(len(V0))]; v=np.einsum('vj,jab,vb->va',W0,A,h)[:,:3]; tip=lambda n:(M[n]@np.r_[JP[n],1])[:3]; return v,tip
def pinch():
    fl=[(.62,.62,.35),(.75,.72,.4),(.55,.75,.4),(.40,.70,.4)]
    def cost(x): v,t=pose(fl,x); a,b=t('thumb-tip'),t('index-finger-tip'); return ((np.linalg.norm(a-b)-.017)**2)*4e3+.02*np.sum(x**2)
    b=min((minimize(cost,x0,method='Nelder-Mead',options=dict(maxiter=900)) for x0 in([-.4,.2,-.2,-.2],[.4,.2,.2,.2],[-.6,-.4,-.3,-.2])),key=lambda r:r.fun); v,t=pose(fl,b.x); return v,(t('thumb-tip')+t('index-finger-tip'))/2,b
def tube(c0,c1,r0,r1,n=20):
    c0,c1=np.asarray(c0,float),np.asarray(c1,float); d=c1-c0; d/=np.linalg.norm(d); u=np.cross(d,(0,1,.1)); u/=np.linalg.norm(u); w=np.cross(d,u); a=np.linspace(0,2*np.pi,n,endpoint=False); ring=lambda c,r:c+r*(np.outer(np.cos(a),u)+np.outer(np.sin(a),w)); v=np.r_[ring(c0,r0),ring(c1,r1)]; t=[(i,(i+1)%n,n+i) for i in range(n)]+[((i+1)%n,n+(i+1)%n,n+i) for i in range(n)]; return v,np.array(t)
def torus(c,d,R0,r,n=40,k=8):
    d=np.asarray(d,float); d/=np.linalg.norm(d); u=np.cross(d,(0,1,.1)); u/=np.linalg.norm(u); w=np.cross(d,u); a=np.linspace(0,2*np.pi,n,endpoint=False); b=np.linspace(0,2*np.pi,k,endpoint=False); A,B=np.meshgrid(a,b,indexing='ij'); P=np.asarray(c)+((R0+r*np.cos(B))[...,None]*(np.cos(A)[...,None]*u+np.sin(A)[...,None]*w)+(r*np.sin(B))[...,None]*d); i=np.arange(n*k).reshape(n,k); j=np.roll(i,-1,0); l=np.roll(i,-1,1); m=np.roll(j,-1,1); return P.reshape(-1,3),np.r_[np.stack([i,j,l],-1).reshape(-1,3),np.stack([j,m,l],-1).reshape(-1,3)]
def join(ps):
    v,t,n=[],[],0
    for a,b in ps: v.append(a); t.append(b+n); n+=len(a)
    return np.concatenate(v),np.concatenate(t)
def arm(v,sleeve=True,bangles=True):
    """forearm along +Z of the model, with four chooriyan and a loose sleeve"""
    c=np.array([.036,-.012,.075]); e=np.array([.030,-.012,.40]); ps=[(v,T0),tube(c-[0,0,.012],c+[0,0,.06],.0265,.029),tube(c+[0,0,.06],e,.029,.043)]
    if bangles:
        for i,z in enumerate((.100,.109,.118,.127)): ps.append(torus((.0345+.003*np.sin(i*2),-.012-.002*np.cos(i*3),z),(.05*np.sin(i),.06*np.cos(i*2),1),.0385,.0017))
    if sleeve: ps+=[tube((.035,-.012,.175),(.032,-.012,.26),.060,.064),tube((.032,-.012,.26),(.03,-.012,.62),.064,.082)]
    return join(ps)
def shadow(P,T,world2px,shape,sun=(.62,-.42,-.70),ss=2):
    q=P[:,:2]+np.outer(P[:,2]/-sun[2],sun[:2]); px=(world2px(q)*ss*16).astype(np.int32); m=np.zeros((shape[0]*ss,shape[1]*ss),np.uint8)
    for t in px[T]: cv2.fillConvexPoly(m,t,255,cv2.LINE_8,4)
    return cv2.resize(m,(shape[1],shape[0]),interpolation=cv2.INTER_AREA).astype(np.float32)/255
