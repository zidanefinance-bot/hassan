"""Local FLUX.2 klein 4B stills (Apache-2.0) on onnxruntime. usage: flux.py jobs.jsonl   (each line: name,w,h,seed,prompt,[refs],[steps])"""
import sys,json,os,time,math,gc
import numpy as np, onnxruntime as ort
from tokenizers import Tokenizer
from PIL import Image
D='/tmp/claude-0/s/889291220374/scratchpad/real/flux'; T0=time.time()
def log(*a): print(round(time.time()-T0),*a,flush=True)
def sess(n):
    o=ort.SessionOptions(); o.intra_op_num_threads=4; o.log_severity_level=3; o.enable_cpu_mem_arena=False; o.enable_mem_pattern=False
    return ort.InferenceSession(f'{D}/{n}.onnx',o,providers=['CPUExecutionProvider'])
jobs=[json.loads(l) for l in open(sys.argv[1]) if l.strip()]; jobs=[j for j in jobs if not os.path.exists(j['name']+'.png')]
if not jobs: sys.exit()
C=json.load(open(D+'/config.json'))['chat_template']; tok=Tokenizer.from_file(D+'/tokenizer/tokenizer.json')
def empirical_mu(n,k):
    a1,b1,a2,b2=8.73809524e-05,1.89833333,.00016927,.45666666
    if n>4300: return a2*n+b2
    m200=a2*n+b2; m10=a1*n+b1; a=(m200-m10)/190; return a*k+m200-200*a
# text
te=sess('text_encoder'); emb={}
for j in jobs:
    if j['prompt'] in emb: continue
    ids=tok.encode(C['prefix']+j['prompt']+C['suffix'],add_special_tokens=False).ids[:512]; m=[1]*len(ids)+[0]*(512-len(ids)); ids=ids+[C['pad_token_id']]*(512-len(ids))
    emb[j['prompt']]=te.run(None,{'input_ids':np.array([ids],np.int64),'attention_mask':np.array([m],np.int64)})[0]
log('text done',len(emb)); del te; gc.collect()
def ids4(t,h,w):
    g=np.zeros((h*w,4),np.int64); g[:,0]=t; g[:,1]=np.repeat(np.arange(h),w); g[:,2]=np.tile(np.arange(w),h); return g
refs={}
need={(r,j.get('refpx',512)) for j in jobs for r in j.get('refs',[])}
if need:
    ve=sess('vae_encoder')
    for r,px in need:
        im=Image.open(r).convert('RGB'); s=(px*px/(im.width*im.height))**.5; w=max(1,round(im.width*s/16)); h=max(1,round(im.height*s/16)); im=im.resize((w*16,h*16),Image.LANCZOS)
        x=(np.asarray(im,np.float32)/127.5-1).transpose(2,0,1)[None]; refs[r,px]=ve.run(None,{'image':x})[0]
    del ve; gc.collect(); log('refs',len(refs))
tr=sess('transformer'); ty={i.name:i.type for i in tr.get_inputs()}; log('transformer loaded',ty)
F=lambda n,a: a.astype({'tensor(float)':np.float32,'tensor(int64)':np.int64,'tensor(float16)':np.float16}[ty[n]])
vd=sess('vae_decoder'); txt=np.zeros((1,512,4)); txt[0,:,3]=np.arange(512)
for j in jobs:
    w,h=j['w']//16,j['h']//16; n=w*h; k=j.get('steps',4); rng=np.random.default_rng(j['seed'])
    x=rng.standard_normal((1,n,128)).astype(np.float32); I=ids4(0,h,w); R=[]
    for a,r in enumerate(j.get('refs',[])):
        L=refs[r,j.get('refpx',512)]; R.append(L[0].reshape(128,-1).T[None].astype(np.float32)); I=np.concatenate([I,ids4(10+10*a,L.shape[2],L.shape[3])])
    s=np.linspace(1,1/k,k); mu=math.exp(empirical_mu(n,k)); s=mu/(mu+(1/s-1)); s=np.append(s,0)
    for i in range(k):
        z=np.concatenate([x]+R,1) if R else x
        v=tr.run(None,{'hidden_states':F('hidden_states',z),'encoder_hidden_states':F('encoder_hidden_states',emb[j['prompt']]),'timestep':F('timestep',np.array([s[i]])),'img_ids':F('img_ids',I[None]),'txt_ids':F('txt_ids',txt)})[0][:,:n]
        x=x+(s[i+1]-s[i])*v.astype(np.float32); log(j['name'],'step',i+1)
    im=vd.run(None,{'latents':x[0].T.reshape(1,128,h,w).astype(np.float32)})[0][0]
    Image.fromarray(((im.transpose(1,2,0)+1)*127.5).clip(0,255).astype(np.uint8)).save(j['name']+'.png'); log('SAVED',j['name'])
