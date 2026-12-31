"""Pronunciation check: what a phonetic listener and two transcribers hear."""
import json,sys,re,numpy as np,onnxruntime as ort,soundfile as sf
from scipy.signal import resample_poly
def load16(p):
    a,sr=sf.read(p); a=a.mean(1) if a.ndim>1 else a
    from math import gcd; g=gcd(sr,16000); return resample_poly(a,16000//g,sr//g).astype(np.float32) if sr!=16000 else a.astype(np.float32)
class Phon:
    def __init__(s,threads=4,m='lv'):
        o=ort.SessionOptions(); o.intra_op_num_threads=threads
        s.s=ort.InferenceSession(f'm/ph/{m}.onnx',o,providers=['CPUExecutionProvider']); s.v={i:t for t,i in json.load(open(f'm/ph/{m}.json')).items()}; s.id={t:i for i,t in s.v.items()}
    def logp(s,a):
        x=(a-a.mean())/(a.std()+1e-7); y=s.s.run(None,{s.s.get_inputs()[0].name:x[None].astype(np.float32)})[0][0]
        y=y-y.max(-1,keepdims=True); return y-np.log(np.exp(y).sum(-1,keepdims=True))
    def read(s,a):
        l=s.logp(a); k=l.argmax(-1); out=[]; p=-1; gap=0
        for i in k:
            t=s.v[int(i)]
            if t=='<pad>': gap+=1
            else:
                if i!=p or gap: 
                    if gap>12 and out: out.append('|')
                    out.append(t)
                gap=0
            p=i
        return ' '.join(out)
