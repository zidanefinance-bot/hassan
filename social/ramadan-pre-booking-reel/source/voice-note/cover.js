// cover for the voice-note reel: the evening, the thought, the first message
const {chromium}=require('playwright'),fs=require('fs');
(async()=>{const b=await chromium.launch({args:['--allow-file-access-from-files']});const p=await b.newPage({viewport:{width:1080,height:2340},deviceScaleFactor:1});await p.goto('file://'+__dirname+'/c.html');const D=JSON.parse(fs.readFileSync(__dirname+'/data.json','utf8'));await p.evaluate(d=>setup(d),D);await p.waitForTimeout(500);
await p.evaluate(()=>{draw(1.0);const e=D.banners[0].el;e.style.display='';e.style.opacity=1;e.style.transform='translateY(1500px) scale(1)';});
await p.screenshot({path:'cover.png',clip:{x:0,y:210,width:1080,height:1920}});await b.close()})()
