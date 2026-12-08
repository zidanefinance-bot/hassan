import base64, pathlib
LOGO = "data:image/png;base64," + base64.b64encode(open("../../december/reels/src/zidane-wordmark.png","rb").read()).decode()
CSS = """<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
<style>*{box-sizing:border-box}body{margin:0;font-family:Inter,sans-serif;color:#1A1A1A}h1,h2,p{margin:0}
.pill{background:#fff;border-radius:16px;padding:10px 18px;display:inline-flex;align-self:flex-start}.pill img{width:180px;display:block}
.foot{position:absolute;left:0;right:0;bottom:0;background:#1A1A1A;color:#fff;padding:26px 60px;display:flex;justify-content:space-between;align-items:center}
.wa{background:#147344;border-radius:999px;padding:12px 24px;font-weight:900;font-size:28px}
.sub{font-size:19px;color:#C9C4BC}
</style>"""
def page(w,h,body,bg="#F7F4EE"):
    return f'<!doctype html><html lang="en"><head><meta charset="utf-8">{CSS}</head><body><div style="width:{w}px;height:{h}px;position:relative;overflow:hidden;background:{bg}">{body}</div></body></html>'
FOOT = '<div class="foot"><div style="display:flex;flex-direction:column;gap:4px"><div style="font-weight:800;font-size:24px">Zidane Wholesale Solutions</div><div class="sub">UAN 021 111 943263 · zidane.com.pk</div></div><div class="wa">WhatsApp 0339-2639315</div></div>'
out = {}

# 1. Company intro
cats = ["Sugar","Atta / Maida","Rice","Daal &amp; Pulses","Oil &amp; Ghee","Spices","Tea &amp; Coffee","Milk &amp; Dairy"]
chips = "".join(f'<div style="background:#fff;border:2px solid #E7E2D8;border-radius:16px;padding:18px 20px;font-weight:800;font-size:29px;display:flex;align-items:center;gap:14px"><span style="width:12px;height:12px;border-radius:99px;background:#C22A2F;flex:none"></span>{c}</div>' for c in cats)
who = ["Offices","Factories","Hospitals","Schools &amp; hostels","NGOs","Restaurants","Project sites"]
whochips = "".join(f'<span style="background:#1A1A1A;color:#fff;border-radius:999px;padding:12px 22px;font-size:24px;font-weight:600">{w}</span>' for w in who)
out["01-company-intro"] = page(1080,1350,f'''
<div style="background:#C22A2F;color:#fff;padding:52px 60px 56px;display:flex;flex-direction:column;gap:30px">
 <div class="pill"><img src="{LOGO}"></div>
 <h1 style="font-weight:900;font-size:84px;line-height:.96;letter-spacing:-.035em">Bulk groceries<br>for your business.</h1>
 <p style="font-size:28px;line-height:1.4;color:#FBE3E4">One supplier for your canteen, staff ration and welfare programs. Delivered across Karachi.</p>
</div>
<div style="position:absolute;top:452px;bottom:104px;left:0;right:0;padding:0 60px;display:flex;flex-direction:column;justify-content:center;gap:22px">
 <div style="font-weight:900;font-size:28px;color:#C22A2F">WHAT WE SUPPLY</div>
 <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px">{chips}</div>
 <div style="font-weight:900;font-size:28px;color:#C22A2F;margin-top:14px">WHO WE SERVE</div>
 <div style="display:flex;flex-wrap:wrap;gap:10px">{whochips}</div>
</div>{FOOT}''')

# 2. Ration bag packages
pk = [("01","2,149","Aata 5kg · Basmati 1kg · Oil 1L · Daal Chana 1kg","+ 5 more items"),
      ("02","3,149","Aata 5kg · Basmati 2kg · Oil 1L · Besan 1kg","+ 9 more items"),
      ("03","5,249","Aata 10kg · Basmati 3kg · Oil 2L · Besan 1kg","+ 11 more items"),
      ("04","7,249","Aata 10kg · Basmati 5kg · Oil 5L · Besan 1kg","+ 13 more items")]
cards=""
for n,p,i,m in pk:
    hi = n=="04"
    cards+=f'''<div style="background:{'#C22A2F' if hi else '#fff'};color:{'#fff' if hi else '#1A1A1A'};border:2px solid {'#C22A2F' if hi else '#E7E2D8'};border-radius:22px;padding:30px 28px;display:flex;flex-direction:column;gap:10px">
 <div style="display:flex;justify-content:space-between;align-items:center"><div style="font-weight:900;font-size:24px;letter-spacing:.06em;color:{'#fff' if hi else '#C22A2F'}">PACKAGE {n}</div>{'<div style="background:#1A1A1A;border-radius:999px;padding:5px 12px;font-size:14px;font-weight:800">LARGEST</div>' if hi else ''}</div>
 <div style="font-size:16px;font-weight:600;opacity:.75">STARTING FROM</div>
 <div style="font-weight:900;font-size:56px;line-height:1;letter-spacing:-.03em">Rs {p}</div>
 <div style="font-size:21px;line-height:1.4;opacity:.85">{i}</div>
 <div style="font-size:18px;font-weight:700;opacity:.85">{m}</div></div>'''
out["02-ration-bag-packages"] = page(1080,1350,f'''
<div style="position:absolute;top:0;bottom:104px;left:0;right:0;padding:48px 60px 36px;display:flex;flex-direction:column;justify-content:space-between">
 <div style="display:flex;justify-content:space-between;align-items:center"><img src="{LOGO}" style="width:200px"><div style="background:#1A1A1A;color:#fff;border-radius:999px;padding:10px 22px;font-weight:800;font-size:20px;letter-spacing:.08em">RATION BAGS</div></div>
 <h1 style="font-weight:900;font-size:72px;line-height:1;letter-spacing:-.03em">Ration bag packages<br><span style="color:#C22A2F">for staff &amp; welfare drives</span></h1>
 <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px">{cards}</div>
 <p style="font-size:23px;font-weight:600;color:#55504A;line-height:1.4">Custom packages to your budget · Your logo on the bag · Bulk pricing on large orders</p>
</div>{FOOT}''')

# 3. Hamper tease (portrait) - mystery, no details
def tease(w,h,big):
    s = 1.0 if not big else 1.15
    return page(w,h,f'''
<div style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% 45%,#85263B 0%,#4E1425 55%,#350D18 100%)"></div>
<div style="position:absolute;inset:0;padding:{70 if not big else 120}px 70px {150 if not big else 200}px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;text-align:center;color:#fff">
 <div class="pill" style="align-self:center"><img src="{LOGO}"></div>
 <div style="font-weight:700;font-size:26px;letter-spacing:.24em;color:#F7D18E">RAMADAN 2027</div>
 <h1 style="font-weight:900;font-size:{int(118*s)}px;line-height:.95;letter-spacing:-.04em">Something<br>special is<br><span style="color:#D9AD63">being packed.</span></h1>
 <div style="position:relative;width:{int(360*s)}px;height:{int(280*s)}px;margin-top:{10*s}px">
  <div style="position:absolute;left:0;right:0;bottom:0;height:72%;border-radius:18px;background:#2A0A13;border:3px solid #D9AD63"></div>
  <div style="position:absolute;left:-14px;right:-14px;top:14%;height:22%;border-radius:12px;background:#3A0F1B;border:3px solid #D9AD63"></div>
  <div style="position:absolute;left:50%;top:14%;bottom:0;width:44px;margin-left:-22px;background:#D9AD63"></div>
  <div style="position:absolute;left:50%;top:-4%;width:120px;height:60px;margin-left:-60px;border:10px solid #D9AD63;border-bottom:none;border-radius:60px 60px 0 0"></div>
  <div style="position:absolute;left:50%;top:60%;transform:translate(-50%,-50%);width:{int(120*s)}px;height:{int(120*s)}px;border-radius:999px;background:#350D18;border:4px solid #D9AD63;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:{int(80*s)}px;color:#F7D18E">?</div>
 </div>
 <p style="font-size:{int(30*s)}px;line-height:1.4;color:#F3DCE0;max-width:820px">Our Ramadan Hampers are almost here. Details soon.</p>
 <div style="background:#D9AD63;color:#350D18;border-radius:22px;padding:22px 34px;font-weight:900;font-size:{int(32*s)}px;line-height:1.25">Reply <span style="background:#350D18;color:#F7D18E;border-radius:10px;padding:2px 14px">HAMPER</span> for early access<br><span style="font-weight:700;font-size:{int(23*s)}px">First look + early-booking price for your company</span></div>
</div>
<div class="foot" style="background:#2A0A13;border-top:1px solid #6A3040"><div style="display:flex;flex-direction:column;gap:4px"><div style="font-weight:800;font-size:24px">Zidane Wholesale Solutions</div><div class="sub" style="color:#E6C9CF">zidane.com.pk</div></div><div class="wa">WhatsApp 0339-2639315</div></div>''', "#350D18")
out["03-hamper-teaser"] = tease(1080,1350,False)
out["03b-hamper-teaser-status-9x16"] = tease(1080,1920,True)

# 4. How to order
steps=[("Send your list","Excel, PDF or a photo of a handwritten list. Headcount and budget help."),("Get a quote","Item-wise pricing, usually within 24 hours."),("We pack","Weighed, sealed and labelled. Your branding if you want it."),("We deliver","On your date, to your office, factory or site in Karachi.")]
st=""
for i,(t,d) in enumerate(steps):
    last=i==3
    st+=f'''<div style="background:{'#C22A2F' if last else '#fff'};color:{'#fff' if last else '#1A1A1A'};border:2px solid {'#C22A2F' if last else '#E7E2D8'};border-radius:22px;padding:32px 30px;display:flex;gap:28px;align-items:center">
<div style="flex:none;width:84px;height:84px;border-radius:999px;background:{'#fff' if last else '#C22A2F'};color:{'#C22A2F' if last else '#fff'};display:flex;align-items:center;justify-content:center;font-weight:900;font-size:38px">{i+1}</div>
<div style="display:flex;flex-direction:column;gap:4px"><div style="font-weight:900;font-size:38px">{t}</div><div style="font-size:23px;line-height:1.4;opacity:.8">{d}</div></div></div>'''
out["04-how-to-order"] = page(1080,1350,f'''
<div style="position:absolute;top:0;bottom:104px;left:0;right:0;padding:52px 60px 44px;display:flex;flex-direction:column;justify-content:space-between">
 <img src="{LOGO}" style="width:200px">
 <h1 style="font-weight:900;font-size:78px;line-height:.98;letter-spacing:-.035em">Ordering in bulk?<br><span style="color:#C22A2F">It takes 4 steps.</span></h1>
 <div style="display:flex;flex-direction:column;gap:16px">{st}</div>
</div>{FOOT}''')

KEEP = {"01-company-intro", "04-how-to-order"}  # packages + old teaser retired
for k,v in out.items():
    if k in KEEP: pathlib.Path(k+".html").write_text(v)
print(list(out))
