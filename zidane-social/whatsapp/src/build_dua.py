import base64, pathlib, random, sys
sys.path.insert(0, ".")
from build_hamper import lantern, stars, moon  # reuse the hamper-teaser ornaments
LOGO = "data:image/png;base64," + base64.b64encode(open("../../december/reels/src/zidane-wordmark.png","rb").read()).decode()
CSS = '''<link href="https://fonts.googleapis.com/css2?family=Scheherazade+New:wght@700&text=%D8%A7%D9%84%D9%84%D9%8E%D9%91%D9%87%D9%8F%D9%85%D9%8E%D9%91%20%D8%A8%D9%8E%D8%A7%D8%B1%D9%90%D9%83%D9%92%20%D9%84%D9%8E%D9%86%D9%8E%D8%A7%20%D9%81%D9%90%D9%8A%20%D8%B1%D9%8E%D8%AC%D9%8E%D8%A8%D9%8E%20%D9%88%D9%8E%D8%B4%D9%8E%D8%B9%D9%92%D8%A8%D9%8E%D8%A7%D9%86%D9%8E%20%D9%88%D9%8E%D8%A8%D9%8E%D9%84%D9%90%D9%91%D8%BA%D9%92%D9%86%D9%8E%D8%A7%20%D8%B1%D9%8E%D9%85%D9%8E%D8%B6%D9%8E%D8%A7%D9%86%D9%8E&display=swap" rel="stylesheet">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&display=swap" rel="stylesheet">
<style>*{box-sizing:border-box}body{margin:0;font-family:Inter,sans-serif}h1,p{margin:0}
.ar{font-family:'Scheherazade New',serif;direction:rtl;color:#F7D18E;text-shadow:0 2px 0 #8a5a1a66,0 0 40px #F7D18E33}
</style>'''
def corner(rot, x, y):
    return f'<svg style="position:absolute;left:{x}px;top:{y}px;transform:rotate({rot}deg)" width="90" height="90" viewBox="0 0 90 90" aria-hidden="true"><path d="M4 86 V30 Q4 4 30 4 H86" fill="none" stroke="#D9AD63" stroke-width="3"/><path d="M16 86 V36 Q16 16 36 16 H86" fill="none" stroke="#D9AD63" stroke-width="1.5" opacity=".7"/><circle cx="30" cy="30" r="5" fill="#D9AD63"/></svg>'
def card(w, h, tall):
    m = 46  # frame inset
    f = f'<div style="position:absolute;left:{m}px;right:{m}px;top:{m}px;bottom:{m}px;border:2px solid #D9AD6399;border-radius:6px"></div>'
    f += f'<div style="position:absolute;left:{m+12}px;right:{m+12}px;top:{m+12}px;bottom:{m+12}px;border:1px solid #D9AD6355;border-radius:4px"></div>'
    f += corner(0, m-8, m-8) + corner(90, w-m-82, m-8) + corner(270, m-8, h-m-82) + corner(180, w-m-82, h-m-82)
    sc = 1.12 if tall else 1.0
    lan = lantern(110, 0, 70 if tall else 30, 0.95*sc) + lantern(w-230, 0, 130 if tall else 80, 0.8*sc)
    ar_size = int(112*sc)
    top = 430 if tall else 300
    return f'''<!doctype html><html lang="ar"><head><meta charset="utf-8">{CSS}</head><body>
<div style="width:{w}px;height:{h}px;position:relative;overflow:hidden;background:radial-gradient(ellipse at 50% 55%,#5E1A2E 0%,#3A0F1B 55%,#1E0710 100%);color:#fff">
 {stars(w, h, 21, 30)}
 {moon(int(w*0.5)-60, 110 if tall else 80, 120)}
 {lan}
 {f}
 <div style="position:absolute;left:90px;right:90px;top:{top}px;bottom:{260 if tall else 190}px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:{int(26*sc)}px">
  <div class="ar" style="font-size:{ar_size}px;line-height:1.45;font-weight:700">اللَّهُمَّ بَارِكْ لَنَا<br>فِي رَجَبَ وَشَعْبَانَ<br>وَبَلِّغْنَا رَمَضَانَ</div>
  <svg width="260" height="24" viewBox="0 0 260 24" aria-hidden="true"><path d="M0 12 H105 M155 12 H260" stroke="#D9AD63" stroke-width="2"/><path d="M130 2 L140 12 L130 22 L120 12 Z" fill="#D9AD63"/><circle cx="112" cy="12" r="3" fill="#D9AD63"/><circle cx="148" cy="12" r="3" fill="#D9AD63"/></svg>
  <p style="font-weight:300;font-size:{int(34*sc)}px;line-height:1.45;color:#F3DCE0;font-style:italic;max-width:{int(780*sc)}px">“O Allah, bless us in Rajab and Sha‘ban,<br>and let us reach Ramadan.”</p>
 </div>
 <div style="position:absolute;left:0;right:0;bottom:{m+40}px;display:flex;flex-direction:column;align-items:center;gap:14px">
  <div style="font-size:{int(20*sc)}px;letter-spacing:.22em;color:#D9AD63;font-weight:600">WITH PRAYERS FROM ALL OF US AT</div>
  <div style="background:#fff;border-radius:14px;padding:9px 16px;display:flex"><img src="{LOGO}" style="width:{int(170*sc)}px;display:block"></div>
 </div>
</div></body></html>'''
pathlib.Path("dua-rajab.html").write_text(card(1080, 1350, False))
pathlib.Path("dua-rajab-status.html").write_text(card(1080, 1920, True))
print("ok")
