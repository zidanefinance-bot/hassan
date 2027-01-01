"""Real-ESRGAN general x4 on a still, eased back so skin stays natural. up.py in out W H [mix]"""
import sys,numpy as np,cv2,onnxruntime as ort,time
def esr(im,th=2):
    o=ort.SessionOptions(); o.intra_op_num_threads=th; s=ort.InferenceSession('/tmp/claude-0/s/889291220374/scratchpad/real/esr/gen4.onnx',o,providers=['CPUExecutionProvider']); n=s.get_inputs()[0].name; T=s.get_inputs()[0].type
    H,W=im.shape[:2]; P=16; S=208; out=np.zeros((H*4,W*4,3),np.float32); wt=np.zeros((H*4,W*4,1),np.float32)
    for y in range(0,H,S):
        for x in range(0,W,S):
            a,b,c,d=max(0,y-P),min(H,y+S+P),max(0,x-P),min(W,x+S+P); t=im[a:b,c:d,::-1].astype(np.float32)/255; r=s.run(None,{n:t.transpose(2,0,1)[None].astype(np.float16 if 'float16' in T else np.float32)})[0][0].transpose(1,2,0)[...,::-1]
            y0,x0,y1,x1=y,x,min(H,y+S),min(W,x+S); out[y0*4:y1*4,x0*4:x1*4]=r[(y0-a)*4:(y1-a)*4,(x0-c)*4:(x1-c)*4]
    return (out*255).clip(0,255)
if __name__=='__main__':
    f,g,W,H=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]); m=float(sys.argv[5]) if len(sys.argv)>5 else .65; im=cv2.imread(f); t=time.time(); e=esr(im); e=cv2.resize(e,(W,H),interpolation=cv2.INTER_AREA); b=cv2.resize(im,(W,H),interpolation=cv2.INTER_LANCZOS4).astype(np.float32); r=e*m+b*(1-m); cv2.imwrite(g,r.clip(0,255).astype(np.uint8)); print(round(time.time()-t,1),'s')
