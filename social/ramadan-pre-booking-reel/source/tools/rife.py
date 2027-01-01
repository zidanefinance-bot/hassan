"""smooth slow motion between frames (RIFE 4.25 lite, MIT). rife.py indir outdir n_out [start end]"""
import sys,os,glob,numpy as np,cv2,onnxruntime as ort,time
def main(d,o,n,a=0,b=None,th=2,ts=None):
    f=sorted(glob.glob(d+'/*.png')); b=len(f)-1 if b is None else b; os.makedirs(o,exist_ok=True); so=ort.SessionOptions(); so.intra_op_num_threads=th; so.enable_cpu_mem_arena=False
    s=ort.InferenceSession('/tmp/claude-0/s/889291220374/scratchpad/real/rife/rife.onnx',so,providers=['CPUExecutionProvider']); C={}
    def rd(i):
        if i not in C:
            im=cv2.imread(f[i]); h,w=im.shape[:2]; H,W=-(-h//64)*64,-(-w//64)*64; C[i]=(cv2.copyMakeBorder(im,0,H-h,0,W-w,cv2.BORDER_REPLICATE)[...,::-1].transpose(2,0,1)[None].astype(np.float32)/255,h,w)
            for k in [k for k in C if k<i-1]: del C[k]
        return C[i]
    for k,t in enumerate(np.linspace(a,b,n) if ts is None else ts):
        if os.path.exists(f'{o}/{k:04d}.png'): continue
        i=int(t); u=t-i
        if u<.02 or i>=len(f)-1: y,h,w=rd(min(i,len(f)-1))
        elif u>.98: y,h,w=rd(i+1)
        else: (x0,h,w),(x1,_,_)=rd(i),rd(i+1); y=s.run(None,{'img0':x0,'img1':x1,'timestep':np.full((1,1,1,1),u,np.float32)})[0]
        cv2.imwrite(f'{o}/{k:04d}.png',(y[0].transpose(1,2,0)[:h,:w,::-1]*255+.5).clip(0,255).astype(np.uint8),[cv2.IMWRITE_PNG_COMPRESSION,1])
if __name__=='__main__': main(sys.argv[1],sys.argv[2],int(sys.argv[3]),*(float(x) for x in sys.argv[4:6]))
