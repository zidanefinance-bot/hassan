// "Easy. I pre-booked." January and February, one phone call, a thousand hampers. Every frame is a pure function of t (seconds).
import * as K from './kit.js';import * as P from './props.js';
const {T,W,H,PI,E,cl,lerp,seg,tr,rnd,mix,hop,land,ant,shake,gl,R,sc,cam,key,hemi,rim,glow,MT,ENV,mesh,front,cm,P2,halo,bubble,backdrop,type,pop,gone,phys,sph,floor,canvasTex,font,inkText,wordmark,WM}=K;
const Z=await(await fetch('timing.json')).json(),TK=await(await fetch('assets/talk.json')).json();
const b=60/Z.bpm,D0=Z.drop*b,B=n=>n*b,D=n=>D0+n*b,v=Z.vo,say=(w,t)=>TK[w][Math.round(t*60)]||0;
const J=K.month('JAN',MT.coal,MT.body),F=K.month('FEB',MT.red,MT.gold),hat=K.partyHat(J.sq),shades=K.shadesFor(J.f),I=P.ITEMS,box=P.hamper();shades.position.z=.14;
const LN=[0,1,2,3].map(()=>K.lantern()),moon=new T.Group();sc.add(moon);{const c=mesh(moon,K.crescent(.42),MT.gold);c.rotation.z=-.5;mesh(moon,K.starGeo(.15),MT.gold,.22,.08,0)}
P.phone.removeFromParent();J.sq.add(P.phone);
const stamp=(()=>{const m=new T.Mesh(new T.PlaneGeometry(1.18,.5),new T.MeshBasicMaterial({transparent:true,depthWrite:false,map:canvasTex(944,400,(x,w,h)=>{x.strokeStyle=x.fillStyle='#c22a2f';x.lineWidth=26;x.beginPath();x.roundRect(22,22,w-44,h-44,54);x.stroke();x.lineWidth=7;x.beginPath();x.roundRect(52,52,w-104,h-104,34);x.stroke();font(x,196,-.02);inkText(x,'BOOKED',w/2,h/2+70);x.globalCompositeOperation='destination-out';const r=rnd(8);for(let i=0;i<260;i++){x.globalAlpha=.55*r();x.beginPath();x.arc(r()*w,r()*h,1+r()*5,0,7);x.fill()}})}));J.sq.add(m);return m})();

// ---------- a stadium of hampers
const CX=1.17,list=[];{const r=rnd(12);for(let j=-3;j<=9;j++)for(let i=-7;i<=7;i++){if(i==0&&j==0)continue;const d=Math.hypot(i,j*1.05),h=j<=0?1:Math.max(1,Math.round(.6+j*.72+(Math.abs(i)>2?.5:0)+r()*1.6-.6));const r0=r();for(let k=0;k<h;k++)list.push({i,j,k,h,d,r0,c:(i+j+k)&1,r:r(),r2:r(),top:k==h-1})}}
const city=P.city(list);

// ---------- confetti and dust
const NC=520,conf=new T.InstancedMesh(new T.PlaneGeometry(.085,.135),new T.MeshLambertMaterial({side:T.DoubleSide,emissive:0x3a0c0e}),NC);conf.frustumCulled=false;sc.add(conf);const CP=[];{const r=rnd(3),C=['#ffffff','#ffffff','#f7f4ee','#ff9d9b','#7a1418','#e8b04b','#ffffff'];
 for(let i=0;i<NC;i++){const o={r1:r(),r2:r(),r3:r(),w:3+r()*7,ax:new T.Vector3(r()-.5,r()-.5,r()-.5).normalize()};if(i<70)Object.assign(o,{still:1,p:[(r()-.5)*4.6,.02,(r()-.35)*2.6]});else if(i<300){const a=r()*2*PI,w=2+r()*6;Object.assign(o,{t:D0,p:[0,.9,.55],v:[Math.cos(a)*w,5+r()*9,Math.sin(a)*w*.7]})}else{const s=i%2?1:-1;Object.assign(o,{t:D(31),p:[s*2.7,.2,1],v:[-s*(1+r()*6),7+r()*9,-r()*5+1]})}CP.push(o);conf.setColorAt(i,new T.Color(C[i%C.length]))}}
const M=new T.Matrix4(),Q=new T.Quaternion(),V3=new T.Vector3(),ONE=new T.Vector3(),puffs=[];
const PL=[['rice',-.84,-1.15,2],['tea',.86,-1.15,2.5],['sherbet',.02,-1.25,3],['honey',-.42,.1,3.5],['choco',.78,.12,4],['date',.2,.42,4.5],['almond',-1.03,.45,5]];
{const r=rnd(9),add=(t,n,x,y,z,k,r0=0)=>{for(let i=0;i<n;i++){const m=new T.Mesh(sph,MT.body);m.visible=false;sc.add(m);const a=i/n*2*PI+r();puffs.push({m,t,x:x+Math.cos(a)*r0,y,z:z+Math.sin(a)*r0*.55,k,a,v:(1.5+r()*1.4)*k,s:(r0?.10+r()*.12:.16+r()*.17)*k,l:.38+r()*.3})}};add(B(6),12,.95,.05,-.1,.7);add(D0,30,0,.02,.3,1.15,1.0);add(D(9),12,0,1.2,0,.55,.85)}
function bits(t,on){conf.visible=on;if(on){for(let i=0;i<NC;i++){const c=CP[i];let s=0;if(c.still){if(t<D0){s=1;V3.set(...c.p);V3.y+=hop(t,B(6)+.01,.3+c.r1*.1,.25*c.r2);Q.setFromAxisAngle(ONE.set(1,0,0),-PI/2);Q.premultiply(M4Q(c.r3*6))}}else{const a=t-c.t;if(a>0&&a<6){const k=2.1,f=(1-Math.exp(-k*a))/k,y=c.p[1]+c.v[1]*f-1.7*(a-f)*(1+c.r1*.5),fl=Math.sin(a*c.w*.6+c.r2*6)*.16*Math.min(1,a);V3.set(c.p[0]+c.v[0]*f+fl,Math.max(y,.02),c.t==D0?Math.max(-1.6,c.p[2]+c.v[2]*f):-.5-Math.abs(c.p[2]*.4+c.v[2]*f*.7+fl*.3));s=1;Q.setFromAxisAngle(c.ax,y<=.02?c.r3*6:a*c.w+c.r3*6)}}M.compose(V3,Q,ONE.setScalar(s||1e-4));conf.setMatrixAt(i,M)}conf.instanceMatrix.needsUpdate=true}
 for(const p of puffs){const u=(t-p.t)/p.l;p.m.visible=u>0&&u<1;if(p.m.visible){const e=E.out(u);p.m.position.set(p.x+Math.cos(p.a)*p.v*e*.9,p.y+.12+e*.35*p.k,p.z+Math.sin(p.a)*p.v*e*.55);p.m.scale.setScalar(p.s*Math.sin(PI*Math.sqrt(u)))}}}
const q0=new T.Quaternion(),UP=new T.Vector3(0,1,0),M4Q=a=>q0.setFromAxisAngle(UP,a);
const hearts=Array.from({length:9},(_,i)=>{const m=mesh(sc,P.heartGeo,i%3==1?MT.body:phys(0xff5a60,{emissive:0x7a0d12,emissiveIntensity:.35}));m.scale.setScalar(.01);return m});

// ---------- shots: which set, which light, which camera
const S=t=>t<B(8)?'AB':t<B(10)?'C':t<B(15)?'D':t<B(19)?'E':t<D0?'F':t<D(2)?'SLAM':t<D(6)?'PICK':t<D(10)?'PACK':t<D(14)?'RIB':t<D(18)?'REP':t<D(25)?'REV':t<D(31)?'TAG':'END';
const CT=v.g4+.98,endF=t=>lerp(1372,1200,E.io(cl((t-CT+.36)/.5)));
const beat=(t,a=.05)=>{const u=((t/b)%1+1)%1;return 1-a*Math.exp(-7*u)*Math.cos(9*u)},bounce=(t,h=.05)=>{const u=((t/b)%1+1)%1;return h*4*u*(1-u)};
function camera(t,s){let c;
 if(s=='AB')c=cm(front(-.04,1540,276,.07),cm(front(-.04,1540,286,.07),cm(front(0,1530,252,.06),front(0,1530,258,.06),seg(t,B(6.8),B(8),'lin')),seg(t,B(6)-.04,B(6.8),'out')),seg(t,0,B(5.9),'lin'));
 else if(s=='C')c=cm(front(-.93,1660,440,.05),front(-.93,1675,470,.05),seg(t,B(8),B(10),'out'));
 else if(s=='D')c=cm(front(0,1500,238,.16),front(0,1510,249,.16),(t-B(10))/B(5));
 else if(s=='E')c=cm(front(-.78,1640,388,.07),front(-.78,1660,418,.07),seg(t,B(15),B(19),'lin'));
 else if(s=='F')c=cm(front(0,1510,242,.14),front(0,1510,234,.14),seg(t,B(19),D0,'lin'));
 else if(s=='SLAM')c=cm(front(0,1510,234,.14),front(0,1510,250,.14),seg(t,D0,D(2),'out'));
 else if(s=='PICK')c=cm(front(-.02,1500,352,.27),front(-.02,1515,368,.27),seg(t,D(2),D(6),'lin'));
 else if(s=='PACK')c=cm(front(0,1500,372,.36),front(0,1500,398,.31),seg(t,D(6),D(10),'lin'));
 else if(s=='RIB')c=cm(front(0,1400,360,.2),front(.0,1620,640,.04),seg(t,D(12.9),D(13.3)));
 else if(s=='REP'){const u=seg(t,D(14),D(17.7),'io');c=cm(front(0,1500,420,.12),front(0,1560,92,.5),Math.pow(u,.62))}
 else if(s=='REV'){const a=front(0,1510,232,.075),j=front(-.86,1600,322,.05);c=cm(front(0,1560,92,.5),cm(a,cm(j,a,seg(t,D(24.9),D(25.4))),seg(t,v.easy-.16,v.easy+.3)),seg(t,D(18),D(18.9),'out'))}
 else if(s=='TAG')c=cm(front(0,1520,226,.06),front(0,1530,234,.06),seg(t,D(25),D(31),'lin'));
 else c=cm(front(0,endF(t)+10,142,.06),front(0,endF(t),171,.06),seg(t,D(31),D(32),'back'));
 let q=0;for(const[a,k]of[[B(6),.10],[D0,.26],[D(9),.09],[D(12),.05],[D(24),.05],[D(25),.14],[D(31),.05]])if(t>=a)q+=k*Math.exp(-6.5*(t-a));if(s=='REP')q+=.10*(c.p[2]/20)*Math.exp(-9*(((t-D0)/b%.5)*b));if(s=='C')q+=.03*Math.exp(-5*(t-B(8)));const n=(f,p)=>Math.sin(t*f+p)*q;
 cam.fov=c.f;cam.position.set(c.p[0]+n(71,0),c.p[1]+n(83,2),c.p[2]);cam.lookAt(c.l[0]+n(77,1)*.6,c.l[1]+n(91,4)*.8,c.l[2]);cam.rotateZ(n(63,3)*.1);cam.updateProjectionMatrix();cam.updateMatrixWorld();
 const big=s=='REP'||s=='REV'||s=='TAG',w=big?11:5.4,k=key.shadow.camera;if(k.right!=w){Object.assign(k,{left:-w,right:w,top:big?12:6.5,bottom:-4-(big?5:0),far:big?50:30});k.updateProjectionMatrix()}
 const kx=s=='E'||s=='C'?-.9:0,kz=big?-3:0;key.position.set(kx-3.6*(big?2:1),8*(big?2:1),kz+6.4*(big?2:1));key.target.position.set(kx,.8,kz);key.target.updateMatrixWorld()}
function light(t,s){const night=s=='AB'?seg(t,B(6),B(6)+.25):['C','D','E','F'].includes(s)?1:0,dk=s=='E'||s=='F'?seg(t,v.hello,D0-.05):0;let e=ENV.red,k=1.95,h=.9,g=0,gr=0xd23237;
 if(night>.5){e=ENV.night;k=lerp(1.25,.8,dk);h=lerp(.72,.45,dk);g=lerp(9,4,dk)}if(s=='PICK'){e=ENV.pale;k=1.42;h=.95;gr=0xe9ddd4}if(s=='RIB'){e=ENV.dark;k=1.7;h=.75;gr=0x3a2a2a}if(s=='REP'||s=='REV'||s=='TAG'){k=1.85;h=.85}
 sc.environment=e;key.intensity=k;hemi.intensity=h;hemi.groundColor.set(gr);glow.intensity=g;glow.position.set(0,3.7,2.4);rim.intensity=s=='RIB'?3:1.5;floor.material.opacity=s=='PICK'?.28:.5;return{night,dk}}

const FOG=new T.Fog(0xae2329,10,30);
// ---------- acting
const OUT={show:false},ease=(t,a,c)=>seg(t,a,c);
function jan(t,s){const mo=say('jan',t);shades.visible=false;stamp.visible=false;P.phone.visible=false;hat.visible=false;
 if(['PICK','PACK','RIB','REP'].includes(s))return OUT;
 const o={t,ph:.6,mo,sm:.5,x:-.95};
 if(s=='AB'){const kn=[.06,.20,.34,.72,.86].reduce((q,a)=>q+shake(t,a,.05,46,11),0),wk=seg(t,1.16,1.34,'back'),aw=seg(t,B(6)+.05,B(6)+.3,'back'),th=B(6)+.01;
  Object.assign(o,{rz:kn-.05*(1-wk)*(1-.3*Math.sin(t*2)),s:1+.018*Math.sin(t*3.4)*(1-wk)+land(t,1.2,-.1)+land(t,th+.34,.16),y:hop(t,th,.34,.24),lid:t<1.16?.84:lerp(lerp(1,.5,wk),0,Math.max(aw,seg(t,2.3,2.5))),gx:.75*wk*(1-.35*aw),gy:.1+.75*aw,eye:1+.17*aw,brow:-.08*(1-wk)+.24*aw,up:.1+.75*aw,sm:lerp(t<1.16?.35:.1,.25,aw),mw:lerp(1,.72,aw),mo:Math.max(mo,.62*aw*(1-seg(t,B(7.4),B(7.8))*.3)),ry:.1*wk,la:{p:[lerp(1,1.07,aw),lerp(.3,.72,aw),.12],be:[.25,lerp(-.14,-.3,aw),.04],c:lerp(.35,.05,aw),dir:aw>.5?[.6,1,0]:undefined},ra:{p:[.98,lerp(.3,.5,aw),.18],c:.35}});
  hat.visible=true;hat.position.set(-.42,1.82+hop(t,th,.3,.12),.02);hat.rotation.set(0,0,.3+kn*2+.05*Math.sin(t*3))}
 if(s=='C'){const u=t-B(8)-.03,j=Math.max(0,u);Object.assign(o,{y:hop(t,B(8)+.02,.34,.24),s:1+land(t,B(8)+.36,.14)+.05*Math.exp(-6*j),eye:1+.24*E.back(cl(j/.18)),brow:.34,up:1,gx:.25,gy:.28,sm:.15,mw:.95,mo:Math.max(mo*1.1,t>v.already+.7?.3:0),blush:.4,rz:Math.sin(t*44)*.011*Math.exp(-2*j),la:{p:[1.0,1.3,.32],be:[.42,-.3,.1],dir:[-.12,1,.05],c:.05},ra:{p:[1.0,1.3,.32],be:[.42,-.3,.1],dir:[-.12,1,.05],c:.05}});
  hat.visible=u<.8;hat.position.set(-.42-.5*j,1.82+7.5*j-5*j*j,.02+.6*j);hat.rotation.set(j*3,0,.3+j*9)}
 if(s=='D'){const sm=seg(t,6.98,7.2);Object.assign(o,{x:-1.08,z:-.55,gx:tr(t,[[5.0,.75],[5.85,.75],[5.98,.95],[6.4,.95],[6.5,.9],[6.78,.9],[6.88,0]]),gy:tr(t,[[5.85,.1],[5.98,-.85],[6.4,-.85],[6.5,.12],[6.78,.12],[6.88,0]]),lid:tr(t,[[5,.06],[6.84,.06],[6.95,.34]]),brow:lerp(.12,-.12,sm),up:lerp(.4,.05,sm),sm:lerp(-.1,1.1,sm),mw:lerp(.75,1.15,sm),mo:0,s:beat(t,.035),ry:.12*(1-sm),rz:.02,la:{p:[1.0,.34,.12]},ra:{p:[.98,.34,.16]}})}
 if(s=='E'||s=='F'){const up=seg(t,B(15)+.02,B(15)+.3,'back'),ear=seg(t,8.16,8.42),lk=s=='F'?seg(t,B(19)+.06,B(19)+.18):0,px=lerp(lerp(1.0,.74,up),.95,ear),py=lerp(lerp(-.2,.6,up),.92,ear),pz=lerp(.6,.2,ear);
  Object.assign(o,{x:-1.08,z:-.55,sm:.9,brow:lerp(-.04,.34,lk),up:lerp(.25,1,lk),eye:1+.2*lk,lid:.1*(1-lk),gx:lerp(lerp(.5,-.45,ear),.7,lk),gy:lerp(lerp(.0,.3,ear),1,lk),mo:lk>.5?.35:mo,rz:-.045*ear,s:beat(t,.03),ry:lerp(.16,.1,ear),la:{p:lk>0?[1.0,.34,.12]:[.84,.5,.3],be:[.42,-.05,.0],c:.7},ra:{p:[px+.05*ear,py-.33,pz-lerp(.17,.02,ear)],be:lerpA([.42,-.16,.1],[.35,-.25,.1],ear),dir:[-.1*ear,1,.05],c:lerp(.05,.35,ear)}});
  P.phone.visible=true;P.phone.position.set(px-.0,py+.13,pz+.02);P.phone.rotation.set(0,lerp(-.12,.98,ear),lerp(-.05,-.1,ear));P.phone.scale.setScalar(lerp(1,.86,ear)*(1-.05*Math.exp(-14*Math.max(0,t-8.1))*(t>8.1?1:0)))}
 if(s=='SLAM'){const a=t-D0;Object.assign(o,{x:-1.08-.12*seg(t,D0,D0+.2,'out'),z:-.55,y:hop(t,D0+.01,.58,1.0),s:1+land(t,D0+.59,.24)+(a<.59?.1:0),eye:1.22-.1*seg(t,D(1.3),D(1.6)),brow:.3,up:.9,gx:.55,gy:-.25,sm:.9,mo:.85*(1-seg(t,D(1.4),D(1.9))*.5),rz:.1*Math.sin(a*10)*Math.exp(-3*a),la:{p:[1.08,1.4,.15],be:[.3,-.1,0],dir:[.3,1,0],c:.0},ra:{p:[1.06,1.35,.15],be:[.3,-.1,0],dir:[.3,1,0],c:0},fl:[0,a<.55?-.05:0,0,.3],fr:[0,a<.55?-.05:0,0,.3]})}
 if(s=='REV'||s=='TAG'){const sp=seg(t,v.easy-.1,v.easy+.12),wk=D(24),dn=seg(t,wk-.06,wk+.08,'back')*(1-seg(t,D(25)-.02,D(25)+.1)),hit=t-D(25),lk=s=='TAG'?seg(t,D(25.6),D(26))*(1-seg(t,D(27.4),D(27.8))):0;shades.visible=true;
  Object.assign(o,{x:s=='TAG'?-1.3:-1.22,z:-.45,sm:1,mw:1.1,gx:tr(t,[[D(18),.5],[v.easy-.1,.5],[v.easy+.05,.1],[D(27.6),.1],[D(28),.8]]),gy:.05-.9*lk,lid:.1,wink:t>wk&&t<wk+.42?1:0,up:dn*.6,mo,s:beat(t,.04)+ant(t,D(25),.1)+land(t,D(25),.34),y:bounce(t,s=='TAG'?.07:.03),rz:-.05+.05*Math.sin(PI*t/b)*(s=='TAG'?1:.35)+shake(t,D(25),.12,30,6),ry:.16,
   la:{p:[.84,.52,.32],be:[.44,-.04,.0],c:.75},ra:{p:lerpA([.92,.62,.72],[1.02,1.16,.35],s=='TAG'?seg(t,D(25.2),D(25.7)):0),be:[.3,-.12,.1],dir:s=='TAG'?[.15,1,.1]:undefined,c:s=='TAG'?.9:.1}});
  const y=-.2*dn;shades.position.set(0,y+.0,.14+.03*dn);shades.rotation.x=-y*.9;
  if(s=='TAG'){stamp.visible=hit>=-.1;const u=cl((hit+.1)/.1);stamp.position.set(.0,.24,J.zf+.02+(1-u)*1.6);stamp.scale.setScalar(lerp(2.6,1,u));stamp.material.opacity=u;stamp.rotation.z=.13;o.mouth=hit<-.05;o.blush=.5}}
 if(s=='END'){const a=D(31),u=seg(t,a+.05,a+.4,'out');shades.visible=true;shades.position.set(0,0,.14);shades.rotation.x=0;stamp.visible=true;stamp.position.set(0,.24,J.zf+.02);stamp.scale.setScalar(1);stamp.material.opacity=1;stamp.rotation.z=.13;Object.assign(o,{x:-1.62,z:-.1,mouth:false,sm:1,s:beat(t,.05)+land(t,a+.42,.15),y:bounce(t,.1),rz:.06*Math.sin(PI*t/b),ry:.18,gx:.3,la:{p:[1.08,1.28+.05*Math.sin(t*9),.15],be:[.3,-.12,0],dir:[.35,1,0],c:.0},ra:{p:[.98,.45,.3],c:.3}})}
 return o}
const lerpA=(a,c,u)=>a.map((q,i)=>lerp(q,c[i],u));
function feb(t,s){const mo=say('feb',t);if(['PICK','PACK','RIB','REP'].includes(s))return OUT;const o={t,ph:1.9,mo,sm:.9,x:.95};
 if(s=='AB'){const kn=[.06,.20,.34,.72,.86].reduce((q,a)=>q+(t>a-.05&&t<a+.07?Math.sin((t-a+.05)/.12*PI):0),0),on=1-seg(t,1.05,1.3),L=B(6),cr=seg(t,2.32,2.5)*(1-seg(t,2.5,2.56)),air=t>2.5&&t<L,a=t-L,ta=seg(t,2.5,2.75,'out');
  Object.assign(o,{x:lerp(.95,.86,on),y:hop(t,2.5,L-2.5,.95)+(t<1.2?hop(t,.42,.28,.12):0)+(a>.35?bounce(t,.07)*seg(t,L+.4,L+.9):0),rz:.10*on+.02*Math.sin(t*9)*on,ry:-.28*on-.06,s:1-.24*cr+(air?.12:0)+land(t,L,.34)+land(t,.7,.08),gx:lerp(-.15,-.9,on),gy:lerp(.05,-.02,on),brow:lerp(.12,-.04,on),up:.35+.3*ta,eye:1+.08*ta,mo:Math.max(mo,air?.8:0,a>0&&a<.9?.72*(1-seg(t,L+.6,L+.9)*.5):0),sm:1,
   la:{p:lerpA(lerpA([1.02,.42,.2],[.80+.16*kn,1.34,1.02-.1*kn],on),[1.1,1.46,.12],ta),be:lerpA(lerpA([.2,-.14,.04],[-.12,-.05,.6],on),[.32,-.15,0],ta),dir:ta>.4?[.32,1,0]:on>.5?[.75,.5,-.5]:undefined,c:ta>.4?0:on>.5?.95:.25},ra:{p:lerpA([1.02,.36,.15],[1.08,1.4,.12],ta),be:lerpA([.2,-.14,.04],[.32,-.15,0],ta),dir:ta>.4?[.32,1,0]:undefined,c:ta>.4?0:.3},fl:[0,air?-.09:0,0,air?.45:0],fr:[0,air?-.09:0,0,air?.45:0]});}
 if(s=='C')Object.assign(o,{gx:-.6,mo:.4,la:{p:[1.0,.36,.1]}});
 if(s=='D'){const pt=seg(t,5.62,5.84,'back'),q=seg(t,6.45,6.7);Object.assign(o,{x:1.08,z:-.55,ry:-.1,rz:.05*pt,s:beat(t,.035)+land(t,5.04,.06),gx:tr(t,[[4.95,0],[5.02,.8],[5.24,.8],[5.34,-.8],[5.52,-.8],[5.66,-.85],[6.4,-.85],[6.52,-.95]]),gy:tr(t,[[4.95,.1],[5.52,.1],[5.66,-.75],[6.4,-.75],[6.52,.1]]),brow:lerp(.05,.24,q),up:.45,sm:lerp(.5,.0,q),mw:lerp(1,.8,q),la:{p:lerpA([1.18,.86,.3],[.74,.66,.72],pt),be:lerpA([.2,-.3,.04],[.5,-.05,.1],pt),dir:pt>.4?[-.25,-.55,.8]:[1,.5,.25],c:pt>.4?1:.05,point:pt>.4},ra:{p:lerpA([1.18,.86,.3],[.86,.5,.28],pt),be:lerpA([.2,-.3,.04],[.42,-.05,0],pt),dir:pt>.4?undefined:[1,.5,.25],c:pt>.4?.75:.05}})}
 if(s=='E'||s=='F'){const lk=s=='F'?seg(t,B(19)+.08,B(19)+.2):0;Object.assign(o,{x:1.08,z:-.55,gx:lerp(-.9,-.7,lk),gy:lerp(0,1,lk),eye:1+.18*lk,brow:.25,up:.4+.6*lk,mo:.35*lk,sm:.1,s:beat(t,.03),la:{p:[1.0,.4,.12]},ra:{p:[1.0,.36,.1]}})}
 if(s=='SLAM'){const a=t-D0;Object.assign(o,{x:1.08+.12*seg(t,D0,D0+.2,'out'),z:-.55,y:hop(t,D0+.03,.64,1.25),s:1+land(t,D0+.68,.26)+(a<.66?.1:0),eye:1.24,brow:.32,up:1,gx:-.55,gy:-.2,sm:.9,mo:.95,rz:-.12*Math.sin(a*10)*Math.exp(-3*a),la:{p:[1.06,1.42,.15],be:[.3,-.1,0],dir:[.3,1,0],c:0},ra:{p:[1.1,1.46,.15],be:[.3,-.1,0],dir:[.3,1,0],c:0},fl:[0,a<.6?-.05:0,0,.3],fr:[0,a<.6?-.05:0,0,.3]})}
 if(s=='REV'||s=='TAG'){const w=seg(t,D(18),D(18.5)),un=seg(t,v.whoa-.04,v.whoa+.16,'back'),ld=seg(t,v.easy-.1,v.easy+.1),hg=s=='TAG'?seg(t,D(28)-.1,D(28.5),'back'):0,hp=s=='TAG'?hop(t,D(27.2),.34,.35)+hop(t,D(28.6),.4,.18):0;
  Object.assign(o,{x:lerp(s=='TAG'?1.3:1.22,1.08,hg),z:-.45,ry:lerp(-.12,-.2,hg),s:beat(t,.04)+ant(t,v.whoa,.12)+land(t,v.whoa+.34,.16)+land(t,D(27.2)+.34,.12),y:hop(t,v.whoa,.34,.3)+hp+bounce(t,s=='TAG'?.07:.03),happy:hg>.45,lid:1-un,eye:1+.22*un*(1-hg),brow:lerp(.3,.18,hg),up:lerp(.3,.9,un)*(1-.4*hg),gx:tr(t,[[v.whoa+.1,-.3],[19.2,-.3],[19.32,.7],[19.62,.7],[19.74,-.6],[v.easy,-.9]]),gy:tr(t,[[v.whoa+.1,.7],[19.62,.85],[19.9,.2],[v.easy,.05]]),sm:lerp(.55,1,Math.max(ld,hg)),mw:1,mo:Math.max(mo,un*(1-ld)*.35,hg>0?.0:0),blush:lerp(.5,1,hg),rz:.14*hg+.04*Math.sin(PI*t/b)*(s=='TAG'?1:.3),
   la:{p:lerpA(lerpA([.3,.86,.52],[.98,1.02,.42],un),[.78,.5,.95],hg),be:lerpA([.6,-.1,.25],[.45,-.1,.2],Math.max(un,hg)),dir:un>.5&&hg<.5?[-.25,1,.1]:hg>.5?[-.9,.1,.5]:[-.35,1,0],c:.08},ra:{p:lerpA(lerpA([.3,.86,.52],[.98,1.02,.42],un),[.2,.3,1.0],hg),be:lerpA([.6,-.1,.25],[.45,-.1,.2],Math.max(un,hg)),dir:un>.5&&hg<.5?[-.25,1,.1]:hg>.5?[-.9,.1,.5]:[-.35,1,0],c:.08}})}
 if(s=='END'){const a=D(31);Object.assign(o,{x:1.62,z:-.1,sm:1,mo:.55,s:beat(t,.05)+land(t,a+.42,.15),y:bounce(t,.1),rz:-.06*Math.sin(PI*t/b),ry:-.18,gx:-.2,up:.4,brow:.12,la:{p:[.98,.45,.3],c:.3},ra:{p:[1.08,1.3+.05*Math.sin(t*9+2),.15],be:[.3,-.12,0],dir:[.35+.3*Math.sin(t*9),1,0],c:0}})}
 return o}
function pose(t){const s=S(t),{night,dk}=light(t,s);camera(t,s);{const d=cam.position.z;if(s=='REV'||s=='TAG'){const u=s=='REV'?seg(t,D(18.2),D(18.9)):1;sc.fog=FOG;FOG.near=d+lerp(20,1.4,u);FOG.far=d+lerp(60,15,u)}else sc.fog=null}{const a=jan(t,s),f=feb(t,s);if(['C','F','SLAM'].includes(s)){a.t=f.t=1;a.ph=f.ph=.5}J.set(a);F.set(f)}
 // lanterns fall on February's landing, swing on the slam, come back for the last card
 const LP=s=='C'?[[-2.0,4.0,-2],[-.2,3.7,-2.4],[.9,4.3,-2],[1.6,4,-1]]:s=='E'?[[-2.2,3.9,-2.4],[-.1,3.45,-3],[1.05,4,-2.4],[1.9,4,-1]]:[[-1.52,4.72,-.5],[-.8,3.95,-1],[.78,4.15,-1],[1.52,4.55,-.5]],lit=['AB','C','D','E','F','SLAM','END'].includes(s);const LO=[];
 LN.forEach((l,i)=>{let[x,y,z]=LP[i],a=t-B(6)-[.02,.08,0,.11][i],off=a<0?9:4.4*Math.exp(-6.2*a)*Math.cos(12.5*a),rz=.035*Math.sin(t*1.9+i*1.7)+(t>=D0?.22*Math.sin((t-D0)*7+i)*Math.exp(-1.6*(t-D0)):0);l.visible=lit&&(t>=B(6)||s=='END');let k=1;if(s=='END'){const e=t-D(31)-[.05,.16,.12,.0][i];[x,y,z]=[[-2.5,6.72,-.6],[-9,9,-1],[9,9,-1],[2.5,6.72,-.6]][i];off=(e<0?9:4.4*Math.exp(-6.2*e)*Math.cos(12.5*e))+(endF(t)-1200)/171;k=1.12}l.position.set(x+rz*-3,y+off,z);l.rotation.z=rz;l.scale.setScalar(k);if(l.visible)LO.push([x+rz*-3.6,y+off-.65*k,z,k])});
 {const a=t-B(6)-.05;moon.visible=lit&&t>=B(6)&&!['C','E','END'].includes(s);moon.position.set(-.04,(s=='D'||s=='F'||s=='SLAM'?5.15:4.95)+(a<0?9:4.6*Math.exp(-6*a)*Math.cos(12*a)),-1.1);moon.rotation.set(0,.35*Math.sin(t*1.3),.05*Math.sin(t*1.7));moon.scale.setScalar(1.05)}
 // the gap where a hamper should be
 P.outline.set({show:(s=='D'&&t>5.6)||(s=='F')||(s=='SLAM'&&t<D0+.9),z:.55,draw:s=='D'?cl((t-5.66)/.42):1,march:t,a:s=='D'?.62+.38*Math.cos((t-6.1)*2*PI/b)*(t>6.1?1:0)*.9+(t<=6.1?.38:0):1,burst:s=='SLAM'?t-D0:-1});
 // the hamper
 let h={show:false};
 if(s=='F')h={z:.55,y:lerp(11,0,cl((t-(D0-.36))/.36)**1.6),s:1.14,sh:0,show:t>D0-.36};
 if(s=='SLAM')h={z:.55,s:1+land(t,D0,.42)+ant(t,D(1),.0)+land(t,D(1),.1)+land(t,D(1.5),.05),ry:.0};
 if(s=='PACK'){const lidU=cl((t-D(8.45))/(D(9)-D(8.45))),hp=hop(t,D(9.35),b*.55,.55);h={k:1.12,y:hp,s:1+[6.5,7,7.25,7.5,7.75,8,8.25].reduce((q,n)=>q+land(t,D(n),.085),0)+land(t,D(9),.36)+ant(t,D(9.35),.14)+land(t,D(9.9),.22),rib:0,bowK:0,labK:0,fill:t<D(9),showLid:t>D(8.4),lidY:lerp(5.2,0,lidU**1.7),lidR:.5*(1-lidU)**2,ry:.32+.06*Math.sin((t-D(6))*3)}}
 if(s=='RIB'){const u=seg(t,D(10),D(12.1),'out'),bw=E.el(cl((t-D(12)+.02)/.6));h={k:1.12,ry:.32+(2*PI-.32)*u,rib:seg(t,D(10.25),D(12)),bowK:t>D(12)-.02?bw:0,labK:t>D(12.45)?E.back(cl((t-D(12.45))/.26)):0,s:1+ant(t,D(12),.1)+land(t,D(12),.2)+land(t,D(13.25),.05)+.06*Math.sin(PI*cl((t-D(10))/.5))}}
 if(s=='REP')h={s:1+land(t,D(14),.2)+[14.5,15,15.5,16,16.5,17].reduce((q,n)=>q+land(t,D(n),.06),0)};
 if(s=='REV'||s=='TAG')h={x:.06,z:.62,k:.86,s:beat(t+.06,.035)+land(t,D(28.3),.1)};
 if(s=='END')h={z:.35,k:1.18,s:beat(t+.05,.05)+land(t,D(31)+.3,.2),y:bounce(t+.03,.05)};
 box.set(h);
 // groceries
 for(const[n,x,z,at]of PL){const L=D(at);if(s=='PICK'){const a=L-.24,g=t>D(5.5)?seg(t,D(5.45),D(5.62)):0,jp=hop(t,D(5.62),D(6.3)-D(5.62),2.2);I[n].set({x,z,t,ph:at*.37,show:t>a,y:t<L?1.5*4*.25*Math.sin(PI*(.5+.5*cl((t-a)/.24)))+.0:Math.max(0,bounce(t,.06)*seg(t,L+.3,L+.5))+jp,s:(t<L?1.16:1)+land(t,L,.34)-.2*g*(t<D(5.62)?1:0)+(t>D(5.62)?.15:0),k:lerp(.35,z<0?1.12:.95,seg(t,a,a+.16,'out')),gx:tr(t,[[L,0],[L+.3,0],[L+.45,(at%1?.7:-.7)],[D(5.3),0]]),gy:tr(t,[[D(5.3),.05],[D(5.5),1]]),w:t<L+.2?1.12:1,rz:.06*Math.sin((t-L)*9)*Math.exp(-4*Math.max(0,t-L))})}
  else if(s=='PACK'){const at2={rice:6.5,tea:7,sherbet:7.25,honey:7.5,choco:7.75,date:8,almond:8.25}[n],to={rice:[-.44,-.26,-.1,.56],tea:[.45,-.28,.1,.66],sherbet:[.02,-.32,.04,.56],honey:[-.3,.2,0,.8],choco:[.5,.18,.08,.84],date:[.12,.27,-.06,.84],almond:[-.62,.25,.14,.88]}[n],fr={rice:[-3,2.6],tea:[3,2.8],sherbet:[.3,5.5],honey:[-3,2.2],choco:[3,2.3],date:[-.6,5.5],almond:[2.6,3.4]}[n],Lt=D(at2),u=cl((t-(Lt-.34))/.34),sq=1-.62*seg(t,D(8.9),D(9.0),'lin'),hp=hop(t,D(9.35),b*.55,.55);I[n].set({show:u>0&&t<D(9.0),x:lerp(fr[0],to[0],u),z:lerp(.6,to[1],u),y:lerp(fr[1],to[3],u*u)+1.5*Math.sin(PI*u)+hp,k:.74,s:(1+land(t,Lt,.22)+(u<1?.1:0))*sq,rz:(1-u)*(fr[0]<0?5:-5)+to[2]*u,t,ph:at2,gy:t>D(8.5)?1:.25,gx:0,w:t>D(8.6)?1.15:1,sh:0})}
  else I[n].set(OUT)}
 // the stadium fills up, ring by ring
 const cityOn=s=='REP'||s=='REV'||s=='TAG';city.show(cityOn);if(cityOn)city.put(e=>{if(s!='REP'&&e.j<2)return null;if(s=='TAG'&&e.k>1+(e.j>4?1:0)+(e.r0>.72?1:0))return null;const at=D(14.3+Math.min(3.1,Math.pow(e.d,.78)*.52+e.k*.17+e.r*.12)),L=at+.2;if(s=='REP'&&t<at)return null;const u=s=='REP'?cl((t-at)/.2):1,wv=s=='REP'?t-L:9,ph=(t/b-e.d*.13-(s=='REP'?0:0))%1,w=((ph%1)+1)%1,am=s=='REP'?.10*seg(t,L+.1,L+.4):s=='REV'?.16:.15,lift=am*4*w*(1-w)*(e.k+1)*.55,y=e.k*.885+lift+(1-u*u)*4;return{x:e.i*CX,z:-e.j*CX-(s=='REP'?0:.3),y,s:(u<1?1.12:1)+(wv<1?land(t,L,.3):0)-.05*Math.exp(-8*w)*(u>=1?1:0),ry:(e.r-.5)*.1,bow:e.top||(s=='TAG'&&e.k==1+(e.j>4?1:0)+(e.r0>.72?1:0))}});
 // hearts
 hearts.forEach((m,i)=>{const a=t-D(28)-i*.11,u=a/1.5;m.visible=s=='TAG'&&u>0&&u<1;if(m.visible){const sx=[.2,1.5,.75,1.75,.35,1.2,1.95,.6,1.4][i];m.position.set(sx+.12*Math.sin(a*5+i),1.7+1.5*E.out(u)+(i%3)*.15,.25-(i%4)*.25);m.scale.setScalar((.13+.05*(i%3))*Math.min(1,E.back(cl(a/.25)))*(1-seg(u,.75,1)));m.rotation.set(0,.6*Math.sin(a*4+i),.25*Math.sin(a*3+i*2))}});
 bits(t,['AB','C','D','SLAM','END'].includes(s)||(s=='F'));return{s,night,dk,LO}}

// ---------- flat layers
const mk=()=>{const c=document.createElement('canvas');c.width=W;c.height=H;return c},out=mk(),tmp=mk();
const RED=['#d93a40','#c62b30','#a02126'],DAY=['#bb282d','#a02227','#641216'],NIGHT=['#a3222a','#6c1217','#2a0609'],BLK=['#7c151a','#3c080b','#120203'];
const mix3=(a,c,u)=>a.map((q,i)=>mix(q,c[i],u));
function back(x,t,w){const{s,night,dk}=w,rot=(t-D0)*.16;
 if(s=='PICK')return backdrop(x,['#fffaf5','#f6ece4','#e6d5ca'],{cy:1100,rays:.05,rot,ry:1150,rc:'194,42,47'});
 if(s=='PACK')return backdrop(x,RED,{rays:.055,rot,ry:1150});
 if(s=='RIB'){backdrop(x,['#4a1a1d','#241012','#0c0506'],{pa:.05});halo(x,540,1080,900,.16+.25*Math.exp(-4*Math.max(0,t-D(12)))*(t>D(12)?1:0),'255,210,150');return}
 if(s=='REP'||s=='REV'||s=='TAG')return backdrop(x,RED,{rays:.05,rot,cy:900,ry:900});
 if(s=='END')return backdrop(x,RED,{rays:.05,rot,pa:.05,ry:900,cy:900});
 if(s!='SLAM')return backdrop(x,mix3(mix3(DAY,NIGHT,night),BLK,dk),{pa:.065*night*(1-.5*dk)});
 backdrop(x,BLK,{pa:.03});const q=P2(0,.5,.55),u=cl((t-D0)/.5),r=E.out(u)*2400;x.save();x.beginPath();x.arc(...q,r,0,7);x.clip();backdrop(x,RED,{rays:.055*seg(t,D0,D0+.4),rot,ry:1150,pa:.045});x.restore();if(u<1){x.strokeStyle=`rgba(255,255,255,${(1-u)*.8})`;x.lineWidth=70*(1-u)+4;x.beginPath();x.arc(...q,r,0,7);x.stroke()}}
const punch=(t,a,i)=>{const o=pop(t,a+i*.014,.28);return o.a?{...o,y:(o.y||0)+bounce(t,-26)*seg(t,a+.35,a+.5)}:o};
function words(x,t,s){
 if(s=='AB'&&t<2.1){type(x,'Meanwhile,',150,300,(i,w)=>gone(t,1.86,{k:1}));type(x,'in January…',150,452,(i,w)=>gone(t,1.86,{k:1}))}
 if(s=='PICK')type(x,'PICK.',430,560,i=>punch(t,D(2)-.09,i),{col:'#c22a2f'});
 if(s=='PACK')type(x,'PACK.',430,520,i=>punch(t,D(6)-.09,i));
 if(s=='RIB')type(x,'RIBBON.',300,500,i=>gone(t,D(12.9),punch(t,D(10)-.09,i),.12));
 if(s=='REP')type(x,'REPEAT.',300,430,i=>punch(t,D(14)-.09,i));
 if(s=='TAG'){type(x,'Booked in',196,352,(i,w)=>gone(t,D(28)-.16,pop(t,D(25)+w*.16+i*.012,.3)));type(x,'January.',228,566,(i,w)=>gone(t,D(28)-.16,pop(t,D(25)+.42+i*.02,.34)));type(x,'Loved in',196,352,(i,w)=>gone(t,D(31)-.14,pop(t,D(28)+w*.16+i*.012,.3)));type(x,'February.',228,566,(i,w)=>gone(t,D(31)-.14,pop(t,D(28)+.42+i*.02,.34)))}}
const dot=(x,y)=>{x.beginPath();x.arc(0,0,y,0,7)};
function card(x,t){const a=D(31),L=(d,w=.4)=>{const u=cl((t-a-d)/w);return t<a+d?null:{k:E.back(u),a:cl(u*5)}},put=(o,cx,cy,f)=>{if(!o)return;x.save();x.globalAlpha=o.a;x.translate(cx,cy);x.scale(o.k,o.k);f();x.restore()};
 put(L(.05),540,196,()=>{const w=330,h=w*235/605;x.drawImage(wordmark,...WM,-w/2,-h/2,w,h)});
 type(x,'Ramadan',180,430,i=>pop(t,a+.18+i*.022,.36));type(x,'Hampers',180,596,i=>pop(t,a+.34+i*.022,.36));
 put(L(v.g4-a+.02),540,700,()=>{font(x,62,-.03);const s='Pre-booking now open',w=x.measureText(s).width+104;x.shadowColor='rgba(60,4,8,.35)';x.shadowBlur=30;x.shadowOffsetY=10;x.fillStyle='#fff';x.beginPath();x.roundRect(-w/2,-54,w,108,54);x.fill();x.shadowColor='transparent';x.fillStyle='#c22a2f';inkText(x,s,0,22)});
 const hi=1+.085*Math.exp(-5*Math.max(0,t-v.g5))*(t>=v.g5?Math.cos(9*(t-v.g5)):0),up=o=>{if(o)o.k*=hi;return o};
 put(up(L(CT-a)),540,1318,()=>{font(x,84,-.045);x.fillStyle='#fff';inkText(x,'Contact us today',0,24)});
 put(up(L(CT-a+.12)),540,1420,()=>{font(x,76,-.02);const s='0339 2639315',tw=x.measureText(s).width,w=tw+190;x.shadowColor='rgba(60,4,8,.35)';x.shadowBlur=30;x.shadowOffsetY=10;x.fillStyle='#fff';x.beginPath();x.roundRect(-w/2,-62,w,124,62);x.fill();x.shadowColor='transparent';x.fillStyle='#1a1a1a';x.textAlign='left';x.fillText(s,-w/2+132,27);x.translate(-w/2+74,0);x.fillStyle='#25b35a';dot(x,42);x.fill();x.beginPath();x.moveTo(-40,42);x.lineTo(-34,14);x.lineTo(-12,34);x.closePath();x.fill();x.strokeStyle='#fff';x.lineCap='round';x.lineWidth=8;x.beginPath();x.arc(10,-10,22,PI*.56,PI*.95);x.stroke();x.lineWidth=13;x.beginPath();x.moveTo(-13,-12);x.lineTo(-11,-8);x.moveTo(8,10);x.lineTo(12,12.5);x.stroke()});
 put(L(CT-a+.26),540,1520,()=>{x.font='700 42px Inter';x.letterSpacing='-.4px';x.fillStyle='rgba(255,255,255,.95)';inkText(x,'zidane.com.pk   •   UAN 021 111 ZIDANE',0,14)})}
function compose(x,t){const w=pose(t),s=w.s;R.render(sc,cam);x.globalAlpha=1;back(x,t,w);const G=w.LO.map(p=>{const q=P2(p[0],p[1],p[2]),z=P2(p[0]+1,p[1],p[2])[0]-q[0];return[...q,z]});const ga=s=='SLAM'||s=='END'?.16:lerp(.55,.28,w.dk);G.forEach(q=>halo(x,q[0],q[1],q[2]*1.6,ga));
 if(s!='END'&&s!='REP')words(x,t,s);x.drawImage(gl,0,0);G.forEach(q=>halo(x,q[0],q[1],q[2]*.8,ga*.85));if(s=='REP')words(x,t,s);
 const C='#1a1a1a',hd=(o,dx=0,dy=0)=>P2(o.g.position.x+dx,o.g.position.y+2.24+dy,o.g.position.z);
 if(s=='AB'){bubble(x,t+.5,0,1.25+.5,['Jan!','Wake up!'],104,700,700,...hd(F,-.1));if(t<1.2)for(let i=0;i<3;i++){const u=((t*.9+i/3)%1);x.save();x.textAlign='left';font(x,46+40*u,0);x.fillStyle='#fff';x.globalAlpha=Math.sin(PI*u)*(1-seg(t,1.0,1.18));x.translate(250+110*u+10*Math.sin(u*8),846-150*u);x.rotate(-.12+.15*Math.sin(u*6));x.fillText('z',0,0);x.restore()}bubble(x,t,v.huh-.02,1.93,['What?'],92,404,760,...hd(J,.18,-.02),C);bubble(x,t,v.ram,B(8),["I'm bringing",'Ramadan!'],96,tr(t,[[0,690],[B(6),690],[B(6.6),660]]),hd(F)[1]-196,...hd(F,-.2))}
 if(s=='C')bubble(x,t,v.already-.03,B(10),['Already?!'],150,540,430,560,640,C);
 if(s=='D'){bubble(x,t,v.hampers-.02,7.0,['So… where are','the hampers?'],98,590,664,...hd(F,-.15));if(t>6.02){const q=P2(0,.62,.55),u=E.el(cl((t-6.02)/.7));type(x,'?',300,q[1]+108,()=>({k:Math.max(.01,u),r:.12*Math.sin(t*5)}))}if(t>6.5&&t<7.34)for(let i=0;i<3;i++){const u=cl((t-6.55-i*.14)/.16);if(u>0){const q=hd(J,.0,.32);x.fillStyle='#fff';x.globalAlpha=1-seg(t,7.1,7.2);x.beginPath();x.arc(q[0]-44+i*44,q[1]-12*Math.sin(PI*u),13*u,0,7);x.fill();x.globalAlpha=1}}}
 if(s=='E'){bubble(x,t,v.sec-.02,v.hello-.06,['One sec.'],140,520,430,...hd(J,.06,.04),C);bubble(x,t,v.hello-.02,B(19),['Hello!','Zidane?'],150,500,420,...hd(J,.02,.04),C);if(t>8.08&&t<8.5){const q=P2(...(()=>{P.phone.updateWorldMatrix(true,false);const e=P.phone.matrixWorld.elements;return[e[12],e[13]-.26,e[14]]})()),u=(t-8.08)/.4;x.strokeStyle=`rgba(255,255,255,${1-u})`;x.lineWidth=10*(1-u)+2;x.beginPath();x.arc(q[0],q[1],40+150*E.out(u),0,7);x.stroke()}}
 if(s=='REV'){bubble(x,t,v.whoa-.02,v.easy-.14,['Whoa!','All of this?!'],108,640,hd(F)[1]-230,...hd(F,-.12));bubble(x,t,v.easy-.02,D(25)-.06,t<v.easy+.56?['Easy.']:['Easy.','I pre-booked.'],t<v.easy+.56?150:118,520,hd(J)[1]-235,...hd(J,.1,.02),C)}
 if(s=='END')card(x,t);
 if(t>=D0&&t<D0+.15){x.fillStyle=`rgba(255,255,255,${.9*(1-(t-D0)/.15)})`;x.fillRect(0,0,W,H)}
 const fl=[D(2),D(6),D(10),D(14),D(31)].find(a=>t>=a&&t<a+.09);if(fl){x.fillStyle=`rgba(255,255,255,${(fl==D(10)?.14:.5)*(1-(t-fl)/.09)})`;x.fillRect(0,0,W,H)}}
const vfast=[[B(6)-.12,B(6)+.22],[D0-.3,D0+.14],[D(5.62),D(6)],[D(8.6),D(9.1)],[D(25)-.1,D(25)+.06]],fast=[[B(6)-.45,B(6)+.5],[B(8),B(8)+.35],[D0-.36,D0+.8],[D(5.5),D(6)],[D(6.2),D(10)],[D(10),D(11.6)],[D(12.9),D(13.3)],[D(14),D(14.6)],[D(18),D(18.8)],[D(25)-.12,D(25)+.3],[CT-.32,CT+.12]];
window.frame=(n,q=.94)=>{const t=n/30,k=window.K1?1:vfast.some(f=>t>=f[0]&&t<f[1])?6:fast.some(f=>t>=f[0]&&t<f[1])?3:1,o=out.getContext('2d');if(k==1)compose(o,t);else{const x=tmp.getContext('2d'),s0=S(t);for(let i=0;i<k;i++){let tt=t+i*.5/30/k;if(S(tt)!=s0)tt=t;compose(x,tt);o.globalAlpha=1/(i+1);o.drawImage(tmp,0,0)}o.globalAlpha=1}return out.toDataURL('image/jpeg',q).split(',')[1]};window.ready=1;
