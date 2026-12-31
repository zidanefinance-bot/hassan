"""the door opening, one render per film frame. python doorseq.py <k> <n> <scale> <spp> <threads>"""
import sys,os; sys.path.insert(0,'.')
import door as D,kit as K,bpy,math,time
N=34
def ease(u): return 0 if u<=0 else 1 if u>=1 else (1-(1-u)**3)*(1-(1-min(1,u/.35))**2*(1-u))      # a small hesitation, then it swings and settles
k,n,sc,spp,thr=int(sys.argv[1]),int(sys.argv[2]),float(sys.argv[3]),int(sys.argv[4]),int(sys.argv[5])
if __name__=='__main__':
    D.build(0); s=bpy.context.scene; s.render.resolution_x=round(1080*sc); s.render.resolution_y=round(1920*sc); K.setup(spp,True,thr,bounces=5); s.render.use_persistent_data=True
    H=[o for o in s.objects if o.name.startswith('hinge')]; H.sort(key=lambda o:o.location.x); print([o.name for o in H],flush=True)
    for i in range(k,N,n):
        out=f'R/dr/{i:02d}'; 
        if os.path.exists(out+'.npy'): continue
        op=ease(i/(N-1)); 
        for o,sx in zip(H,(-1,1)): o.rotation_euler=(0,0,sx*math.radians(86)*op)
        t=time.time(); K.shoot(out); print('RENDER door',i,round(op,3),round(time.time()-t,1),flush=True)
