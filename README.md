# Imposter Kaun?

Pass-and-play party word game for Pakistani/Desi groups — a Roman Urdu take on the
"Imposter Who?" format. One phone, 3–12 players.

**Live page:** https://claude.ai/artifact/4Jk1N6p5aEhHv9JWGKbdM9

## How it plays
1. Add players, pick categories, pick a mode.
2. Pass the phone. Each player taps their card: everyone sees the same secret word
   except the imposter.
3. Go round the circle, one-word clues only. Imposter bluffs.
4. Discuss (optional timer), then vote one person out.
5. Reveal, score, next round.

## Modes
| Mode | Imposter gets |
|---|---|
| Classic | Nothing — just "IMPOSTER" |
| Asaan | "IMPOSTER" + the category as a hint |
| Jasoos | A different word from the same category; they don't know they're the imposter |

## Scoring
Crew catch the imposter: every crew member +1 · Imposter survives the vote: +3 ·
Imposter is caught but guesses the secret word: +2

## Categories
12 packs, 514 words: Pakistani Hastiyan, Indian Hastiyan, Cricket, Pakistani Khanay,
Shehar aur Jagahen, Filmein, Dramay, Roz Marra ki Cheezain, Pakistani Shadi, Khel,
Peshay, Jaanwar.

## Tech
Single `index.html` — no build step, no dependencies beyond Google Fonts.
Player names and settings persist in `localStorage`.

## Not yet built
Online multiplayer (separate phones, room codes). That needs a real backend —
see the notes in the session that created this.
