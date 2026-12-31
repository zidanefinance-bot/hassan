"""takes -> clean, tightened lines with phrase times. shared by the three reels. vox.edit(take, tempo, semi, pauses) -> (audio, [[start,end]...])"""
import sys,os; DUA='/tmp/claude-0/s/889291220374/scratchpad/dua'; os.chdir(DUA); sys.path.insert(0,DUA)
import numpy as np, voice as V, warnings; warnings.filterwarnings('ignore')
from voice import *
P='/tmp/claude-0/s/889291220374/scratchpad/pre/vo/'
def edit(f,tp=1.,st=0.,pw=(),eq=True,gap=.17,th=.012):
    a=load(P+f+'.wav',tp,st); a=sosfilt(butter(2,70,'highpass',fs=SR,output='sos'),a); a=a*.1/np.sqrt((a[env(a,.05)>.02]**2).mean()); S=segs(a,th,gap); pre,post=int(.045*SR),int(.13*SR); out=np.zeros(0); M=[]
    for i,(s,e) in enumerate(S):
        x=a[max(0,s-pre):min(len(a),e+post)].copy(); n=int(.02*SR); x[:n]*=np.linspace(0,1,n); m=int(.10*SR); x[-m:]*=np.linspace(1,0,m)**1.4
        if i:
            g=(s-S[i-1][1])/SR; g=min(g,pw[i-1]) if i-1<len(pw) and pw[i-1] is not None else g; d=int(g*SR)-pre-post
            if d>=0: out=np.r_[out,np.zeros(d)]
            else: q=min(-d,len(out),len(x)); out=np.r_[out[:-q],out[-q:]+x[:q]]; M.append([(len(out)-q+pre)/SR,0]); out=np.r_[out,x[q:]]; M[-1][1]=(len(out)-post)/SR; continue
        M.append([(len(out)+pre)/SR,0]); out=np.r_[out,x]; M[-1][1]=(len(out)-post)/SR
    if eq: out=sosfilt(np.r_[sos('low',160,g=1.0),sos('peak',330,1.0,-2.0),sos('peak',2900,.9,2.2),sos('high',9500,g=1.5)],out)
    a=level(deess(out)); return a.astype(np.float32),[[round(float(x),3) for x in q] for q in M]
def bars(a,n=46):
    e=np.array([np.sqrt((q**2).mean()) for q in np.array_split(a,n)]); e=(e/np.percentile(e,96))**.8; return [round(float(x),3) for x in e.clip(.04,1)]
