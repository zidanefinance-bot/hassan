# December reels: source

Reels are HTML + CSS animations rendered frame by frame to 1080x1920 MP4 (30 fps).

    python3 build.py                       # writes reel1.html, reel2.html, reel3.html
    node render.js reel1.html reel1.mp4 18
    node render.js reel2.html reel2.mp4 16
    node render.js reel3.html reel3.mp4 16

Needs Playwright (Chromium) and ffmpeg. Edit the text in build.py and re-render.
