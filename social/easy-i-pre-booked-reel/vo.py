"""Every spoken line, made offline with the open-source Kokoro model. usage: vo.py kokoro-v1.0.onnx voices-v1.0.bin"""
import sys, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
k = Kokoro(sys.argv[1], sys.argv[2]); S = k.get_voice_style; only = sys.argv[3:]
FEB = S('af_jessica')*.55+S('af_bella')*.45; JAN = S('am_puck')*.55+S('am_fenrir')*.45; GEO = S('bm_george')
def say(name, ph, voice, speed=1., pitch=1., lang='en-us', tail=.05):
    if only and name not in only: return
    a, sr = k.create(ph, voice=voice, speed=speed/pitch, lang=lang, is_phonemes=True); i = np.where(np.abs(a) > .012)[0]; a = a[max(0, i[0]-250):i[-1]+int(tail*sr)]
    if pitch != 1: a = np.interp(np.arange(0, len(a)-1, pitch), np.arange(len(a)), a)
    a[:120] *= np.linspace(0, 1, 120); a[-600:] *= np.linspace(1, 0, 600); sf.write(f'vo/{name}.wav', a.astype('f4'), sr); print(name, round(len(a)/sr, 2), flush=True)
F = dict(voice=FEB, pitch=1.13); J = dict(voice=JAN, pitch=1.10); G = dict(voice=GEO, lang='en-gb')
say('wake', 'dʒˈæn! wˈeɪk ˈʌp!', speed=1.02, **F)
say('huh', 'wˈʌt?', speed=.9, **J)
say('ram', 'aɪm bɹˈɪŋɪŋ ɹˌɑːmɐdˈɑːn!', speed=.98, **F)
say('already', 'ɔːlɹˈɛdi?!', speed=.88, **J)
say('hampers', 'sˈoʊ... wˈɛɹ ɑːɹ ðə hˈæmpɚz?', speed=.98, **F)
say('sec', 'wˈʌn sˈɛk.', speed=.9, **J)
say('hello', 'həlˈoʊ! ziːdˈɑːn?', speed=.92, **J)
say('whoa', 'wˈoʊ! ˈɔːl ʌv ðˈɪs?!', speed=.92, **F)
say('easy', 'ˈiːzi... aɪ pɹˌiːbˈʊkt.', speed=.88, **J)
say('g1', 'bˈʊkt ɪn dʒˈanjuːəɹi.', speed=1.06, **G)
say('g2', 'lˈʌvd ɪn fˈɛbɹuːəɹi.', speed=1.06, **G)
say('g3', 'ziːdˈɑːn ɹˌaməˈdɑːn hˈampəz.', speed=1.04, **G)
say('g4', 'nˈaʊ ˈəʊpən fɔː pɹˌiːbˈʊkɪŋ.', speed=1.1, **G)
say('g5', 'kˈɒntakt ˌʌs tədˈeɪ!', speed=1.04, **G)
for w, p in (('pick', 'pˈɪk!'), ('pack', 'pˈæk!'), ('ribbon', 'ɹˈɪbən!'), ('repeat', 'ɹᵻpˈiːt!')):
    for i, v in enumerate(['am_puck', 'am_michael', 'am_fenrir', 'am_eric', 'af_bella', 'af_heart', 'af_nova', 'bf_emma']): say(f'{w}{i}', p, S(v), speed=1.0, pitch=[1.06, .95, 1.1, .98, 1.1, 1.03, 1.12, 1.0][i])
for w, p in (('pick', 'pˈɪk!'), ('pack', 'pˈæk!'), ('ribbon', 'ɹˈɪbən!'), ('repeat', 'ɹɪpˈiːt!')): say('lead_'+w, p, GEO*.6+S('am_michael')*.4, speed=.92, lang='en-us')
