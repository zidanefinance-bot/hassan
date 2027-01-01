"""Loudness for phones. usage: master.py mix.wav out.wav"""
import sys, subprocess, re
a, o = sys.argv[1:3]; C = 'acompressor=threshold=-22dB:ratio=2.2:attack=12:release=180:makeup=1,volume=%.2fdB,alimiter=limit=0.84:attack=3:release=80:level=false'
def go(v):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', a, '-af', C % v, '-ar', '48000', '-c:a', 'pcm_s24le', o], check=True); t = subprocess.run(['ffmpeg', '-hide_banner', '-i', o, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr; t = t[t.rindex('Integrated'):]; return [float(re.search(k+r':\s*(-?[\d.]+)', t)[1]) for k in ('I', 'LRA', 'Peak')]
v = 3.; 
for _ in range(3): v += -14.-go(v)[0]
print('loudness, range, peak', go(v), 'gain', round(v, 2))
