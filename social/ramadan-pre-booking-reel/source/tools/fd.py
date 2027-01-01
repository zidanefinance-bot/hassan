"""Best decoder on small windows only (faces, hands), blended over the quick frames.
fd.py name.npy quickdir outdir r0:r1:c0:c1 [more windows]     window in latent cells (16 px each)"""
import sys,os,glob,time,numpy as np,cv2
from wan import sess,D,log
def dec(a,b,x):
    nm=[i.name for i in b.get_inputs()][1:]; o=[]; c=None
    for i in range(x.shape[2]):
        r=a.run(None,{'latent':x[:,:,:1]}) if i==0 else b.run(None,{'latent':np.ascontiguousarray(x[:,:,i:i+1]),**dict(zip(nm,c))}); c=r[1:]; o+=list(r[0][0] if r[0].ndim==5 else r[0])
    return o
def main():
    n,q,out=sys.argv[1:4]; X=np.load(n); os.makedirs(out,exist_ok=True); F=sorted(glob.glob(q+'/*.png')); I=[cv2.imread(f).astype(np.float32) for f in F]; a=sess(D+'/decoder/decoder-first.onnx',False); b=sess(D+'/decoder/decoder.onnx',False); log('decoder ready')
    for w in sys.argv[4:]:
        r0,r1,c0,c1=map(int,w.split(':')); Y=dec(a,b,np.ascontiguousarray(X[:,:,:,r0:r1,c0:c1])); log('window',w,len(Y),Y[0].shape)
        h,wd=(r1-r0)*16,(c1-c0)*16; Hh,Ww=X.shape[3],X.shape[4]; m=np.zeros((h,wd),np.float32); t=16 if r0>0 else 0; bt=16 if r1<Hh else 0; l=16 if c0>0 else 0; rt=16 if c1<Ww else 0; m[t:h-bt,l:wd-rt]=1; k=np.zeros((h+64,wd+64),np.float32); k[32:-32,32:-32]=m
        if r0==0: k[:32]=k[32]
        if r1==Hh: k[-32:]=k[-33]
        if c0==0: k[:,:32]=k[:,32:33]
        if c1==Ww: k[:,-32:]=k[:,-33:-32]
        m=cv2.GaussianBlur(cv2.erode(k,np.ones((17,17),np.uint8)),(0,0),6)[32:-32,32:-32,None]
        for i,y in enumerate(Y):
            if i>=len(I): break
            p=I[i][r0*16:r1*16,c0*16:c1*16]; y=y[...,::-1].astype(np.float32); d=cv2.GaussianBlur(p,(0,0),24)-cv2.GaussianBlur(y,(0,0),24); p[:]=p*(1-m)+(y+d)*m
    for f,i in zip(F,I): cv2.imwrite(out+'/'+os.path.basename(f),i.clip(0,255).astype(np.uint8),[cv2.IMWRITE_PNG_COMPRESSION,1])
    log('done',out)
if __name__=='__main__': main()
