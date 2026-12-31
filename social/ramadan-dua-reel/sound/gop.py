"""pronunciation score: how well the phonetic listener's own evidence fits correct Urdu, plus the tricky sounds"""
import sys,glob,numpy as np
from hear import *
R={'0':'h a r r a m z aː n a m m iː e k tʃ oː t a s a dʒ h uː t b oː l t i t iː','1':'m u dʒ e b uː k n a h iː h ɛ','2':'r oː z a u n k a b i t a','3':'h a m b a tʃ e t e j a q iː n k a r l e t e t e','4':'p i r e k ʃ aː m k i s iː n e h a m eː j aː d r a k aː','5':'u s ʃ aː m a m m iː h a m aː r eː s aː t b ɛ t iː ɔ r p eː t p a r k a r k aː j aː','6':'h a m eː aː dʒ t a k n a h iː p a t a v o k ɔ n t aː','7':'m a ɡ a r a m m iː aː dʒ b i u s k e l i j e d u aː k a r t iː h ɛ','8':'i s r a m z aː n k i s iː k iː d u aː b a n dʒ aː i j e'}
C={'0':[('z>d','z','d'),('jhoot','uː t b','oː t b'),('chhota','tʃ oː','tʃ uː')],'1':[('bhook','b uː k','b oː k')],'2':[('un','a u n','a i n'),('roza','r oː z','r oː dʒ')],'3':[('q>k','j a q','j a k')],'4':[],'5':[('us','u s ʃ','i s ʃ'),('pet','p eː t','p iː t'),('baithin','t iː ɔ','t eː ɔ')],'6':[('kaun','k ɔ n','k oː n')],'7':[('us','dʒ b i u s','dʒ b i i s'),('dua','d u aː','d aː')],'8':[('is','i s r','u s r'),('z>d','z','d'),('dua','d u aː','d aː')]}
P=Phon(4)
def ctc(lp,ids):
    L=[0]; [L.extend((i,0)) for i in ids]; S=len(L); a=np.full(S,-1e9); a[0],a[1]=lp[0,L[0]],lp[0,L[1]]; Lp=lp[:,L]; skip=np.array([i>=2 and L[i]!=0 and L[i]!=L[i-2] for i in range(S)])
    for t in range(1,len(lp)):
        b=np.logaddexp(a,np.r_[-1e9,a[:-1]]); b=np.where(skip,np.logaddexp(b,np.r_[-1e9,-1e9,a[:-2]]),b); a=b+Lp[t]
    return np.logaddexp(a[-1],a[-2])
B=P.id['<pad>']; ph=lambda s:[P.id[x] for x in s.split()]
def run(f,key=None):
    k=key or f.split('/')[-1][0]; a=load16(f); lp=P.logp(a)
    if B!=0: o=[B]+[i for i in range(lp.shape[1]) if i!=B]; lp=lp[:,o]; m={v:i for i,v in enumerate(o)}
    else: m={i:i for i in range(lp.shape[1])}
    g=lambda s:ctc(lp,[m[i] for i in ph(s)]); ref=g(R[k]); free=lp.max(1).sum(); c=[(n,round(float(ref-g(R[k].replace(x,y,1))),1)) for n,x,y in C[k]]; return round(float((ref-free)/len(R[k].split())),2),c,P.read(a)
if __name__=='__main__':
    for f in sys.argv[1:]: s,c,r=run(f); print(f.split('/')[-1][:-4].ljust(12),str(s).ljust(6),' '.join(f'{n}{v:+}' for n,v in c).ljust(38),r,flush=True)
