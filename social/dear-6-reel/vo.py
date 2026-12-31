"""All spoken lines, made offline with the open-source Kokoro model. usage: vo.py kokoro-v1.0.onnx voices-v1.0.bin"""
import sys, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
k = Kokoro(sys.argv[1], sys.argv[2]); G = 'bm_george'
def say(name, text, voice=G, speed=.96, pitch=1, gain=1):
    a, sr = k.create(text, voice=voice, speed=speed, lang='en-gb' if voice[0] == 'b' else 'en-us'); i = np.where(np.abs(a) > .012)[0]; a = a[max(0, i[0]-250):i[-1]+1800]
    if pitch != 1: a = np.interp(np.arange(0, len(a)-1, pitch), np.arange(len(a)), a)
    sf.write(f'vo/{name}.wav', a.astype('f4')*gain, sr); print(name, round(len(a)/sr, 2))
say('0', 'Dear number six,', speed=.98); say('1', 'You were... a lot.', speed=.86); say('2', 'You tested us.', speed=.98); say('3', 'You tired us.', speed=.98); say('4', 'You taught us.'); say('5', 'Thank you.', speed=.80)
say('6', 'Now... move.', speed=.88); say('7', "Twenty twenty-seven. Let's go!", speed=1.0); say('8', 'Happy New Year, from all of us at Zeedaan!')
say('me', 'Who, me?', 'am_puck', .72, 1.36); say('uhoh', 'Uh oh.', 'am_puck', .95, 1.42); say('see', 'See you in twenty twenty-nine!', 'am_puck', .62, 1.36)
for i, v in enumerate(['am_puck', 'am_michael', 'am_fenrir', 'am_adam', 'bm_lewis', 'bm_fable', 'af_bella', 'af_heart', 'bf_emma']): say(f'hey{i}', 'Hey!', v, 1.05, .94+.03*(i % 4))
