// node shoot.js outdir full(0|1) t1 t2 ...   |   node shoot.js outdir full a:b (frames at 30 fps)
const {chromium}=require('playwright'),fs=require('fs');const [,,out,full,...A]=process.argv;
(async()=>{fs.mkdirSync(out,{recursive:true});const b=await chromium.launch({args:['--allow-file-access-from-files']});const p=await b.newPage({viewport:{width:1080,height:2340},deviceScaleFactor:1});p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>console.log(m.text()));
await p.goto('file://'+__dirname+'/c.html');let R=fs.readFileSync(__dirname+'/data.json','utf8');for(const n of ['n0','n1','n2','n3'])if(!fs.existsSync(__dirname+'/../st/'+n+'.png'))R=R.replaceAll('../st/'+n+'.png','../st/'+(n==='n0'?'../c/dusk':'d1')+'.png');const D=JSON.parse(R);await p.evaluate(d=>setup(d),D);await p.waitForTimeout(500);
let F=[];for(const a of A){if(a.includes(':')){const [x,y]=a.split(':').map(Number);for(let i=x;i<y;i++)F.push([i/30,String(i).padStart(4,'0')])}else F.push([+a,'t'+a])}
const clip=full==='1'?{x:0,y:0,width:1080,height:2340}:{x:0,y:210,width:1080,height:1920};const T0=Date.now();
for(const [t,n] of F){const f=out+'/'+n+'.jpg';if(fs.existsSync(f)&&n[0]!=='t')continue;await p.evaluate(t=>draw(t),t);await p.screenshot({path:f,type:'jpeg',quality:96,clip})}
console.log(F.length,'frames',((Date.now()-T0)/F.length).toFixed(0),'ms each');await b.close()})()
