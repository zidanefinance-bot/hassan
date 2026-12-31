"""One timeline for picture and sound (seconds)."""
import json, os
FPS = 30
_v = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'vo', 'f.json')))
M = {int(k): v['marks'] for k, v in _v.items()}; D = {int(k): v['dur'] for k, v in _v.items()}
# where each voice line starts
V = {0: .55, 1: 5.55, 2: 8.72, 3: 11.30, '4a': 14.85, '4b': 18.35, 5: 21.05, 6: 28.35, 7: 32.05, 8: 36.65}
def ph(k, i): return V[k] + M[k][i][0], V[k] + M[k][i][1]        # start, end of phrase i of line k
def ph4(i): return (V['4a'] + M[4][0][0], V['4a'] + M[4][0][1]) if i == 0 else (V['4b'] + .045, V['4b'] + .045 + M[4][1][1] - M[4][1][0])
# scenes
A, B9, B17, C, DR, E, F, GG, END = 0., 8.05, 10.75, 13.75, 16.95, 20.75, 27.35, 36.35, 43.8
# her three gifts on the first day: hand arrives, lifts, lands
GIVE1 = [(3.05, 3.35, 4.20), (4.35, 4.50, 5.20), (5.30, 5.45, 6.25)]
ROTI = (8.55, 8.85, 9.95)
LAST = (11.35, 11.95, 12.95, 13.85)           # arrives, lifts, decides, lands
KNOCK = (16.10, 16.42)
DOOR0 = 17.15                                  # the door starts to move
NDOOR = 34
HERS = (23.75, 24.55, 25.35)                   # her hand comes to her own plate, for once
EATEN = (25.05, 26.45)
MOON = 27.45
DUA = (32.0, 33.9)
LOGO = 40.35
