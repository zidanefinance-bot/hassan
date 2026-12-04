import pathlib
import base64
LOGO = "data:image/png;base64," + base64.b64encode(open("zidane-wordmark.png","rb").read()).decode()
HEAD = """<!doctype html><html lang="en"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800;900&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}
body{margin:0;width:1080px;height:1920px;overflow:hidden;font-family:Inter,sans-serif;background:#F7F4EE;color:#1A1A1A;position:relative}
.scene{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:200px 90px;text-align:center;opacity:0;animation:life var(--len) linear var(--at) both}
@keyframes life{0%{opacity:0}4%{opacity:1}96%{opacity:1}100%{opacity:0}}
.up{animation:up .6s cubic-bezier(.2,.8,.2,1) var(--d,0s) both}
@keyframes up{from{opacity:0;transform:translateY(70px)}to{opacity:1;transform:none}}
.pop{animation:pop .5s cubic-bezier(.3,1.6,.5,1) var(--d,0s) both}
@keyframes pop{from{opacity:0;transform:scale(.5)}to{opacity:1;transform:scale(1)}}
.inl{animation:inl .55s cubic-bezier(.2,.8,.2,1) var(--d,0s) both}
@keyframes inl{from{transform:translateX(-110%)}to{transform:none}}
.inr{animation:inr .55s cubic-bezier(.2,.8,.2,1) var(--d,0s) both}
@keyframes inr{from{transform:translateX(110%)}to{transform:none}}
.grow{animation:grow var(--len) linear var(--at) both;transform-origin:left}
@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.chrome{position:absolute;left:0;right:0;z-index:5;display:flex;justify-content:center}
.logo{background:#fff;border-radius:22px;padding:14px 26px;display:flex;box-shadow:0 8px 24px #0000001f}
.logo img{width:230px;height:auto;display:block}
h1,h2,p{margin:0}
.kicker{font-weight:800;font-size:34px;letter-spacing:.16em}
.huge{font-weight:900;letter-spacing:-.04em;line-height:.92}
</style></head><body>
"""
def chrome(total, hide_from):
    return f"""
<div class="chrome" style="top:90px;opacity:1;animation:life {hide_from}s linear 0s both"><div class="logo"><img src="{LOGO}" alt=""></div></div>
<div style="position:absolute;left:0;right:0;bottom:0;height:12px;background:#0000001a;z-index:6"><div class="grow" style="--len:{total}s;--at:0s;height:100%;background:#D9AD63"></div></div>
"""
def endcard(at, length, headline, sub, extra=""):
    d = at
    return f"""
<div class="scene" style="--at:{at}s;--len:{length}s;background:#C22A2F;color:#fff;gap:44px">
  <div class="pop logo" style="--d:{d+.1}s"><img src="{LOGO}" alt="" style="width:380px"></div>
  <h1 class="up huge" style="--d:{d+.35}s;font-size:104px">{headline}</h1>
  <p class="up" style="--d:{d+.6}s;font-size:42px;line-height:1.35;color:#FBE3E4;max-width:860px">{sub}</p>
  {extra}
  <div class="up" style="--d:{d+.9}s;background:#147344;border-radius:999px;padding:26px 48px;font-weight:900;font-size:50px">WhatsApp 0339-2639315</div>
  <p class="up" style="--d:{d+1.1}s;font-size:34px;color:#FBE3E4;font-weight:600">zidane.com.pk</p>
</div>"""
def page(body, total, hide_from):
    return HEAD + body + chrome(total, hide_from) + "</body></html>"

# ---------- Reel 1: This or That ----------
def round_(at, n, label, a, b, ctx):
    L = 4.0
    return f"""
<div class="scene" style="--at:{at}s;--len:{L}s;padding:0">
  <div class="inl" style="--d:{at}s;position:absolute;left:0;right:0;top:0;height:50%;background:#1A1A1A;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;padding-top:150px">
    <div class="kicker" style="color:#D9AD63">ROUND {n} · {label}</div>
    <div class="huge" style="font-size:190px">{a}</div>
  </div>
  <div class="inr" style="--d:{at+.15}s;position:absolute;left:0;right:0;bottom:0;height:50%;background:#C22A2F;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px">
    <div class="huge" style="font-size:190px">{b}</div>
    <div style="font-size:44px;font-weight:600;color:#FBE3E4">{ctx}</div>
  </div>
  <div class="pop" style="--d:{at+.55}s;position:absolute;left:50%;top:50%;width:200px;height:200px;margin:-100px 0 0 -100px;border-radius:999px;background:#F7F4EE;color:#1A1A1A;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:76px;box-shadow:0 10px 40px #0000004d">OR</div>
</div>"""
r1 = f"""
<div class="scene" style="--at:0s;--len:2.6s;background:#C22A2F;color:#fff;gap:10px">
  <div class="pop huge" style="--d:.1s;font-size:250px">THIS</div>
  <div class="pop" style="--d:.45s;font-size:90px;font-weight:800;color:#F7D18E">or</div>
  <div class="pop huge" style="--d:.75s;font-size:250px">THAT</div>
  <div class="up" style="--d:1.15s;margin-top:40px;font-size:46px;font-weight:700;background:#fff;color:#C22A2F;border-radius:999px;padding:18px 40px">Winter pantry edition</div>
</div>
{round_(2.6,1,"OFFICE BREAK","CHAI","COFFEE","Office pantry this winter?")}
{round_(6.6,2,"CANTEEN LUNCH","BASMATI","SELLA","Biryani day at the canteen")}
{round_(10.6,3,"RAINY EVENING","PAKORAS","SAMOSAS","Pick one. Only one.")}
{endcard(14.6,3.4,"Comment your 3 picks","Chai or coffee? Basmati or sella? Pakoras or samosas? Tell us below.")}
"""
pathlib.Path("reel1.html").write_text(page(r1, 18, 14.6))

# ---------- Reel 2: Winter pantry checklist ----------
items = ["Tea","Milk Powder","Sugar","Besan","Cooking Oil","Dates","Daal Chana"]
rows = ""
for i, it in enumerate(items):
    d = 3.2 + i*1.1
    rows += f"""<div class="inl" style="--d:{d}s;display:flex;align-items:center;gap:36px;background:#fff;border:3px solid #E7E2D8;border-radius:28px;padding:26px 40px;width:100%">
  <div class="pop" style="--d:{d+.35}s;flex:none;width:84px;height:84px;border-radius:20px;background:#C22A2F;display:flex;align-items:center;justify-content:center"><svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
  <div style="font-weight:800;font-size:62px;text-align:left">{it}</div></div>"""
r2 = f"""
<div class="scene" style="--at:0s;--len:3s;background:#1A1A1A;color:#fff;gap:36px">
  <div class="up kicker" style="--d:.1s;color:#D9AD63">DECEMBER</div>
  <h1 class="up huge" style="--d:.3s;font-size:170px">Winter<br>pantry<br><span style="color:#C22A2F">checklist</span></h1>
  <p class="up" style="--d:.7s;font-size:46px;color:#C9C4BC">for office &amp; factory canteens</p>
</div>
<div class="scene" style="--at:3s;--len:9.6s;justify-content:flex-start;padding-top:300px;gap:24px">
  <h2 class="up" style="--d:3.05s;font-weight:900;font-size:76px;letter-spacing:-.02em;margin-bottom:20px">Have you stocked up?</h2>
  {rows}
</div>
{endcard(12.6,3.4,"All of it.<br>One order.","Bulk winter stock for your canteen, delivered across Karachi.")}
"""
pathlib.Path("reel2.html").write_text(page(r2, 16, 12.6))

# ---------- Reel 3: 4 steps ----------
steps = [("Send your list","Excel, PDF, or a photo of a handwritten list."),
         ("Get a quote","Item-wise pricing built around your budget."),
         ("We pack","Weighed, sealed and labelled. Your branding if you want it."),
         ("We deliver","On your date, to your office, factory or site.")]
r3 = """
<div class="scene" style="--at:0s;--len:3s;background:#C22A2F;color:#fff;gap:40px">
  <h1 class="up huge" style="--d:.1s;font-size:130px">Groceries for 500 people?</h1>
  <p class="up" style="--d:.6s;font-size:56px;font-weight:700;color:#FBE3E4">Here's how bulk ordering works.</p>
</div>"""
for i,(t,s) in enumerate(steps):
    at = 3 + i*2.4
    bg = "#F7F4EE" if i%2==0 else "#1A1A1A"; fg = "#1A1A1A" if i%2==0 else "#fff"; sc = "#55504A" if i%2==0 else "#C9C4BC"
    r3 += f"""
<div class="scene" style="--at:{at}s;--len:2.4s;background:{bg};color:{fg};gap:30px">
  <div class="pop huge" style="--d:{at+.05}s;font-size:380px;color:#C22A2F">0{i+1}</div>
  <h2 class="up" style="--d:{at+.3}s;font-weight:900;font-size:110px;letter-spacing:-.03em">{t}</h2>
  <p class="up" style="--d:{at+.5}s;font-size:48px;line-height:1.35;color:{sc};max-width:860px">{s}</p>
</div>"""
r3 += endcard(12.6,3.4,"Send your list today","Bulk grocery supply for companies, factories and NGOs.")
pathlib.Path("reel3.html").write_text(page(r3, 16, 12.6))
print("built")
