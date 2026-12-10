import base64, pathlib, sys, urllib.parse
sys.path.insert(0, ".")
from build_hamper import lantern, stars, moon
LOGO = "data:image/png;base64," + base64.b64encode(open("zidane-wordmark-white.png","rb").read()).decode()
T = "اللَّهُمَّ بَارِكْ لَنَا فِي رَجَبَ وَشَعْبَانَ وَبَلِّغْنَا رَمَضَانَ"
CSS = f'''<link href="https://fonts.googleapis.com/css2?family=Scheherazade+New:wght@700&text={urllib.parse.quote(T)}&display=swap" rel="stylesheet">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&display=swap" rel="stylesheet">
<style>*{{box-sizing:border-box}}body{{margin:0;font-family:Inter,sans-serif}}p{{margin:0}}
.ar{{font-family:'Scheherazade New',serif;direction:rtl;color:#FFFFFF;text-shadow:0 4px 18px #5a0b0e66}}</style>'''
def corner(rot, x, y):
    return f'<svg style="position:absolute;left:{x}px;top:{y}px;transform:rotate({rot}deg)" width="90" height="90" viewBox="0 0 90 90" aria-hidden="true"><path d="M4 86 V30 Q4 4 30 4 H86" fill="none" stroke="#F7D18E" stroke-width="3"/><path d="M16 86 V36 Q16 16 36 16 H86" fill="none" stroke="#F7D18E" stroke-width="1.5" opacity=".7"/><circle cx="30" cy="30" r="5" fill="#F7D18E"/></svg>'
def card(w, h, tall):
    m = 46; sc = 1.12 if tall else 1.0
    f = f'<div style="position:absolute;left:{m}px;right:{m}px;top:{m}px;bottom:{m}px;border:2px solid #F7D18Eaa;border-radius:6px"></div>'
    f += f'<div style="position:absolute;left:{m+12}px;right:{m+12}px;top:{m+12}px;bottom:{m+12}px;border:1px solid #F7D18E55;border-radius:4px"></div>'
    f += corner(0, m-8, m-8) + corner(90, w-m-82, m-8) + corner(270, m-8, h-m-82) + corner(180, w-m-82, h-m-82)
    lan = (lantern(100, 0, 70 if tall else 30, 1.0*sc) + lantern(250, 0, 190 if tall else 120, .62*sc)
         + lantern(w-220, 0, 120 if tall else 70, .85*sc) + lantern(w-360, 0, 250 if tall else 170, .55*sc))
    top = 470 if tall else 330
    return f'''<!doctype html><html lang="ar"><head><meta charset="utf-8">{CSS}</head><body>
<div style="width:{w}px;height:{h}px;position:relative;overflow:hidden;background:radial-gradient(ellipse at 50% 55%,#D2353A 0%,#C22A2F 40%,#9C2024 78%,#7E171B 100%);color:#fff">
 {stars(w, h, 21, 26)}
 {moon(int(w*0.5)-60, 110 if tall else 80, 120)}
 {lan}
 {f}
 <div style="position:absolute;left:90px;right:90px;top:{top}px;bottom:{270 if tall else 200}px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:{int(26*sc)}px">
  <div class="ar" style="font-size:{int(112*sc)}px;line-height:1.45;font-weight:700">اللَّهُمَّ بَارِكْ لَنَا<br>فِي رَجَبَ وَشَعْبَانَ<br>وَبَلِّغْنَا رَمَضَانَ</div>
  <svg width="260" height="24" viewBox="0 0 260 24" aria-hidden="true"><path d="M0 12 H105 M155 12 H260" stroke="#F7D18E" stroke-width="2"/><path d="M130 2 L140 12 L130 22 L120 12 Z" fill="#F7D18E"/><circle cx="112" cy="12" r="3" fill="#F7D18E"/><circle cx="148" cy="12" r="3" fill="#F7D18E"/></svg>
  <p style="font-weight:400;font-size:{int(34*sc)}px;line-height:1.45;color:#FFF1F1;font-style:italic;max-width:{int(780*sc)}px">“O Allah, bless us in Rajab and Sha‘ban,<br>and let us reach Ramadan.”</p>
 </div>
 <div style="position:absolute;left:0;right:0;bottom:{m+44}px;display:flex;flex-direction:column;align-items:center;gap:16px">
  <div style="font-size:{int(20*sc)}px;letter-spacing:.22em;color:#F7D18E;font-weight:600">WITH PRAYERS FROM ALL OF US AT</div>
  <img src="{LOGO}" style="width:{int(230*sc)}px;display:block">
 </div>
</div></body></html>'''
pathlib.Path("dua-rajab.html").write_text(card(1080, 1350, False))
pathlib.Path("dua-rajab-status.html").write_text(card(1080, 1920, True))
print("ok")
