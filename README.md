# Who's the Imposter?

A pass-and-play party word game. One phone, one secret word, one liar. 3–12 players.

**Play now:** https://claude.ai/artifact/4Jk1N6p5aEhHv9JWGKbdM9

## How it plays

1. Add players, pick word packs, pick a mode.
2. Pass the phone round. Everyone taps their card: all players see the same secret
   word except the imposter.
3. Go round the circle giving one-word clues. Never say your own word.
4. Discuss (optional timer), then vote one person out.
5. Reveal, score, next round.

## Modes

| Mode | What the imposter gets |
|---|---|
| **Hint** *(default)* | The category name, nothing more |
| **Classic** | Nothing at all — hardest mode |
| **Decoy** | A different word from the same pack; they don't know they're the imposter |

## Scoring

Crew catch the imposter: **+1 each** · Imposter survives the vote: **+3** ·
Imposter is caught but names the word: **+2**

## Word packs

12 packs, 524 words: Famous Pakistanis, Famous Indians, Cricket, Desi Food,
Cities and Places, Movies, TV Dramas, Everyday Things, Weddings, Games and Sports,
Jobs, Animals.

To add your own words, edit the `CATS` array near the top of the `<script>` in
`index.html`. Each pack is `{id, name, en, words:[…]}`.

---

## Turning this into a real app

### 1. Add to Home Screen — free, works today

Open the page on your phone, then:

* **iPhone (Safari):** Share → *Add to Home Screen*
* **Android (Chrome):** ⋮ menu → *Add to Home screen* / *Install app*

You get an icon on the home screen that opens the game full screen.

### 2. Host it yourself — free, ~10 minutes, proper installable app

Hosting it on your own URL makes it a real
[PWA](https://web.dev/progressive-web-apps/): own icon, own name, no Claude login,
and it keeps working with no signal (that's what `sw.js` and `manifest.webmanifest`
are for).

**GitHub Pages** — this repo is already set up for it:

1. GitHub → this repo → **Settings** → **Pages**
2. *Source*: **Deploy from a branch**, branch `main`, folder `/ (root)` → **Save**
3. Wait ~1 minute. Your game is at
   `https://<your-username>.github.io/<repo-name>/`

**Netlify or Vercel** — drag this folder onto
[app.netlify.com/drop](https://app.netlify.com/drop). Instant URL, free, custom
domain supported.

After any change, bump `CACHE` in `sw.js` (e.g. `imposter-v2`) so installed copies
pick it up.

### 3. App Store and Google Play — real money and real accounts

Wrap the same files with [Capacitor](https://capacitorjs.com/):

```bash
npm init -y
npm install @capacitor/core @capacitor/cli
npx cap init "Imposter" "com.yourname.imposter" --web-dir=.
npx cap add android     # needs Android Studio
npx cap add ios         # needs a Mac with Xcode
npx cap open android
```

| | Cost | Also needed |
|---|---|---|
| Google Play | $25 once | Android Studio (Windows/Mac/Linux) |
| Apple App Store | $99 / year | A Mac with Xcode |

Both stores reject apps that are "just a website", so before submitting, make sure
the app works fully offline (the service worker already handles this) and ship a
proper icon and screenshots.

**Name check:** there are already dozens of apps called *Imposter* on both stores.
Pick something distinctive before you submit.

## Tech

Plain `index.html` — no build step, no framework, no dependencies except two Google
Fonts. Player names and settings are kept in `localStorage`.

## Not built yet

Online multiplayer across separate phones. That needs a backend (Firebase Realtime
Database or a small Node + WebSocket server) to hold room codes and shared state.
