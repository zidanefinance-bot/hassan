"""iftar, cooked from what is in the hamper: rice, chana, daal, atta, khajoor, sharbat"""
import kit as K,bpy,math,numpy as np,os
from math import pi
def merge(name,base_v,base_f,mats_,m,smooth=True):
    n=len(base_v); V=np.concatenate([base_v@M[:3,:3].T+M[:3,3] for M in mats_]); F=np.concatenate([base_f+i*n for i in range(len(mats_))]); return K.mesh(name,V,F,m,smooth)
def ell(a,b,c,n=10,k=7):
    u=np.linspace(0.02,pi-.02,k); t=np.linspace(0,2*pi,n,endpoint=False); U,T=np.meshgrid(u,t,indexing='ij'); v=np.stack([-np.cos(U)*a,np.sin(U)**.8*np.cos(T)*b,np.sin(U)**.8*np.sin(T)*c],-1).reshape(-1,3); f=np.array([(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(k-1) for j in range(n)]); return v,f
def xf(p,ax,ang,tilt,s=1.):
    ca,sa=math.cos(ang),math.sin(ang); ct,st=math.cos(tilt),math.sin(tilt); R=np.array([[ca,-sa,0],[sa,ca,0],[0,0,1]])@np.array([[ct,0,st],[0,1,0],[-st,0,ct]]); M=np.eye(4); M[:3,:3]=R*s; M[:3,3]=p; return M
def mound(r,phi,R,h,seed): 
    q=np.stack([r*np.cos(phi),r*np.sin(phi),0*r],-1); return h*(1-(r/R)**2.2)*(1+.18*K.vn(q,2.2,seed))+.05*K.vn(q,5,seed+1)
def rice(x,y,z,R=.62,h=.30,n=2300,seed=0):
    g=np.random.default_rng(seed); M={0:[],1:[],2:[]}; wob=lambda p:1+.10*np.sin(2*p+seed)+.06*np.sin(3*p+2*seed)
    for i in range(n):
        r=R*math.sqrt(g.random()); p=g.random()*2*pi; r_=r*wob(p); zz=float(mound(np.array([r]),np.array([p]),R,h,seed)[0]); M[int(g.choice(3,p=[.70,.18,.12]))].append(xf((x+r_*math.cos(p),y+r_*math.sin(p),z+zz+g.random()*.03),0,g.random()*2*pi,g.normal(0,.35),g.uniform(.85,1.15)))
    v,f=ell(.050,.0125,.0118,8,6); 
    for i,c in enumerate(('#f1e3c4','#e4bf7d','#dd9b3f')):
        nm='rice%d'%i; m=bpy.data.materials.get(nm) or K.pbr(nm,K.lin(c),.5,sss=.25,sssr=(.05,.04,.02))[0]; merge('rice',v,f,M[i],m)
    # dark core so no plate shows through
    k=K.lathe('core',[(0.0005,h*.88),(R*.4,h*.75),(R*.7,h*.45),(R*.9,h*.12),(R*.95,0)],bpy.data.materials['rice1'],48); k.location=(x,y,z); 
    cv,cf=ell(.056,.050,.050,12,9); m=bpy.data.materials.get('chana') or K.pbr('chana',K.lin('#5b3520'),.4,coat=.3)[0]; L=[]
    for i in range(int(20*R/.62)):
        r=R*.86*math.sqrt(g.random()); p=g.random()*2*pi; L.append(xf((x+r*math.cos(p),y+r*math.sin(p),z+float(mound(np.array([r]),np.array([p]),R,h,seed)[0])+.045),0,g.random()*6,g.random()*3,g.uniform(.85,1.1)))
    merge('chana',cv,cf,L,m); green(x,y,z+h*.9,R*.55,9,seed)
def green(x,y,z,R,n,seed):
    """chopped coriander"""
    g=np.random.default_rng(seed+77); m=bpy.data.materials.get('leaf') or K.pbr('leaf',K.lin('#3f7a2a'),.55,sss=.2,sssr=(.03,.06,.01))[0]; V=[];F=[]
    for i in range(n):
        r=R*math.sqrt(g.random()); p=g.random()*2*pi; c=np.array([x+r*math.cos(p),y+r*math.sin(p),z+.03]); a0=g.random()*6; s=g.uniform(.035,.065); k=len(V); V.append(c+[0,0,.012])
        for j in range(10): q=a0+j*2*pi/10; rr=s*(1 if j%2 else .55); V.append(c+[rr*math.cos(q),rr*math.sin(q),g.uniform(-.008,.012)])
        F+=[(k,k+1+j,k+1+(j+1)%10) for j in range(10)]
    K.mesh('leaf',V,F,m)
def bowl(x,y,R=.62,h=.36,z=.03,fill='daal',seed=0):
    q=K.smoothp([(0,.05),(R*.5,.05),(R*.74,.14),(R*.92,h*.7),(R*.985,h*.97),(R*1.0,h),(R*1.02,h*.985),(R*.96,h*.66),(R*.78,.09),(R*.5,0),(0,0)],8); o=K.lathe('bowl',q,K.ceramic(R),128); o.location=(x,y,z); 
    if fill!='daal': return
    m=bpy.data.materials.get('daal')
    if not m:
        m,t,b=K.pbr('daal',K.lin('#e2a02c'),.22,coat=.7,coatr=.06,sss=.3,sssr=(.1,.06,.02)); n=K.noise(t,5,6,.62); r=K.ramp(t,n.outputs[0],[(.3,K.lin('#c97f17')),(.55,K.lin('#e6a631')),(.75,K.lin('#f2c357'))]); t.links.new(r.outputs[0],b.inputs['Base Color']); n2=K.noise(t,14,5,.6); K.bump(t,b,n2.outputs[0],.35,.03)
    f=h*.74; rr=R*.93; d=K.lathe('daalf',[(.0005,f+.035),(rr*.35,f+.03),(rr*.7,f+.012),(rr*.97,f),(rr,f+.01)],m,96); d.location=(x,y,z)
    g=np.random.default_rng(seed+5); oil=bpy.data.materials.get('tarka') or K.pbr('tarka',K.lin('#a8320f'),.12,coat=1,trans=.35)[0]; 
    for i in range(9):
        a=g.random()*6.3; r=rr*.72*math.sqrt(g.random()); s=g.uniform(.05,.15); o=K.lathe('oil',[(.0005,.012),(s*.7,.010),(s,.0)],oil,24); o.location=(x+r*math.cos(a),y+r*math.sin(a),z+f+.028); o.scale=(1,g.uniform(.6,1),1); o.rotation_euler=(0,0,a)
    v,fc=ell(.05,.011,.011,8,6); jm=bpy.data.materials.get('jeera') or K.pbr('jeera',K.lin('#4a2a12'),.6)[0]; merge('jeera',v,fc,[xf((x+(q:=rr*.6*math.sqrt(g.random()))*math.cos(a:=g.random()*6.3),y+q*math.sin(a),z+f+.045),0,g.random()*6,0,1) for i in range(34)],jm)
    cv,cf=ell(.17,.034,.030,10,12); cm=bpy.data.materials.get('mirch') or K.pbr('mirch',K.lin('#8e1410'),.25,coat=.6)[0]; cv=cv.copy(); cv[:,1]+=.9*cv[:,0]**2; merge('mirch',cv,cf,[xf((x-.08,y+.05,z+f+.07),0,.7+seed,0,1),xf((x+.14,y-.13,z+f+.07),0,2.4+seed,0,.9)],cm); green(x,y,z+f+.03,rr*.6,7,seed)
def pakora(x,y,z,s=.2,seed=0,rot=0):
    n,k=44,30; u=np.linspace(.02,pi-.02,k); t=np.linspace(0,2*pi,n,endpoint=False); U,T=np.meshgrid(u,t,indexing='ij'); P=np.stack([np.sin(U)*np.cos(T)*1.25,np.sin(U)*np.sin(T),np.cos(U)*.78],-1); P=P*(1+.30*K.vn(P,1.4,seed)+.16*K.vn(P,3.1,seed+1)+.07*K.vn(P,7,seed+2))[...,None]*s
    f=[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(k-1) for j in range(n)]; f=[q[::-1] for q in f]; m=bpy.data.materials.get('pak')
    if not m: m,t,b=K.pbr('pak',K.lin('#c4771f'),.55,coat=.15,coatr=.3,sss=.15,sssr=(.06,.03,.01)); a=K.noise(t,6,6,.62); r=K.ramp(t,a.outputs[0],[(.30,K.lin('#7a3d10')),(.5,K.lin('#c0701c')),(.72,K.lin('#e3a044'))]); t.links.new(r.outputs[0],b.inputs['Base Color']); c=K.noise(t,20,5,.65); K.bump(t,b,c.outputs[0],.6,.03)
    o=K.mesh('pak',P.reshape(-1,3),f,m); o.location=(x,y,z+s*.62); o.rotation_euler=(0,0,rot); return o
def seed_(x,y,z,rot,s=1.):
    v,f=ell(.115*s,.036*s,.034*s,20,16); v=v.copy(); g=np.abs(v[:,1])<.012; v[g&(v[:,2]>0),2]*=.55; m=bpy.data.materials.get('seed') or K.pbr('seed',K.lin('#9a6a3c'),.55)[0]; o=K.mesh('seed',v,f,m); o.location=(x,y,z+.03); o.rotation_euler=(.2,0,rot); return o
def pack(img,x,y,z,w,rot=0,bulge=.22,tilt=0):
    """a real Zidane pouch lying face up: the cut-out photo on a pillow shape"""
    im=bpy.data.images.load(os.path.abspath(img)); W,H=im.size; h=w*H/W; nx,ny=40,46; u=np.linspace(0,1,nx); v=np.linspace(0,1,ny); U,V=np.meshgrid(u,v); zz=bulge*(np.clip(1-(2*U-1)**4,0,1)*np.clip(1-(2*V-1)**4,0,1))**.6; m=bpy.data.materials.new('pack')
    try: m.use_nodes=True
    except Exception: pass
    t=m.node_tree; b=next(n for n in t.nodes if n.type=='BSDF_PRINCIPLED'); i=K.N(t,'ShaderNodeTexImage'); i.image=im; t.links.new(i.outputs[0],b.inputs['Base Color']); t.links.new(i.outputs[1],b.inputs['Alpha']); b.inputs['Roughness'].default_value=.38; b.inputs['Coat Weight'].default_value=.35; b.inputs['Coat Roughness'].default_value=.12; n=K.noise(t,3.2,5,.6); K.bump(t,b,n.outputs[0],.25,.05)
    o=K.mesh('pack',np.stack([(U-.5)*w,(V-.5)*h,zz],-1).reshape(-1,3),K.grid(nx,ny),m,uv=np.stack([U,V],-1).reshape(-1,2)); o.location=(x,y,z); o.rotation_euler=(tilt,0,rot); return o
def carton(cx,cy,w=4.3,d=3.1,h=1.9):
    """open hamper from above: kraft inside, red flaps with the logo"""
    def im(name,path,r=.6):
        m,t,b=K.pbr(name,(1,1,1),r); i=K.N(t,'ShaderNodeTexImage'); i.image=bpy.data.images.load(os.path.abspath(path)); t.links.new(i.outputs[0],b.inputs['Base Color']); return m
    q=lambda n,a,b,c,e,m:K.mesh(n,[a,b,c,e],[(0,1,2,3)],m,smooth=False,uv=[(0,0),(1,0),(1,1),(0,1)]); kr=K.pbr('kraft',K.lin('#b98d5e'),.85)[0]; wh=K.pbr('card',K.lin('#efe7d8'),.7)[0]; red=K.pbr('redc',K.lin('#c22a2f'),.55)[0]; lg=im('flapm','flap.png'); x0,x1,y0,y1=cx-w/2,cx+w/2,cy-d/2,cy+d/2; z=.04; Z=z+h
    q('bot',(x0,y0,z),(x1,y0,z),(x1,y1,z),(x0,y1,z),kr)
    for a,b in(((x0,y0),(x1,y0)),((x1,y0),(x1,y1)),((x1,y1),(x0,y1)),((x0,y1),(x0,y0))): o=q('w',(a[0],a[1],z),(b[0],b[1],z),(b[0],b[1],Z),(a[0],a[1],Z),kr); s=o.modifiers.new('s','SOLIDIFY'); s.thickness=.05
    L=1.42; dz=-.42
    f=q('ff',(x0+.03,y0-L,Z+dz),(x1-.03,y0-L,Z+dz),(x1-.03,y0,Z),(x0+.03,y0,Z),lg); g=q('fb',(x0+.03,y1,Z),(x1-.03,y1,Z),(x1-.03,y1+L,Z+dz*.6),(x0+.03,y1+L,Z+dz*.6),red); a=q('fl',(x0-.95,y0+.05,Z-.55),(x0,y0+.05,Z),(x0,y1-.05,Z),(x0-.95,y1-.05,Z-.55),red); b=q('fr',(x1,y0+.05,Z),(x1+.95,y0+.05,Z-.55),(x1+.95,y1-.05,Z-.55),(x1,y1-.05,Z),red)
    for o in(f,g,a,b): s=o.modifiers.new('s','SOLIDIFY'); s.thickness=.05
    return Z
