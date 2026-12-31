"""Voice-note reel: one timeline for picture and sound (seconds). writes data.json"""
import json,os,sys,random,math
H=os.path.dirname(os.path.abspath(__file__)); V=json.load(open(H+'/voice.json')) if os.path.exists(H+'/voice.json') else {}
def vm(k,n,d): v=V.get(k); return (v['dur'],v['marks'],v['amp']) if v else (d,[[d*i/n+.05,d*(i+1)/n-.1] for i in range(n)],[.25+.75*abs(math.sin(i*1.7)*math.cos(i*.31+len(k))) for i in range(46)])
P=dict(chacha=dict(name='رشید چاچا',img='../st/a1.png',bs='212%',bp='48% 20%'),shabana=dict(name='شبانہ باجی',l='ش',col='#7d5a86'),bilal=dict(name='بلال (اکاؤنٹس)',l='ب',col='#2f6f73'))
T={}
T['buzz1']=1.75; T['tap1']=2.80; a1=2.97; n1=3.70
d1,m1,A1=vm('n1',4,7.4); e1=n1+d1
b2=e1+.45; tap2=b2+.95; a2=tap2+.12; p2=a2+.45; n2=p2+.75
d2,m2,A2=vm('n2',4,6.2); e2=n2+d2
b3=e2+.45; tap3=b3+.95; a3=tap3+.12; n3=a3+.65
d3,m3,A3=vm('n3',4,6.4); e3=n3+d3
out=e3+.75; T.update(e1=e1,b2=b2,e2=e2,b3=b3,e3=e3,out=out,n1=n1,n2=n2,n3=n3,p1=n1+m1[1][0]-.05,p2=p2,p3=n3+m3[1][0]-.1)
def cap(n,m,L): # [start,end,text,class]
    o=[]
    for q in L:
        if q=='br': o.append([0,0,'','br'])
        else: i,tx,c=q; o.append([n+m[i][0],n+m[i][1],tx,c])
    return o
C=[dict(p='chacha',a=a1,b=a2+.05,vt=a1+.30,t0=n1,dur=d1,amp=A1,heart=e1+.12,vy=520,cy=716,photo='../st/n1p.jpg',pt=T['p1'],py=1160,pw=660,phh=758,pp='50% 50%',**{'from':[44,1216,992,196]},cap=cap(n1,m1,[(0,'بیٹا، اللہ آپ کو ہمیشہ خوش رکھے',''),'br',(1,'آج افطار پر،',''),(2,'سب نے آپ کا نام لے کر',''),'br',(3,'دعا کی ہے۔','q')])),
 dict(p='shabana',a=a2,b=a3+.05,vt=n2-.42,t0=n2,dur=d2,amp=A2,heart=e2+.12,vy=1250,cy=1446,photo='../st/n2p.jpg',pt=p2,py=520,pw=640,phh=700,cap=cap(n2,m2,[(0,'بچے پوچھ رہے تھے،',''),'br',(1,'اِتنا پیارا ڈبہ کس نے بھیجا ہے؟',''),'br',(2,'میں نے کہا،',''),(3,'ہمارے اپنوں نے۔','q')])),
 dict(p='bilal',a=a3,b=out+.6,out=out,vt=a3+.30,t0=n3,dur=d3,amp=A3,heart=e3+.12,vy=520,cy=716,photo='../st/n3p.jpg',pt=T['p3'],py=1160,pw=660,phh=744,pp='50% 45%',cap=cap(n3,m3,[(0,'سر، ابو نے ڈبہ کھولا،',''),(1,'تو کہنے لگے،',''),'br',(2,'بیٹا، تم بہت اچھی جگہ',''),'br',(3,'کام کرتے ہو۔','q')]))]
S=[('نسرین آپا','اللہ برکت دے','#8a4b3c'),('فرحان (ویئر ہاؤس)','جزاک اللہ سر','#355c7d'),('اماں جی','جیتے رہو بیٹا','#6b5b95'),('ثنا','امی بہت خوش ہیں','#2f6f73'),('امجد ڈرائیور','بچوں نے دعا دی ہے','#7a6a3a'),('زینب','دل خوش کر دیا آپ نے','#9c4f6b'),('یوسف بھائی','اللہ رزق میں برکت دے','#45705a'),('خالدہ باجی','سلامت رہیں','#7d5a86'),('ندیم (سیلز)','ابو نے سلام کہا ہے','#355c7d'),('حاجی صاحب','اللہ آپ کو صحت دے','#8a4b3c'),('سلمیٰ','دعاؤں میں آپ کا نام ہے','#2f6f73'),('عمران','یاد رکھنے کا شکریہ','#6b5b95')]
t=out+.55; st=[]; g=.52
for n,m,c in S: st.append(dict(name=n,ms=m,col=c,l=n[0],t=round(t,3))); t+=g; g=max(.17,g*.84)
pull=out+1.35; T['stack']=[s['t'] for s in st]; T['pull']=pull; T['line']=t+.35
d4,m4,_=vm('n4',2,2.6); T['n4']=T['line']+.45; T['w1']=T['n4']+m4[0][0]-.08; T['w2']=T['n4']+m4[1][0]-.08; T['msg']=T['n4']+d4+.55; T['card']=T['msg']+.95; T['n7']=T['card']+.60; T['end']=T['n7']+vm('n7',4,4.7)[0]+1.7; T['ncard']=int((T['end']-T['card'])*30)+2; T['tapf']=T['card']-.02
D=dict(wall='wall.jpg',clock='7:02',date='رمضان کی پہلی شام',intro='ذرا تصور کیجیے…',people=P,chats=C,buzz=[T['buzz1'],b2,b3]+[s['t'] for s in st[:2]],lift=out+.3,pull=pull,sy=1010,
 banners=[dict(p='chacha',t=T['buzz1'],go=T['tap1']+.12,y=1216,big=1),dict(p='shabana',t=b2,go=tap2+.10,y=304),dict(p='bilal',t=b3,go=tap3+.10,y=304)],taps=[[T['tap1'],560,1316],[tap2,560,402],[tap3,560,402]],stack=st,T=T)
if __name__=='__main__': json.dump(D,open(H+'/data.json','w'),ensure_ascii=False); print({k:(round(v,2) if not isinstance(v,list) else '') for k,v in T.items()})
