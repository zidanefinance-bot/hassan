"""Original piano + strings cue as a MIDI file. usage: music.py out.mid"""
import sys, struct
Q = 480; ev = []; n = lambda s: {'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}[s[0]]+(1 if '#' in s else 0)+12*(int(s[-1])+1)
def note(ch, p, b, d, v): ev.append((int(b*Q), 1, bytes([0x90|ch, n(p), v]))); ev.append((int((b+d)*Q)-4, 0, bytes([0x80|ch, n(p), 0])))
for ch, prog, vol in ((0, 0, 112), (1, 48, 74), (2, 48, 80), (3, 42, 84)): ev += [(0, 0, bytes([0xC0|ch, prog])), (0, 0, bytes([0xB0|ch, 7, vol])), (0, 0, bytes([0xB0|ch, 91, 100]))]
LH = [('B2 F#3 B3 D4', 0, 4), ('G2 D3 B3 D4', 4, 4), ('E2 B2 G3 B3', 8, 4), ('A2 E3 A3 C#4', 12, 4), ('D2 A2 F#3 A3', 16, 4), ('G2 D3 B3 D4', 20, 2)]
for bar, (c, b, L) in enumerate(LH):
    c = c.split(); pat = [0, 1, 2, 3, 2, 3, 2, 1]
    for k in range(L*2): note(0, c[pat[k]], b+k*.5, min(L-k*.5, 2.0), [40, 44, 48, 54, 66, 58][bar]-(0 if k == 0 else 7)+(k % 3))
MEL = [('F#5',0,2,58),('D5',2,1.9,52),('B4',4,1,54),('D5',5,1,56),('A5',6,1.9,60),('G5',8,1.5,60),('F#5',9.5,.5,54),('E5',10,1.9,58),('E5',12,1,62),('F#5',13,1,66),('G5',14,.9,68),('A5',15,.95,74),
       ('D6',16,2,88),('A5',16,2,72),('F#5',16,2,70),('C#6',18,1,74),('A5',19,1,72),('B5',20,1,72),('A5',21,1,66),('F#5',22,3,58),('D5',22,3,52),('A4',22,3,48),('D3',22,3,54),('D2',22,3,54)]
for p, b, d, v in MEL: note(0, p, b, d, v)
for c, b, d, v in (('G3 B3 D4',4,4,30),('G3 B3 E4',8,4,42),('A3 C#4 E4',12,4,56),('A3 D4 F#4 A4 D5',16,4,78),('G3 B3 D4 G4',20,2,64),('A3 D4 F#4',22,2.6,48)):
    for p in c.split(): note(1, p, b, d+.15, v)
for p, b, d, v in (('B4',8,2,40),('B4',10,2,44),('C#5',12,2,54),('E5',14,2,62),('F#5',16,3,80),('E5',19,1,70),('D5',20,2,66),('D5',22,2.6,48)): note(2, p, b, d+.1, v)
for p, b, d, v in (('G2',4,4,40),('E2',8,4,50),('A2',12,4,60),('D2',16,4,82),('G2',20,2,66),('D2',22,2.6,54)): note(3, p, b, d+.1, v)
for k in range(22): ev += [(k*Q+q, 0, bytes([0xB0, 64, v])) for q, v in ((0, 0), (40, 127)) if k % 4 == 0]
ev.sort(key=lambda e: (e[0], e[1])); vl = lambda x: (lambda o: bytes(o[::-1]))([x & 127]+[((x >> s) & 127) | 128 for s in (7, 14, 21) if x >> s])
tr = b'\x00\xff\x51\x03'+struct.pack('>I', 900000)[1:]; last = 0
for t, _, m in ev: tr += vl(t-last)+m; last = t
tr += vl(Q*2)+b'\xff\x2f\x00'; open(sys.argv[1], 'wb').write(b'MThd'+struct.pack('>IHHH', 6, 0, 1, Q)+b'MTrk'+struct.pack('>I', len(tr))+tr)
