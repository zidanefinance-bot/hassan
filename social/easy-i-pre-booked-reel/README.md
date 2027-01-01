# "Easy. I pre-booked." Ramadan hamper pre-booking reel

32 seconds, 1080 x 1920, English voice and text. January and February are two calendar characters: February brings Ramadan and asks where the hampers are, January has already called Zidane.

- `out/` finished reel and cover
- `caption.md` WhatsApp, Instagram/Facebook and LinkedIn text

## Change something

Times of every line and the total length are in `timing.json`, used by picture and sound.

1. three.js: `npm pack three@0.188.0`, unpack it here as `three/`
2. Voices: `python vo.py kokoro-v1.0.onnx voices-v1.0.bin`, then `python talk.py` (mouth movement)
3. Sound: `python audio.py <soundfont.sf2> <workdir> mix.wav`, then `python master.py mix.wav final.wav`
4. One picture: `node render.js still <folder> <second>`; everything: `./render-all.sh f`
5. Join: `./mux.sh seg/f.mp4 final.wav out/<name>.mp4`

The groceries and the red box are samples drawn for the reel (`props.js`): replace them with the real hamper items when they are decided. Voices, music and drawings were all made for this reel.
