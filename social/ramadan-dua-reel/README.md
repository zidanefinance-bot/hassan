# "Mujhe bhook nahi hai": Ramadan hamper reel

43.8 s, 1080 x 1920, 30 fps, Urdu voice and Urdu text. Finished film: `out/`.

Story: every Ramadan, Ammi gives her food to the children and says she is not hungry. One evening someone remembers the family. Nobody knows who it was, but Ammi still prays for them.

No rates, no "Ramadan Mubarak", no faces.

## Put in a real recorded voice

1. Record each line on a phone in a quiet room, one file per line.
2. Replace the matching file in `vo/` and update the file name in `TAKES` in `sound/voice.py`.
3. Run `voice.py`, then `music.py`, then `scene/final.sh`. Text and music follow the new timing in `scene/tl.py`.

| Line | File | Words |
|---|---|---|
| 0 | `0m_omar_2.wav` | ہر رمضان، امی ایک چھوٹا سا جھوٹ بولتی تھیں |
| 1 (Ammi) | `1s2_maya.wav` | مجھے بھوک نہیں ہے |
| 2 | `2u_omar_2.wav` | روزہ اُن کا بھی تھا |
| 3 | `3_b2.wav` | ہم بچے تھے، یقین کر لیتے تھے |
| 4 | `4_b1.wav` | پھر ایک شام، کسی نے ہمیں یاد رکھا |
| 5 | `5_c2.wav` | اُس شام امی ہمارے ساتھ بیٹھیں، اور پیٹ بھر کر کھایا |
| 6 | `6_c1.wav` | ہمیں آج تک نہیں پتا، وہ کون تھا |
| 7 | `7_b2.wav` | مگر امی، آج بھی اُس کے لیے دعا کرتی ہیں |
| 8 | `8_b1.wav` | اِس رمضان، کسی کی دعا بن جائیے |

## How it is made

- `scene/`: Blender (Cycles) scenes for the dastarkhwan, iftar table, hamper and door, rendered as separate light layers; `comp.py` mixes the layers, moves the food, draws the hand shadows and sets the Urdu text. `tl.py` is the one timeline for picture and sound.
- `sound/`: `voice.py` edits the takes, `music.py` plays the score and mixes everything.
- The rendered light layers are too large for the repo. Run the scene scripts to make them again.

## Licences (all fine for business use)

| What | Licence |
|---|---|
| Voice model Libra-TTS | Apache 2.0 |
| Piano, cello, violins: VSCO 2 Community Edition | CC0 |
| Hand model: WebXR Input Profiles | MIT |
| Noto Nastaliq Urdu, Inter | SIL Open Font License |
