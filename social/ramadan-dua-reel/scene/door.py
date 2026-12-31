"""the knock at the door.  python door.py <angle 0..1> <scale> <spp> <out> [threads]"""
import sys; sys.path.insert(0,'.')
import kit as K,bpy,math,numpy as np,time,os
from mathutils import Vector
def box(name,c,s,m,bev=.03,rz=0):
    x,y,z=[a/2 for a in s]; v=[(i*x,j*y,k*z) for i in(-1,1) for j in(-1,1) for k in(-1,1)]; f=[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]; o=K.mesh(name,v,f,m,smooth=False); o.location=c; o.rotation_euler=(0,0,rz)
    if bev: b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=2
    return o
def imgmat(name,path,rough=.6):
    m,t,b=K.pbr(name,(1,1,1),rough); i=K.N(t,'ShaderNodeTexImage'); i.image=bpy.data.images.load(os.path.abspath(path)); t.links.new(i.outputs[0],b.inputs['Base Color']); n=K.noise(t,40,3); K.bump(t,b,n.outputs[0],.06,.01); return m
def quad(name,a,b,c,d,m): return K.mesh(name,[a,b,c,d],[(0,1,2,3)],m,smooth=False,uv=[(0,0),(1,0),(1,1),(0,1)])
def hamper(cx,cy,z,w=4.2,d=3.0,h=2.95):
    f=imgmat('front','boxf.png'); side,_,_=K.pbr('card',K.lin('#efe7d8'),.7); x0,x1,y0,y1=cx-w/2,cx+w/2,cy-d/2,cy+d/2; Z=z+h
    quad('f',(x0,y0,z),(x1,y0,z),(x1,y0,Z),(x0,y0,Z),f); quad('r',(x1,y0,z),(x1,y1,z),(x1,y1,Z),(x1,y0,Z),f); quad('l',(x0,y1,z),(x0,y0,z),(x0,y0,Z),(x0,y1,Z),f); quad('bk',(x1,y1,z),(x0,y1,z),(x0,y1,Z),(x1,y1,Z),side)
    quad('t1',(x0,y0,Z),(x1,y0,Z),(x1,cy-.01,Z+.05),(x0,cy-.01,Z+.05),side); quad('t2',(x0,cy+.01,Z+.05),(x1,cy+.01,Z+.05),(x1,y1,Z),(x0,y1,Z),side); tape,_,_=K.pbr('tape',K.lin('#c22a2f'),.3,coat=.4); quad('tp',(x0-.0,cy-.28,Z+.058),(x1,cy-.28,Z+.058),(x1,cy+.28,Z+.058),(x0,cy+.28,Z+.058),tape); quad('tp2',(x0,y0-.012,Z-.0),(x0,y0-.012,Z),(x0,y0-.012,Z),(x0,y0-.012,Z),tape)
def slipper(x,y,s,rot,col):
    a=np.linspace(0,2*np.pi,60,endpoint=False); L,W=1.25*s,.46*s; px=np.sign(np.cos(a))*np.abs(np.cos(a))**.8*L; py=np.sign(np.sin(a))*np.abs(np.sin(a))**.75*W*(1+.16*np.cos(a)-.16*np.cos(2*a)*0); n=60; v=[(p,q,0.02) for p,q in zip(px,py)]+[(p,q,.17*s) for p,q in zip(px,py)]+[(0,0,.17*s)]; f=[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]+[(n+i,n+(i+1)%n,2*n) for i in range(n)]; m,_,_=K.pbr('sole',col,.6); o=K.mesh('sole',v,f,m,smooth=False); o.location=(x,y,0); o.rotation_euler=(0,0,rot)
    t=np.linspace(0,np.pi,24); vv=[];ff=[]
    for sx in(.18,.62): 
        for q in t: vv.append((sx*L*(1-.10*np.sin(q)),np.cos(q)*W*1.04,.14*s+np.sin(q)*.36*s))
    for i in range(23): ff.append((i,i+1,25+i,24+i))
    m2,_,_=K.pbr('strap',tuple(c*.6 for c in col),.45); p=K.mesh('strap',vv,ff,m2); p.location=(x,y,0); p.rotation_euler=(0,0,rot); sm=p.modifiers.new('s','SOLIDIFY'); sm.thickness=.04*s
def build(op):
    K.reset(); DY=21.; HW=5.6; H=22.
    fl,t,b=K.pbr('floor',K.lin('#8d857b'),.34,coat=.25,coatr=.25); n=K.noise(t,.55,6,.6); r=K.ramp(t,n.outputs[0],[(.3,K.lin('#756c62')),(.7,K.lin('#a39a8d'))]); t.links.new(r.outputs[0],b.inputs['Base Color']); n2=K.noise(t,6,5); K.bump(t,b,n2.outputs[0],.12,.02)
    quad('floor',(-40,-12,0),(40,-12,0),(40,60,0),(-40,60,0),fl)
    wl,t,b=K.pbr('wall',K.lin('#cdbfa6'),.9); c=K.N(t,'ShaderNodeTexCoord'); s=K.N(t,'ShaderNodeSeparateXYZ'); t.links.new(c.outputs['Object'],s.inputs[0]); m=K.N(t,'ShaderNodeMath',operation='DIVIDE'); m.inputs[1].default_value=30; t.links.new(s.outputs[2],m.inputs[0]); r=K.ramp(t,m.outputs[0],[(0,K.lin('#4d7f79')),(.375,K.lin('#5b8f88')),(.376,K.lin('#7d2126')),(.384,K.lin('#7d2126')),(.385,K.lin('#d9ccb3')),(1,K.lin('#d9ccb3'))]); t.links.new(r.outputs[0],b.inputs['Base Color']); n=K.noise(t,1.2,7,.62); K.bump(t,b,n.outputs[0],.35,.06)
    for sx in(-1,1): box('wall',(sx*(HW+.55+15),DY+.75,15),(30,1.5,30),wl,0)
    box('wt',(0,DY+.75,H+.5+5),(2*HW+1.2,1.5,10),wl,0)
    fr,t,b=K.pbr('frame',K.lin('#3b2416'),.5); n=K.noise(t,2.4,6,.6,mscale=(1,1,.08)); K.bump(t,b,n.outputs[0],.4,.03)
    for sx in(-1,1): box('fr',(sx*(HW+.28),DY+.4,H/2),(.62,1.7,H+.6),fr,.06)
    box('fr',(0,DY+.4,H+.25),(2*HW+1.2,1.7,.62),fr,.06); box('sill',(0,DY+.75,.09),(2*HW,1.5,.18),fl,.04)
    dm,t,b=K.pbr('door',K.lin('#5a3420'),.55,coat=.08,coatr=.35); n=K.noise(t,1.5,8,.62,mscale=(1.6,1.6,.07)); r=K.ramp(t,n.outputs[0],[(.32,K.lin('#3a1f12')),(.55,K.lin('#613a22')),(.75,K.lin('#7d4d2d'))]); t.links.new(r.outputs[0],b.inputs['Base Color']); K.bump(t,b,n.outputs[0],.35,.03); br,_,_=K.pbr('brass',(.83,.58,.25),.25,metal=1)
    ang=math.radians(86)*op
    for sx in(-1,1):
        e=bpy.data.objects.new('hinge',None); bpy.context.scene.collection.objects.link(e); e.location=(sx*HW,DY+.0,0); e.rotation_euler=(0,0,sx*ang); P=[]
        w=HW-.02; P.append(box('leaf',(-sx*w/2,.0,H/2+.12),(w,.34,H-.1),dm,.03))
        for zz,hh in((3.0,3.9),(8.0,4.6),(13.4,4.8),(18.8,4.6)):
            P.append(box('pan',(-sx*w/2,-.20,zz),(w-1.7,.16,hh),dm,.10)); P.append(box('pan2',(-sx*w/2,-.30,zz),(w-2.7,.14,hh-1.0),dm,.09))
        P.append(box('stile',(-sx*(w-.22),-.21,H/2),(.40,.14,H-.3),dm,.04))
        ring=[]; a=np.linspace(0,2*np.pi,36,endpoint=False); q=np.linspace(0,2*np.pi,10,endpoint=False); A,Q=np.meshgrid(a,q,indexing='ij'); R0,rr=.46,.055; v=np.stack([(R0+rr*np.cos(Q))*np.cos(A),rr*np.sin(Q),(R0+rr*np.cos(Q))*np.sin(A)],-1).reshape(-1,3); i=np.arange(360).reshape(36,10); j=np.roll(i,-1,0); f=np.stack([i,j,np.roll(j,-1,1),np.roll(i,-1,1)],-1).reshape(-1,4); g=K.mesh('ring',v,f,br); g.location=(-sx*(w-.75),-.42,10.2); P.append(g); P.append(box('boss',(-sx*(w-.75),-.32,10.68),(.30,.2,.30),br,.05))
        for o in P: o.parent=e
    hamper(0,DY+3.6,.0)
    # outside: a lane at dusk
    sk,t,b=K.pbr('sky',(0,0,0),1); em=K.N(t,'ShaderNodeEmission'); c=K.N(t,'ShaderNodeTexCoord'); s=K.N(t,'ShaderNodeSeparateXYZ'); t.links.new(c.outputs['UV'],s.inputs[0]); r=K.ramp(t,s.outputs[1],[(0,K.lin('#f0a35a')),(.18,K.lin('#d9814a')),(.42,K.lin('#7b5a78')),(1,K.lin('#24335c'))]); t.links.new(r.outputs[0],em.inputs[0]); em.inputs[1].default_value=1.0; out=next(n for n in t.nodes if n.type=='OUTPUT_MATERIAL'); t.links.new(em.outputs[0],out.inputs[0]); quad('sky',(-40,64,-2),(40,64,-2),(40,64,40),(-40,64,40),sk)
    cm,t,b=K.pbr('cres',(0,0,0),1); em=K.N(t,'ShaderNodeEmission'); em.inputs[0].default_value=(1,.93,.78,1); em.inputs[1].default_value=2.6; t.links.new(em.outputs[0],next(n for n in t.nodes if n.type=='OUTPUT_MATERIAL').inputs[0]); a=np.linspace(-1.75,1.75,60); R0=1.05; o1=np.stack([np.sin(a)*0+R0*np.cos(a),R0*np.sin(a)],-1); xe=np.cos(a)*R0-.34*np.cos(a*.9)*1.0; o2=np.stack([xe,R0*np.sin(a)],-1); th=.5; r2=lambda p:np.c_[p[:,0]*math.cos(th)+p[:,1]*math.sin(th)+5.9,0*p[:,0]+63.,-p[:,0]*math.sin(th)+p[:,1]*math.cos(th)+27.2]; K.mesh('cres',np.r_[r2(o1),r2(o2)],[(i,i+1,61+i,60+i) for i in range(59)],cm,smooth=False)
    rf,_,_=K.pbr('roofs',K.lin('#2c2430'),1.); g=np.random.default_rng(8); xx=-26.
    while xx<27: w_=g.uniform(3.2,6.5); hh=g.uniform(4.2,8.2); box('rf',(xx+w_/2,60,hh/2),(w_,2,hh),rf,0); xx+=w_*.98
    box('mn',(-9.2,58.5,7.5),(1.0,1.0,15),rf,0); K.lathe('dm',[(1.0,0),(1.02,.35),(.8,.9),(.35,1.4),(.06,1.75),(.05,2.6),(.0005,2.65)],rf,32).location=(-9.2,58.5,15); box('bal',(-9.2,58.5,12.2),(1.7,1.7,.35),rf,0)
    lw,_,_=K.pbr('lane',K.lin('#6d5340'),.9); box('lw',(-17,44,5),(18,1.2,10.5),lw,0); box('lw2',(18,50,4),(20,1.2,8.5),lw,0)
    # the dastarkhwan and her empty plate in front
    cl=K.cloth('cloth.png',w=10,h=16,nx=260,ny=400,seed=3); cl.scale=(1,1,.35); cl.location=(0,5.2,.05); K.plate(0,8.3,1.3,.08,.3)
    for x,y,s,r_,c in((-3.55,DY-1.9,.62,1.75,'#a33b2a'),(-2.75,DY-1.75,.62,1.5,'#a33b2a'),(3.2,DY-1.7,.70,1.45,'#2f4f6f'),(4.0,DY-1.95,.70,1.7,'#2f4f6f'),(-4.7,DY-2.3,.95,1.35,'#6b5a48'),(-1.75,DY-2.15,.50,1.95,'#d29a35'),(-1.12,DY-1.9,.50,1.6,'#d29a35')): slipper(x,y,s,r_,K.lin(c))
    # light: warm bulb outside above the box, the glow of dusk, a faint lamp inside
    def area(loc,to,size,col,e,name='a'):
        l=bpy.data.lights.new(name,'AREA'); l.energy=e; l.color=col; l.size=size; o=bpy.data.objects.new(name,l); bpy.context.scene.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); return o
    area((1.6,DY+16,17),(0,DY-6,0),2.2,(1,.66,.34),21000,'bulb'); area((-9,-6,17),(0,DY+2,1),8,(1,.72,.46),2300,'lamp'); area((0,DY+9,9),(0,DY+3,1),6,(1,.75,.5),900,'fill')
    K.world(K.lin('#2a3350'),.10)
    c=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',c); bpy.context.scene.collection.objects.link(o); bpy.context.scene.camera=o; o.location=(0,-7.5,4.6); o.rotation_euler=(Vector((0,DY,6.0))-o.location).to_track_quat('-Z','Y').to_euler(); c.sensor_fit='HORIZONTAL'; c.sensor_width=36; c.lens=36*(28.5)/13.2; c.dof.use_dof=True; c.dof.focus_distance=31.; c.dof.aperture_fstop=.9
    return o
if __name__=='__main__':
    a=sys.argv; op,sc,spp,out=float(a[1]),float(a[2]),int(a[3]),a[4]; build(op); s=bpy.context.scene; s.render.resolution_x=round(1080*sc); s.render.resolution_y=round(1920*sc); K.setup(spp,True,int(a[5]) if len(a)>5 else 4,bounces=6); t=time.time(); K.shoot(out); print('RENDER',op,round(time.time()-t,1))
