/* =========================================================
   SNAP CLASH — host screen controller
   ========================================================= */
(() => {
  "use strict";

  const Snap = window.Snap;
  const SESSION_KEY = "snap-clash-host-session";

  const $ = (sel) => document.querySelector(sel);

  const els = {
    hostBtn: $("#host-btn"),
    soundBtn: $("#sound-btn"),
    soundIcon: $("#sound-icon"),
    fullscreenBtn: $("#fullscreen-btn"),
    roomChip: $("#room-chip"),
    roomChipCode: $("#room-chip-code"),
    connPill: $("#conn-pill"),

    lobbyTopmeta: $("#lobby-topmeta"),
    lobbyCode: $("#lobby-code"),
    joinUrl: $("#join-url"),
    joinBase: $("#join-base"),
    copyLinkBtn: $("#copy-link-btn"),
    lobbyTitle: $("#lobby-title"),
    lobbySub: $("#lobby-sub"),
    readyCount: $("#ready-count"),
    lobbyPlayers: $("#lobby-players"),
    lobbyHint: $("#lobby-hint"),
    startUploadsBtn: $("#start-uploads-btn"),

    uploadTopmeta: $("#upload-topmeta"),
    uploadLockCount: $("#upload-lock-count"),
    uploadPhotoCount: $("#upload-photo-count"),
    uploadPlayers: $("#upload-players"),
    uploadGallery: $("#upload-gallery"),
    uploadHintTitle: $("#upload-hint-title"),
    uploadHintSub: $("#upload-hint-sub"),
    buildBracketBtn: $("#build-bracket-btn"),

    bracketMeta: $("#bracket-meta"),
    bracketHeading: $("#bracket-heading"),
    bracketSub: $("#bracket-sub"),
    bracketRoster: $("#bracket-roster"),
    bracketWrap: $("#bracket-wrap"),
    bracketInner: $("#bracket-inner"),
    bracketProgress: $("#bracket-progress"),
    bracketUpnext: $("#bracket-upnext"),
    nextMatchBtn: $("#next-match-btn"),

    arena: $("#arena"),
    roundPill: $("#round-pill"),
    matchProgressLabel: $("#match-progress-label"),
    leftImg: $("#left-img"),
    rightImg: $("#right-img"),
    leftCaption: $("#left-caption"),
    rightCaption: $("#right-caption"),
    leftOwnerName: $("#left-owner-name"),
    rightOwnerName: $("#right-owner-name"),
    leftAvatar: $("#left-avatar"),
    rightAvatar: $("#right-avatar"),
    votesLeft: $("#votes-left"),
    votesRight: $("#votes-right"),
    tugTrack: $("#tug-track"),
    tugLeft: $("#tug-left"),
    tugRight: $("#tug-right"),
    voteStatus: $("#vote-status"),
    voterDots: $("#voter-dots"),
    revealBtn: $("#reveal-btn"),
    forceRevealBtn: $("#force-reveal-btn"),
    resultOverlay: $("#result-overlay"),
    resultImg: $("#result-img"),
    resultCaption: $("#result-caption"),
    resultOwner: $("#result-owner"),
    resultVotes: $("#result-votes"),
    resultTie: $("#result-tie"),
    resultNextBtn: $("#result-next-btn"),
    matchAnnouncer: $("#match-announcer"),

    champImg: $("#champ-img"),
    champCaption: $("#champ-caption"),
    champOwner: $("#champ-owner"),
    champWins: $("#champ-wins"),
    champVotes: $("#champ-votes"),
    champTotalVotes: $("#champ-total-votes"),
    champPhotos: $("#champ-photos"),
    backLobbyBtn: $("#back-lobby-btn"),
    endRoomBtn: $("#end-room-btn")
  };

  const screenEls = {
    landing: $("#screen-landing"),
    lobby: $("#screen-lobby"),
    upload: $("#screen-upload"),
    bracket: $("#screen-bracket"),
    match: $("#screen-match"),
    champion: $("#screen-champion")
  };

  let state = null;
  let es = null;
  let session = null;
  let info = null;
  let confetti = null;

  let lastPhase = null;
  let lastMatchKey = null;
  let lastChampionId = null;
  let shownResultKey = null;
  let bracketLineFrame = null;
  let connectTimer = null;
  let actionBusy = false;

  /* ---------------------------------------------------------
     Session + API helpers
     --------------------------------------------------------- */

  function loadSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.code === "string" && typeof parsed.hostToken === "string") return parsed;
    } catch {}
    return null;
  }

  function saveSession(next) {
    session = next;
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(next)); } catch {}
  }

  function clearSession() {
    session = null;
    try { sessionStorage.removeItem(SESSION_KEY); } catch {}
  }

  async function post(action, extra = {}) {
    if (!session) throw new Error("No active room.");
    return Snap.api(`/api/${action}`, {
      code: session.code,
      hostToken: session.hostToken,
      ...extra
    });
  }

  function reportError(err, fallback = "Something went wrong.") {
    Snap.toast(Snap.errorMessage(err, fallback), "warn");
    Snap.Sound.play("error");
  }

  function photoOwner(stateRef, photo) {
    if (!photo) return null;
    return stateRef.players.find((p) => p.id === photo.ownerId) || null;
  }

  function ownerColor(stateRef, photo) {
    const owner = photoOwner(stateRef, photo);
    return owner ? owner.color : "#FFD23F";
  }

  function getOriginForPlayers() {
    const hostname = location.hostname;
    const isLocal = !hostname || hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
    if (isLocal && info && Array.isArray(info.addresses) && info.addresses.length) {
      return `http://${info.addresses[0]}:${info.port}`;
    }
    return location.origin;
  }

  function buildJoinUrl(code) {
    return `${getOriginForPlayers()}/play?code=${code}`;
  }

  /* ---------------------------------------------------------
     Header + sound + fullscreen
     --------------------------------------------------------- */

  function updateSoundUI() {
    const muted = Snap.Sound.isMuted();
    els.soundBtn.classList.toggle("is-muted", muted);
    els.soundBtn.setAttribute("aria-pressed", muted ? "false" : "true");
    els.soundBtn.setAttribute("aria-label", muted ? "Unmute sound" : "Mute sound");
    els.soundBtn.title = muted ? "Unmute sound" : "Mute sound";
    const use = els.soundIcon.querySelector("use");
    if (use) use.setAttribute("href", muted ? "#i-mute" : "#i-sound");
  }

  function toggleSound() {
    const next = !Snap.Sound.isMuted();
    Snap.Sound.setMuted(next);
    updateSoundUI();
    if (!next) Snap.Sound.play("pop");
  }

  async function toggleFullscreen() {
    Snap.Sound.play("click");
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      else Snap.toast("Fullscreen isn’t supported in this browser.", "warn");
    } catch {
      Snap.toast("Fullscreen was blocked by the browser.", "warn");
    }
  }

  function showScreen(name) {
    Object.entries(screenEls).forEach(([key, section]) => {
      section.hidden = key !== name;
    });
    document.body.dataset.phase = name;
  }

  function resetToLanding() {
    if (es) {
      es.close();
      es = null;
    }
    if (connectTimer) {
      clearTimeout(connectTimer);
      connectTimer = null;
    }
    state = null;
    lastPhase = null;
    lastMatchKey = null;
    lastChampionId = null;
    shownResultKey = null;
    if (confetti) confetti.clear();
    Snap.Sound.stopMusic();
    els.roomChip.hidden = true;
    els.connPill.hidden = true;
    els.roomChipCode.textContent = "ABCD";
    showScreen("landing");
    window.scrollTo(0, 0);
  }

  /* ---------------------------------------------------------
     Connection
     --------------------------------------------------------- */

  function connectHost(code, token) {
    if (es) es.close();
    if (connectTimer) clearTimeout(connectTimer);
    let gotState = false;
    state = null;
    lastPhase = null;
    lastMatchKey = null;
    lastChampionId = null;
    shownResultKey = null;

    els.roomChip.hidden = false;
    els.roomChipCode.textContent = code;
    els.connPill.hidden = false;
    els.connPill.innerHTML = '<span class="conn-dot"></span> CONNECTING';

    es = new EventSource(`/api/events?code=${encodeURIComponent(code)}&role=host&token=${encodeURIComponent(token)}`);

    es.addEventListener("state", (event) => {
      gotState = true;
      if (connectTimer) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }
      els.connPill.innerHTML = '<span class="conn-dot"></span> LIVE';
      try {
        state = JSON.parse(event.data);
      } catch {
        return;
      }
      onState(state);
    });

    es.addEventListener("closed", () => {
      if (es) {
        es.close();
        es = null;
      }
      clearSession();
      resetToLanding();
      Snap.toast("The room was closed.", "info");
    });

    es.onerror = () => {
      if (!gotState) return;
      els.connPill.innerHTML = '<span class="conn-dot"></span> RECONNECTING…';
    };

    connectTimer = setTimeout(() => {
      connectTimer = null;
      if (gotState) return;
      if (es) {
        es.close();
        es = null;
      }
      const wasSaved = !!session;
      clearSession();
      resetToLanding();
      if (wasSaved) Snap.toast("That room expired. Host a new game.", "warn");
    }, 3500);
  }

  /* ---------------------------------------------------------
     State router
     --------------------------------------------------------- */

  function onState(next) {
    const phase = next.phase;
    const matchKey = next.currentMatch ? `${next.currentMatch.roundIndex}-${next.currentMatch.matchIndex}` : null;
    const phaseChanged = phase !== lastPhase;
    const matchChanged = matchKey !== lastMatchKey;

    if (phase !== "champion") lastChampionId = null;

    if (phaseChanged) {
      window.scrollTo(0, 0);
      lastPhase = phase;
    }

    els.roomChip.hidden = false;
    els.roomChipCode.textContent = next.code;

    if (phase !== "landing") Snap.Sound.startMusic();
    if (phase !== "champion" && confetti) confetti.clear();
    if (phase !== "match" && els.resultOverlay) els.resultOverlay.hidden = true;

    if (phase === "lobby") {
      showScreen("lobby");
      renderLobby(next);
      return;
    }
    if (phase === "upload") {
      showScreen("upload");
      renderUpload(next);
      return;
    }
    if (phase === "bracket") {
      // The bracket overview stays hidden: jump straight into the next 1v1.
      if (!actionBusy) {
        actionBusy = true;
        post("host/start-match", {})
          .catch(() => {})
          .finally(() => { actionBusy = false; });
      }
      return;
    }
    if (phase === "match") {
      showScreen("match");
      if (phaseChanged || matchChanged) {
        lastMatchKey = matchKey;
        renderMatchFull(next);
        Snap.Sound.play("whoosh");
        window.scrollTo(0, 0);
      } else {
        updateMatchLive(next);
      }
      return;
    }
    if (phase === "champion") {
      showScreen("champion");
      lastMatchKey = null;
      if (phaseChanged || next.championPhotoId !== lastChampionId) {
        lastChampionId = next.championPhotoId;
        renderChampion(next);
      }
    }
  }

  /* ---------------------------------------------------------
     Lobby
     --------------------------------------------------------- */

  function renderLobby(next) {
    const players = next.players;
    const ready = players.filter((p) => p.ready).length;
    const allReady = players.length >= 2 && ready === players.length;
    const joinUrl = buildJoinUrl(next.code);
    const base = joinUrl.replace(/\/play\?code=[A-Z0-9]+$/, "/play").replace(/^https?:\/\//, "");

    els.joinBase.textContent = base;
    els.joinUrl.textContent = joinUrl;
    els.lobbyCode.innerHTML = next.code.split("").map((ch) => `<span class="code-tile">${Snap.esc(ch)}</span>`).join("");
    els.lobbyTopmeta.textContent = players.length
      ? `${players.length} player${players.length === 1 ? "" : "s"} in the room`
      : "Waiting for the crew";

    els.readyCount.textContent = `${ready} / ${players.length} ready`;
    if (players.length === 0) {
      els.lobbyTitle.textContent = "Waiting for players…";
      els.lobbySub.textContent = "Share the code. Players appear here as they join.";
    } else if (players.length < 2) {
      els.lobbyTitle.textContent = "One more player needed";
      els.lobbySub.textContent = "The game needs at least two players.";
    } else if (allReady) {
      els.lobbyTitle.textContent = "Everyone’s ready!";
      els.lobbySub.textContent = "Start the upload party whenever you’re ready.";
    } else {
      els.lobbyTitle.textContent = "Waiting for everyone to ready up…";
      els.lobbySub.textContent = "Players tap “I’m ready” on their phones.";
    }

    if (!players.length) {
      els.lobbyPlayers.innerHTML = `
        <div class="lobby-empty">
          <div class="lobby-empty-art" aria-hidden="true"><svg class="icon"><use href="#i-phone"></use></svg></div>
          <h3>Waiting for the first player…</h3>
          <p>They join on their phone with the room code or link. No app needed.</p>
        </div>`;
    } else {
      els.lobbyPlayers.innerHTML = players.map((p) => {
        const status = !p.connected ? "offline" : p.ready ? "READY!" : "thinking…";
        return `
          <div class="lobby-player ${p.ready ? "is-ready" : ""} ${p.connected ? "" : "is-offline"}" data-player="${Snap.esc(p.id)}">
            <span class="avatar avatar-lg" style="background:${Snap.esc(p.color)}" aria-hidden="true">${Snap.esc(Snap.initial(p.name))}</span>
            <div class="lp-copy">
              <strong>${Snap.esc(p.name)}</strong>
              <span class="lp-status">${status}</span>
            </div>
            <span class="lp-ready-badge" aria-hidden="true">${p.ready ? "✓" : "…"}</span>
            <button class="lp-kick" type="button" data-kick="${Snap.esc(p.id)}" aria-label="Remove ${Snap.esc(p.name)} from the room" title="Remove player">×</button>
          </div>`;
      }).join("");
    }

    els.startUploadsBtn.disabled = !allReady;
    if (players.length < 2) {
      els.lobbyHint.textContent = "At least 2 players needed to start.";
    } else if (allReady) {
      els.lobbyHint.textContent = "All set! Start the upload party when the room is ready.";
    } else {
      const remaining = players.length - ready;
      els.lobbyHint.textContent = `Waiting on ${remaining} player${remaining === 1 ? "" : "s"} to hit ready.`;
    }
  }

  /* ---------------------------------------------------------
     Upload host
     --------------------------------------------------------- */

  function renderUpload(next) {
    const players = next.players;
    const photos = Object.values(next.photos);
    const lockedCount = players.filter((p) => p.locked).length;
    const missing = players.filter((p) => p.photoIds.length === 0);
    const allHavePhoto = players.length >= 2 && missing.length === 0;

    els.uploadTopmeta.textContent = `${photos.length} photo${photos.length === 1 ? "" : "s"} · ${lockedCount} / ${players.length} players locked in`;
    els.uploadLockCount.textContent = `${lockedCount} / ${players.length} locked`;
    els.uploadPhotoCount.textContent = `${photos.length} photo${photos.length === 1 ? "" : "s"}`;

    els.uploadPlayers.innerHTML = players.map((p) => {
      const count = p.photoIds.length;
      const label = p.locked ? "LOCKED IN ✓" : count > 0 ? "UPLOADING…" : "THINKING…";
      return `
        <div class="upload-player ${p.locked ? "is-locked" : ""}">
          <span class="avatar" style="background:${Snap.esc(p.color)}" aria-hidden="true">${Snap.esc(Snap.initial(p.name))}</span>
          <div class="up-copy">
            <strong>${Snap.esc(p.name)}</strong>
            <span>${count} photo${count === 1 ? "" : "s"}${p.connected ? "" : " · offline"}</span>
          </div>
          <span class="up-badge">${label}</span>
        </div>`;
    }).join("");

    if (!photos.length) {
      els.uploadGallery.innerHTML = `
        <div class="upload-empty">
          <div class="empty-icon" aria-hidden="true"><svg class="icon"><use href="#i-camera"></use></svg></div>
          <strong>Uploads land here</strong>
          <span>Photos stay hidden until their 1v1 matchup presents them.</span>
        </div>`;
    } else {
      els.uploadGallery.innerHTML = photos.map((photo) => `
        <figure class="ug-card">
          <div class="ug-photo ug-photo-hidden" aria-label="Photo hidden until its 1v1 matchup">
            <span class="ug-hidden-q" aria-hidden="true">?</span>
            <span class="ug-hidden-label" aria-hidden="true">Hidden until 1v1</span>
          </div>
          <figcaption>
            <p>${Snap.esc(photo.caption)}</p>
            <span class="ug-owner">
              <span class="avatar avatar-xs" style="background:${Snap.esc(ownerColor(next, photo))}" aria-hidden="true">${Snap.esc(Snap.initial(photo.ownerName))}</span>
              ${Snap.esc(photo.ownerName)}
            </span>
          </figcaption>
        </figure>`).join("");
    }

    els.buildBracketBtn.disabled = !allHavePhoto;
    if (allHavePhoto) {
      els.uploadHintTitle.textContent = "All photos are in!";
      els.uploadHintSub.textContent = "Start the show now, or wait — it starts automatically once everyone locks in.";
    } else if (lockedCount === players.length && players.length >= 2) {
      els.uploadHintTitle.textContent = "Locked and loaded!";
      els.uploadHintSub.textContent = "Starting the first 1v1…";
    } else {
      const waitCount = missing.length;
      els.uploadHintTitle.textContent = waitCount === 1 ? "Waiting on 1 player to upload…" : `Waiting on ${waitCount} players to upload…`;
      els.uploadHintSub.textContent = "The first 1v1 starts when everyone locks in.";
    }
  }

  /* ---------------------------------------------------------
     Bracket host
     --------------------------------------------------------- */

  function bracketTeamHTML(teamId, match, side, nextState, totalByes) {
    const photo = teamId ? nextState.photos[teamId] : null;
    const isDone = match.status === "done";
    const isByeSide = match.status === "bye" && !photo;
    const counts = Snap.matchCounts(match);
    const sideVotes = side === "a" ? counts.a : counts.b;
    let cls = "bteam";
    if (isDone) cls += side === match.winnerSide ? " is-winner" : " is-loser";
    if (match.status === "bye" && side === "a") cls += " is-winner";

    if (photo) {
      const score = isDone ? `<span class="bscore">${sideVotes}</span>` : "";
      return `
        <span class="${cls}">
          <span class="bthumb"><img src="${Snap.esc(photo.url)}" alt=""></span>
          <span class="bteam-copy">
            <span class="bcap">${Snap.esc(photo.caption)}</span>
            <span class="bauthor"><span class="owner-dot" style="background:${Snap.esc(ownerColor(nextState, photo))}"></span>${Snap.esc(photo.ownerName)}</span>
          </span>
          ${score}
        </span>`;
    }
    if (isByeSide) {
      return `
        <span class="bteam">
          <span class="bthumb bthumb-empty">BYE</span>
          <span class="bteam-copy">
            <span class="bcap">Auto-advance</span>
            <span class="bauthor">No opponent needed</span>
          </span>
        </span>`;
    }
    return `
      <span class="bteam">
        <span class="bthumb bthumb-empty">TBD</span>
        <span class="bteam-copy">
          <span class="bcap">Winner advances</span>
          <span class="bauthor">Waiting on earlier match</span>
        </span>
      </span>`;
  }

  function renderBracket(next) {
    const bracket = next.bracket;
    if (!bracket) return;
    const nextPlayable = Snap.getNextPlayable(bracket);
    if (!nextPlayable) return;

    const rounds = bracket.rounds;
    const lastRound = rounds.length - 1;
    const playable = rounds.flat().filter((m) => m.status !== "bye");
    const doneCount = playable.filter((m) => m.status === "done").length;
    const remaining = playable.length - doneCount;
    const nextRoundName = Snap.roundName(rounds, nextPlayable.roundIndex);
    const prevRound = nextPlayable.roundIndex > 0 ? rounds[nextPlayable.roundIndex - 1] : null;
    const prevComplete = !!prevRound && prevRound.every((m) => m.status !== "pending");
    const totalPhotos = Object.keys(next.photos).length;

    let heading;
    let sub;
    if (nextPlayable.roundIndex === lastRound) {
      heading = doneCount === 0 ? "It all comes down to this" : `${Snap.roundName(rounds, nextPlayable.roundIndex - 1)} wrapped!`;
      sub = "The Final is set. One match, one champion. The phones are ready.";
    } else if (doneCount === 0) {
      heading = "The bracket is set!";
      sub = `${remaining} match${remaining === 1 ? "" : "es"} stand between ${totalPhotos} photos and the crown. Randomly seeded, ruthlessly decided.`;
    } else if (prevComplete) {
      heading = `${Snap.roundName(rounds, nextPlayable.roundIndex - 1)} wrapped!`;
      sub = `Next up: ${nextRoundName}. ${remaining} match${remaining === 1 ? "" : "es"} left on the road to glory.`;
    } else {
      heading = nextRoundName;
      sub = `${remaining} match${remaining === 1 ? "" : "es"} left in this round. Hit start when the crowd is ready.`;
    }

    els.bracketMeta.textContent = `${next.players.length} player${next.players.length === 1 ? "" : "s"} · ${totalPhotos} photo${totalPhotos === 1 ? "" : "s"}`;
    els.bracketHeading.textContent = heading;
    els.bracketSub.textContent = sub;
    els.bracketRoster.innerHTML = next.players.map((p) => `
      <span class="roster-chip">
        <span class="avatar avatar-xs" style="background:${Snap.esc(p.color)}" aria-hidden="true">${Snap.esc(Snap.initial(p.name))}</span>
        ${Snap.esc(p.name)}
      </span>`).join("");

    const roundHTML = rounds.map((matches, r) => {
      const matchHTML = matches.map((match, i) => {
        const isNext = nextPlayable.roundIndex === r && nextPlayable.matchIndex === i;
        const hasBoth = !!(match.a && match.b);
        let statusText = "READY";
        if (match.status === "done") statusText = "FINAL";
        else if (match.status === "bye") statusText = "BYE";
        else if (isNext) statusText = "UP NEXT";
        else if (!hasBoth) statusText = "WAITING";

        const classes = [
          "bmatch",
          `bmatch-${match.status}`,
          isNext ? "is-next" : "",
          match.status === "bye" ? "is-bye" : "",
          match.status === "pending" && !hasBoth ? "is-waiting" : ""
        ].filter(Boolean).join(" ");

        const inner = `
          <div class="bmatch-head">
            <span>Match ${i + 1}</span>
            <span class="bmatch-status">${statusText}</span>
          </div>
          ${bracketTeamHTML(match.a, match, "a", next)}
          ${bracketTeamHTML(match.b, match, "b", next)}`;

        if (isNext) {
          return `<button type="button" class="${classes}" data-bmatch="${r}-${i}" data-action="play-match" data-round="${r}" data-index="${i}">${inner}</button>`;
        }
        return `<div class="${classes}" data-bmatch="${r}-${i}">${inner}</div>`;
      }).join("");

      return `
        <div class="bracket-round" data-round="${r}">
          <div class="round-label">
            <strong>${Snap.esc(Snap.roundName(rounds, r))}</strong>
            <span>${matches.length} match${matches.length === 1 ? "" : "es"}</span>
          </div>
          <div class="round-matches" style="--matches:${matches.length}">${matchHTML}</div>
        </div>`;
    }).join("");

    els.bracketInner.style.setProperty("--r1", String(rounds[0].length));
    els.bracketInner.innerHTML = `<svg class="bracket-lines" id="bracket-lines" aria-hidden="true"></svg><div class="bracket">${roundHTML}</div>`;

    const roundPlayable = rounds[nextPlayable.roundIndex].filter((m) => m.status !== "bye");
    const indexInRound = roundPlayable.indexOf(nextPlayable.match);
    els.bracketProgress.textContent = `${doneCount} of ${playable.length} match${playable.length === 1 ? "" : "es"} decided`;
    els.bracketUpnext.textContent = nextPlayable.roundIndex === lastRound
      ? "Up next: The Final"
      : `Up next: Match ${indexInRound + 1} of ${roundPlayable.length}`;

    let ctaLabel;
    if (nextPlayable.roundIndex === lastRound) ctaLabel = "Play the final";
    else if (rounds[nextPlayable.roundIndex].some((m) => m.status === "done")) ctaLabel = `Continue ${nextRoundName}`;
    else ctaLabel = `Start ${nextRoundName}`;
    els.nextMatchBtn.innerHTML = `<span>${Snap.esc(ctaLabel)}</span><svg class="icon" aria-hidden="true"><use href="#i-arrow"></use></svg>`;

    scheduleBracketLines();

    requestAnimationFrame(() => {
      if (els.bracketWrap.scrollWidth > els.bracketWrap.clientWidth + 20 && nextPlayable.roundIndex > 0) {
        const roundEl = els.bracketInner.querySelector(`.bracket-round[data-round="${nextPlayable.roundIndex}"]`);
        if (roundEl) {
          try {
            els.bracketWrap.scrollTo({ left: Math.max(0, roundEl.offsetLeft - 16), behavior: "smooth" });
          } catch {
            els.bracketWrap.scrollLeft = Math.max(0, roundEl.offsetLeft - 16);
          }
        }
      }
    });
  }

  function scheduleBracketLines() {
    if (bracketLineFrame) cancelAnimationFrame(bracketLineFrame);
    bracketLineFrame = requestAnimationFrame(() => {
      bracketLineFrame = null;
      drawBracketLines();
    });
  }

  function drawBracketLines() {
    if (!state || state.phase !== "bracket" || !state.bracket) return;
    const svg = document.getElementById("bracket-lines");
    if (!svg) return;
    const inner = els.bracketInner;
    const innerRect = inner.getBoundingClientRect();
    if (!innerRect.width || !innerRect.height) return;
    svg.setAttribute("viewBox", `0 0 ${innerRect.width} ${innerRect.height}`);
    svg.setAttribute("width", String(innerRect.width));
    svg.setAttribute("height", String(innerRect.height));

    const rounds = state.bracket.rounds;
    const paths = [];
    for (let r = 0; r < rounds.length - 1; r++) {
      for (let i = 0; i < rounds[r].length; i++) {
        const source = inner.querySelector(`[data-bmatch="${r}-${i}"]`);
        const target = inner.querySelector(`[data-bmatch="${r + 1}-${Math.floor(i / 2)}"]`);
        if (!source || !target) continue;
        const sr = source.getBoundingClientRect();
        const tr = target.getBoundingClientRect();
        const x1 = sr.right - innerRect.left;
        const y1 = sr.top + sr.height / 2 - innerRect.top;
        const x2 = tr.left - innerRect.left;
        const y2 = tr.top + tr.height / 2 - innerRect.top;
        const midX = x1 + (x2 - x1) * 0.5;
        const match = rounds[r][i];
        let cls = "";
        if (match.status === "bye") cls = " is-bye";
        else if (match.winner) cls = " is-done";
        paths.push(`<path class="bracket-line${cls}" d="M ${x1.toFixed(1)} ${y1.toFixed(1)} H ${midX.toFixed(1)} V ${y2.toFixed(1)} H ${x2.toFixed(1)}"/>`);
      }
    }
    svg.innerHTML = paths.join("");
  }

  /* ---------------------------------------------------------
     Match host
     --------------------------------------------------------- */

  function fillContender(side, photo, next) {
    const isLeft = side === "a";
    const img = isLeft ? els.leftImg : els.rightImg;
    const caption = isLeft ? els.leftCaption : els.rightCaption;
    const ownerName = isLeft ? els.leftOwnerName : els.rightOwnerName;
    const avatar = isLeft ? els.leftAvatar : els.rightAvatar;
    if (!photo) return;
    img.src = photo.url;
    img.alt = photo.caption;
    caption.textContent = photo.caption;
    ownerName.textContent = photo.ownerName;
    avatar.textContent = Snap.initial(photo.ownerName);
    avatar.style.background = ownerColor(next, photo);
  }

  function renderMatchFull(next) {
    const m = next.currentMatch;
    if (!m) return;
    const photoA = next.photos[m.a];
    const photoB = next.photos[m.b];
    if (!photoA || !photoB) return;

    els.roundPill.textContent = Snap.roundName(next.bracket.rounds, m.roundIndex);
    const ord = Snap.matchOrdinal(next, m.roundIndex, m.matchIndex);
    els.matchProgressLabel.textContent = `Match ${ord.ordinal} of ${ord.total}`;

    fillContender("a", photoA, next);
    fillContender("b", photoB, next);

    if (els.arena) {
      els.arena.classList.remove("is-revealing");
      void els.arena.offsetWidth;
      els.arena.classList.add("is-revealing");
    }

    els.resultOverlay.hidden = true;
    els.resultTie.hidden = true;
    els.resultImg.removeAttribute("src");
    shownResultKey = null;
    els.matchAnnouncer.textContent = "";
    updateMatchLive(next);
  }

  function updateMatchLive(next) {
    const m = next.currentMatch;
    if (!m) return;
    const counts = Snap.matchCounts(m);
    const eligible = Snap.matchEligiblePlayers(next, m);
    const eligibleConnected = eligible.filter((p) => p.connected);
    const waiting = eligibleConnected.filter((p) => !m.votes[p.id]);

    els.votesLeft.textContent = String(counts.a);
    els.votesRight.textContent = String(counts.b);
    const leftPct = counts.total ? Math.round((counts.a / counts.total) * 100) : 50;
    const rightPct = counts.total ? 100 - leftPct : 50;
    els.tugLeft.style.width = `${leftPct}%`;
    els.tugRight.style.width = `${rightPct}%`;
    els.tugTrack.classList.toggle("is-empty", counts.total === 0);
    els.tugTrack.classList.toggle("track-left", counts.total > 0 && counts.a > counts.b);
    els.tugTrack.classList.toggle("track-right", counts.total > 0 && counts.b > counts.a);
    els.votesLeft.classList.toggle("is-leading", counts.total > 0 && counts.a > counts.b);
    els.votesRight.classList.toggle("is-leading", counts.total > 0 && counts.b > counts.a);

    els.voterDots.innerHTML = eligible.map((p) => {
      const voted = !!m.votes[p.id];
      return `<span class="voter-dot ${voted ? "is-voted" : ""}" style="--pc:${Snap.esc(p.color)}" title="${Snap.esc(p.name)}${voted ? " voted" : " hasn’t voted"}">${Snap.esc(Snap.initial(p.name))}</span>`;
    }).join("");

    const key = `${m.roundIndex}-${m.matchIndex}`;

    if (m.status === "done") {
      els.voteStatus.textContent = "Winner revealed!";
      els.revealBtn.disabled = true;
      els.forceRevealBtn.hidden = true;
      if (shownResultKey !== key) {
        shownResultKey = key;
        showResultOverlay(next, m);
      }
      return;
    }

    if (shownResultKey === key) {
      els.resultOverlay.hidden = true;
      shownResultKey = null;
    }

    const allVoted = counts.total > 0 && waiting.length === 0;
    if (counts.total === 0) {
      els.voteStatus.textContent = eligible.length
        ? `Waiting for votes… ${eligible.length} voter${eligible.length === 1 ? "" : "s"} in this match.`
        : "No eligible voters in this match.";
    } else if (waiting.length === 0) {
      els.voteStatus.textContent = "Everyone voted! Reveal when ready.";
    } else {
      els.voteStatus.textContent = `${counts.total} vote${counts.total === 1 ? "" : "s"} in — waiting on ${waiting.length} more.`;
    }

    els.revealBtn.disabled = !allVoted;
    els.forceRevealBtn.hidden = !(counts.total > 0 && waiting.length > 0);
  }

  function showResultOverlay(next, match) {
    const winner = next.photos[match.winner];
    if (!winner) return;
    const counts = Snap.matchCounts(match);
    const votesFor = match.winnerSide === "a" ? counts.a : counts.b;

    els.resultImg.src = winner.url;
    els.resultImg.alt = winner.caption;
    els.resultCaption.textContent = winner.caption;
    els.resultOwner.textContent = `Photo by ${winner.ownerName}`;
    els.resultVotes.textContent = `${votesFor} of ${counts.total} vote${counts.total === 1 ? "" : "s"}`;
    els.resultTie.hidden = !match.tiebreak;

    const nextPlayable = Snap.getNextPlayable(next.bracket);
    let label;
    if (!nextPlayable) label = "Crown the champion";
    else if (nextPlayable.roundIndex > match.roundIndex) label = "Next round";
    else label = "Next match";
    els.resultNextBtn.innerHTML = `<span>${label}</span><svg class="icon" aria-hidden="true"><use href="#i-arrow"></use></svg>`;

    els.resultOverlay.hidden = false;
    els.matchAnnouncer.textContent = `${winner.caption} by ${winner.ownerName} wins with ${votesFor} of ${counts.total} votes.`;

    Snap.Sound.play("win");
    confetti.burst(0.5, 0.42, match.tiebreak ? 180 : 140, { speed: 14, spread: Math.PI * 1.7 });
    setTimeout(() => {
      if (state && state.phase === "match") confetti.cannons(60);
    }, 300);
    requestAnimationFrame(() => {
      try { els.resultNextBtn.focus({ preventScroll: true }); } catch {}
    });
  }

  /* ---------------------------------------------------------
     Champion host
     --------------------------------------------------------- */

  function renderChampion(next) {
    const champion = next.photos[next.championPhotoId];
    if (!champion) return;

    let wins = 0;
    let votesReceived = 0;
    let totalVotes = 0;
    for (const round of next.bracket.rounds) {
      for (const m of round) {
        const counts = Snap.matchCounts(m);
        totalVotes += counts.total;
        if (m.status === "done" && m.winner === champion.id) {
          wins++;
          votesReceived += m.winnerSide === "a" ? counts.a : counts.b;
        }
      }
    }

    els.champImg.src = champion.url;
    els.champImg.alt = champion.caption;
    els.champCaption.textContent = champion.caption;
    els.champOwner.textContent = `Photo by ${champion.ownerName}`;
    els.champWins.textContent = String(wins);
    els.champVotes.textContent = String(votesReceived);
    els.champTotalVotes.textContent = String(totalVotes);
    els.champPhotos.textContent = String(Object.keys(next.photos).length);

    Snap.Sound.play("fanfare");
    confetti.celebrate(9000);
    window.scrollTo(0, 0);
  }

  /* ---------------------------------------------------------
     Event handlers
     --------------------------------------------------------- */

  async function createRoom() {
    if (actionBusy) return;
    actionBusy = true;
    els.hostBtn.disabled = true;
    try {
      const res = await Snap.api("/api/create-room", {});
      saveSession({ code: res.code, hostToken: res.hostToken });
      Snap.Sound.play("join");
      connectHost(res.code, res.hostToken);
    } catch (err) {
      reportError(err, "Could not create a room.");
    } finally {
      actionBusy = false;
      els.hostBtn.disabled = false;
    }
  }

  function bindEvents() {
    els.hostBtn.addEventListener("click", createRoom);
    els.soundBtn.addEventListener("click", toggleSound);
    els.fullscreenBtn.addEventListener("click", toggleFullscreen);

    els.copyLinkBtn.addEventListener("click", async () => {
      Snap.Sound.play("click");
      const ok = await Snap.copyText(els.joinUrl.textContent);
      Snap.toast(ok ? "Join link copied!" : "Couldn’t copy — select the link manually.", ok ? "success" : "warn");
    });

    els.lobbyPlayers.addEventListener("click", async (event) => {
      const btn = event.target.closest("[data-kick]");
      if (!btn) return;
      try {
        Snap.Sound.play("click");
        await post("host/kick", { playerId: btn.dataset.kick });
      } catch (err) {
        reportError(err, "Could not remove that player.");
      }
    });

    els.startUploadsBtn.addEventListener("click", async () => {
      if (actionBusy) return;
      actionBusy = true;
      try {
        Snap.Sound.play("click");
        await post("host/start-uploads");
      } catch (err) {
        reportError(err, "Could not start uploads.");
      } finally {
        actionBusy = false;
      }
    });

    els.buildBracketBtn.addEventListener("click", async () => {
      if (actionBusy) return;
      actionBusy = true;
      try {
        Snap.Sound.play("click");
        await post("host/build-bracket");
      } catch (err) {
        reportError(err, "Could not build the bracket.");
      } finally {
        actionBusy = false;
      }
    });

    els.nextMatchBtn.addEventListener("click", async () => {
      if (!state || !state.bracket) return;
      const next = Snap.getNextPlayable(state.bracket);
      if (!next) return;
      try {
        Snap.Sound.play("click");
        await post("host/start-match", { roundIndex: next.roundIndex, matchIndex: next.matchIndex });
      } catch (err) {
        reportError(err, "Could not start that match.");
      }
    });

    els.bracketWrap.addEventListener("click", async (event) => {
      const btn = event.target.closest('[data-action="play-match"]');
      if (!btn) return;
      const roundIndex = Number(btn.dataset.round);
      const matchIndex = Number(btn.dataset.index);
      if (!Number.isInteger(roundIndex) || !Number.isInteger(matchIndex)) return;
      try {
        Snap.Sound.play("click");
        await post("host/start-match", { roundIndex, matchIndex });
      } catch (err) {
        reportError(err, "Could not start that match.");
      }
    });

    els.revealBtn.addEventListener("click", async () => {
      try {
        Snap.Sound.play("lock");
        await post("host/reveal", { force: false });
      } catch (err) {
        reportError(err, "Could not reveal the winner.");
      }
    });

    els.forceRevealBtn.addEventListener("click", async () => {
      try {
        Snap.Sound.play("lock");
        await post("host/reveal", { force: true });
      } catch (err) {
        reportError(err, "Could not reveal the winner.");
      }
    });

    els.resultNextBtn.addEventListener("click", async () => {
      try {
        Snap.Sound.play("click");
        await post("host/next");
      } catch (err) {
        reportError(err, "Could not continue.");
      }
    });

    els.backLobbyBtn.addEventListener("click", async () => {
      if (actionBusy) return;
      actionBusy = true;
      try {
        Snap.Sound.play("click");
        await post("host/back-to-lobby");
      } catch (err) {
        reportError(err, "Could not return to the lobby.");
      } finally {
        actionBusy = false;
      }
    });

    els.endRoomBtn.addEventListener("click", async () => {
      if (actionBusy) return;
      actionBusy = true;
      try {
        Snap.Sound.play("click");
        await post("host/close-room");
        clearSession();
        resetToLanding();
        Snap.toast("Room ended. Start a new one whenever you like.", "info");
      } catch (err) {
        reportError(err, "Could not end the room.");
      } finally {
        actionBusy = false;
      }
    });

    window.addEventListener("resize", scheduleBracketLines);

    const wakeAudio = () => {
      if (state && state.phase !== "landing") Snap.Sound.startMusic();
    };
    document.addEventListener("pointerdown", wakeAudio);
    document.addEventListener("keydown", wakeAudio);
  }

  /* ---------------------------------------------------------
     Init
     --------------------------------------------------------- */

  async function init() {
    confetti = Snap.createConfetti();
    updateSoundUI();
    bindEvents();

    info = await Snap.getInfo();
    const saved = loadSession();
    if (saved) {
      session = saved;
      connectHost(saved.code, saved.hostToken);
    } else {
      showScreen("landing");
    }
  }

  init();
})();
