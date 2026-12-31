// one transparent PNG per word (plus logo), brand type. usage: node words.js <outdir>
const {chromium}=require('playwright'),fs=require('fs');
const L=['2026 was|not always|easy.','But you|kept going.','You trusted us.|You stood|with us.','And for that,|we are|grateful.','#Happy|#New Year|@2027'];
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1080,height:1920}});const meta=[];
for(const [i,l] of L.entries()){
 const h=l.split('|').map(r=>{const c=r[0]=='#'?'b':r[0]=='@'?'y':'';return `<p class="${c}">`+r.replace(/^[#@]/,'').split(' ').map(w=>`<s>${w}</s>`).join(' ')+'</p>'}).join('');
 fs.writeFileSync('_w.html',`<style>@font-face{font-family:Inter;src:url(assets/inter-latin.woff2);font-weight:100 900}*{margin:0}body{width:1080px;height:1920px;background:transparent;font:900 132px/1.02 Inter;letter-spacing:-.055em;color:#fff;position:relative}
 div{position:absolute;left:88px;top:${i==4?800:860}px;transform:translateY(-50%);white-space:nowrap}s{text-decoration:none;display:inline-block}.b{font-size:176px;line-height:.98}.y{font-size:352px;line-height:1.0;letter-spacing:-.065em;margin-left:-10px}
 img{position:absolute;left:88px;top:1300px;width:300px}</style><div>${h}</div>${i==4?'<img src="assets/zidane-wordmark-white.png">':''}`);
 await p.goto('file://'+process.cwd()+'/_w.html');await p.evaluate(async()=>{await document.fonts.load('900 100px Inter');await document.fonts.ready});
 const n=await p.evaluate(()=>document.querySelectorAll('s,img').length);
 const box=await p.evaluate(()=>Math.max(...[...document.querySelectorAll('s')].map(e=>e.getBoundingClientRect().right)));console.log(i,'right edge',Math.round(box));
 for(let k=0;k<n;k++){await p.evaluate(k=>document.querySelectorAll('s,img').forEach((e,j)=>e.style.visibility=j==k?'visible':'hidden'),k);await p.screenshot({path:`${process.argv[2]}/w${i}_${k}.png`,omitBackground:true})}meta.push(n)}
fs.writeFileSync(process.argv[2]+'/words.json',JSON.stringify(meta));fs.unlinkSync('_w.html');await b.close()})()
