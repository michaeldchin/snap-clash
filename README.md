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

## Host on a NAS with Cloudflare Tunnel

`Dockerfile` and `compose.yaml` are included for NAS hosts such as UGREEN UGOS.
The image has no npm dependencies and runs the zero-dependency Node server.

1. Clone or copy this folder onto the NAS, for example
   `/volume1/docker/snap-clash`.
2. Start the container:

   ```bash
   docker compose up -d --build
   ```

   (Or pull the image built by GitHub Actions: `docker compose pull && docker compose up -d`.)

   It listens on port `4173`. Verify locally with `http://<nas-lan-ip>:4173`.
   To change the published port:
   `SNAP_CLASH_PORT=8080 docker compose up -d`.
3. Add a Public Hostname to your existing cloudflared tunnel:
   - **If cloudflared runs directly on the NAS** (or with host networking):
     service `HTTP` → `localhost:4173`
   - **If cloudflared is a Docker container on a bridge network**:
     service `HTTP` → `<nas-lan-ip>:4173`

   Or in `config.yml`:

   ```yaml
   ingress:
     - hostname: clash.example.com
       service: http://localhost:4173
     - service: http_status:404
   ```

4. Open the host screen at **`https://clash.example.com`**, not the LAN IP. The
   join link in the lobby is built from the host page's origin, so phones get
   `https://clash.example.com/play?code=XXXX` and can join from anywhere.

The server's event stream already sets `Cache-Control: no-transform` and
`X-Accel-Buffering: no`, and sends a heartbeat every 15 seconds, so it works
behind Cloudflare's proxy without special streaming settings.

Notes:

- Rooms and photos live in memory. Restarting or redeploying the container ends
  active rooms.
- If you enable **Cloudflare Access** on the hostname, every phone must complete
  the Access login before joining. For a friction-free party, disable Access for
  the game hostname or bypass `/play` and `/api`.
- Photos are capped at 4 MB each, well under Cloudflare's request body limit.
- The published port is only needed for LAN play or for a cloudflared container
  on a bridge network; remove `ports` if cloudflared shares the NAS network.

## Deploy from GitHub Actions

`.github/workflows/deploy.yml` builds the image on every push and pull request.
On pushes to `main` (or a manual **workflow_dispatch**) it also:

1. Pushes `ghcr.io/michaeldchin/snap-clash:latest` and a commit-SHA tag to GitHub
   Container Registry.
2. Optionally deploys to the NAS over SSH when repository secrets are set.

Add these under **Settings → Secrets and variables → Actions** to enable the
SSH deploy job:

| Secret | Required | Purpose |
| --- | --- | --- |
| `NAS_HOST` | yes | SSH host/IP for the NAS reachable from GitHub runners |
| `NAS_USER` | yes | SSH user |
| `NAS_SSH_KEY` | yes | Private key whose public key is authorized on the NAS |
| `NAS_PATH` | yes | Directory containing `compose.yaml`, e.g. `/volume1/docker/snap-clash` |
| `NAS_PORT` | no | SSH port (default `22`) |

The deploy command is `docker compose pull && docker compose up -d
--remove-orphans`. If the secrets are unset, the workflow still publishes the
image and skips the deploy step.

`compose.yaml` uses `ghcr.io/michaeldchin/snap-clash:latest` by default. If the
GHCR package is private, either make it public (GitHub → **Packages** →
`snap-clash` → **Package settings** → **Change visibility** → **Public**) or log
in once on the NAS with `docker login ghcr.io -u michaeldchin` using a PAT with
`read:packages`. Override the image with `SNAP_CLASH_IMAGE=...` if needed.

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
   automatically when the photo count isn’t a power of two. There is no bracket
   overview screen: the first 1v1 starts immediately, and every photo stays
   hidden until its matchup presents it.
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
| `index.html` / `styles.css` / `host.js` | Host big-screen UI: landing, lobby, hidden upload wall, live 1v1 match, result overlay, champion |
| `play.html` / `player.css` / `player.js` | Phone controller UI: join, lobby, upload composer, waiting screen, voting, champion |
| `favicon.svg` | Game logo |
| `Dockerfile` / `compose.yaml` | Container image and NAS deployment |
| `.github/workflows/deploy.yml` | GitHub Actions: build/push GHCR image and optional SSH deploy |

## Notes

The server speaks plain HTTP and keeps all state in memory. Putting it behind a
Cloudflare Tunnel adds HTTPS, but for a long-lived public deployment you’d still
want persistent storage, room limits, and origin/rate-limit hardening.
