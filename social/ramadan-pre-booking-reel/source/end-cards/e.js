// node e.js k outdir a:b  (30 fps frames) | node e.js k outdir t1 t2 ...   transparent PNG for a and b
const {chromium}=require('playwright'),fs=require('fs');const [,,k,out,...A]=process.argv;
(async()=>{fs.mkdirSync(out,{recursive:true});const b=await chromium.launch({args:['--allow-file-access-from-files']});const p=await b.newPage({viewport:{width:1080,height:1920},deviceScaleFactor:1});p.on('pageerror',e=>console.log('ERR',e.message));await p.goto('file://'+__dirname+'/e.html?k='+k);await p.evaluate(()=>Promise.all([...document.fonts].map(f=>f.load())));await p.waitForTimeout(400);
let F=[];for(const a of A){if(a.includes(':')){const [x,y]=a.split(':').map(Number);for(let i=x;i<y;i++)F.push([i/30,String(i).padStart(4,'0')])}else F.push([+a,'t'+a])}
const T0=Date.now();for(const [t,n] of F){await p.evaluate(t=>draw(t),t);await p.screenshot({path:out+'/'+n+'.png',omitBackground:true})}console.log(k,F.length,'frames',((Date.now()-T0)/F.length).toFixed(0),'ms');await b.close()})()
