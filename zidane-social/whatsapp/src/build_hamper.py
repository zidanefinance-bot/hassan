import base64, pathlib, random
LOGO = "data:image/png;base64," + base64.b64encode(open("../../december/reels/src/zidane-wordmark.png","rb").read()).decode()
def lantern(x, top, string, scale, glow=True):
    w = 120*scale
    s = f'<div style="position:absolute;left:{x}px;top:0;width:{w}px;height:{top+string+260*scale}px">'
    s += f'<div style="position:absolute;left:50%;top:0;width:2px;height:{top+string}px;margin-left:-1px;background:linear-gradient(#D9AD6300,#D9AD63)"></div>'
    if glow:
        s += f'<div style="position:absolute;left:50%;top:{top+string+130*scale}px;width:{340*scale}px;height:{340*scale}px;margin:{-170*scale}px 0 0 {-170*scale}px;border-radius:999px;background:radial-gradient(circle,#FFB54766 0%,#FFB54722 35%,#FFB54700 70%)"></div>'
    s += f'''<svg style="position:absolute;left:0;top:{top+string}px" width="{w}" height="{260*scale}" viewBox="0 0 120 260" aria-hidden="true">
<circle cx="60" cy="10" r="9" fill="none" stroke="#D9AD63" stroke-width="4"/>
<path d="M60 19 L96 62 H24 Z" fill="#D9AD63"/>
<rect x="22" y="62" width="76" height="10" rx="3" fill="#B98A3E"/>
<path d="M28 72 H92 L100 120 L92 190 H28 L20 120 Z" fill="#FFC86B" opacity=".95"/>
<path d="M28 72 H92 L100 120 L92 190 H28 L20 120 Z" fill="none" stroke="#D9AD63" stroke-width="5"/>
<path d="M60 72 V190 M40 72 L34 190 M80 72 L86 190" stroke="#B98A3E" stroke-width="3"/>
<path d="M20 120 H100" stroke="#B98A3E" stroke-width="3"/>
<rect x="22" y="190" width="76" height="10" rx="3" fill="#B98A3E"/>
<path d="M30 200 H90 L60 236 Z" fill="#D9AD63"/>
<circle cx="60" cy="246" r="7" fill="#D9AD63"/>
</svg></div>'''
    return s
def stars(w,h,seed,n=38):
    r=random.Random(seed); out=""
    for _ in range(n):
        x=r.randint(20,w-20); y=r.randint(20,int(h*0.55)); d=r.choice([3,3,4,5,6])
        out+=f'<div style="position:absolute;left:{x}px;top:{y}px;width:{d}px;height:{d}px;border-radius:9px;background:#F7D18E;opacity:{r.choice([.35,.5,.7,.9])}"></div>'
    for _ in range(6):
        x=r.randint(60,w-60); y=r.randint(60,int(h*0.5)); z=r.randint(18,30)
        out+=f'<svg style="position:absolute;left:{x}px;top:{y}px" width="{z}" height="{z}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0 L14 10 L24 12 L14 14 L12 24 L10 14 L0 12 L10 10 Z" fill="#F7D18E" opacity=".85"/></svg>'
    return out
def moon(x,y,size):
    return f'''<div style="position:absolute;left:{x-size}px;top:{y-size}px;width:{size*3}px;height:{size*3}px;border-radius:999px;background:radial-gradient(circle,#F7D18E40 0%,#F7D18E00 60%)"></div>
<svg style="position:absolute;left:{x}px;top:{y}px" width="{size}" height="{size}" viewBox="0 0 100 100" aria-hidden="true"><path d="M70 6 A46 46 0 1 0 94 70 A38 38 0 1 1 70 6 Z" fill="#F7D18E"/></svg>'''

CSS='''<link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
<style>*{box-sizing:border-box}body{margin:0;font-family:Inter,sans-serif}h1,p{margin:0}</style>'''

def card(w,h,kicker,headline,sub,seed,tall):
    sc = 1.15 if tall else 1.0
    lan = (lantern(70, 0, 60 if tall else 20, 1.25*sc) + lantern(290, 0, 230 if tall else 150, .8*sc) + lantern(w-250, 0, 120 if tall else 60, 1.05*sc) + lantern(w-420, 0, 300 if tall else 210, .6*sc))
    head_top = 820 if tall else 560
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8">{CSS}</head><body>
<div style="width:{w}px;height:{h}px;position:relative;overflow:hidden;background:linear-gradient(180deg,#1E0710 0%,#350D18 38%,#4E1425 72%,#5E1A2E 100%);color:#fff">
 <div style="position:absolute;left:50%;bottom:-{int(h*0.25)}px;width:{int(w*1.6)}px;height:{int(h*0.6)}px;margin-left:-{int(w*0.8)}px;border-radius:999px;background:radial-gradient(ellipse,#85263B99 0%,#85263B00 65%)"></div>
 {stars(w,h,seed)}
 {moon(int(w*0.45), 150 if tall else 110, 130)}
 {lan}
 <div style="position:absolute;left:80px;right:80px;top:{head_top}px;bottom:{150 if tall else 120}px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:{34*sc}px">
  <div style="display:flex;align-items:center;gap:18px;color:#D9AD63;font-weight:600;font-size:{int(24*sc)}px;letter-spacing:.3em"><span style="width:60px;height:2px;background:#D9AD63"></span>{kicker}<span style="width:60px;height:2px;background:#D9AD63"></span></div>
  <h1 style="font-weight:300;font-size:{int(92*sc)}px;line-height:1.04;letter-spacing:-.03em">{headline}</h1>
  <p style="font-size:{int(29*sc)}px;line-height:1.5;color:#F3DCE0;max-width:{int(800*sc)}px">{sub}</p>
  <div style="display:flex;flex-direction:column;align-items:center;gap:10px;margin-top:{int(8*sc)}px">
   <div style="border:2px solid #D9AD63;border-radius:999px;padding:12px 30px;font-weight:800;font-size:{int(26*sc)}px;color:#F7D18E;letter-spacing:.04em">Zidane Ramadan Hampers · Coming soon</div>
   <div style="font-size:{int(22*sc)}px;color:#E6C9CF">Reply <b style="color:#fff">HAMPER</b> on WhatsApp to be the first to know</div>
  </div>
 </div>
 <div style="position:absolute;left:0;right:0;bottom:0;padding:{int(30*sc)}px 64px {int(36*sc)}px;display:flex;justify-content:space-between;align-items:center;gap:24px;border-top:1px solid #D9AD6340;background:#1E071099">
  <div style="display:flex;align-items:center;gap:22px">
   <div style="background:#fff;border-radius:14px;padding:8px 14px;display:flex"><img src="{LOGO}" style="width:{int(140*sc)}px;display:block"></div>
   <div style="font-size:{int(20*sc)}px;color:#E6C9CF">zidane.com.pk</div>
  </div>
  <div style="background:#147344;border-radius:999px;padding:12px 22px;font-weight:900;font-size:{int(24*sc)}px;white-space:nowrap">WhatsApp 0339-2639315</div>
 </div>
</div></body></html>'''

V = {
 "hamper-1-every-table": ("RAMADAN 2027",'Let every table<br>be <b style="font-weight:900;color:#D9AD63">full</b> this Ramadan.',"A hamper packed with care, for the people who keep your business running, and the families waiting for them at home.",7),
 "hamper-2-month-of-giving": ("RAMADAN 2027",'The month of<br><b style="font-weight:900;color:#D9AD63">giving</b> is almost here.',"Share its blessings with your team, your workers, and the families who need them most.",11),
}
for k,(kk,hh,ss,seed) in V.items():
    pathlib.Path(k+".html").write_text(card(1080,1350,kk,hh,ss,seed,False))
    pathlib.Path(k+"-status.html").write_text(card(1080,1920,kk,hh,ss,seed,True))
print("ok")
