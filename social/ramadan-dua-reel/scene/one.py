"""her plate alone (night sky scene).  python one.py <light> <scale> <spp> <out> [threads]"""
import sys; sys.path.insert(0,'.')
import kit as K,top as T,bpy,time
a=sys.argv; K.reset(); K.cloth('cloth.png',h=20.,ny=1100,calm=[(0,0,1.7)]); K.plate(0,0,1.3,rot=.3); T.light(a[1]); sc=float(a[2]); K.camera(0,-2.35,6.7,round(1080*sc),round(1920*sc)); K.setup(int(a[3]),True,int(a[5]) if len(a)>5 else 4); t=time.time(); K.shoot(a[4]); print('RENDER one',a[1],round(time.time()-t,1),flush=True)
