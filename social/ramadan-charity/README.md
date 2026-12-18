# Zidane — Ramadan / charity sentiment set

Five feed posts, 1080×1350, English, sentiment-led. Built for the run-up to Ramadan:
no rates, no greeting, no engagement gimmicks. Those come later.

## Files
- `posts/*.html` — source, one file per post
- `out/*.png` — rendered, ready to upload
- `captions.md` — caption per post + suggested posting order
- `assets/` — brand marks, product and operations photos
- `brand.css` — shared design system (brand colours, type, sentiment layer)

## Render
    node render.js out posts/*.html

Fonts and images load from `assets/`; the script waits for both before the screenshot,
so a post always renders with the real typeface.

## Brand
From `social/BRAND.md` (zidane.com.pk): red `#c22a2f`, charcoal `#1a1a1a`,
off-white `#f7f4ee`, Inter throughout, red period at the end of a headline.
Headlines here use weight 800 with open leading rather than 900 — the set is meant
to read quiet and dignified, not loud.

## Also in this folder
- `later-ramadan/` — Sehri vs Iftar post, parked for January when the greeting run starts
- `_archive-engagement/` — earlier quiz/poll concept, dropped

## Known limitation
The team and warehouse photos are low resolution (480×752 and 640×598) and are being
upscaled roughly 2×. The dark grade and grain hide most of it, but real high-resolution
photographs of packing and delivery would lift this set more than any design change.
