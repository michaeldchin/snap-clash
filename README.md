# Snap Clash

A head-to-head photo bracket party game — presented as a single-screen, pass-and-play show. Upload photos with captions, then run the bracket on the big screen while the crowd votes and every photo is revealed for the first time in its matchup.

Built with plain HTML, CSS, and JavaScript. No build step, no dependencies, no backend.

## Run it

Open `index.html` directly in a modern browser, or serve the folder locally:

```bash
python3 -m http.server 4173
# then visit http://localhost:4173
```

There are no demo photos. Add your own photos in setup; the app ships with an empty photo list.

## Game modes

Selected from a dropdown in setup:

- **Caption Lock** — each photo keeps the caption it was submitted with.
- **Caption Remix** — captions are randomly shuffled onto different photos when the bracket is built.
- **No captions** — captions are hidden during the show; photos compete on their own.

## How a show works

1. **Add photos** — add 2–16 photos by clicking, dragging and dropping, or pasting an image. Each needs a caption and can have an optional author name. Setup lists only captions and authors; photos stay hidden. Images are compressed in the browser and saved locally.
2. **Pick a mode** — Caption Lock, Caption Remix, or No captions.
3. **Start the show** — a seeded, single-elimination bracket is generated automatically. Non-power-of-two lineups get first-round byes. Upcoming matchups show "Secret contender" instead of photos or captions, so every image is a surprise reveal when its match begins.
4. **Vote in each matchup** — the crowd taps a photo or uses the keyboard. Every tap is one vote. The host locks in the result; ties are settled by a coin flip.
5. **Crown the champion** — the winner gets a champion screen with stats, a downloadable winner card PNG, and a rematch button.

## Controls

| Action | Control |
| --- | --- |
| Vote for top/left contender | Click / tap the card, `A`, or `←` |
| Vote for bottom/right contender | Click / tap the card, `D`, or `→` |
| Lock in the current matchup | `Enter`, or the **Lock in the winner** button |
| Continue after a winner is revealed | `Enter` or the result button |
| Exit a match back to the bracket | `Esc`, or **Bracket** |
| Toggle sound | Speaker button in the header |
| Enter / exit fullscreen | Fullscreen button in the header during the show |

## Presentation & sound

- Fullscreen-friendly bracket and matchup screens.
- Hidden contenders until match time, live vote tug-of-war, winner reveal, champion confetti.
- Web Audio sound effects — all synthesized in the browser, no audio files.
- Sound preference, mode, and photos persist between visits (IndexedDB with a localStorage fallback).

## Files

```
index.html      Markup and screens
styles.css      Visual design, responsive layouts, animations
app.js          Game state, bracket engine, uploads, sound, confetti, share card
favicon.svg     App icon
```

## Notes

- Everything runs client-side. Photos are stored in this browser only and are never uploaded.
- Designed for a shared screen (laptop/TV) with the crowd voting in the room. On phones, the matchup cards stack vertically for easier tapping.
- The only optional network request is the Google Fonts stylesheet; system fallbacks are used if it is unavailable.
