"""people matte for a still (MODNet, Apache-2.0). matte.py still ... -> r/<still>_m.png"""
import sys,cv2,numpy as np,onnxruntime as ort
R='/tmp/claude-0/s/889291220374/scratchpad/real/'; o=ort.SessionOptions(); o.intra_op_num_threads=2; s=ort.InferenceSession(R+'matte/modnet.onnx',o,providers=['CPUExecutionProvider'])
def run(im,sz):
    h,w=im.shape[:2]; k=sz/min(h,w); H,W=round(h*k/32)*32,round(w*k/32)*32; x=cv2.resize(im,(W,H),interpolation=cv2.INTER_AREA if k<1 else cv2.INTER_CUBIC)[...,::-1].astype(np.float32)/127.5-1; y=s.run(None,{s.get_inputs()[0].name:x.transpose(2,0,1)[None]})[0][0,0]; return cv2.resize(y,(w,h),interpolation=cv2.INTER_CUBIC).clip(0,1)
if __name__=='__main__':
    o=[]
    for n in sys.argv[1:]:
        im=cv2.imread(f'{R}st/{n}.png'); m=run(im,512); m2=run(im,768); cv2.imwrite(f'{R}r/{n}_m.png',(m*255).astype(np.uint8)); cv2.imwrite(f'{R}r/{n}_m2.png',(m2*255).astype(np.uint8)); d=np.load(f'{R}r/{n}_d.npy') if __import__('os').path.exists(f'{R}r/{n}_d.npy') else np.zeros((714,406),np.float32)
        r=lambda q: cv2.resize(q,(240,427),interpolation=cv2.INTER_AREA); g=np.array([60,200,60],np.float32); c=im*m[...,None]+g*(1-m[...,None]); c2=im*m2[...,None]+g*(1-m2[...,None]); o.append(np.vstack([r(c),r(c2),cv2.cvtColor((r(d)*255).astype(np.uint8),cv2.COLOR_GRAY2BGR).astype(np.float32)]))
    cv2.imwrite(R+'a/pv/w.jpg',np.hstack(o),[1,92])
