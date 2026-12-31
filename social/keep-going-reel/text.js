// renders each line to a transparent 1080x1920 PNG.  usage: node text.js <outdir>
const {chromium}=require('playwright');const L=[
 'Some days<br>will be heavy.',
 'Some days, no one<br>will notice how hard<br>you tried.',
 '<i>Show up anyway.</i>',
 'Someone, somewhere,<br>is stronger<br>because of you.',
 '<b>Keep going.</b>'];
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1080,height:1920}});
const html=c=>`<style>@font-face{font-family:F;src:url(assets/fraunces-latin-300-normal.woff2)}@font-face{font-family:F;font-style:italic;src:url(assets/fraunces-latin-300-italic.woff2)}
*{margin:0}body{width:1080px;height:1920px;background:transparent;font:300 86px/1.24 F;letter-spacing:-.018em;color:#fbf5ea;text-align:center;position:relative}
div{position:absolute;left:70px;right:70px;top:690px;transform:translateY(-50%)}b{font-weight:300;font-size:138px;letter-spacing:-.035em}i{font-size:104px}img{width:380px}</style><div>${c}</div>`;
require('fs').writeFileSync('_t.html','');
for(const [i,c] of [...L,'<img src="assets/zidane-wordmark-white.png">'].entries()){require('fs').writeFileSync('_t.html',html(c));await p.goto('file://'+process.cwd()+'/_t.html');
await p.evaluate(async()=>{await document.fonts.load('86px F');await document.fonts.load('italic 86px F');await document.fonts.ready});await p.screenshot({path:`${process.argv[2]}/t${i}.png`,omitBackground:true})}
require('fs').unlinkSync('_t.html');await b.close()})()
