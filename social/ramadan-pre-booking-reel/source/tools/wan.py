"""Wan 2.2 TI2V-5B (FastWan, three steps, Apache-2.0) on this machine's CPU: a picture and a sentence to a clip.
usage: wan.py jobs.jsonl      each line: name, image, prompt, w, h, frames (4k+1), seed"""
import sys,json,os,time,gc,math
import numpy as np, onnxruntime as ort
from PIL import Image
D='/tmp/claude-0/s/889291220374/scratchpad/real/wan'; T0=time.time()
def log(*a): print(round(time.time()-T0),*a,flush=True)
def sess(p,arena=True):
    o=ort.SessionOptions(); o.intra_op_num_threads=4; o.log_severity_level=3; o.enable_cpu_mem_arena=arena; o.enable_mem_pattern=False
    return ort.InferenceSession(p,o,providers=['CPUExecutionProvider'])
class Denoiser:
    def __init__(s,folder):
        s.j=json.load(open(folder+'/denoiser.stream.json')); s.mm=np.memmap(folder+'/'+s.j['data'],np.uint8,'r')
        s.s=[sess(f"{folder}/{g['file']}",False) for g in s.j['groups']]
    def w(s,g): return {x['name']:s.mm[x['offset']:x['offset']+x['length']].view(np.float32 if x['type']==1 else np.float16).reshape(x['shape']) for x in g['streamed']}
    def __call__(s,lat,ts,text):
        v={'latents':lat,'timesteps':ts,'text':text}; G=s.j['groups']
        for i,g in enumerate(G):
            r=s.s[i].run(g['outputs'],{**{n:v[n] for n in g['inputs']},**s.w(g)}); v.update(zip(g['outputs'],r))
            later={n for q in G[i+1:] for n in q['inputs']}|set(s.j['outputs']); v={k:x for k,x in v.items() if k in later}
        return v['velocity']
def sigma(t):
    a=np.linspace(1,1000,1000,dtype=np.float32)[::-1]; q=a/1000; q=8*q/(1+7*q); q=q.astype(np.float64); return float(q[np.abs(q*1000-t).argmin()])
STEPS=[1000,757,522]
def main():
    jobs=[json.loads(l) for l in open(sys.argv[1]) if l.strip()]; jobs=[j for j in jobs if not os.path.exists(j['name']+'.npy')]
    tp=D+'/text.npz'; txt=dict(np.load(tp)) if os.path.exists(tp) else {}
    need=[j['prompt'] for j in jobs if j['prompt'] not in txt]
    if need:
        from tokenizers import Tokenizer
        tk=Tokenizer.from_file(D+'/tok/tokenizer.json'); e=sess(D+'/prompt-encoder/prompt-encoder.onnx',False); log('text model loaded')
        for p in need:
            ids=tk.encode(' '.join(p.split())).ids[:512]; assert ids[-1]==1,ids[-3:]
            r=e.run(None,{'input_ids':np.array([ids],np.int64)})[0]; txt[p]=r.astype(np.float16); log('text',len(ids),float(np.abs(r).mean()))
        np.savez(tp,**txt); del e; gc.collect()
    enc=sess(D+'/frame-encoder/frame-encoder.onnx',False); den=None
    for j in jobs:
        W,H,F=j['w'],j['h'],(j['frames']-1)//4+1; im=Image.open(j['image']).convert('RGB'); k=max(W/im.width,H/im.height); im=im.resize((round(im.width*k),round(im.height*k)),Image.LANCZOS)
        a,b=(im.width-W)//2,(im.height-H)//2; im=im.crop((a,b,a+W,b+H)); c=enc.run(None,{'rgb':np.asarray(im,np.uint8)})[0].astype(np.float32); log(j['name'],'picture',c.shape)
        if den is None: den=Denoiser(D+'/denoiser-fast'); log('denoiser ready')
        t=np.zeros((1,512,4096),np.float32); e=txt[j['prompt']]; t[:,:e.shape[1]]=e
        rng=np.random.default_rng(j['seed']); x=rng.standard_normal((1,48,F,H//16,W//16)).astype(np.float32)
        for i,s in enumerate(j.get('steps',STEPS)):
            x[:,:,:1]=c; ts=np.full((1,F),s,np.float32); ts[0,0]=0
            v=den(x,ts,t).astype(np.float64); x0=x-sigma(s)*v; S=j.get('steps',STEPS)
            if i<len(S)-1: n=sigma(S[i+1]); x=((1-n)*x0+n*rng.standard_normal(x.shape)).astype(np.float32)
            else: x=x0.astype(np.float32)
            log(j['name'],'step',i+1)
        x[:,:,:1]=c; np.save(j['name']+'.npy',x); log('LATENT',j['name'])
if __name__=='__main__': main()
