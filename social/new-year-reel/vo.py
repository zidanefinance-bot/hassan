"""Voice lines with the open-source Kokoro model (kokoro-onnx). usage: vo.py model.onnx voices.bin outdir"""
import sys, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
k = Kokoro(sys.argv[1], sys.argv[2])
for i, t in enumerate(["Twenty twenty-six was not always easy.", "But you kept going.", "You trusted us. You stood with us.", "And for that, we are grateful.", "Happy New Year, from all of us at Zeedaan."]):
    a, sr = k.create(t, voice='bm_george', speed=.86, lang='en-gb'); n = np.where(np.abs(a) > .012)[0]
    sf.write(f'{sys.argv[3]}/bm_george_{i}.wav', a[max(0, n[0]-600):n[-1]+2400], sr)
