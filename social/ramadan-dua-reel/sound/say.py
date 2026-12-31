"""My own small runner for the Libra voice graphs (onnxruntime + tokenizers only)."""
import json, sys, time, numpy as np, onnxruntime as ort, soundfile as sf
from tokenizers import Tokenizer
C=json.load(open('m/libra/config.json')); T=C['tokens']; K=C['codec_ids']; S=C['sampling']
V={v['name']:v['id'] for v in C['voices']}; N=C['num_code_groups']
tok=Tokenizer.from_file('m/libra/tokenizer.json')
class Libra:
    def __init__(s,threads=1):
        o=ort.SessionOptions(); o.intra_op_num_threads=threads; o.add_session_config_entry('session.intra_op.allow_spinning','0')
        L=lambda n:ort.InferenceSession(f'm/libra/onnx/{n}.onnx',o,providers=['CPUExecutionProvider'])
        s.t,s.p,s.d=L('talker'),L('predictor'),L('decoder')
        a,b=C['talker'],C['predictor']
        s.kt=(a['layers'],1,a['kv_heads'],0,a['head_dim']); s.kp=(b['layers'],1,b['kv_heads'],0,b['head_dim'])
        s.st=[(i.name,i.shape) for i in s.d.get_inputs() if i.name not in('codes','start')]
    def talk(s,pr,codes,k,v):
        if pr is None: ti=ci=np.zeros(0,np.int64); tm=cm=np.zeros(0,np.float32)
        else: ti,tm,ci,cm=pr
        c=np.zeros((0,N),np.int64) if codes is None else codes
        return s.t.run(None,dict(text_ids=ti.astype(np.int64)[None],text_mask=tm.astype(np.float32)[None],codec_ids=ci.astype(np.int64)[None],codec_mask=cm.astype(np.float32)[None],codes=c.astype(np.int64)[None],past_k=k,past_v=v))
    def say(s,text,voice='omar',lang='ur',style=None,seed=0,temp=None,sub=None,maxs=24):
        e=lambda x:tok.encode(x,add_special_tokens=False).ids
        a=e(f'<|im_start|>assistant\n{text}<|im_end|>\n<|im_start|>assistant\n')
        role=(e(f'<|im_start|>user\n{style}<|im_end|>\n') if style else [])+a[:3]; tx=a[3:-5]
        cc=[K['think'],K['think_bos'],C['languages'][lang]['id'],K['think_eos'],V[voice],K['pad']]
        ti=role+[T['tts_pad']]*5+[T['tts_bos']]+tx+[T['tts_eos'],T['tts_pad']]
        ci=[0]*len(role)+cc+[K['pad']]*(len(tx)+1)+[K['bos']]
        cm=[0]*len(role)+[1]*(len(ci)-len(role))
        pr=(np.array(ti),np.ones(len(ti)),np.array(ci),np.array(cm))
        r=np.random.default_rng(seed); tp=temp or S['temperature']; sb=sub or S['sub_temperature']
        def pick(x,k,t):
            x=x.astype(np.float64)/t; kth=np.partition(x,-k)[-k]; x=np.where(x<kth,-np.inf,x); x-=x.max(); q=np.exp(x); return int(r.choice(len(q),p=q/q.sum()))
        z=np.zeros(s.kt,np.float32); h,lg,k,v=s.talk(pr,None,z,z); seen=np.zeros(lg.shape[-1],bool); F=[]
        for f in range(int(maxs*C['frame_rate'])):
            x=lg[0].astype(np.float32).copy(); x=np.where(seen,np.where(x<0,x*S['repetition_penalty'],x/S['repetition_penalty']),x)
            eos=x[K['eos']] if f>=S['min_new_frames'] else -np.inf; x[C['suppressed_code0'][0]:C['suppressed_code0'][1]]=-np.inf; x[K['eos']]=eos
            c0=pick(x,S['top_k'],tp)
            if c0==K['eos']: break
            seen[c0]=True; kk=vv=np.zeros(s.kp,np.float32)
            _,kk,vv=s.p.run(None,dict(h=h,code=np.array([c0],np.int64),past_k=kk,past_v=vv)); cs=[c0]; c=c0
            for g in range(1,N):
                l2,kk,vv=s.p.run(None,dict(h=h,code=np.array([c],np.int64),past_k=kk,past_v=vv)); c=pick(l2[0],S['sub_top_k'],sb); cs.append(c)
            F.append(cs); h,lg,k,v=s.talk(None,np.array([cs]),k,v)
        F=np.array(F,np.int64).reshape(-1,N); st={n:np.zeros(sh,np.float32) for n,sh in s.st}; names=['wave']+['new_'+n for n,_ in s.st]; out=[]
        for i in range(0,len(F),8):
            q=s.d.run(names,dict(codes=F[None,i:i+8],start=np.array([i],np.int64),**st)); out.append(q[0][0]); st=dict(zip((n for n,_ in s.st),q[1:]))
        return np.concatenate(out) if out else np.zeros(0,np.float32)
