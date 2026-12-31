// renders each line to a transparent 1080x1920 PNG.  usage: node text.js <outdir>
const {chromium}=require('playwright');const L=[
 '2026 had its<br>heavy days.',
 'And still,<br>you kept going.',
 '<i>A new morning<br>is here.</i>',
 'Thank you for being<br>part of our story.',
 '<b>Happy New Year</b><br><em>2027</em>'];
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1080,height:1920}});
const html=c=>`<style>@font-face{font-family:F;src:url(assets/fraunces-latin-300-normal.woff2)}@font-face{font-family:F;font-style:italic;src:url(assets/fraunces-latin-300-italic.woff2)}
*{margin:0}body{width:1080px;height:1920px;background:transparent;font:300 86px/1.24 F;letter-spacing:-.018em;color:#fbf5ea;text-align:center;position:relative}
div{position:absolute;left:70px;right:70px;top:690px;transform:translateY(-50%)}b{font-weight:300;font-size:124px;letter-spacing:-.035em}em{font-style:normal;font-size:210px;line-height:1.08;letter-spacing:-.03em}i{font-size:104px}img{width:300px}</style><div>${c}</div>`;
require('fs').writeFileSync('_t.html','');
for(const [i,c] of [...L,'<img style="position:relative;top:790px" src="assets/zidane-wordmark-white.png">'].entries()){require('fs').writeFileSync('_t.html',html(c));await p.goto('file://'+process.cwd()+'/_t.html');
await p.evaluate(async()=>{await document.fonts.load('86px F');await document.fonts.load('italic 86px F');await document.fonts.ready});await p.screenshot({path:`${process.argv[2]}/t${i}.png`,omitBackground:true})}
require('fs').unlinkSync('_t.html');await b.close()})()
