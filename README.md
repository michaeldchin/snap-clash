# Snap Clash

A Jackbox-style party game for **2–8 players** on the same Wi-Fi.

Everyone joins from their phone, uploads photos with captions, and those photos
head into a randomized head-to-head bracket. Players vote on their phones while
the host screen runs the big show — live tallies, winner reveals, confetti, and
sound effects included.

## Run it

Requires **Node.js 18+**. There are no npm dependencies and no build step.

```bash
npm start
# or: node server.js
```

Then:

- **Host screen (big screen):** `http://localhost:4173`
- **Phone controllers:** the server prints a LAN URL like
  `http://192.168.x.x:4173/play` — open that on phones connected to the same Wi-Fi.
  The host lobby also shows the room code and a copyable join link.

Use a different port with `PORT=8080 npm start`.

## How to play

1. **Create a room** on the host screen. A 4-letter room code appears.
2. **Players join** at `/play`, enter the room code (usually prefilled by the link)
   and their name.
3. **Ready up** — everyone taps “I'm ready” in the lobby. The host can start the
   upload phase once at least 2 players are in and all are ready.
4. **Upload photos** — each player uploads 1–3 photos with a caption (up to 90
   characters). Photos are resized/compressed in the browser before upload.
   Players can remove photos until they lock in.
5. **Bracket time** — when the last player locks in, the server shuffles all
   photos into a randomized single-elimination bracket. Byes are added
   automatically when the photo count isn’t a power of two.
6. **Vote** — the host runs each matchup on the big screen. Players pick a
   winner from their phones:
   - With **3+ players**, anyone whose photo is in the current matchup sits that
     vote out; everyone else can pick either photo.
   - With **2 players**, both players can vote for either photo (including their
     own) so every matchup can be decided.
   - Players can change their pick until the host reveals the result.
7. **Reveal** — the host reveals the winner (or a coin-flip tiebreak on a dead
   heat). The bracket advances automatically.
8. **Champion** — the last photo standing gets the Hall of Fame screen. The host
   can go back to the lobby for a rematch or end the room.

## Limits & details

- Up to **8 players** and **16 photos** per room, **3 photos** per player.
- Refreshing the host or player page reconnects to the same room automatically.
- Sound effects and music are synthesized with the Web Audio API; the mute toggle
  is remembered in `localStorage`.
- Rooms and photos live in memory on the server and expire after 3 hours of
  inactivity. Restarting the server clears everything.
- Images are stored in memory and served from `/api/image/<room>/<photo>`; only
  that player's session token can remove their own photos.

## Project layout

| File | Role |
| --- | --- |
| `server.js` | Zero-dependency HTTP + Server-Sent Events server; rooms, uploads, bracket engine, voting, image serving |
| `shared.js` | Shared browser helpers: API wrapper, image compression, Web Audio sound engine, confetti, bracket utilities |
| `index.html` / `styles.css` / `host.js` | Host big-screen UI: landing, lobby, upload wall, bracket, live match, result overlay, champion |
| `play.html` / `player.css` / `player.js` | Phone controller UI: join, lobby, upload composer, waiting screen, voting, champion |
| `favicon.svg` | Game logo |

## Notes

This is designed for local/LAN party play: it serves plain HTTP and keeps all
state in memory. For public internet play you’d want to add HTTPS, persistent
storage, and proper origin/rate-limit hardening.
