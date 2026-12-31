"""Everything on the dastarkhwan, built from scratch. 1 unit = 10 cm."""
import bpy, math, os, numpy as np
from mathutils import Matrix, Vector
S=bpy.context.scene
def lin(h): 
    c=[int(h[i:i+2],16)/255 for i in(1,3,5)]; return tuple(x/12.92 if x<=.04045 else((x+.055)/1.055)**2.4 for x in c)
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); return bpy.context.scene
# ---------- noise
def _h(i,j,k,s):
    n=(i*374761393+j*668265263+k*2147483647%4294967291+s*1274126177)&0xffffffff; n=((n^(n>>13))*1274126177)&0xffffffff; return ((n^(n>>16))&0xffffff)/float(0xffffff)
def vn(p,f=1.,s=0):
    q=np.asarray(p,float)*f+100.; i=np.floor(q).astype(np.int64); u=q-i; u=u*u*u*(u*(u*6-15)+10); o=0
    for a in(0,1):
        for b in(0,1):
            for c in(0,1):
                w=(u[...,0] if a else 1-u[...,0])*(u[...,1] if b else 1-u[...,1])*(u[...,2] if c else 1-u[...,2]); o=o+w*_h(i[...,0]+a,i[...,1]+b,i[...,2]+c,s)
    return o*2-1
def fbm(p,f=1.,o=4,s=0,g=.5): return sum(vn(p,f*2**i,s+i*7)*g**i for i in range(o))
# ---------- mesh helpers
def mesh(name,v,f,m=None,smooth=True,uv=None):
    me=bpy.data.meshes.new(name); v=np.asarray(v,np.float32); me.from_pydata(v.tolist(),[],[tuple(int(j) for j in q) for q in f]); me.update()
    if smooth: me.polygons.foreach_set('use_smooth',np.ones(len(me.polygons),bool))
    if uv is not None:
        l=me.uv_layers.new(name='UV'); idx=np.zeros(len(me.loops),np.int32); me.loops.foreach_get('vertex_index',idx); l.data.foreach_set('uv',np.asarray(uv,np.float32)[idx].ravel())
    o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o)
    if m: me.materials.append(m)
    return o
def grid(nx,ny): 
    a=np.arange(nx*ny).reshape(ny,nx); return np.stack([a[:-1,:-1],a[:-1,1:],a[1:,1:],a[1:,:-1]],-1).reshape(-1,4)
def lathe(name,prof,m,n=128,close=False):
    p=np.asarray(prof,float); t=np.linspace(0,2*np.pi,n,endpoint=False); k=len(p)
    v=np.stack([np.outer(p[:,0],np.cos(t)),np.outer(p[:,0],np.sin(t)),np.repeat(p[:,1:2],n,1)],-1).reshape(-1,3); f=[]
    for i in range(k-1):
        for j in range(n): f.append((i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j))
    return mesh(name,v,f,m)
def smoothp(pts,n=14):
    """Catmull-Rom through profile points"""
    P=np.array([pts[0]]+list(pts)+[pts[-1]],float); o=[]
    for i in range(1,len(P)-2):
        for t in np.linspace(0,1,n,endpoint=False):
            a,b,c,d=P[i-1],P[i],P[i+1],P[i+2]; o.append(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3))
    o.append(P[-2]); o=np.array(o); o[:,0]=np.maximum(o[:,0],0.0005); return o
# ---------- materials
def pbr(name,base,rough=.5,metal=0,coat=0,coatr=.08,sss=0,sssr=(.1,.04,.02),sheen=0,ior=1.5,trans=0,alpha=1):
    m=bpy.data.materials.new(name); 
    try: m.use_nodes=True
    except Exception: pass
    b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'); I=b.inputs
    I['Base Color'].default_value=(*base,1); I['Roughness'].default_value=rough; I['Metallic'].default_value=metal; I['IOR'].default_value=ior
    I['Coat Weight'].default_value=coat; I['Coat Roughness'].default_value=coatr; I['Subsurface Weight'].default_value=sss; I['Subsurface Radius'].default_value=sssr; I['Sheen Weight'].default_value=sheen; I['Transmission Weight'].default_value=trans; I['Alpha'].default_value=alpha
    return m,m.node_tree,b
def N(t,k,**kw):
    n=t.nodes.new(k)
    for a,b in kw.items(): setattr(n,a,b)
    return n
def noise(t,scale,detail=4,rough=.5,vec=None,mscale=None):
    n=N(t,'ShaderNodeTexNoise'); n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=detail; n.inputs['Roughness'].default_value=rough
    c=N(t,'ShaderNodeTexCoord'); src=c.outputs['Object']
    if mscale: mp=N(t,'ShaderNodeMapping'); mp.inputs['Scale'].default_value=mscale; t.links.new(src,mp.inputs[0]); src=mp.outputs[0]
    t.links.new(src,n.inputs['Vector']); return n
def ramp(t,src,stops):
    r=N(t,'ShaderNodeValToRGB'); e=r.color_ramp.elements
    while len(e)<len(stops): e.new(.5)
    for q,(p,c) in zip(e,stops): q.position=p; q.color=(*c,1)
    t.links.new(src,r.inputs[0]); return r
def bump(t,b,src,strength,dist=.01,prev=None):
    n=N(t,'ShaderNodeBump'); n.inputs['Strength'].default_value=strength; n.inputs['Distance'].default_value=dist; t.links.new(src,n.inputs['Height'])
    if prev: t.links.new(prev.outputs[0],n.inputs['Normal'])
    t.links.new(n.outputs[0],b.inputs['Normal']); return n
# ---------- props
def cloth(img,w=10.,h=16.,nx=560,ny=900,seed=3,calm=()):
    x=np.linspace(-w/2,w/2,nx); y=np.linspace(-h/2,h/2,ny); X,Y=np.meshgrid(x,y); p=np.stack([X,Y,0*X],-1)
    wp=p+.8*np.stack([vn(p,.35,11),vn(p,.35,12),0*X],-1)
    z=.055*fbm(wp,.38,3,seed)+.012*fbm(wp*np.array([1,.45,1]),1.5,3,seed+3)
    for c in(-1.55,1.55): z+=.013*np.exp(-((X-c-.02*vn(p,.8,5))/.045)**2)
    for c in(-5.4,-2.7,0.05,2.75,5.45): z+=.013*np.exp(-((Y-c-.02*vn(p,.8,6))/.045)**2)
    k=np.ones_like(X)
    for(cx,cy,r) in calm: k*=1-.8*np.exp(-(((X-cx)**2+(Y-cy)**2)/(r*r))**2)
    z=z*k; m,t,b=pbr('cloth',(1,1,1),.86,sheen=.25)
    i=N(t,'ShaderNodeTexImage'); i.image=bpy.data.images.load(os.path.abspath(img)); t.links.new(i.outputs[0],b.inputs['Base Color'])
    a=noise(t,60,3,.6,mscale=(1,.045,1)); c=noise(t,60,3,.6,mscale=(.045,1,1)); mx=N(t,'ShaderNodeMath',operation='ADD'); t.links.new(a.outputs[0],mx.inputs[0]); t.links.new(c.outputs[0],mx.inputs[1])
    bump(t,b,mx.outputs[0],.32,.02)
    return mesh('cloth',np.stack([X,Y,z],-1).reshape(-1,3),grid(nx,ny),m,uv=np.stack([(X/10.+.5),(Y/16.12+.5)],-1).reshape(-1,2))
_ceramic={}
def ceramic(R,line=True):
    if (R,line) in _ceramic: return _ceramic[R,line]
    m,t,b=pbr('ceramic',lin('#f3efe6'),.16,coat=.6,coatr=.04,ior=1.5)
    c=N(t,'ShaderNodeTexCoord'); l=N(t,'ShaderNodeVectorMath',operation='LENGTH'); mp=N(t,'ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1/R,1/R,0); t.links.new(c.outputs['Object'],mp.inputs[0]); t.links.new(mp.outputs[0],l.inputs[0])
    w=lin('#f3efe6'); r=lin('#b3242a'); a=.905; r_=ramp(t,l.outputs['Value'],[(0,w),(a,w),(a+.004,r),(a+.03,r),(a+.034,w),(a+.046,w),(a+.05,r),(a+.056,r),(a+.06,w)] if line else [(0,w),(1,w)]); t.links.new(r_.outputs[0],b.inputs['Base Color'])
    n=noise(t,3,3); bump(t,b,n.outputs[0],.05,.02); _ceramic[R,line]=m; return m
def plate(x,y,R=1.3,z=.035,rot=0,line=True):
    h=.2*R/1.3; q=smoothp([(0,.045),(.35*R,.043),(.60*R,.045),(.69*R,.075),(.755*R,h*.72),(.82*R,h*.86),(.95*R,h*1.05),(.99*R,h*1.09),(1.0*R,h*1.05),(.975*R,h*.95),(.8*R,h*.68),(.70*R,.02),(.62*R,0),(.56*R,-.0),(.54*R,.018),(0,.02)],10)
    o=lathe('plate',q,ceramic(R,line),160); o.location=(x,y,z); o.rotation_euler=(0,0,rot); return o
def steel():
    m,t,b=pbr('steel',(.72,.70,.67),.2,metal=1); n=noise(t,30,2,.5,mscale=(1,1,.05)); bump(t,b,n.outputs[0],.06,.01); return m
def tumbler(x,y,r=.4,h=1.05,fill=.86,col=None,z=.03,mat=None):
    q=smoothp([(0,.05),(r*.72,.05),(r*.78,.12),(r*.9,h*.6),(r*.985,h*.97),(r*1.0,h),(r*1.03,h*1.004),(r*1.035,h*.985),(r*.96,h*.6),(r*.84,.05),(r*.8,0),(0,0)],8)
    o=lathe('tumbler',q,mat or steel(),96); o.location=(x,y,z)
    if col is None: m,t,b=pbr('water',(.62,.68,.70),.02,trans=.9,ior=1.33)
    else: m,t,b=pbr('drink',col,.05,coat=.8,sss=.3)
    n=noise(t,2.2,2); bump(t,b,n.outputs[0],.12,.05); f=fill*h; rr=r*(.78+.2*fill)
    w=lathe('liquid',[(0.0005,f),(rr*.9,f),(rr*.985,f+.012)],m,96); w.location=(x,y,z); return o
def date(x,y,z=.1,rot=0,s=1.,seed=0,L=.29,W=.135):
    n=64;k=40; u=np.linspace(0,np.pi,k); t=np.linspace(0,2*np.pi,n,endpoint=False); U,Tt=np.meshgrid(u,t,indexing='ij'); pr=np.sin(U)**.78
    P=np.stack([-np.cos(U)*L,pr*np.cos(Tt)*W*(1+.10*np.cos(U)),pr*np.sin(Tt)*W*.92],-1)
    nr=P/np.array([L*L,W*W,W*W]); nr/=np.linalg.norm(nr,axis=-1,keepdims=True)+1e-9
    q=np.stack([P[...,0]*1.3,P[...,1]*4.2,P[...,2]*4.2],-1); d=-.034*(1-np.abs(vn(q,2.1,seed)))**3-.016*(1-np.abs(vn(q,4.4,seed+5)))**3+.012*vn(P,5,seed+9)
    P=P+nr*(d*np.sin(U)[...,None]**.5)[...,None] if False else P+nr*(d*(np.sin(U)**.5))[...,None]
    f=[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(k-1) for j in range(n)]
    if 'dateskin' not in bpy.data.materials:
        m,tr,b=pbr('dateskin',lin('#4a1f10'),.34,coat=.55,coatr=.2,sss=.25,sssr=(.09,.03,.01)); no=noise(tr,7,5,.6); r=ramp(tr,no.outputs[0],[(.3,lin('#2c0f08')),(.55,lin('#54230f')),(.8,lin('#7d3c17'))]); tr.links.new(r.outputs[0],b.inputs['Base Color']); n2=noise(tr,26,4,.6,mscale=(.35,1,1)); bump(tr,b,n2.outputs[0],.35,.012)
        pbr('datecap',lin('#b98a4e'),.7)
    o=mesh('date',P.reshape(-1,3),f,bpy.data.materials['dateskin']); o.location=(x,y,z); o.rotation_euler=(.4*seed,0.05,rot); o.scale=(s,)*3
    a=np.linspace(0,2*np.pi,24,endpoint=False); rr=.045*(1+.25*np.sin(a*6)); v=[(-L-.004,0,0)]+[(-L+.012,r*np.cos(q),r*np.sin(q)) for r,q in zip(rr,a)]; c=mesh('cap',v,[(0,1+(i+1)%24,1+i) for i in range(24)],bpy.data.materials['datecap']); c.parent=o
    return o
def rotimat():
    if 'roti' in bpy.data.materials: return bpy.data.materials['roti']
    m,t,b=pbr('roti',lin('#dcb478'),.78,sss=.12,sssr=(.08,.05,.02)); a=noise(t,2.1,5,.55); r=ramp(t,a.outputs[0],[(.30,lin('#efd2a0')),(.50,lin('#dfb87c')),(.585,lin('#c0853f')),(.65,lin('#824819')),(.74,lin('#43220d'))]); f=noise(t,11,4,.6); r2=ramp(t,f.outputs[0],[(.45,(1,1,1)),(.68,(.72,.58,.42)),(.78,(.42,.28,.17))])
    mx=N(t,'ShaderNodeMix',data_type='RGBA',blend_type='MULTIPLY'); mx.inputs[0].default_value=.75; t.links.new(r.outputs[0],mx.inputs[6]); t.links.new(r2.outputs[0],mx.inputs[7]); t.links.new(mx.outputs[2],b.inputs['Base Color']); bump(t,b,f.outputs[0],.35,.03); return m
def roti(x,y,z=.1,R=.85,rot=0,a0=0,a1=2*np.pi,seed=0,tear=.0,puff=.035):
    """whole roti, or a torn piece between two angles"""
    nr,na=46,150; full=(a1-a0)>6.2; r=np.linspace(0,1,nr); a=np.linspace(0,1,na); Rr,A=np.meshgrid(r,a,indexing='ij'); ang=a0+(a1-a0)*A
    if not full:
        e=np.array([[q*3,0,0] for q in r]); ang=ang+(.13*fbm(e+seed,1.6,4,seed+1)[:,None]*(1-A)**3+.13*fbm(e+seed+9,1.6,4,seed+2)[:,None]*A**3)
    edge=1+.018*np.sin(3*ang+seed)+.012*np.sin(7*ang+2*seed); X=Rr*R*edge*np.cos(ang); Y=Rr*R*edge*np.sin(ang); p=np.stack([X,Y,0*X],-1)
    z0=puff*(1.1*vn(p,1.7,seed+3)+.6*vn(p,4.2,seed+4)); th=.045*np.clip(1-Rr**14,0,1)
    if not full: th=th*np.clip(np.minimum(A,1-A)*30,0,1)
    top=np.stack([X,Y,z0+th],-1).reshape(-1,3); bot=np.stack([X,Y,z0-.01],-1).reshape(-1,3); g=grid(na,nr); v=np.concatenate([top,bot]); n=nr*na; f=[tuple(q) for q in g]+[tuple(n+q[::-1]) for q in g]
    o=mesh('roti',v,f,rotimat()); o.location=(x,y,z); o.rotation_euler=(0,0,rot); return o
# ---------- camera, light, render
def camera(cx,cy,width,rx,ry,dist=30.,name='cam'):
    c=bpy.data.cameras.new(name); o=bpy.data.objects.new(name,c); s=bpy.context.scene; s.collection.objects.link(o); s.camera=o; o.location=(cx,cy,dist); c.sensor_fit='HORIZONTAL'; c.sensor_width=36; c.lens=36*dist/width; c.clip_end=500; s.render.resolution_x=rx; s.render.resolution_y=ry; s.render.resolution_percentage=100; return o
def sun(d,col,e,ang=.02):
    l=bpy.data.lights.new('sun','SUN'); l.energy=e; l.color=col; l.angle=ang; o=bpy.data.objects.new('sun',l); bpy.context.scene.collection.objects.link(o); o.rotation_euler=Vector(d).to_track_quat('-Z','Y').to_euler(); return o
def world(col,e):
    s=bpy.context.scene; w=bpy.data.worlds.new('w'); s.world=w
    try: w.use_nodes=True
    except Exception: pass
    b=next(n for n in w.node_tree.nodes if n.type=='BACKGROUND'); b.inputs[0].default_value=(*col,1); b.inputs[1].default_value=e
def sky_soft():
    """soft room light: brighter from the window side, so steel and glaze have something to reflect"""
    s=bpy.context.scene; w=bpy.data.worlds.new('w'); s.world=w
    try: w.use_nodes=True
    except Exception: pass
    t=w.node_tree; b=next(n for n in t.nodes if n.type=='BACKGROUND'); c=N(t,'ShaderNodeTexCoord'); d=N(t,'ShaderNodeVectorMath',operation='DOT_PRODUCT'); d.inputs[1].default_value=(-.62,.45,.64); t.links.new(c.outputs['Generated'],d.inputs[0]); a=N(t,'ShaderNodeMath',operation='MULTIPLY_ADD'); a.inputs[1].default_value=.5; a.inputs[2].default_value=.5; t.links.new(d.outputs['Value'],a.inputs[0]); r=ramp(t,a.outputs[0],[(.25,(.10,.075,.06)),(.62,(.34,.28,.22)),(.86,(.86,.74,.60)),(.95,(1.6,1.35,1.05))]); t.links.new(r.outputs[0],b.inputs[0]); b.inputs[1].default_value=1.25
def maskmode(prefix):
    """white silhouette of the moving things, everything else black"""
    M={}
    for q,v in(('w',1.),('k',0.)):
        m=bpy.data.materials.new('mask'+q)
        try: m.use_nodes=True
        except Exception: pass
        t=m.node_tree; e=N(t,'ShaderNodeEmission'); e.inputs[0].default_value=(v,v,v,1); t.links.new(e.outputs[0],next(n for n in t.nodes if n.type=='OUTPUT_MATERIAL').inputs[0]); M[q]=m
    for o in bpy.context.scene.objects:
        if o.type!='MESH': continue
        on=o.name.startswith(prefix) or(o.parent is not None and o.parent.name.startswith(prefix)); o.data.materials.clear(); o.data.materials.append(M['w' if on else 'k'])
def setup(spp=48,denoise=True,threads=4,bounces=4):
    s=bpy.context.scene; s.render.engine='CYCLES'; c=s.cycles; c.device='CPU'; c.samples=spp; c.use_adaptive_sampling=True; c.adaptive_threshold=.02; c.use_denoising=denoise
    if denoise: c.denoiser='OPENIMAGEDENOISE'; c.denoising_input_passes='RGB_ALBEDO_NORMAL'
    c.max_bounces=bounces; c.diffuse_bounces=min(bounces,3); c.glossy_bounces=3; c.transmission_bounces=6; c.transparent_max_bounces=8; c.caustics_reflective=False; c.caustics_refractive=False; c.sample_clamp_indirect=4
    s.render.threads_mode='FIXED'; s.render.threads=threads; s.view_settings.view_transform='Raw' if False else 'Standard'
    s.render.image_settings.file_format='OPEN_EXR'; s.render.image_settings.color_depth='16'; s.render.image_settings.color_mode='RGBA'
def shoot(path):
    """render, return linear float array, save as npy (half floats)"""
    s=bpy.context.scene; s.render.filepath=path+'.exr'; bpy.ops.render.render(write_still=True)
    im=bpy.data.images.load(path+'.exr'); w,h=im.size; a=np.zeros(w*h*4,np.float32); im.pixels.foreach_get(a); a=a.reshape(h,w,4)[::-1]; np.save(path+'.npy',a.astype(np.float16)); bpy.data.images.remove(im); os.remove(path+'.exr'); return a
