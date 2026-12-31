"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");

const PORT = Number(process.env.PORT) || 4173;
const ROOT = __dirname;

const MAX_PLAYERS = 8;
const MAX_PHOTOS_PER_PLAYER = 3;
const MAX_TOTAL_PHOTOS = 16;
const CAPTION_MAX = 90;
const NAME_MAX = 16;
const MAX_BODY = 7 * 1024 * 1024;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const ROOM_TTL = 1000 * 60 * 60 * 3;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PLAYER_COLORS = [
  "#FFD23F", "#FF5B4D", "#3DDC97", "#78E3FF",
  "#FF7AC6", "#9D8CFF", "#FF9F1C", "#A7E26B"
];

const rooms = new Map();

/* ---------------------------------------------------------
   Small helpers
   --------------------------------------------------------- */

function now() {
  return Date.now();
}

function randomToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString("hex");
}

function makeId(prefix) {
  return `${prefix}_${crypto.randomBytes(8).toString("hex")}`;
}

function makeRoomCode() {
  for (let attempt = 0; attempt < 200; attempt++) {
    let code = "";
    for (let i = 0; i < 4; i++) {
      code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) return code;
  }
  throw fail(500, "Could not allocate a room code. Try again.");
}

function fail(status, message) {
  const err = new Error(message);
  err.status = status;
  throw err;
}

function cleanName(raw) {
  return String(raw || "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX);
}

function cleanCaption(raw) {
  return String(raw || "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, CAPTION_MAX);
}

function normalizeCode(raw) {
  return String(raw || "").trim().toUpperCase();
}

function nextPowerOfTwo(n) {
  let p = 2;
  while (p < n) p *= 2;
  return p;
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store"
  });
  res.end(body);
}

/* ---------------------------------------------------------
   Request body + static files
   --------------------------------------------------------- */

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let done = false;
    const chunks = [];
    req.on("data", (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        done = true;
        reject(fail(413, "That upload is too large. Try a smaller photo."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (done) return;
      done = true;
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(fail(400, "Invalid request body."));
      }
    });
    req.on("error", (err) => {
      if (done) return;
      done = true;
      reject(err);
    });
  });
}

const PUBLIC_FILES = new Map([
  ["/", "index.html"],
  ["/index.html", "index.html"],
  ["/host", "index.html"],
  ["/play", "play.html"],
  ["/play.html", "play.html"],
  ["/styles.css", "styles.css"],
  ["/player.css", "player.css"],
  ["/shared.js", "shared.js"],
  ["/host.js", "host.js"],
  ["/player.js", "player.js"],
  ["/favicon.svg", "favicon.svg"]
]);

const FILE_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml"
};

function serveStatic(res, pathname) {
  const filename = PUBLIC_FILES.get(pathname);
  if (!filename) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  const full = path.join(ROOT, filename);
  fs.readFile(full, (err, buf) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, {
      "Content-Type": FILE_TYPES[ext] || "application/octet-stream",
      "Content-Length": buf.length,
      "Cache-Control": "no-cache"
    });
    res.end(buf);
  });
}

function lanAddresses() {
  const result = [];
  try {
    const nets = os.networkInterfaces();
    for (const entries of Object.values(nets)) {
      for (const net of entries || []) {
        if (net.family === "IPv4" && !net.internal && net.address) result.push(net.address);
      }
    }
  } catch {}
  return result;
}

/* ---------------------------------------------------------
   Rooms
   --------------------------------------------------------- */

function requireRoom(rawCode) {
  const code = normalizeCode(rawCode);
  const room = code ? rooms.get(code) : null;
  if (!room) fail(404, "That room doesn’t exist anymore.");
  return room;
}

function requireHost(room, token) {
  if (!token || token !== room.hostToken) fail(403, "Host authorization failed.");
}

function requirePlayer(room, body) {
  const player = room.players.find((p) => p.id === body.playerId);
  if (!player || body.token !== player.token) fail(403, "You’re not in this room anymore.");
  return player;
}

function pickColor(room) {
  const used = new Set(room.players.map((p) => p.color));
  return PLAYER_COLORS.find((c) => !used.has(c)) || PLAYER_COLORS[room.players.length % PLAYER_COLORS.length];
}

function roomTotals(room) {
  const photoCount = Object.keys(room.photos).length;
  return {
    photoCount,
    playerCount: room.players.length,
    readyCount: room.players.filter((p) => p.ready).length,
    lockedCount: room.players.filter((p) => p.locked).length,
    uploadedPlayers: room.players.filter((p) => p.photos.length > 0).length,
    connectedPlayers: room.players.filter((p) => p.connected).length
  };
}

function allReady(room) {
  return room.players.length >= 2 && room.players.every((p) => p.ready);
}

function allHavePhoto(room) {
  return room.players.length >= 2 && room.players.every((p) => p.photos.length > 0);
}

function autoBuildIfReady(room) {
  if (room.phase !== "upload") return false;
  const total = Object.keys(room.photos).length;
  const everyoneLocked = room.players.length >= 2 && room.players.every((p) => p.locked && p.photos.length > 0);
  if (everyoneLocked && total >= 2) {
    buildBracket(room);
    return true;
  }
  return false;
}

function makeRoom() {
  const code = makeRoomCode();
  const room = {
    code,
    hostToken: randomToken(),
    phase: "lobby",
    players: [],
    photos: {},
    bracket: null,
    current: null,
    championPhotoId: null,
    clients: new Set(),
    hostConnected: false,
    createdAt: now(),
    updatedAt: now()
  };
  rooms.set(code, room);
  return room;
}

function resetToLobby(room) {
  room.phase = "lobby";
  room.photos = {};
  room.bracket = null;
  room.current = null;
  room.championPhotoId = null;
  for (const p of room.players) {
    p.ready = false;
    p.locked = false;
    p.photos = [];
  }
}

/* ---------------------------------------------------------
   Bracket logic
   --------------------------------------------------------- */

function propagateWinnerRounds(rounds, roundIndex, matchIndex, winnerPhotoId) {
  const nextRound = rounds[roundIndex + 1];
  if (!nextRound) return;
  const target = nextRound[Math.floor(matchIndex / 2)];
  if (!target) return;
  if (matchIndex % 2 === 0) target.a = winnerPhotoId;
  else target.b = winnerPhotoId;
}

function buildBracket(room) {
  const photoIds = shuffleInPlace(room.players.flatMap((p) => [...p.photos]));
  const n = photoIds.length;
  const size = nextPowerOfTwo(n);
  const byes = size - n;

  const rounds = [];
  let matchCount = size / 2;
  let roundIndex = 0;
  while (matchCount >= 1) {
    const matches = [];
    for (let i = 0; i < matchCount; i++) {
      matches.push({
        id: `${roundIndex}-${i}`,
        roundIndex,
        index: i,
        a: null,
        b: null,
        votes: {},
        winner: null,
        winnerSide: null,
        tiebreak: false,
        status: "pending"
      });
    }
    rounds.push(matches);
    matchCount = Math.floor(matchCount / 2);
    roundIndex++;
  }

  const first = rounds[0];
  let cursor = 0;
  for (let i = 0; i < first.length; i++) {
    if (i < byes) {
      first[i].a = photoIds[cursor++];
      first[i].b = null;
      first[i].status = "bye";
      first[i].winner = first[i].a;
      first[i].winnerSide = "a";
    } else {
      first[i].a = photoIds[cursor++];
      first[i].b = photoIds[cursor++];
    }
  }
  for (const match of first) {
    if (match.status === "bye") {
      propagateWinnerRounds(rounds, 0, match.index, match.winner);
    }
  }

  room.bracket = { size, rounds, totalVotes: 0, createdAt: now() };
  room.current = null;
  room.championPhotoId = null;
  const nextMatch = getNextPlayable(room);
  if (nextMatch) startMatch(room, nextMatch.roundIndex, nextMatch.matchIndex);
  else room.phase = "champion";
}

function getNextPlayable(room) {
  if (!room.bracket) return null;
  const rounds = room.bracket.rounds;
  for (let r = 0; r < rounds.length; r++) {
    for (let i = 0; i < rounds[r].length; i++) {
      const m = rounds[r][i];
      if (m.status === "pending" && m.a && m.b) {
        return { roundIndex: r, matchIndex: i, match: m };
      }
    }
  }
  return null;
}

function startMatch(room, roundIndex, matchIndex) {
  const match = room.bracket?.rounds?.[roundIndex]?.[matchIndex];
  if (!match) return false;
  match.votes = {};
  match.winner = null;
  match.winnerSide = null;
  match.tiebreak = false;
  room.phase = "match";
  room.current = { roundIndex, matchIndex };
  return true;
}

function getCurrentMatch(room) {
  if (!room.bracket || !room.current) return null;
  return room.bracket.rounds[room.current.roundIndex]?.[room.current.matchIndex] || null;
}

function getMatchCounts(match) {
  let a = 0;
  let b = 0;
  for (const side of Object.values(match.votes || {})) {
    if (side === "a") a++;
    else if (side === "b") b++;
  }
  return { a, b, total: a + b };
}

function getEligiblePlayers(room, match) {
  const photoA = room.photos[match.a];
  const photoB = room.photos[match.b];
  if (!photoA || !photoB) return [];
  // With only two players, both photos would belong to the only voters, so
  // everyone gets to vote for their favorite. With 3+ players, anyone in the
  // matchup sits the vote out.
  if (room.players.length <= 2) return [...room.players];
  return room.players.filter((p) => p.id !== photoA.ownerId && p.id !== photoB.ownerId);
}

/* ---------------------------------------------------------
   Serialization + SSE
   --------------------------------------------------------- */

function serializeRoom(room) {
  const photos = {};
  for (const [id, photo] of Object.entries(room.photos)) {
    photos[id] = {
      id,
      ownerId: photo.ownerId,
      ownerName: photo.ownerName,
      caption: photo.caption,
      url: `/api/image/${room.code}/${id}`
    };
  }

  const players = room.players.map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    connected: p.connected,
    ready: p.ready,
    locked: p.locked,
    photoIds: [...p.photos]
  }));

  let bracket = null;
  if (room.bracket) {
    bracket = {
      size: room.bracket.size,
      totalVotes: room.bracket.totalVotes || 0,
      rounds: room.bracket.rounds.map((round) =>
        round.map((m) => ({
          id: m.id,
          roundIndex: m.roundIndex,
          index: m.index,
          a: m.a,
          b: m.b,
          votes: { ...m.votes },
          winner: m.winner,
          winnerSide: m.winnerSide,
          tiebreak: m.tiebreak,
          status: m.status
        }))
      )
    };
  }

  let currentMatch = null;
  if (room.current) {
    const m = getCurrentMatch(room);
    if (m) {
      currentMatch = {
        roundIndex: room.current.roundIndex,
        matchIndex: room.current.matchIndex,
        id: m.id,
        a: m.a,
        b: m.b,
        votes: { ...m.votes },
        winner: m.winner,
        winnerSide: m.winnerSide,
        tiebreak: m.tiebreak,
        status: m.status
      };
    }
  }

  return {
    code: room.code,
    phase: room.phase,
    players,
    photos,
    bracket,
    current: room.current ? { ...room.current } : null,
    currentMatch,
    championPhotoId: room.championPhotoId || null,
    hostConnected: !!room.hostConnected,
    totals: roomTotals(room),
    limits: {
      maxPlayers: MAX_PLAYERS,
      maxPhotosPerPlayer: MAX_PHOTOS_PER_PLAYER,
      maxTotalPhotos: MAX_TOTAL_PHOTOS,
      captionMax: CAPTION_MAX
    },
    updatedAt: room.updatedAt
  };
}

function sendEvent(res, event, payload) {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  } catch {}
}

function broadcast(room) {
  room.updatedAt = now();
  const payload = JSON.stringify(serializeRoom(room));
  for (const client of [...room.clients]) {
    try {
      client.res.write(`event: state\ndata: ${payload}\n\n`);
    } catch {
      room.clients.delete(client);
    }
  }
}

function closeRoom(room) {
  for (const client of [...room.clients]) {
    try {
      sendEvent(client.res, "closed", { reason: "The host ended the room." });
      client.res.end();
    } catch {}
    room.clients.delete(client);
  }
  rooms.delete(room.code);
}

function handleEvents(req, res, url) {
  const room = rooms.get(normalizeCode(url.searchParams.get("code")));
  if (!room) return json(res, 404, { error: "Room not found." });

  const role = url.searchParams.get("role");
  let player = null;
  if (role === "host") {
    if (url.searchParams.get("token") !== room.hostToken) {
      return json(res, 403, { error: "Host authorization failed." });
    }
    room.hostConnected = true;
  } else if (role === "player") {
    const id = url.searchParams.get("playerId");
    const token = url.searchParams.get("token");
    player = room.players.find((p) => p.id === id);
    if (!player || player.token !== token) {
      return json(res, 403, { error: "Player not found in this room." });
    }
    player.connected = true;
  } else {
    return json(res, 400, { error: "Unknown event stream role." });
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no"
  });
  res.write("retry: 1500\n\n");

  const client = { res, role, playerId: player ? player.id : null };
  room.clients.add(client);

  const heartbeat = setInterval(() => {
    try {
      res.write(": ping\n\n");
    } catch {}
  }, 15000);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    clearInterval(heartbeat);
    room.clients.delete(client);
    if (rooms.get(room.code) !== room) return;
    if (role === "host") {
      room.hostConnected = Array.from(room.clients).some((c) => c.role === "host");
    } else if (player) {
      player.connected = Array.from(room.clients).some((c) => c.playerId === player.id);
    }
    broadcast(room);
  };

  req.on("close", cleanup);
  req.on("error", cleanup);

  broadcast(room);
}

/* ---------------------------------------------------------
   API actions
   --------------------------------------------------------- */

const actions = {
  "create-room"(body) {
    const room = makeRoom();
    return { code: room.code, hostToken: room.hostToken };
  },

  join(body) {
    const room = requireRoom(body.code);
    if (room.phase !== "lobby") fail(409, "That game has already started. Ask the host for a fresh room.");
    if (room.players.length >= MAX_PLAYERS) fail(409, "That room is full (8 players max).");
    const name = cleanName(body.name);
    if (!name) fail(400, "Enter a name first.");
    if (room.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      fail(409, "That name is already taken. Try another.");
    }
    const player = {
      id: makeId("p"),
      token: randomToken(),
      name,
      color: pickColor(room),
      connected: false,
      ready: false,
      locked: false,
      photos: []
    };
    room.players.push(player);
    broadcast(room);
    return { code: room.code, playerId: player.id, token: player.token, name: player.name, color: player.color };
  },

  "player/ready"(body) {
    const room = requireRoom(body.code);
    const player = requirePlayer(room, body);
    if (room.phase !== "lobby") fail(409, "The lobby is already closed.");
    player.ready = !!body.ready;
    broadcast(room);
    return { ok: true };
  },

  "player/leave"(body) {
    const room = requireRoom(body.code);
    const player = requirePlayer(room, body);
    if (room.phase !== "lobby") fail(409, "You can’t leave mid-game.");
    room.players = room.players.filter((p) => p.id !== player.id);
    broadcast(room);
    return { ok: true };
  },

  "host/kick"(body) {
    const room = requireRoom(body.code);
    requireHost(room, body.hostToken);
    if (room.phase !== "lobby") fail(409, "Players can only be removed in the lobby.");
    const target = room.players.find((p) => p.id === body.playerId);
    if (!target) fail(404, "Player not found.");
    room.players = room.players.filter((p) => p.id !== target.id);
    broadcast(room);
    return { ok: true };
  },

  "host/start-uploads"(body) {
    const room = requireRoom(body.code);
    requireHost(room, body.hostToken);
    if (room.phase !== "lobby") fail(409, "The game is already past the lobby.");
    if (room.players.length < 2) fail(409, "You need at least 2 players to start.");
    if (!allReady(room)) fail(409, "Everyone needs to be ready first.");
    room.phase = "upload";
    room.photos = {};
    room.bracket = null;
    room.current = null;
    room.championPhotoId = null;
    for (const p of room.players) {
      p.photos = [];
      p.locked = false;
    }
    broadcast(room);
    return { ok: true };
  },

  "player/upload"(body) {
    const room = requireRoom(body.code);
    const player = requirePlayer(room, body);
    if (room.phase !== "upload") fail(409, "Photo uploads aren’t open right now.");
    if (player.locked) fail(409, "Your photos are locked. Unlock them to make changes.");
    if (player.photos.length >= MAX_PHOTOS_PER_PLAYER) fail(409, `You can upload up to ${MAX_PHOTOS_PER_PLAYER} photos.`);
    if (Object.keys(room.photos).length >= MAX_TOTAL_PHOTOS) fail(409, "The photo wall is full (16 photos max).");

    const caption = cleanCaption(body.caption);
    if (!caption) fail(400, "Give your photo a caption first.");

    const dataUrl = String(body.imageDataUrl || "");
    const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) fail(400, "Please choose a PNG, JPG, WebP or GIF image.");
    const mime = match[1];
    const buffer = Buffer.from(match[2], "base64");
    if (!buffer.length) fail(400, "That image file is empty.");
    if (buffer.length > MAX_IMAGE_BYTES) fail(413, "That image is too large. Try a smaller photo.");

    const photoId = makeId("ph");
    room.photos[photoId] = {
      id: photoId,
      ownerId: player.id,
      ownerName: player.name,
      caption,
      mime,
      data: buffer,
      createdAt: now()
    };
    player.photos.push(photoId);
    player.locked = false;
    broadcast(room);
    return { ok: true, photoId };
  },

  "player/remove-photo"(body) {
    const room = requireRoom(body.code);
    const player = requirePlayer(room, body);
    if (room.phase !== "upload") fail(409, "Uploads are closed.");
    if (player.locked) fail(409, "Unlock your photos to make changes.");
    const photoId = String(body.photoId || "");
    if (!player.photos.includes(photoId)) fail(404, "That photo isn’t yours.");
    player.photos = player.photos.filter((id) => id !== photoId);
    delete room.photos[photoId];
    broadcast(room);
    return { ok: true };
  },

  "player/lock"(body) {
    const room = requireRoom(body.code);
    const player = requirePlayer(room, body);
    if (room.phase !== "upload") fail(409, "Uploads are closed.");
    if (body.locked) {
      if (player.photos.length < 1) fail(409, "Add at least one photo before locking in.");
      player.locked = true;
      autoBuildIfReady(room);
      broadcast(room);
    } else {
      player.locked = false;
      broadcast(room);
    }
    return { ok: true, phase: room.phase };
  },

  "host/build-bracket"(body) {
    const room = requireRoom(body.code);
    requireHost(room, body.hostToken);
    if (room.phase !== "upload") fail(409, "The game isn’t in the upload phase.");
    if (room.players.length < 2) fail(409, "At least 2 players are needed.");
    if (!allHavePhoto(room)) fail(409, "Every player needs at least one photo before the bracket can be built.");
    if (Object.keys(room.photos).length < 2) fail(409, "At least 2 photos are needed.");
    buildBracket(room);
    broadcast(room);
    return { ok: true };
  },

  "host/start-match"(body) {
    const room = requireRoom(body.code);
    requireHost(room, body.hostToken);
    if (room.phase !== "bracket") fail(409, "The bracket isn’t ready for a match right now.");
    let roundIndex = Number(body.roundIndex);
    let matchIndex = Number(body.matchIndex);
    if (!Number.isInteger(roundIndex) || !Number.isInteger(matchIndex)) {
      const next = getNextPlayable(room);
      if (!next) fail(409, "There are no matches left to play.");
      roundIndex = next.roundIndex;
      matchIndex = next.matchIndex;
    }
    const match = room.bracket?.rounds?.[roundIndex]?.[matchIndex];
    if (!match) fail(404, "That match doesn’t exist.");
    if (match.status !== "pending" || !match.a || !match.b) fail(409, "That match isn’t ready to play yet.");
    match.votes = {};
    match.winner = null;
    match.winnerSide = null;
    match.tiebreak = false;
    room.phase = "match";
    room.current = { roundIndex, matchIndex };
    broadcast(room);
    return { ok: true, roundIndex, matchIndex };
  },

  "host/cancel-match"(body) {
    const room = requireRoom(body.code);
    requireHost(room, body.hostToken);
    if (room.phase !== "match") fail(409, "No match is in progress.");
    const match = getCurrentMatch(room);
    if (!match || match.status === "done") fail(409, "This match has already been decided.");
    match.votes = {};
    broadcast(room);
    return { ok: true };
  },

  "player/vote"(body) {
    const room = requireRoom(body.code);
    const player = requirePlayer(room, body);
    if (room.phase !== "match") fail(409, "Voting isn’t open right now.");
    const match = getCurrentMatch(room);
    if (!match || match.status !== "pending") fail(409, "This match is already over.");
    const side = body.side === "a" ? "a" : body.side === "b" ? "b" : null;
    if (!side) fail(400, "Pick a photo first.");
    const photoA = room.photos[match.a];
    const photoB = room.photos[match.b];
    if (!photoA || !photoB) fail(409, "Those photos are no longer available.");
    if (room.players.length > 2 && (player.id === photoA.ownerId || player.id === photoB.ownerId)) {
      fail(403, "Players in a matchup sit out that vote.");
    }
    match.votes[player.id] = side;
    broadcast(room);
    return { ok: true, side };
  },

  "host/reveal"(body) {
    const room = requireRoom(body.code);
    requireHost(room, body.hostToken);
    if (room.phase !== "match") fail(409, "No match is in progress.");
    const match = getCurrentMatch(room);
    if (!match) fail(409, "No match is in progress.");
    if (match.status !== "pending") fail(409, "This match has already been revealed.");
    const counts = getMatchCounts(match);
    if (counts.total === 0) fail(409, "Nobody has voted yet.");
    const eligible = getEligiblePlayers(room, match);
    const waiting = eligible.filter((p) => p.connected && !match.votes[p.id]);
    if (!body.force && waiting.length > 0) {
      fail(409, `Still waiting on ${waiting.length} player${waiting.length === 1 ? "" : "s"}.`);
    }

    const tiebreak = counts.a === counts.b;
    const winnerSide = tiebreak
      ? (crypto.randomInt(0, 2) === 0 ? "a" : "b")
      : (counts.a > counts.b ? "a" : "b");
    match.winnerSide = winnerSide;
    match.winner = winnerSide === "a" ? match.a : match.b;
    match.tiebreak = tiebreak;
    match.status = "done";
    room.bracket.totalVotes = (room.bracket.totalVotes || 0) + counts.total;
    propagateWinnerRounds(room.bracket.rounds, room.current.roundIndex, room.current.matchIndex, match.winner);
    broadcast(room);
    return { ok: true, winnerSide, tiebreak };
  },

  "host/next"(body) {
    const room = requireRoom(body.code);
    requireHost(room, body.hostToken);
    if (room.phase !== "match") fail(409, "No match is active.");
    const match = getCurrentMatch(room);
    if (!match || match.status !== "done") fail(409, "Reveal the winner first.");

    const next = getNextPlayable(room);
    if (!next) {
      room.championPhotoId = match.winner || room.bracket.rounds[room.bracket.rounds.length - 1][0].winner;
      room.phase = "champion";
      room.current = null;
      broadcast(room);
      return { ok: true, phase: room.phase };
    }

    startMatch(room, next.roundIndex, next.matchIndex);
    broadcast(room);
    return { ok: true, phase: room.phase };
  },

  "host/back-to-lobby"(body) {
    const room = requireRoom(body.code);
    requireHost(room, body.hostToken);
    resetToLobby(room);
    broadcast(room);
    return { ok: true };
  },

  "host/close-room"(body) {
    const room = requireRoom(body.code);
    requireHost(room, body.hostToken);
    closeRoom(room);
    return { ok: true };
  }
};

/* ---------------------------------------------------------
   Image serving
   --------------------------------------------------------- */

function handleImage(res, pathname) {
  const match = /^\/api\/image\/([A-Z0-9]{4})\/([A-Za-z0-9_-]+)$/.exec(pathname);
  if (!match) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  const room = rooms.get(match[1]);
  const photo = room?.photos?.[match[2]];
  if (!photo) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  res.writeHead(200, {
    "Content-Type": photo.mime,
    "Content-Length": photo.data.length,
    "Cache-Control": "public, max-age=3600, immutable"
  });
  res.end(photo.data);
}

/* ---------------------------------------------------------
   HTTP server
   --------------------------------------------------------- */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;

  try {
    if (req.method === "GET" && pathname === "/api/info") {
      return json(res, 200, { port: PORT, addresses: lanAddresses() });
    }
    if (req.method === "GET" && pathname === "/api/events") {
      return handleEvents(req, res, url);
    }
    if (req.method === "GET" && pathname.startsWith("/api/image/")) {
      return handleImage(res, pathname);
    }
    if (req.method === "POST" && pathname.startsWith("/api/")) {
      const body = await readJson(req);
      const action = actions[pathname.slice(5)];
      if (!action) return json(res, 404, { error: "Unknown API action." });
      const result = await action(body, req, res);
      if (res.writableEnded) return;
      return json(res, 200, result);
    }
    if (req.method === "GET") {
      return serveStatic(res, pathname);
    }
    return json(res, 405, { error: "Method not allowed." });
  } catch (err) {
    const status = err.status || 500;
    if (!err.status) console.error("[snap-clash]", err);
    if (res.headersSent) {
      try { res.end(); } catch {}
    } else {
      json(res, status, { error: err.status ? err.message : "Something went wrong on the server." });
    }
  }
});

setInterval(() => {
  const cutoff = now() - ROOM_TTL;
  for (const room of [...rooms.values()]) {
    if (room.clients.size === 0 && room.updatedAt < cutoff) closeRoom(room);
  }
}, 1000 * 60 * 10).unref();

server.listen(PORT, "0.0.0.0", () => {
  const addresses = lanAddresses();
  console.log("");
  console.log("  SNAP CLASH is live!");
  console.log(`  Host screen:  http://localhost:${PORT}`);
  for (const ip of addresses) {
    console.log(`  Phones join:  http://${ip}:${PORT}/play`);
  }
  console.log("");
});
