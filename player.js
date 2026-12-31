/* =========================================================
   SNAP CLASH — player controller (phone)
   ========================================================= */
(() => {
  "use strict";

  const Snap = window.Snap;
  const SESSION_KEY = "snap-clash-player-session";

  const CAPTION_PROMPTS = [
    "POV: you just remembered you left the oven on",
    "The face I make when someone says “quick question”",
    "Main character energy, zero plot",
    "I was told there would be snacks",
    "Me after one (1) sip of espresso",
    "When the Wi-Fi drops for 0.2 seconds",
    "Proof I touched grass today",
    "Guarding the last slice like treasure",
    "Current mood: unbothered and slightly feral",
    "My alarm clock, apparently",
    "Nothing to see here, just vibes",
    "That one friend who “knows a shortcut”",
    "Certificate of questionable decisions",
    "The group chat after one plot twist"
  ];

  const $ = (sel) => document.querySelector(sel);

  const els = {
    // header
    roomPill: $("#p-room-pill"),
    roomCode: $("#p-room-code"),
    identity: $("#p-identity"),
    avatar: $("#p-avatar"),
    nameChip: $("#p-name-chip"),
    leaveBtn: $("#p-leave-btn"),
    connBanner: $("#p-conn-banner"),

    // join
    joinForm: $("#join-form"),
    joinCode: $("#join-code"),
    joinName: $("#join-name"),
    joinError: $("#join-error"),
    joinBtn: $("#join-btn"),

    // lobby
    lobbyTitle: $("#p-lobby-title"),
    lobbyStatus: $("#p-lobby-status"),
    lobbyPlayers: $("#p-lobby-players"),
    readyBtn: $("#p-ready-btn"),
    readyTip: $("#p-ready-tip"),

    // upload
    uploadCard: $(".p-upload-card"),
    uploadSlots: $("#p-upload-slots"),
    uploadSub: $("#p-upload-sub"),
    uploadGallery: $("#p-upload-gallery"),
    uploadFormWrap: $("#p-upload-form-wrap"),
    uploadForm: $("#p-upload-form"),
    dropzone: $("#p-dropzone"),
    fileInput: $("#p-file"),
    preview: $("#p-preview"),
    dropzoneEmpty: $("#p-dropzone-empty"),
    chooseBtn: $("#p-choose-btn"),
    chooseLabel: $("#p-choose-label"),
    caption: $("#p-caption"),
    captionCount: $("#p-caption-count"),
    promptBtn: $("#p-prompt-btn"),
    uploadError: $("#p-upload-error"),
    addPhotoBtn: $("#p-add-photo-btn"),
    lockBtn: $("#p-lock-btn"),
    unlockBtn: $("#p-unlock-btn"),
    uploadWait: $("#p-upload-wait"),

    // waiting
    waitKicker: $("#p-wait-kicker"),
    waitTitle: $("#p-wait-title"),
    waitText: $("#p-wait-text"),
    waitMini: $("#p-wait-mini"),

    // vote
    voteRound: $("#p-vote-round"),
    voteProgress: $("#p-vote-progress"),
    voteTitle: $("#p-vote-title"),
    voteInstruction: $("#p-vote-instruction"),
    voteOptions: $("#p-vote-options"),
    voteResult: $("#p-vote-result"),

    // champion
    champPhoto: $("#p-champ-photo"),
    champTitle: $("#p-champ-title"),
    champText: $("#p-champ-text")
  };

  const screenEls = {
    join: $("#p-screen-join"),
    lobby: $("#p-screen-lobby"),
    upload: $("#p-screen-upload"),
    waiting: $("#p-screen-waiting"),
    vote: $("#p-screen-vote"),
    champion: $("#p-screen-champion")
  };

  let state = null;
  let es = null;
  let session = null;
  let confetti = null;

  let connectTimer = null;
  let lastPhase = null;
  let voteKey = null;
  let voteResultSoundKey = null;
  let lastChampionCelebratedId = null;

  let pendingImage = null;
  let pendingBusy = false;
  let uploadBusy = false;
  let lockBusy = false;
  let joinBusy = false;
  let readyBusy = false;
  let voteBusy = false;

  /* ---------------------------------------------------------
     Session + API
     --------------------------------------------------------- */

  function loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.code === "string" && typeof parsed.playerId === "string" && typeof parsed.token === "string") {
        return parsed;
      }
    } catch {}
    return null;
  }

  function saveSession(next) {
    session = next;
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(next)); } catch {}
  }

  function clearSession() {
    session = null;
    try { localStorage.removeItem(SESSION_KEY); } catch {}
  }

  async function post(action, extra = {}) {
    if (!session) throw new Error("You’re not in a room.");
    return Snap.api(`/api/${action}`, {
      code: session.code,
      playerId: session.playerId,
      token: session.token,
      ...extra
    });
  }

  function reportError(err, fallback = "Something went wrong.") {
    Snap.toast(Snap.errorMessage(err, fallback), "warn");
    Snap.Sound.play("error");
  }

  function playerColor(next, ownerId) {
    const p = next.players.find((x) => x.id === ownerId);
    return p ? p.color : "#FFD23F";
  }

  function showScreen(name) {
    Object.entries(screenEls).forEach(([key, section]) => {
      section.hidden = key !== name;
    });
    document.body.dataset.screen = name;
  }

  function resetHeader() {
    els.roomPill.hidden = true;
    els.identity.hidden = true;
    els.leaveBtn.hidden = true;
    els.connBanner.hidden = true;
    els.roomCode.textContent = "ABCD";
  }

  function showJoinScreen(message) {
    showScreen("join");
    if (message) {
      els.joinError.textContent = message;
      els.joinError.hidden = false;
    } else {
      els.joinError.hidden = true;
      els.joinError.textContent = "";
    }
  }

  function leaveToJoin(message, keepCode) {
    const oldCode = session ? session.code : Snap.formatCode(els.joinCode.value);
    if (es) {
      es.close();
      es = null;
    }
    if (connectTimer) {
      clearTimeout(connectTimer);
      connectTimer = null;
    }
    clearSession();
    state = null;
    lastPhase = null;
    voteKey = null;
    voteResultSoundKey = null;
    lastChampionCelebratedId = null;
    if (confetti) confetti.clear();
    resetHeader();
    if (keepCode && oldCode) els.joinCode.value = oldCode;
    showJoinScreen(message || "");
  }

  /* ---------------------------------------------------------
     Connection
     --------------------------------------------------------- */

  function connectPlayer() {
    if (!session) return;
    if (es) es.close();
    if (connectTimer) clearTimeout(connectTimer);
    let gotState = false;
    state = null;
    lastPhase = null;
    voteKey = null;
    voteResultSoundKey = null;
    lastChampionCelebratedId = null;

    els.roomPill.hidden = false;
    els.roomCode.textContent = session.code;
    els.identity.hidden = false;
    els.nameChip.textContent = session.name || "Player";
    els.leaveBtn.hidden = true;
    els.connBanner.hidden = true;

    const url = `/api/events?code=${encodeURIComponent(session.code)}&role=player&playerId=${encodeURIComponent(session.playerId)}&token=${encodeURIComponent(session.token)}`;
    es = new EventSource(url);

    es.addEventListener("state", (event) => {
      gotState = true;
      if (connectTimer) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }
      els.connBanner.hidden = true;
      let next;
      try {
        next = JSON.parse(event.data);
      } catch {
        return;
      }
      const me = next.players.find((p) => p.id === session.playerId);
      if (!me) {
        leaveToJoin("You’re no longer in that room.", true);
        return;
      }
      state = next;
      onState(next, me);
    });

    es.addEventListener("closed", () => {
      const message = "The host ended the room.";
      leaveToJoin(message, true);
      Snap.toast(message, "info");
    });

    es.onerror = () => {
      if (gotState) els.connBanner.hidden = false;
    };

    connectTimer = setTimeout(() => {
      connectTimer = null;
      if (gotState) return;
      leaveToJoin("We couldn’t find that room. Check the code and try again.", true);
    }, 3500);
  }

  /* ---------------------------------------------------------
     State router
     --------------------------------------------------------- */

  function updateHeader(next, me) {
    els.roomCode.textContent = next.code;
    els.avatar.textContent = Snap.initial(me.name);
    els.avatar.style.background = me.color;
    els.nameChip.textContent = me.name;
    els.leaveBtn.hidden = next.phase !== "lobby";
    els.identity.hidden = false;
    els.roomPill.hidden = false;
  }

  function onState(next, me) {
    const phase = next.phase;
    const previousPhase = lastPhase;
    const phaseChanged = phase !== lastPhase;
    if (phase !== "champion") {
      lastChampionCelebratedId = null;
      if (previousPhase === "champion" && confetti) confetti.clear();
    }

    if (phase === "upload" && previousPhase !== "upload") {
      resetComposer();
    }

    updateHeader(next, me);

    if (phaseChanged) {
      lastPhase = phase;
      window.scrollTo(0, 0);
    }

    if (phase === "lobby") {
      showScreen("lobby");
      renderLobby(next, me);
    } else if (phase === "upload") {
      showScreen("upload");
      renderUpload(next, me);
    } else if (phase === "bracket") {
      showScreen("waiting");
      renderWaiting(next, me);
    } else if (phase === "match") {
      showScreen("vote");
      renderVote(next, me);
    } else if (phase === "champion") {
      showScreen("champion");
      renderChampion(next, me);
    }
  }

  /* ---------------------------------------------------------
     Lobby
     --------------------------------------------------------- */

  function renderLobby(next, me) {
    const players = next.players;
    const ready = players.filter((p) => p.ready).length;
    const allReady = players.length >= 2 && ready === players.length;

    els.lobbyTitle.textContent = `You’re in, ${me.name}!`;
    if (me.ready) {
      els.lobbyStatus.textContent = allReady
        ? "Everyone’s ready! Waiting for the host to start the upload party…"
        : `You’re ready! Waiting on ${players.length - ready} more player${players.length - ready === 1 ? "" : "s"}.`;
    } else {
      els.lobbyStatus.textContent = "Hit ready when you’re set. The host starts once everyone’s ready.";
    }

    els.lobbyPlayers.innerHTML = players.map((p) => {
      const status = !p.connected ? "offline" : p.ready ? "READY!" : "thinking…";
      return `
        <div class="p-player ${p.id === me.id ? "is-me" : ""} ${p.ready ? "is-ready" : ""} ${p.connected ? "" : "is-offline"}">
          <span class="avatar" style="background:${Snap.esc(p.color)}" aria-hidden="true">${Snap.esc(Snap.initial(p.name))}</span>
          <div class="p-player-copy">
            <strong>${Snap.esc(p.name)}${p.id === me.id ? " (you)" : ""}</strong>
            <span>${status}</span>
          </div>
          <span class="p-player-badge" aria-hidden="true">${p.ready ? "✓" : "…"}</span>
        </div>`;
    }).join("");

    els.readyBtn.classList.toggle("is-ready", me.ready);
    els.readyBtn.innerHTML = `<span>${me.ready ? "You’re ready!" : "I’m ready"}</span><svg class="icon" aria-hidden="true"><use href="#i-check"></use></svg>`;
    els.readyTip.textContent = me.ready
      ? "Tap again to un-ready if you need a second."
      : "No photos yet — the host moves everyone to the upload party next.";
  }

  /* ---------------------------------------------------------
     Upload composer
     --------------------------------------------------------- */

  function updateCaptionCount() {
    const len = els.caption.value.length;
    els.captionCount.textContent = `${len} / 90`;
    els.captionCount.classList.toggle("is-near", len >= 75);
  }

  function showUploadError(message) {
    if (!message) {
      els.uploadError.hidden = true;
      els.uploadError.textContent = "";
      return;
    }
    els.uploadError.textContent = message;
    els.uploadError.hidden = false;
  }

  function updatePreviewUI() {
    const has = !!pendingImage;
    if (has) {
      els.preview.src = pendingImage;
      els.preview.hidden = false;
      els.dropzoneEmpty.hidden = true;
      els.chooseBtn.hidden = false;
      els.chooseLabel.textContent = "Change photo";
      els.dropzone.classList.add("has-preview");
    } else {
      els.preview.removeAttribute("src");
      els.preview.hidden = true;
      els.dropzoneEmpty.hidden = false;
      els.chooseBtn.hidden = true;
      els.chooseLabel.textContent = "Change photo";
      els.dropzone.classList.remove("has-preview");
    }
  }

  function resetComposer() {
    pendingImage = null;
    pendingBusy = false;
    uploadBusy = false;
    els.caption.value = "";
    updateCaptionCount();
    showUploadError("");
    updatePreviewUI();
    els.addPhotoBtn.disabled = false;
  }

  async function handleFile(file) {
    if (!file || pendingBusy) return;
    pendingBusy = true;
    showUploadError("");
    els.chooseLabel.textContent = "Optimizing…";
    els.addPhotoBtn.disabled = true;
    try {
      const dataUrl = await Snap.compressImage(file);
      pendingImage = dataUrl;
      Snap.Sound.play("pop");
    } catch (err) {
      showUploadError(Snap.errorMessage(err, "Could not read that image."));
      Snap.Sound.play("error");
    } finally {
      pendingBusy = false;
      updatePreviewUI();
      els.addPhotoBtn.disabled = uploadBusy;
    }
  }

  function pickPrompt() {
    const current = els.caption.value.trim();
    let choice = CAPTION_PROMPTS[Math.floor(Math.random() * CAPTION_PROMPTS.length)];
    let guard = 0;
    while (choice === current && guard < 8) {
      choice = CAPTION_PROMPTS[Math.floor(Math.random() * CAPTION_PROMPTS.length)];
      guard++;
    }
    els.caption.value = choice;
    updateCaptionCount();
    showUploadError("");
    Snap.Sound.play("pop");
    els.caption.focus();
  }

  function renderUpload(next, me) {
    const photos = me.photoIds.map((id) => next.photos[id]).filter(Boolean);
    const maxPhotos = next.limits.maxPhotosPerPlayer;
    const lockedCount = next.players.filter((p) => p.locked).length;
    const locked = me.locked;

    els.uploadSlots.textContent = `${photos.length} / ${maxPhotos} photos`;
    els.uploadCard.classList.toggle("is-locked", locked);

    if (!photos.length) {
      els.uploadGallery.innerHTML = `<div class="p-upload-gallery-empty">No photos yet — add your first one below.</div>`;
    } else {
      els.uploadGallery.innerHTML = photos.map((photo) => `
        <figure class="p-ug-card">
          <div class="p-ug-photo">
            <img src="${Snap.esc(photo.url)}" alt="${Snap.esc(photo.caption)}">
            ${locked ? "" : `<button type="button" class="p-ug-remove" data-remove="${Snap.esc(photo.id)}" aria-label="Remove photo: ${Snap.esc(photo.caption)}" title="Remove photo"><svg class="icon" aria-hidden="true"><use href="#i-trash"></use></svg></button>`}
          </div>
          <figcaption><p>${Snap.esc(photo.caption)}</p></figcaption>
        </figure>`).join("");
    }

    if (locked) {
      els.uploadSub.textContent = "Photos locked! Waiting for everyone else to lock in.";
      els.uploadFormWrap.hidden = true;
      els.lockBtn.hidden = true;
      els.unlockBtn.hidden = false;
      els.uploadWait.hidden = false;
      els.uploadWait.textContent = `${lockedCount} of ${next.players.length} players locked in. The bracket builds automatically once everyone’s locked.`;
    } else {
      els.uploadFormWrap.hidden = photos.length >= maxPhotos;
      els.lockBtn.hidden = false;
      els.unlockBtn.hidden = true;
      els.uploadWait.hidden = true;
      els.lockBtn.disabled = photos.length < 1;
      els.lockBtn.innerHTML = `<span>Lock in my photo${photos.length === 1 ? "" : "s"}</span><svg class="icon" aria-hidden="true"><use href="#i-check"></use></svg>`;
      if (photos.length >= maxPhotos) {
        els.uploadSub.textContent = "That’s the max! Remove a photo to swap it out, or lock in.";
      } else if (photos.length > 0) {
        els.uploadSub.textContent = `Nice! ${photos.length} photo${photos.length === 1 ? "" : "s"} added. Add another or lock in when done.`;
      } else {
        els.uploadSub.textContent = `Add up to ${maxPhotos} photos. Every photo needs a caption. Lock in when you’re done.`;
      }
      if (!photos.length) els.lockBtn.innerHTML = `<span>Lock in my photos</span><svg class="icon" aria-hidden="true"><use href="#i-check"></use></svg>`;
    }
  }

  /* ---------------------------------------------------------
     Waiting / bracket
     --------------------------------------------------------- */

  function renderWaiting(next, me) {
    const photoCount = Object.keys(next.photos).length;
    els.waitKicker.textContent = "GET READY";
    els.waitTitle.textContent = "Look at the big screen!";
    els.waitText.textContent = `All ${photoCount} photo${photoCount === 1 ? "" : "s"} from ${next.players.length} players are locked in. The next 1v1 is about to be revealed.`;
    const ownPhotos = me.photoIds.map((id) => next.photos[id]).filter(Boolean);
    els.waitMini.innerHTML = ownPhotos.map(() => `
      <span class="p-wait-thumb p-wait-thumb-hidden" aria-hidden="true">?</span>`).join("");
  }

  /* ---------------------------------------------------------
     Voting
     --------------------------------------------------------- */

  function voteOptionHTML(side, photo, next) {
    const color = playerColor(next, photo.ownerId);
    return `
      <button type="button" class="p-vote-option" data-side="${side}">
        <span class="p-vote-photo">
          <img src="${Snap.esc(photo.url)}" alt="${Snap.esc(photo.caption)}">
          <span class="p-vote-badge badge-own" hidden>Your photo</span>
          <span class="p-vote-badge badge-vote" hidden>Your vote</span>
          <span class="p-vote-badge badge-winner" hidden>Winner</span>
        </span>
        <span class="p-vote-info">
          <span class="p-vote-caption">${Snap.esc(photo.caption)}</span>
          <span class="p-vote-owner" hidden>
            <span class="avatar avatar-xs" style="background:${Snap.esc(color)}" aria-hidden="true">${Snap.esc(Snap.initial(photo.ownerName))}</span>
            ${Snap.esc(photo.ownerName)}
          </span>
        </span>
        <span class="p-vote-cta"><span class="cta-text">Vote for this photo</span></span>
      </button>`;
  }

  function renderVote(next, me) {
    const match = next.currentMatch;
    if (!match) return;
    const photoA = next.photos[match.a];
    const photoB = next.photos[match.b];
    if (!photoA || !photoB) return;

    els.voteRound.textContent = Snap.roundName(next.bracket.rounds, match.roundIndex);
    const ord = Snap.matchOrdinal(next, match.roundIndex, match.matchIndex);
    els.voteProgress.textContent = `Match ${ord.ordinal} of ${ord.total}`;

    const key = `${match.roundIndex}-${match.matchIndex}`;
    if (voteKey !== key) {
      voteKey = key;
      voteResultSoundKey = null;
      els.voteOptions.innerHTML = voteOptionHTML("a", photoA, next) + voteOptionHTML("b", photoB, next);
    }
    updateVoteDynamic(next, me);
  }

  function updateVoteDynamic(next, me) {
    const match = next.currentMatch;
    if (!match) return;
    const key = `${match.roundIndex}-${match.matchIndex}`;
    if (voteKey !== key) return;

    const meNow = next.players.find((p) => p.id === session.playerId) || me;
    const photoA = next.photos[match.a];
    const photoB = next.photos[match.b];
    if (!photoA || !photoB) return;

    const ownsA = photoA.ownerId === meNow.id;
    const ownsB = photoB.ownerId === meNow.id;
    const ownsBoth = ownsA && ownsB;
    const twoPlayer = next.players.length <= 2;
    const inMatch = ownsA || ownsB;
    const sitsOut = !twoPlayer && inMatch;
    const myVote = match.votes[meNow.id] || null;
    const done = match.status === "done";
    const counts = Snap.matchCounts(match);
    const canVoteNow = !done && !sitsOut;

    for (const side of ["a", "b"]) {
      const el = els.voteOptions.querySelector(`.p-vote-option[data-side="${side}"]`);
      if (!el) continue;
      const own = side === "a" ? ownsA : ownsB;
      el.classList.toggle("is-own", own);
      el.classList.toggle("is-selected", !done && myVote === side);
      el.classList.toggle("is-winner", done && match.winnerSide === side);
      el.classList.toggle("is-loser", done && match.winnerSide !== side);
      el.disabled = !canVoteNow;

      const ownBadge = el.querySelector(".badge-own");
      const voteBadge = el.querySelector(".badge-vote");
      const winBadge = el.querySelector(".badge-winner");
      const ownerRow = el.querySelector(".p-vote-owner");
      if (ownerRow) ownerRow.hidden = !done;
      if (ownBadge) ownBadge.hidden = !(own && done);
      if (voteBadge) voteBadge.hidden = !(!done && myVote === side);
      if (winBadge) winBadge.hidden = !(done && match.winnerSide === side);

      const cta = el.querySelector(".cta-text");
      if (!cta) continue;
      if (done) {
        cta.textContent = match.winnerSide === side ? "Winner!" : "Eliminated";
      } else if (sitsOut) {
        cta.textContent = ownsBoth ? "Both photos are yours" : "You’re in this match — sit tight";
      } else if (myVote === side) {
        cta.textContent = "Your vote ✓";
      } else if (myVote) {
        cta.textContent = "Switch vote to this one";
      } else {
        cta.textContent = "Vote for this photo";
      }
    }

    if (done) {
      const winner = next.photos[match.winner];
      const winnerVotes = match.winnerSide === "a" ? counts.a : counts.b;
      const pickWon = !!myVote && myVote === match.winnerSide;
      const pickLost = !!myVote && myVote !== match.winnerSide;

      els.voteTitle.textContent = pickWon ? "You picked the winner!" : pickLost ? "So close!" : "Winner revealed!";
      if (sitsOut) {
        els.voteInstruction.textContent = ownsBoth
          ? "Both photos were yours — you sat this one out."
          : "You were in this matchup — you sat the vote out.";
      } else if (pickWon) {
        els.voteInstruction.textContent = "Your pick took the match. Onto the next!";
      } else if (pickLost) {
        els.voteInstruction.textContent = "Your pick got knocked out. Better luck next matchup.";
      } else {
        els.voteInstruction.textContent = "Votes are in!";
      }

      if (voteResultSoundKey !== key) {
        voteResultSoundKey = key;
        if (pickWon) Snap.Sound.play("win");
        else if (pickLost) Snap.Sound.play("unready");
        else Snap.Sound.play("pop");
      }

      const resultTitle = sitsOut
        ? "You sat this one out"
        : pickWon
          ? "Your pick won!"
          : pickLost
            ? "Your pick got knocked out"
            : "Winner revealed!";
      const tieNote = match.tiebreak ? " Dead heat — a coin flip decided it!" : "";

      els.voteResult.className = `p-vote-result ${pickWon ? "is-win" : pickLost ? "is-lose" : ""}`.trim();
      els.voteResult.innerHTML = `
        <strong>${Snap.esc(resultTitle)}</strong>
        <p>${Snap.esc(winner.caption)} by ${Snap.esc(winner.ownerName)} won with ${winnerVotes} of ${counts.total} vote${counts.total === 1 ? "" : "s"}.${tieNote}</p>`;
      els.voteResult.hidden = false;
      return;
    }

    els.voteResult.hidden = true;
    els.voteResult.innerHTML = "";
    if (sitsOut) {
      els.voteTitle.textContent = "You’re in this one!";
      els.voteInstruction.textContent = ownsBoth
        ? "Both photos are yours — sit tight while everyone else votes."
        : "You’re in this matchup — sit tight while everyone else votes.";
    } else if (twoPlayer) {
      els.voteTitle.textContent = "Pick your favorite!";
      els.voteInstruction.textContent = myVote
        ? "Vote locked in! You can switch it until the host reveals."
        : "Two-player showdown: vote for your favorite pic!";
    } else {
      els.voteTitle.textContent = "Pick your favorite!";
      els.voteInstruction.textContent = myVote
        ? "Vote locked in! You can switch it until the host reveals."
        : "You get one vote. Pick your favorite.";
    }
  }

  /* ---------------------------------------------------------
     Champion
     --------------------------------------------------------- */

  function renderChampion(next, me) {
    const champion = next.photos[next.championPhotoId];
    if (!champion) return;
    const mine = champion.ownerId === me.id;

    els.champPhoto.innerHTML = `<img src="${Snap.esc(champion.url)}" alt="${Snap.esc(champion.caption)}">`;
    els.champTitle.textContent = mine ? "Your photo took the crown!" : `${champion.ownerName} takes the crown!`;
    els.champText.textContent = `“${champion.caption}” beat the whole bracket. ${mine ? "You are the official Snap Clash champion." : "GG — rematch incoming…"}`;

    if (lastChampionCelebratedId !== champion.id) {
      lastChampionCelebratedId = champion.id;
      if (mine) {
        Snap.Sound.play("fanfare");
        confetti.celebrate(5000);
      } else {
        Snap.Sound.play("pop");
      }
    }
  }

  /* ---------------------------------------------------------
     Event handlers
     --------------------------------------------------------- */

  function bindEvents() {
    els.joinCode.addEventListener("input", () => {
      els.joinCode.value = Snap.formatCode(els.joinCode.value);
      els.joinError.hidden = true;
    });

    els.joinName.addEventListener("input", () => {
      els.joinError.hidden = true;
    });

    els.joinForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (joinBusy) return;
      const code = Snap.formatCode(els.joinCode.value);
      const name = els.joinName.value.trim();
      if (code.length !== 4) {
        els.joinError.textContent = "Enter the 4-letter room code from the host screen.";
        els.joinError.hidden = false;
        els.joinCode.focus();
        Snap.Sound.play("error");
        return;
      }
      if (!name) {
        els.joinError.textContent = "Give yourself a name first.";
        els.joinError.hidden = false;
        els.joinName.focus();
        Snap.Sound.play("error");
        return;
      }
      joinBusy = true;
      els.joinBtn.disabled = true;
      els.joinError.hidden = true;
      try {
        const res = await Snap.api("/api/join", { code, name });
        saveSession({ code: res.code, playerId: res.playerId, token: res.token, name: res.name });
        try { history.replaceState(null, "", `${location.pathname}?code=${res.code}`); } catch {}
        Snap.Sound.play("join");
        connectPlayer();
      } catch (err) {
        els.joinError.textContent = Snap.errorMessage(err, "Could not join that room.");
        els.joinError.hidden = false;
        Snap.Sound.play("error");
      } finally {
        joinBusy = false;
        els.joinBtn.disabled = false;
      }
    });

    els.leaveBtn.addEventListener("click", async () => {
      if (!session) return;
      if (!window.confirm("Leave the lobby?")) return;
      try {
        await post("player/leave");
        leaveToJoin("", true);
      } catch (err) {
        reportError(err, "Could not leave the room.");
      }
    });

    els.readyBtn.addEventListener("click", async () => {
      if (!state || !session || readyBusy) return;
      const me = state.players.find((p) => p.id === session.playerId);
      if (!me) return;
      readyBusy = true;
      try {
        const next = !me.ready;
        await post("player/ready", { ready: next });
        Snap.Sound.play(next ? "ready" : "unready");
      } catch (err) {
        reportError(err, "Could not update your ready status.");
      } finally {
        readyBusy = false;
      }
    });

    // Photo picker
    const openPicker = () => {
      if (pendingBusy || uploadBusy) return;
      els.fileInput.click();
    };
    els.dropzone.addEventListener("click", openPicker);
    els.dropzone.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openPicker();
      }
    });
    els.fileInput.addEventListener("change", () => {
      const file = els.fileInput.files && els.fileInput.files[0];
      els.fileInput.value = "";
      if (file) handleFile(file);
    });
    ["dragenter", "dragover"].forEach((evt) => {
      els.dropzone.addEventListener(evt, (event) => {
        event.preventDefault();
        event.stopPropagation();
        els.dropzone.classList.add("is-dragover");
      });
    });
    ["dragleave", "dragend"].forEach((evt) => {
      els.dropzone.addEventListener(evt, (event) => {
        event.preventDefault();
        event.stopPropagation();
        els.dropzone.classList.remove("is-dragover");
      });
    });
    els.dropzone.addEventListener("drop", (event) => {
      event.preventDefault();
      event.stopPropagation();
      els.dropzone.classList.remove("is-dragover");
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) handleFile(file);
    });

    els.caption.addEventListener("input", () => {
      updateCaptionCount();
      showUploadError("");
    });

    els.promptBtn.addEventListener("click", pickPrompt);

    els.uploadForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (uploadBusy || pendingBusy) return;
      if (!pendingImage) {
        showUploadError("Pick a photo first.");
        els.dropzone.focus();
        Snap.Sound.play("error");
        return;
      }
      const caption = els.caption.value.trim();
      if (!caption) {
        showUploadError("Give your photo a caption first.");
        els.caption.focus();
        Snap.Sound.play("error");
        return;
      }
      uploadBusy = true;
      els.addPhotoBtn.disabled = true;
      showUploadError("");
      try {
        await post("player/upload", { imageDataUrl: pendingImage, caption });
        pendingImage = null;
        els.caption.value = "";
        updateCaptionCount();
        updatePreviewUI();
        Snap.Sound.play("upload");
      } catch (err) {
        showUploadError(Snap.errorMessage(err, "Could not upload that photo."));
        Snap.Sound.play("error");
      } finally {
        uploadBusy = false;
        els.addPhotoBtn.disabled = false;
      }
    });

    els.uploadGallery.addEventListener("click", async (event) => {
      const btn = event.target.closest("[data-remove]");
      if (!btn || !state || !session) return;
      const me = state.players.find((p) => p.id === session.playerId);
      if (!me || me.locked) return;
      try {
        await post("player/remove-photo", { photoId: btn.dataset.remove });
        Snap.Sound.play("unready");
      } catch (err) {
        reportError(err, "Could not remove that photo.");
      }
    });

    els.lockBtn.addEventListener("click", async () => {
      if (!state || !session || lockBusy) return;
      const me = state.players.find((p) => p.id === session.playerId);
      if (!me || me.photoIds.length < 1) return;
      lockBusy = true;
      try {
        Snap.Sound.play("lock");
        await post("player/lock", { locked: true });
      } catch (err) {
        reportError(err, "Could not lock in your photos.");
      } finally {
        lockBusy = false;
      }
    });

    els.unlockBtn.addEventListener("click", async () => {
      if (!state || !session || lockBusy) return;
      lockBusy = true;
      try {
        Snap.Sound.play("click");
        await post("player/lock", { locked: false });
      } catch (err) {
        reportError(err, "Could not unlock your photos.");
      } finally {
        lockBusy = false;
      }
    });

    els.voteOptions.addEventListener("click", async (event) => {
      const btn = event.target.closest(".p-vote-option");
      if (!btn || btn.disabled || !state || !session || voteBusy) return;
      const side = btn.dataset.side;
      if (side !== "a" && side !== "b") return;
      voteBusy = true;
      Snap.Sound.play("vote");
      try {
        await post("player/vote", { side });
      } catch (err) {
        reportError(err, "Could not send that vote.");
      } finally {
        voteBusy = false;
      }
    });
  }

  /* ---------------------------------------------------------
     Init
     --------------------------------------------------------- */

  function init() {
    confetti = Snap.createConfetti();
    bindEvents();
    updateCaptionCount();
    updatePreviewUI();

    const params = new URLSearchParams(location.search);
    const codeFromUrl = Snap.formatCode(params.get("code") || "");
    if (codeFromUrl) els.joinCode.value = codeFromUrl;

    const saved = loadSession();
    if (saved && (!codeFromUrl || saved.code === codeFromUrl)) {
      session = saved;
      connectPlayer();
    } else {
      resetHeader();
      showJoinScreen("");
      if (codeFromUrl) els.joinName.focus();
    }
  }

  init();
})();
