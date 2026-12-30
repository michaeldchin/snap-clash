/* =========================================================
   SNAP CLASH — Photo Bracket Party Game
   ========================================================= */
(() => {
  "use strict";

  const MAX_ENTRIES = 16;
  const CAPTION_MAX = 90;
  const AUTHOR_MAX = 24;
  const DB_NAME = "snap-clash-db";
  const DB_STORE = "state";
  const PREFS_KEY = "snap-clash-prefs-v1";
  const FULL_KEY = "snap-clash-full-v1";

  const CAPTION_PROMPTS = [
    "Golden hour on the balcony",
    "Sunday breakfast",
    "Found a quiet spot in the park",
    "The view from the top floor",
    "Fresh coffee, slow morning",
    "Late lunch with friends",
    "Last light before the rain",
    "Weekend market",
    "The cat has claimed the chair",
    "A short walk after work",
    "Fresh out of the oven",
    "Waiting for the train",
    "Backyard garden in early summer",
    "Movie night setup",
    "One last slice of pizza",
    "A very serious nap",
    "Road trip stop",
    "The calm before the party"
  ];

  const MODE_META = {
    classic: { tag: "CAPTION LOCK" },
    remix: { tag: "CAPTION REMIX" },
    none: { tag: "NO CAPTIONS" }
  };

  const isValidMode = (mode) => Object.prototype.hasOwnProperty.call(MODE_META, mode);

  /* ---------------------------------------------------------
     Tiny helpers
     --------------------------------------------------------- */

  const $ = (sel, root = document) => root.querySelector(sel);

  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[ch]));

  const uid = (prefix = "id") => {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return `${prefix}-${window.crypto.randomUUID()}`;
    }
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  };

  const shuffleInPlace = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const shuffled = (arr) => shuffleInPlace([...arr]);

  const nextPowerOfTwo = (n) => {
    let p = 2;
    while (p < n) p *= 2;
    return p;
  };

  const initial = (name) => {
    const text = String(name || "").trim();
    return text ? Array.from(text)[0].toUpperCase() : "?";
  };

  const bgUrl = (src) => `url("${String(src || "").replace(/"/g, "%22")}")`;

  const shake = (node) => {
    if (!node) return;
    node.classList.remove("is-shaking");
    void node.offsetWidth;
    node.classList.add("is-shaking");
    setTimeout(() => node.classList.remove("is-shaking"), 460);
  };

  const safePlay = (name, arg) => {
    try { Sound.play(name, arg); } catch {}
  };

  /* ---------------------------------------------------------
     DOM refs
     --------------------------------------------------------- */

  const els = {
    // header
    brandBtn: $("#brand-btn"),
    howBtn: $("#how-btn"),
    soundBtn: $("#sound-btn"),
    soundIcon: $("#sound-icon"),
    fullscreenBtn: $("#fullscreen-btn"),
    headerModeTag: $("#header-mode-tag"),

    // setup
    modeSelect: $("#mode-select"),
    lineupGrid: $("#lineup-grid"),
    lineupCount: $("#lineup-count"),
    lineupTools: $(".lineup-tools"),
    clearLineupBtn: $("#clear-lineup-btn"),
    addCard: $("#add-card"),
    entryForm: $("#entry-form"),
    dropzone: $("#dropzone"),
    fileInput: $("#file-input"),
    dzEmpty: $("#dz-empty"),
    dzPreview: $("#dz-preview"),
    previewImg: $("#preview-img"),
    dzLoading: $("#dz-loading"),
    browseBtn: $("#browse-btn"),
    changeImageBtn: $("#change-image-btn"),
    clearImageBtn: $("#clear-image-btn"),
    captionInput: $("#caption-input"),
    captionCount: $("#caption-count"),
    promptBtn: $("#prompt-btn"),
    authorInput: $("#author-input"),
    addEntryBtn: $("#add-entry-btn"),
    startTitle: $("#start-title"),
    startBtn: $("#start-btn"),

    // bracket
    bracketHeading: $("#bracket-heading"),
    bracketSub: $("#bracket-sub"),
    bracketModeNote: $("#bracket-mode-note"),
    bracketWrap: $("#bracket-wrap"),
    bracketInner: $("#bracket-inner"),
    bracketProgressLabel: $("#bracket-progress-label"),
    nextMatchBtn: $("#next-match-btn"),
    bracketEditBtn: $("#bracket-edit-btn"),

    // match
    matchTopbar: $(".match-topbar"),
    exitMatchBtn: $("#exit-match-btn"),
    roundPill: $("#round-pill"),
    matchProgressLabel: $("#match-progress"),
    arena: $("#arena"),
    leftCard: $("#contender-left"),
    rightCard: $("#contender-right"),
    leftImg: $("#left-img"),
    rightImg: $("#right-img"),
    leftBlur: $("#left-blur"),
    rightBlur: $("#right-blur"),
    leftCaption: $("#left-caption"),
    rightCaption: $("#right-caption"),
    leftCredit: $("#left-credit"),
    rightCredit: $("#right-credit"),
    leftAvatar: $("#left-avatar"),
    rightAvatar: $("#right-avatar"),
    leftFloat: $("#left-float"),
    rightFloat: $("#right-float"),
    tugTrack: $("#tug-track"),
    tugLeft: $("#tug-left"),
    tugRight: $("#tug-right"),
    votesLeft: $("#votes-left"),
    votesRight: $("#votes-right"),
    lockBtn: $("#lock-btn"),
    matchAnnouncer: $("#match-announcer"),

    resultOverlay: $("#result-overlay"),
    resultBlur: $("#result-blur"),
    resultImg: $("#result-img"),
    resultCaption: $("#result-caption"),
    resultCredit: $("#result-credit"),
    resultVotes: $("#result-votes"),
    resultTie: $("#result-tie"),
    resultNextBtn: $("#result-next-btn"),

    // champion
    champBlur: $("#champ-blur"),
    champImg: $("#champ-img"),
    champCaption: $("#champ-caption"),
    champCredit: $("#champ-credit"),
    champWins: $("#champ-wins"),
    champVotesReceived: $("#champ-votes-received"),
    champTotalVotes: $("#champ-total-votes"),
    rematchBtn: $("#rematch-btn"),
    saveCardBtn: $("#save-card-btn"),
    champEditBtn: $("#champ-edit-btn"),

    // dialogs
    howDialog: $("#how-dialog"),
    confirmDialog: $("#confirm-dialog"),
    confirmTitle: $("#confirm-title"),
    confirmText: $("#confirm-text"),
    confirmOk: $("#confirm-ok"),
    confirmCancel: $("#confirm-cancel"),
    toastStack: $("#toast-stack")
  };

  const screenEls = {
    setup: $("#screen-setup"),
    bracket: $("#screen-bracket"),
    match: $("#screen-match"),
    champion: $("#screen-champion")
  };

  /* ---------------------------------------------------------
     Sound engine (Web Audio, zero assets)
     --------------------------------------------------------- */

  const Sound = (() => {
    let ctx = null;
    let master = null;
    let sfxBus = null;
    let noiseBuffer = null;
    let muted = false;

    function ensureCtx() {
      if (ctx) {
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        return ctx;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : 0.85;
        master.connect(ctx.destination);

        sfxBus = ctx.createGain();
        sfxBus.gain.value = 0.9;
        sfxBus.connect(master);

        const len = Math.floor(ctx.sampleRate * 1);
        noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        return ctx;
      } catch {
        return null;
      }
    }

    function tone(freq, opts = {}) {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      const {
        type = "sine",
        dur = 0.15,
        vol = 0.2,
        when = 0,
        slide = null,
        dest = null,
        attack = 0.006
      } = opts;
      const t0 = c.currentTime + Math.max(0, when);
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freq), t0);
      if (slide != null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t0 + Math.max(0.03, dur));
      }
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + Math.min(attack, dur * 0.4));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(0.04, dur));
      osc.connect(g);
      g.connect(dest || sfxBus);
      osc.start(t0);
      osc.stop(t0 + Math.max(0.05, dur) + 0.03);
    }

    function noise(opts = {}) {
      if (muted) return;
      const c = ensureCtx();
      if (!c || !noiseBuffer) return;
      const {
        dur = 0.2,
        vol = 0.12,
        when = 0,
        freq = 1800,
        slide = null,
        q = 0.8,
        type = "bandpass",
        dest = null
      } = opts;
      const t0 = c.currentTime + Math.max(0, when);
      const src = c.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;
      const filter = c.createBiquadFilter();
      filter.type = type;
      filter.Q.value = q;
      filter.frequency.setValueAtTime(Math.max(30, freq), t0);
      if (slide != null) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t0 + Math.max(0.03, dur));
      }
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(0.04, dur));
      src.connect(filter);
      filter.connect(g);
      g.connect(dest || sfxBus);
      src.start(t0);
      src.stop(t0 + Math.max(0.05, dur) + 0.03);
    }

    const sfx = {
      click() {
        tone(620, { type: "triangle", dur: 0.06, vol: 0.11 });
      },
      select() {
        tone(700, { type: "triangle", dur: 0.08, vol: 0.12, slide: 920 });
      },
      pop() {
        tone(420, { type: "sine", dur: 0.12, vol: 0.2, slide: 760 });
      },
      add() {
        tone(587.33, { type: "triangle", dur: 0.1, vol: 0.16 });
        tone(880, { type: "triangle", dur: 0.18, vol: 0.16, when: 0.08 });
        noise({ dur: 0.18, vol: 0.04, freq: 5000, type: "highpass", when: 0.06 });
      },
      remove() {
        tone(320, { type: "triangle", dur: 0.16, vol: 0.15, slide: 150 });
      },
      error() {
        tone(155, { type: "sawtooth", dur: 0.14, vol: 0.12 });
        tone(130, { type: "sawtooth", dur: 0.2, vol: 0.1, when: 0.12 });
      },
      voteLeft() {
        tone(360, { type: "triangle", dur: 0.08, vol: 0.2, slide: 500 });
        noise({ dur: 0.045, vol: 0.04, freq: 2600, type: "highpass" });
      },
      voteRight() {
        tone(500, { type: "triangle", dur: 0.08, vol: 0.2, slide: 370 });
        noise({ dur: 0.045, vol: 0.04, freq: 2600, type: "highpass" });
      },
      whoosh() {
        noise({ dur: 0.44, vol: 0.14, freq: 350, slide: 2800, q: 0.9 });
      },
      lock() {
        noise({ dur: 0.55, vol: 0.18, freq: 300, slide: 3600, q: 0.8 });
        tone(82, { type: "sine", dur: 0.5, vol: 0.32, slide: 48, when: 0.42 });
      },
      win() {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          tone(f, { type: "triangle", dur: 0.34, vol: 0.17, when: i * 0.085 })
        );
        noise({ dur: 0.4, vol: 0.09, freq: 5000, type: "highpass", when: 0.24 });
      },
      fanfare() {
        const seq = [523.25, 523.25, 523.25, 659.25, 783.99, 1046.5, 1318.51];
        const times = [0, 0.13, 0.26, 0.4, 0.54, 0.68, 0.9];
        seq.forEach((f, i) => tone(f, { type: "square", dur: 0.2, vol: 0.1, when: times[i] }));
        seq.forEach((f, i) => tone(f / 2, { type: "triangle", dur: 0.3, vol: 0.13, when: times[i] }));
        [261.63, 329.63, 392, 523.25].forEach((f) =>
          tone(f, { type: "sawtooth", dur: 1.9, vol: 0.045, when: 1.1, attack: 0.05 })
        );
        noise({ dur: 0.6, vol: 0.13, freq: 5200, type: "highpass", when: 1.1 });
        tone(1567.98, { type: "triangle", dur: 0.4, vol: 0.12, when: 1.1 });
      },
      remix() {
        [440, 554.37, 659.25, 880, 739.99].forEach((f, i) =>
          tone(f, { type: "square", dur: 0.065, vol: 0.08, when: i * 0.055 })
        );
        noise({ dur: 0.34, vol: 0.09, freq: 700, slide: 4200 });
      },
      tick() {
        tone(920, { type: "square", dur: 0.03, vol: 0.06 });
      }
    };

    function play(name, arg) {
      if (muted) return;
      const fn = sfx[name];
      if (fn) {
        try { fn(arg); } catch {}
      }
    }

    function setMuted(next) {
      muted = !!next;
      if (master) master.gain.value = muted ? 0 : 0.85;
    }

    return {
      play,
      setMuted,
      isMuted: () => muted
    };
  })();

  /* ---------------------------------------------------------
     Confetti
     --------------------------------------------------------- */

  const confetti = (() => {
    const canvas = document.getElementById("confetti-canvas");
    const ctx = canvas.getContext("2d");
    const colors = ["#29bf12", "#abff4f", "#08bdbd", "#f21b3f", "#ff9914"];
    const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let particles = [];
    let raf = null;
    let celebrationTimer = null;
    let W = 1;
    let H = 1;
    let dpr = 1;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = Math.max(1, window.innerWidth);
      H = Math.max(1, window.innerHeight);
      canvas.width = Math.floor(W * dpr);
      canvas.height = Math.floor(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function addParticles(x, y, count, opts = {}) {
      const {
        angle = -Math.PI / 2,
        spread = Math.PI * 0.8,
        speed = 13,
        gravity = 0.26,
        life = 130
      } = opts;
      const n = reduceMotion ? Math.min(count, 16) : count;
      for (let i = 0; i < n; i++) {
        const a = angle + (Math.random() - 0.5) * spread;
        const sp = speed * (0.45 + Math.random() * 0.85);
        const shapeRoll = Math.random();
        particles.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          size: 5 + Math.random() * 8,
          color: colors[Math.floor(Math.random() * colors.length)],
          rot: Math.random() * Math.PI * 2,
          vr: (Math.random() - 0.5) * 0.3,
          shape: shapeRoll < 0.28 ? "circle" : (shapeRoll < 0.58 ? "ribbon" : "rect"),
          life: life * (0.7 + Math.random() * 0.6),
          age: 0,
          gravity,
          drag: 0.992,
          wobble: Math.random() * Math.PI * 2,
          wobbleSpeed: 0.05 + Math.random() * 0.06
        });
      }
      if (particles.length > 1500) particles.splice(0, particles.length - 1500);
      ensureLoop();
    }

    function ensureLoop() {
      if (!raf) raf = requestAnimationFrame(loop);
    }

    function loop() {
      raf = null;
      ctx.clearRect(0, 0, W, H);
      if (!particles.length) return;
      const next = [];
      for (const p of particles) {
        p.age++;
        p.vy += p.gravity;
        p.vx *= p.drag;
        p.vy *= p.drag;
        p.x += p.vx + Math.sin(p.wobble + p.age * p.wobbleSpeed) * 0.8;
        p.y += p.vy;
        p.rot += p.vr;
        if (p.age < p.life && p.y < H + 50) {
          next.push(p);
          const alpha = Math.min(1, (p.life - p.age) / 30);
          ctx.save();
          ctx.globalAlpha = Math.max(0, alpha);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          if (p.shape === "circle") {
            ctx.beginPath();
            ctx.arc(0, 0, p.size * 0.55, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.shape === "ribbon") {
            ctx.fillRect(-p.size * 0.22, -p.size * 0.85, p.size * 0.44, p.size * 1.7);
          } else {
            ctx.fillRect(-p.size * 0.7, -p.size * 0.4, p.size * 1.4, p.size * 0.8);
          }
          ctx.restore();
        }
      }
      particles = next;
      if (particles.length) raf = requestAnimationFrame(loop);
      else ctx.clearRect(0, 0, W, H);
    }

    function burst(xFrac = 0.5, yFrac = 0.45, count = 130, opts = {}) {
      addParticles(W * xFrac, H * yFrac, count, opts);
    }

    function cannons(count = 80) {
      addParticles(0, H * 0.82, count, { angle: -Math.PI * 0.32, spread: Math.PI * 0.3, speed: 17, gravity: 0.24 });
      addParticles(W, H * 0.82, count, { angle: -Math.PI * 0.68, spread: Math.PI * 0.3, speed: 17, gravity: 0.24 });
    }

    function stopCelebration() {
      if (celebrationTimer) {
        clearInterval(celebrationTimer);
        celebrationTimer = null;
      }
    }

    function celebrate(duration = 8000) {
      stopCelebration();
      if (reduceMotion) {
        burst(0.5, 0.35, 50);
        return;
      }
      burst(0.5, 0.35, 150, { speed: 15, spread: Math.PI * 1.7 });
      cannons(90);
      let waves = 0;
      celebrationTimer = setInterval(() => {
        if (waves % 2 === 0) cannons(70);
        else burst(0.5, 0.3, 100, { speed: 14 });
        waves++;
      }, 1300);
      setTimeout(() => stopCelebration(), duration);
    }

    function clear() {
      particles = [];
      stopCelebration();
      if (raf) {
        cancelAnimationFrame(raf);
        raf = null;
      }
      ctx.clearRect(0, 0, W, H);
    }

    resize();
    window.addEventListener("resize", resize);

    return { burst, cannons, celebrate, stopCelebration, clear };
  })();

  /* ---------------------------------------------------------
     Toasts, dialogs, confirm
     --------------------------------------------------------- */

  function toast(message, type = "info") {
    if (!els.toastStack) return;
    const icons = { success: "✓", warn: "!", remix: "↻", info: "i" };
    const t = document.createElement("div");
    t.className = `toast toast-${type}`;
    const icon = document.createElement("span");
    icon.className = "toast-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = icons[type] || icons.info;
    const text = document.createElement("span");
    text.textContent = message;
    t.append(icon, text);
    els.toastStack.appendChild(t);
    while (els.toastStack.children.length > 4) els.toastStack.firstElementChild.remove();
    setTimeout(() => {
      t.classList.add("is-out");
      setTimeout(() => t.remove(), 280);
    }, 3100);
  }

  function openDialog(dialog) {
    if (!dialog) return;
    try {
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
    } catch {
      dialog.setAttribute("open", "");
    }
  }

  function closeDialog(dialog) {
    if (!dialog) return;
    try {
      if (typeof dialog.close === "function") dialog.close();
      else dialog.removeAttribute("open");
    } catch {
      dialog.removeAttribute("open");
    }
  }

  let confirmResolve = null;
  let confirmSettled = true;

  function askConfirm({ title, text, okLabel = "Confirm", cancelLabel = "Cancel" }) {
    return new Promise((resolve) => {
      if (!els.confirmDialog) {
        resolve(window.confirm(text || title));
        return;
      }
      if (confirmResolve && !confirmSettled) {
        const previous = confirmResolve;
        confirmSettled = true;
        previous(false);
      }
      confirmResolve = resolve;
      confirmSettled = false;
      els.confirmTitle.textContent = title || "Are you sure?";
      els.confirmText.textContent = text || "";
      els.confirmOk.textContent = okLabel;
      els.confirmCancel.textContent = cancelLabel;
      openDialog(els.confirmDialog);
    });
  }

  function settleConfirm(value) {
    if (confirmSettled) return;
    confirmSettled = true;
    const resolver = confirmResolve;
    confirmResolve = null;
    closeDialog(els.confirmDialog);
    if (resolver) resolver(value);
  }

  /* ---------------------------------------------------------
     Persistent state
     --------------------------------------------------------- */

  const state = {
    mode: "classic",
    muted: false,
    entries: [],
    hasSavedLineup: false,
    screen: "setup",
    bracket: null,
    runtime: null,
    champion: null,
    pendingImage: null,
    pendingImageBusy: false
  };

  let dbPromise = null;

  function getDB() {
    if (!("indexedDB" in window)) return Promise.resolve(null);
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      let req;
      try {
        req = indexedDB.open(DB_NAME, 1);
      } catch {
        resolve(null);
        return;
      }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    });
    return dbPromise;
  }

  function idbGet(key) {
    return getDB().then((db) => {
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const req = db.transaction(DB_STORE, "readonly").objectStore(DB_STORE).get(key);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }).catch(() => null);
  }

  function idbPut(key, value) {
    return getDB().then((db) => {
      if (!db) return false;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(DB_STORE, "readwrite");
          tx.objectStore(DB_STORE).put(value, key);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
          tx.onabort = () => resolve(false);
        } catch {
          resolve(false);
        }
      });
    }).catch(() => false);
  }

  function readPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  }

  function applyPrefs(data, prefs) {
    if (!data || !prefs) return data;
    if (typeof prefs.muted === "boolean") data.muted = prefs.muted;
    if (isValidMode(prefs.mode)) data.mode = prefs.mode;
    return data;
  }

  async function loadSavedState() {
    const prefs = readPrefs();
    const idbData = await idbGet("game");
    if (idbData && Array.isArray(idbData.entries)) return applyPrefs(idbData, prefs);
    try {
      const raw = localStorage.getItem(FULL_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.entries)) return applyPrefs(parsed, prefs);
      }
    } catch {}
    return prefs;
  }

  let saveTimer = null;

  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      saveStateNow();
    }, 260);
  }

  async function saveStateNow() {
    const data = {
      version: 1,
      mode: state.mode,
      muted: state.muted,
      entries: state.entries
    };
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ version: 1, mode: state.mode, muted: state.muted }));
    } catch {}
    const ok = await idbPut("game", data);
    if (!ok) {
      try {
        localStorage.setItem(FULL_KEY, JSON.stringify(data));
      } catch {}
    }
  }

  function sanitizeEntries(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((e) => e && !e.demo && typeof e.image === "string" && e.image.startsWith("data:image/") && typeof e.caption === "string" && e.caption.trim())
      .slice(0, MAX_ENTRIES)
      .map((e) => ({
        id: typeof e.id === "string" && e.id ? e.id : uid("entry"),
        image: e.image,
        caption: e.caption.slice(0, CAPTION_MAX),
        author: String(e.author || "Mystery maker").slice(0, AUTHOR_MAX)
      }));
  }

  /* ---------------------------------------------------------
     Demo pack
     --------------------------------------------------------- */

  const DEMO_FRAME = `<rect x="-172" y="-172" width="344" height="344" rx="72" fill="#090616" fill-opacity=".34" stroke="#ffffff" stroke-opacity=".42" stroke-width="10"/>`;

  const DEMO_SCENE_ART = [
    // 1 — Judging cat
    () => `${DEMO_FRAME}
      <path d="M-118 -20 L-124 -132 L-46 -88 Q0 -104 46 -88 L124 -132 L118 -20 Q146 46 108 104 Q58 156 0 156 Q-58 156 -108 104 Q-146 46 -118 -20Z" fill="#fff7e8" stroke="#160a2e" stroke-width="10" stroke-linejoin="round"/>
      <path d="M-104 -42 L-108 -102 L-64 -76Z" fill="#ff8fb8"/>
      <path d="M104 -42 L108 -102 L64 -76Z" fill="#ff8fb8"/>
      <ellipse cx="-54" cy="20" rx="27" ry="32" fill="#160a2e"/>
      <ellipse cx="54" cy="20" rx="27" ry="32" fill="#160a2e"/>
      <path d="M-84 2 Q-54 -18 -24 2" fill="none" stroke="#160a2e" stroke-width="12" stroke-linecap="round"/>
      <path d="M24 2 Q54 -18 84 2" fill="none" stroke="#160a2e" stroke-width="12" stroke-linecap="round"/>
      <circle cx="-44" cy="27" r="10" fill="#ffe45e"/>
      <circle cx="-41" cy="27" r="4.5" fill="#160a2e"/>
      <circle cx="64" cy="27" r="10" fill="#ffe45e"/>
      <circle cx="67" cy="27" r="4.5" fill="#160a2e"/>
      <path d="M-13 66 L13 66 L0 83Z" fill="#ff8fb8" stroke="#160a2e" stroke-width="6" stroke-linejoin="round"/>
      <path d="M0 83 Q-20 108 -44 93 M0 83 Q20 108 44 93" fill="none" stroke="#160a2e" stroke-width="8" stroke-linecap="round"/>
      <path d="M-92 78 L-146 62 M-92 96 L-146 102 M92 78 L146 62 M92 96 L146 102" fill="none" stroke="#160a2e" stroke-width="6" stroke-linecap="round"/>`,

    // 2 — Pizza slice with a crown
    () => `${DEMO_FRAME}
      <path d="M-150 -80 Q0 -136 150 -80 L22 142 Q0 166 -22 142Z" fill="#ffd166" stroke="#fff7e8" stroke-width="10" stroke-linejoin="round"/>
      <path d="M-150 -80 Q0 -136 150 -80 L142 -34 Q0 -88 -142 -34Z" fill="#d97706" stroke="#160a2e" stroke-width="8" stroke-linejoin="round"/>
      <path d="M-60 -156 L-30 -122 L0 -158 L30 -122 L60 -156 L48 -108 L-48 -108Z" fill="#ffe45e" stroke="#160a2e" stroke-width="8" stroke-linejoin="round"/>
      <circle cx="-62" cy="-18" r="24" fill="#e11d48" stroke="#160a2e" stroke-width="7"/>
      <circle cx="38" cy="-14" r="21" fill="#e11d48" stroke="#160a2e" stroke-width="7"/>
      <circle cx="-6" cy="42" r="22" fill="#e11d48" stroke="#160a2e" stroke-width="7"/>
      <circle cx="-36" cy="94" r="13" fill="#e11d48" stroke="#160a2e" stroke-width="6"/>
      <circle cx="26" cy="86" r="15" fill="#e11d48" stroke="#160a2e" stroke-width="6"/>
      <path d="M-110 -24 Q-100 20 -78 10 Q-70 46 -50 32" fill="none" stroke="#ffb23f" stroke-width="13" stroke-linecap="round"/>
      <path d="M-108 8 Q-88 70 -60 112" fill="none" stroke="#fff7e8" stroke-width="8" stroke-linecap="round" opacity=".55"/>
      <path d="M94 30 l8 18 18 8 -18 8 -8 18 -8 -18 -18 -8 18 -8Z" fill="#fff7e8" opacity=".9"/>`,

    // 3 — Espresso mug with eyes
    () => `${DEMO_FRAME}
      <path d="M-138 -134 L-112 -68 L-132 -68 L-112 -10 L-160 -82 L-138 -82Z" fill="#ffe45e" stroke="#160a2e" stroke-width="6" stroke-linejoin="round"/>
      <path d="M126 -132 L152 -66 L132 -66 L152 -8 L104 -80 L126 -80Z" fill="#26e0ff" stroke="#160a2e" stroke-width="6" stroke-linejoin="round"/>
      <ellipse cx="0" cy="128" rx="156" ry="30" fill="#160a2e" fill-opacity=".45"/>
      <ellipse cx="0" cy="120" rx="132" ry="22" fill="#fff7e8" stroke="#160a2e" stroke-width="8"/>
      <path d="M-112 -58 H78 V74 Q78 128 24 128 H-58 Q-112 128 -112 74Z" fill="#fff7e8" stroke="#160a2e" stroke-width="10" stroke-linejoin="round"/>
      <path d="M78 -14 H112 Q156 -14 156 30 Q156 74 112 74 H78" fill="none" stroke="#160a2e" stroke-width="22" stroke-linecap="round"/>
      <path d="M78 -14 H112 Q156 -14 156 30 Q156 74 112 74 H78" fill="none" stroke="#fff7e8" stroke-width="10" stroke-linecap="round"/>
      <ellipse cx="-17" cy="-58" rx="95" ry="24" fill="#3b1d0f" stroke="#160a2e" stroke-width="8"/>
      <ellipse cx="-17" cy="-56" rx="72" ry="15" fill="#6b3418"/>
      <path d="M-70 -96 C-98 -122 -42 -132 -68 -158" fill="none" stroke="#ffe45e" stroke-width="10" stroke-linecap="round"/>
      <path d="M-22 -100 C-50 -126 6 -136 -20 -160" fill="none" stroke="#ffe45e" stroke-width="10" stroke-linecap="round"/>
      <path d="M26 -96 C-2 -122 52 -132 26 -160" fill="none" stroke="#ffe45e" stroke-width="10" stroke-linecap="round"/>
      <ellipse cx="-54" cy="30" rx="22" ry="25" fill="#160a2e"/>
      <ellipse cx="22" cy="30" rx="22" ry="25" fill="#160a2e"/>
      <circle cx="-46" cy="23" r="7" fill="#fff7e8"/>
      <circle cx="30" cy="23" r="7" fill="#fff7e8"/>
      <path d="M-80 -6 Q-56 -20 -30 -6 M0 -6 Q24 -20 48 -6" fill="none" stroke="#160a2e" stroke-width="8" stroke-linecap="round"/>
      <path d="M-32 82 Q-16 96 0 82 Q16 96 32 82" fill="none" stroke="#160a2e" stroke-width="8" stroke-linecap="round"/>`,

    // 4 — Chat goes quiet
    () => `${DEMO_FRAME}
      <rect x="-98" y="-160" width="196" height="320" rx="34" fill="#160a2e" stroke="#fff7e8" stroke-width="10"/>
      <rect x="-78" y="-132" width="156" height="264" rx="20" fill="#0f766e"/>
      <rect x="-28" y="-150" width="56" height="14" rx="7" fill="#160a2e"/>
      <rect x="-58" y="-104" width="102" height="42" rx="18" fill="#fff7e8"/>
      <circle cx="-38" cy="-83" r="5" fill="#160a2e"/>
      <circle cx="-22" cy="-83" r="5" fill="#160a2e"/>
      <circle cx="-6" cy="-83" r="5" fill="#160a2e"/>
      <rect x="-22" y="-42" width="84" height="38" rx="17" fill="#ffe45e"/>
      <circle cx="-2" cy="-23" r="5" fill="#160a2e"/>
      <circle cx="12" cy="-23" r="5" fill="#160a2e"/>
      <circle cx="26" cy="-23" r="5" fill="#160a2e"/>
      <rect x="-58" y="14" width="86" height="34" rx="15" fill="#fff7e8" opacity=".82"/>
      <rect x="-24" y="68" width="74" height="32" rx="14" fill="#ff8fb8"/>
      <circle cx="118" cy="-114" r="48" fill="#ff2e88" stroke="#160a2e" stroke-width="9"/>
      <path d="M102 -130 L134 -98 M134 -130 L102 -98" fill="none" stroke="#fff7e8" stroke-width="10" stroke-linecap="round"/>
      <circle cx="-136" cy="-72" r="10" fill="#fff7e8" opacity=".7"/>
      <circle cx="-142" cy="-24" r="6" fill="#fff7e8" opacity=".5"/>
      <circle cx="128" cy="90" r="8" fill="#ffe45e" opacity=".85"/>`,

    // 5 — Alien + snack bubble
    () => `${DEMO_FRAME}
      <path d="M-92 128 Q-120 30 -74 -20 L74 -20 Q120 30 92 128Z" fill="#8b4dff" stroke="#160a2e" stroke-width="10" stroke-linejoin="round"/>
      <path d="M-118 -28 Q-118 -122 0 -122 Q118 -122 118 -28 Q118 58 0 96 Q-118 58 -118 -28Z" fill="#b6ff5c" stroke="#160a2e" stroke-width="10" stroke-linejoin="round"/>
      <path d="M-32 -118 Q-54 -156 -88 -146" fill="none" stroke="#160a2e" stroke-width="9" stroke-linecap="round"/>
      <circle cx="-92" cy="-146" r="14" fill="#ffe45e" stroke="#160a2e" stroke-width="7"/>
      <ellipse cx="-50" cy="-26" rx="29" ry="41" fill="#160a2e" transform="rotate(-18 -50 -26)"/>
      <ellipse cx="50" cy="-26" rx="29" ry="41" fill="#160a2e" transform="rotate(18 50 -26)"/>
      <circle cx="-58" cy="-40" r="9" fill="#fff7e8"/>
      <circle cx="42" cy="-40" r="9" fill="#fff7e8"/>
      <path d="M-28 46 Q0 70 28 46" fill="none" stroke="#160a2e" stroke-width="9" stroke-linecap="round"/>
      <circle cx="-80" cy="42" r="12" fill="#ff8fb8" opacity=".72"/>
      <circle cx="80" cy="42" r="12" fill="#ff8fb8" opacity=".72"/>
      <circle cx="120" cy="-116" r="48" fill="#fff7e8" stroke="#160a2e" stroke-width="9"/>
      <circle cx="120" cy="-116" r="30" fill="#d97706"/>
      <circle cx="108" cy="-128" r="6" fill="#3b1d0f"/>
      <circle cx="134" cy="-120" r="6" fill="#3b1d0f"/>
      <circle cx="116" cy="-102" r="6" fill="#3b1d0f"/>
      <circle cx="136" cy="-98" r="5" fill="#3b1d0f"/>`,

    // 6 — Touched grass
    () => `${DEMO_FRAME}
      <circle cx="104" cy="-108" r="34" fill="#ffe45e" stroke="#160a2e" stroke-width="8"/>
      <g fill="none" stroke="#ffe45e" stroke-width="8" stroke-linecap="round">
        <path d="M104 -150 V-160 M104 -66 V-56 M62 -108 H52 M156 -108 H146 M76 -138 L66 -148 M144 -78 L154 -68 M144 -138 L154 -148 M76 -78 L66 -68"/>
      </g>
      <ellipse cx="0" cy="138" rx="158" ry="28" fill="#160a2e" fill-opacity=".4"/>
      <path d="M-146 130 Q-72 82 0 104 Q72 82 146 130Z" fill="#15803d" stroke="#160a2e" stroke-width="8" stroke-linejoin="round"/>
      <path d="M-104 122 Q-140 20 -118 -68 Q-72 26 -68 116Z" fill="#22c55e" stroke="#160a2e" stroke-width="8" stroke-linejoin="round"/>
      <path d="M-44 116 Q-64 -10 -26 -108 Q8 0 0 116Z" fill="#b6ff5c" stroke="#160a2e" stroke-width="8" stroke-linejoin="round"/>
      <path d="M18 116 Q10 -20 52 -92 Q74 12 62 114Z" fill="#22c55e" stroke="#160a2e" stroke-width="8" stroke-linejoin="round"/>
      <path d="M72 118 Q82 30 122 -24 Q120 52 108 122Z" fill="#b6ff5c" stroke="#160a2e" stroke-width="8" stroke-linejoin="round"/>
      <path d="M-26 -108 Q-54 -128 -24 -140" fill="none" stroke="#22c55e" stroke-width="10" stroke-linecap="round"/>
      <circle cx="-24" cy="-142" r="19" fill="#ffe45e" stroke="#160a2e" stroke-width="8"/>
      <circle cx="-24" cy="-142" r="7" fill="#ff8a3d"/>
      <path d="M-132 -126 l8 18 18 8 -18 8 -8 18 -8 -18 -18 -8 18 -8Z" fill="#fff7e8"/>
      <path d="M-138 40 l6 14 14 6 -14 6 -6 14 -6 -14 -14 -6 14 -6Z" fill="#ffe45e"/>`,

    // 7 — Disco chaos
    () => `${DEMO_FRAME}
      <path d="M0 -20 L-160 -160 L-110 -170Z" fill="#ffe45e" fill-opacity=".38"/>
      <path d="M0 -20 L160 -160 L110 -170Z" fill="#26e0ff" fill-opacity=".38"/>
      <path d="M0 -20 L-166 84 L-150 130Z" fill="#ff2e88" fill-opacity=".38"/>
      <path d="M0 -20 L166 84 L150 130Z" fill="#b6ff5c" fill-opacity=".32"/>
      <line x1="0" y1="-164" x2="0" y2="-108" stroke="#fff7e8" stroke-width="10" stroke-linecap="round"/>
      <circle cx="0" cy="8" r="108" fill="#dbeafe" stroke="#160a2e" stroke-width="10"/>
      <clipPath id="ballClip"><circle cx="0" cy="8" r="103"/></clipPath>
      <g clip-path="url(#ballClip)" fill="none" stroke="#94a3b8" stroke-width="5">
        <path d="M-120 -70 H120 M-120 -30 H120 M-120 10 H120 M-120 50 H120 M-120 90 H120"/>
        <path d="M-70 -110 V130 M-30 -110 V130 M10 -110 V130 M50 -110 V130 M90 -110 V130"/>
      </g>
      <g clip-path="url(#ballClip)">
        <rect x="-32" y="-28" width="38" height="34" fill="#ffe45e" transform="rotate(6)"/>
        <rect x="10" y="12" width="38" height="34" fill="#ff2e88" transform="rotate(6)"/>
        <rect x="-72" y="52" width="38" height="34" fill="#26e0ff" transform="rotate(6)"/>
        <rect x="48" y="-70" width="38" height="34" fill="#b6ff5c" transform="rotate(6)"/>
      </g>
      <circle cx="0" cy="8" r="108" fill="none" stroke="#160a2e" stroke-width="10"/>
      <ellipse cx="-38" cy="-38" rx="34" ry="20" fill="#fff7e8" opacity=".55" transform="rotate(-30 -38 -38)"/>
      <rect x="-146" y="-128" width="20" height="10" rx="3" fill="#ffe45e" transform="rotate(24 -136 -123)"/>
      <rect x="122" y="-128" width="20" height="10" rx="3" fill="#ff2e88" transform="rotate(-32 132 -123)"/>
      <circle cx="-140" cy="72" r="10" fill="#26e0ff"/>
      <circle cx="140" cy="58" r="9" fill="#b6ff5c"/>
      <path d="M126 126 l8 18 18 8 -18 8 -8 18 -8 -18 -18 -8 18 -8Z" fill="#ffe45e"/>
      <path d="M-128 118 l6 14 14 6 -14 6 -6 14 -6 -14 -14 -6 14 -6Z" fill="#ff8fb8"/>`,

    // 8 — Alarm clock
    () => `${DEMO_FRAME}
      <circle cx="-88" cy="-122" r="38" fill="#ffe45e" stroke="#160a2e" stroke-width="10"/>
      <circle cx="88" cy="-122" r="38" fill="#ffe45e" stroke="#160a2e" stroke-width="10"/>
      <path d="M-88 -122 L-112 -160 M88 -122 L112 -160" fill="none" stroke="#160a2e" stroke-width="12" stroke-linecap="round"/>
      <path d="M-70 112 L-108 152 M70 112 L108 152" fill="none" stroke="#160a2e" stroke-width="20" stroke-linecap="round"/>
      <circle cx="0" cy="4" r="126" fill="#fff7e8" stroke="#160a2e" stroke-width="10"/>
      <circle cx="0" cy="4" r="96" fill="#ffe45e" stroke="#160a2e" stroke-width="8"/>
      <g fill="none" stroke="#160a2e" stroke-width="8" stroke-linecap="round">
        <path d="M0 -76 V-60 M0 84 V68 M-80 4 H-64 M80 4 H64 M-56 -52 L-44 -40 M56 -52 L44 -40 M-56 60 L-44 48 M56 60 L44 48"/>
      </g>
      <path d="M0 4 V-48 M0 4 L48 40" fill="none" stroke="#160a2e" stroke-width="12" stroke-linecap="round"/>
      <circle cx="0" cy="4" r="13" fill="#ff2e88" stroke="#160a2e" stroke-width="6"/>
      <path d="M-150 -38 Q-166 -4 -150 34 M150 -38 Q166 -4 150 34" fill="none" stroke="#fff7e8" stroke-width="9" stroke-linecap="round"/>
      <path d="M-134 -78 Q-168 -58 -172 -20 M134 -78 Q168 -58 172 -20" fill="none" stroke="#ffe45e" stroke-width="8" stroke-linecap="round"/>
      <path d="M-130 120 l6 14 14 6 -14 6 -6 14 -6 -14 -14 -6 14 -6Z" fill="#fff7e8"/>`
  ];

  function demoSvg(def, index) {
    const rot = [-6, 6, -5, 5, -5, -4, 4, -5][index % 8];
    const starRot = [-12, 14, -6, 18, -16, 8, -10, 12][index % 8];
    const art = (DEMO_SCENE_ART[index % DEMO_SCENE_ART.length] || DEMO_SCENE_ART[0])();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 675">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="${def.from}"/>
          <stop offset="1" stop-color="${def.to}"/>
        </linearGradient>
        <radialGradient id="glow" cx="50%" cy="46%" r="52%">
          <stop offset="0" stop-color="#ffffff" stop-opacity=".38"/>
          <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
        </radialGradient>
        <pattern id="dots" width="26" height="26" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="2.2" fill="#ffffff" fill-opacity=".14"/>
        </pattern>
      </defs>
      <rect width="900" height="675" fill="url(#bg)"/>
      <rect width="900" height="675" fill="url(#dots)"/>
      <circle cx="450" cy="320" r="310" fill="url(#glow)"/>
      <circle cx="762" cy="126" r="96" fill="none" stroke="${def.accent}" stroke-width="18" stroke-opacity=".5"/>
      <circle cx="122" cy="548" r="58" fill="${def.accent}" fill-opacity=".45"/>
      <path d="M0 590 Q 230 520 460 590 T 900 580 V675 H0Z" fill="#090616" fill-opacity=".34"/>
      <g transform="translate(682 76) rotate(${starRot})">
        <path d="M0 -52 15 -16 54 -12 24 14 33 52 0 31 -33 52 -24 14 -54 -12 -15 -16Z" fill="${def.accent}" fill-opacity=".72"/>
      </g>
      <g transform="translate(112 106) rotate(${-starRot})">
        <path d="M0 -28 9 -9 29 -7 14 6 18 26 0 15 -18 26 -14 6 -29 -7 -9 -9Z" fill="#ffffff" fill-opacity=".55"/>
      </g>
      <g transform="translate(450 322) rotate(${rot})">${art}</g>
      <text x="36" y="644" font-size="21" font-family="Arial, Helvetica, sans-serif" font-weight="700" fill="#ffffff" fill-opacity=".72" letter-spacing="4">SNAP CLASH DEMO</text>
      <text x="864" y="644" font-size="21" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-weight="700" fill="#ffffff" fill-opacity=".72" letter-spacing="4">PHOTO 0${index + 1}</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  /* ---------------------------------------------------------
     Setup rendering
     --------------------------------------------------------- */

  function renderModeSelection() {
    if (els.modeSelect) els.modeSelect.value = state.mode;
  }

  function setMode(mode) {
    if (!isValidMode(mode)) return;
    if (state.mode === mode) return;
    state.mode = mode;
    renderModeSelection();
    updateStartPanel();
    scheduleSave();
    safePlay("select");
  }

  function renderLineup() {
    const entries = state.entries;
    els.lineupCount.textContent = `${entries.length} / ${MAX_ENTRIES}`;
    if (els.clearLineupBtn) els.clearLineupBtn.disabled = entries.length === 0;

    if (!entries.length) {
      els.lineupGrid.innerHTML = `
        <div class="photo-empty">
          <h3>No photos</h3>
          <div class="photo-empty-actions">
            <button type="button" class="btn btn-ghost btn-small" data-action="focus-add">Add photo</button>
          </div>
        </div>`;
    } else {
      els.lineupGrid.innerHTML = entries.map((entry, i) => `
        <div class="photo-row">
          <span class="photo-index">${String(i + 1).padStart(2, "0")}</span>
          <span class="photo-caption">${esc(entry.caption)}</span>
          <span class="photo-author">${esc(entry.author)}</span>
          <button type="button" class="photo-remove" data-action="remove-entry" data-id="${esc(entry.id)}" aria-label="Remove ${esc(entry.caption)}" title="Remove photo">
            <svg class="icon" aria-hidden="true"><use href="#i-trash"></use></svg>
          </button>
        </div>`).join("");
    }
    updateStartPanel();
  }

  function updateStartPanel() {
    const n = state.entries.length;
    if (n < 2) {
      els.startTitle.textContent = n === 0 ? "No photos" : "Add one more";
      els.startBtn.disabled = true;
      return;
    }
    els.startTitle.textContent = `${n} photos ready`;
    els.startBtn.disabled = false;
  }

  /* ---------------------------------------------------------
     Entry form + image ingestion
     --------------------------------------------------------- */

  function updateCaptionCount() {
    const len = els.captionInput.value.length;
    els.captionCount.textContent = `${len} / ${CAPTION_MAX}`;
    els.captionCount.classList.toggle("is-near", len >= 75);
  }

  function updateDropzoneUI() {
    const hasImage = !!state.pendingImage;
    const busy = state.pendingImageBusy;
    els.dzEmpty.hidden = hasImage || busy;
    els.dzPreview.hidden = !hasImage;
    els.dzLoading.hidden = !busy;
    if (hasImage) els.previewImg.src = state.pendingImage;
    els.addEntryBtn.disabled = busy;
  }

  function clearPendingImage() {
    state.pendingImage = null;
    state.pendingImageBusy = false;
    els.previewImg.removeAttribute("src");
    updateDropzoneUI();
  }

  function resetEntryForm() {
    els.entryForm.reset();
    els.captionInput.value = "";
    els.authorInput.value = "";
    clearPendingImage();
    updateCaptionCount();
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error || new Error("Could not read file"));
      reader.readAsDataURL(file);
    });
  }

  function loadImageElement(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not decode image"));
      img.src = src;
    });
  }

  async function optimizeImage(dataUrl) {
    const img = await loadImageElement(dataUrl);
    const w0 = img.naturalWidth || img.width;
    const h0 = img.naturalHeight || img.height;
    if (!w0 || !h0) throw new Error("Image has no dimensions");
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * scale));
    const h = Math.max(1, Math.round(h0 * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return dataUrl;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    let out = canvas.toDataURL("image/webp", 0.86);
    if (!out.startsWith("data:image/webp")) {
      const fallback = document.createElement("canvas");
      fallback.width = w;
      fallback.height = h;
      const fctx = fallback.getContext("2d");
      if (!fctx) return dataUrl;
      fctx.fillStyle = "#f7f8f4";
      fctx.fillRect(0, 0, w, h);
      fctx.drawImage(img, 0, 0, w, h);
      out = fallback.toDataURL("image/jpeg", 0.86);
    }
    return out;
  }

  async function handleFile(file) {
    if (!file) return;
    if (!file.type || !file.type.startsWith("image/")) {
      toast("That file is not an image.", "warn");
      safePlay("error");
      return;
    }
    if (file.size > 30 * 1024 * 1024) {
      toast("Photo is over 30 MB.", "warn");
      safePlay("error");
      return;
    }
    if (state.pendingImageBusy) return;
    state.pendingImageBusy = true;
    updateDropzoneUI();
    try {
      const dataUrl = await fileToDataUrl(file);
      const optimized = await optimizeImage(dataUrl);
      state.pendingImage = optimized;
      safePlay("pop");
    } catch (err) {
      console.error("Image loading failed", err);
      toast("Could not read that image.", "warn");
      safePlay("error");
    } finally {
      state.pendingImageBusy = false;
      updateDropzoneUI();
    }
  }

  function handleAddEntry(event) {
    event.preventDefault();
    if (state.pendingImageBusy) {
      toast("Still optimizing that photo.", "info");
      return;
    }
    if (state.entries.length >= MAX_ENTRIES) {
      toast("Photo list full (16 max).", "warn");
      shake(els.lineupCount);
      safePlay("error");
      return;
    }
    if (!state.pendingImage) {
      toast("Add a photo first.", "warn");
      shake(els.dropzone);
      safePlay("error");
      return;
    }
    const caption = els.captionInput.value.trim();
    if (!caption) {
      toast("Add a caption.", "warn");
      const field = els.captionInput.closest(".field");
      shake(field);
      els.captionInput.focus();
      safePlay("error");
      return;
    }
    const author = els.authorInput.value.trim().slice(0, AUTHOR_MAX) || "Mystery maker";
    state.entries.push({
      id: uid("entry"),
      image: state.pendingImage,
      caption: caption.slice(0, CAPTION_MAX),
      author
    });
    resetEntryForm();
    renderLineup();
    scheduleSave();
    safePlay("add");
    toast("Photo added.", "success");
    if (state.entries.length >= MAX_ENTRIES) {
      toast("Photo list full (16 max).", "info");
    }
  }

  async function clearLineup() {
    if (state.entries.length === 0) return;
    const ok = await askConfirm({
      title: "Clear photos?",
      text: "Removes all photos.",
      okLabel: "Clear",
      cancelLabel: "Cancel"
    });
    if (!ok) return;
    state.entries = [];
    resetEntryForm();
    renderLineup();
    scheduleSave();
    safePlay("remove");
    toast("Photos cleared.", "info");
  }

  function removeEntry(id) {
    const entry = state.entries.find((e) => e.id === id);
    if (!entry) return;
    state.entries = state.entries.filter((e) => e.id !== id);
    renderLineup();
    scheduleSave();
    safePlay("remove");
  }

  function pickPrompt() {
    const current = els.captionInput.value.trim();
    let choice = CAPTION_PROMPTS[Math.floor(Math.random() * CAPTION_PROMPTS.length)];
    let guard = 0;
    while (choice === current && guard < 8) {
      choice = CAPTION_PROMPTS[Math.floor(Math.random() * CAPTION_PROMPTS.length)];
      guard++;
    }
    els.captionInput.value = choice.slice(0, CAPTION_MAX);
    updateCaptionCount();
    els.captionInput.focus();
    safePlay("pop");
  }

  /* ---------------------------------------------------------
     Bracket logic
     --------------------------------------------------------- */

  function currentMode() {
    return state.bracket ? state.bracket.mode : state.mode;
  }

  function isRemixCard(card) {
    return !!(card && card.captionSourceId && card.captionSourceId !== card.entryId);
  }

  function creditShort(card) {
    if (!card) return "";
    if (isRemixCard(card)) return `${card.author} + ${card.captionAuthor}`;
    return card.author || "Mystery maker";
  }

  function creditLong(card) {
    if (!card) return "";
    if (currentMode() === "none") return `Photo: ${card.author || "Mystery maker"}`;
    if (isRemixCard(card)) return `Photo: ${card.author} • Caption: ${card.captionAuthor}`;
    return `Photo + caption: ${card.author || "Mystery maker"}`;
  }

  function entryLabel(card) {
    if (!card) return "";
    if (currentMode() === "none") return `photo by ${card.author || "Mystery maker"}`;
    return card.caption;
  }

  function buildCardsForMode(entries, mode) {
    if (mode !== "remix") {
      return entries.map((e) => ({
        id: `${e.id}-card`,
        entryId: e.id,
        image: e.image,
        caption: e.caption,
        author: e.author,
        captionAuthor: e.author,
        captionSourceId: e.id
      }));
    }
    const n = entries.length;
    let perm = entries.map((_, i) => i);
    let attempts = 0;
    do {
      shuffleInPlace(perm);
      attempts++;
    } while (n > 1 && perm.some((v, i) => v === i) && attempts < 300);
    if (n > 1 && perm.some((v, i) => v === i)) {
      const offset = 1 + Math.floor(Math.random() * (n - 1));
      perm = entries.map((_, i) => (i + offset) % n);
    }
    return entries.map((e, i) => {
      const source = entries[perm[i]];
      return {
        id: `${e.id}-remix-${source.id}`,
        entryId: e.id,
        image: e.image,
        caption: source.caption,
        author: e.author,
        captionAuthor: source.author,
        captionSourceId: source.id
      };
    });
  }

  function propagateWinner(roundIndex, matchIndex, winner, rounds = state.bracket ? state.bracket.rounds : null) {
    if (!rounds) return;
    const nextRound = rounds[roundIndex + 1];
    if (!nextRound) return;
    const target = nextRound[Math.floor(matchIndex / 2)];
    if (!target) return;
    if (matchIndex % 2 === 0) target.a = winner;
    else target.b = winner;
  }

  function buildBracket() {
    if (state.entries.length < 2) return false;
    const cards = shuffled(buildCardsForMode(state.entries, state.mode));
    const n = cards.length;
    const size = nextPowerOfTwo(n);
    const byes = size - n;

    const rounds = [];
    let count = size / 2;
    let roundIndex = 0;
    while (count >= 1) {
      const matches = [];
      for (let i = 0; i < count; i++) {
        matches.push({
          id: `${roundIndex}-${i}`,
          roundIndex,
          index: i,
          a: null,
          b: null,
          votesA: 0,
          votesB: 0,
          winner: null,
          winnerSide: null,
          status: "pending",
          tiebreak: false
        });
      }
      rounds.push(matches);
      count = Math.floor(count / 2);
      roundIndex++;
    }

    const first = rounds[0];
    let cardIdx = 0;
    for (let i = 0; i < first.length; i++) {
      if (i < byes) {
        first[i].a = cards[cardIdx++];
        first[i].b = null;
        first[i].status = "bye";
        first[i].winner = first[i].a;
        first[i].winnerSide = "a";
      } else {
        first[i].a = cards[cardIdx++];
        first[i].b = cards[cardIdx++];
      }
    }

    // First-round byes advance immediately into round two.
    for (let i = 0; i < first.length; i++) {
      if (first[i].status === "bye") {
        propagateWinner(0, i, first[i].winner, rounds);
      }
    }

    state.bracket = {
      size,
      rounds,
      totalVotes: 0,
      mode: state.mode,
      createdAt: Date.now()
    };
    state.runtime = null;
    state.champion = null;
    return true;
  }

  function getAllMatches() {
    if (!state.bracket) return [];
    return state.bracket.rounds.flat();
  }

  function getNextPlayable() {
    if (!state.bracket) return null;
    const { rounds } = state.bracket;
    for (let r = 0; r < rounds.length; r++) {
      for (let i = 0; i < rounds[r].length; i++) {
        const match = rounds[r][i];
        if (match.status === "pending" && match.a && match.b) {
          return { roundIndex: r, matchIndex: i, match };
        }
      }
    }
    return null;
  }

  function roundName(roundIndex) {
    if (!state.bracket) return "Round";
    const total = state.bracket.rounds.length;
    const fromFinal = total - 1 - roundIndex;
    const teams = Math.pow(2, fromFinal + 1);
    if (teams === 2) return "The Final";
    if (teams === 4) return "Semifinals";
    if (teams === 8) return "Quarterfinals";
    if (teams === 16) return "Round of 16";
    return `Round of ${teams}`;
  }

  /* ---------------------------------------------------------
     Screen navigation
     --------------------------------------------------------- */

  function showScreen(name) {
    state.screen = name;
    document.body.dataset.screen = name;
    Object.entries(screenEls).forEach(([key, section]) => {
      section.hidden = key !== name;
    });
    const isShow = name !== "setup";
    els.headerModeTag.hidden = !isShow;
    els.headerModeTag.textContent = MODE_META[state.mode].tag;
    els.fullscreenBtn.hidden = !isShow;
    confetti.clear();
    window.scrollTo(0, 0);
  }

  function startShow() {
    if (state.entries.length < 2) {
      toast("Add at least 2 photos.", "warn");
      safePlay("error");
      return;
    }
    if (!buildBracket()) return;
    showBracket();
    safePlay("whoosh");
    if (state.mode === "remix") {
      safePlay("remix");
      toast("Captions shuffled.", "remix");
    } else if (state.mode === "none") {
      toast("No captions mode.", "info");
    }
  }

  /* ---------------------------------------------------------
     Bracket screen
     --------------------------------------------------------- */

  function bracketTeamHTML(team, match, side) {
    const isBye = match.status === "bye" && !team;
    const isDone = match.status === "done";
    const sideVotes = side === "a" ? match.votesA : match.votesB;
    const score = isDone ? `<span class="bscore">${sideVotes}</span>` : "";
    let cls = "bteam";
    if (isDone) cls += side === match.winnerSide ? " is-winner" : " is-loser";

    if (team && isDone) {
      const noCaptions = currentMode() === "none";
      const capText = noCaptions ? (team.author || "Mystery maker") : team.caption;
      const subText = noCaptions ? "Photo" : creditShort(team);
      return `<span class="${cls}">
        <span class="bthumb"><img src="${esc(team.image)}" alt=""></span>
        <span class="bteam-copy">
          <span class="bcap">${esc(capText)}</span>
          <span class="bauthor">${esc(subText)}</span>
        </span>
        ${score}
      </span>`;
    }

    if (team && !isDone) {
      return `<span class="${cls}">
        <span class="bthumb bthumb-empty">?</span>
        <span class="bteam-copy">
          <span class="bcap">Secret contender</span>
          <span class="bauthor">Hidden until match</span>
        </span>
      </span>`;
    }

    if (isBye) {
      return `<span class="bteam">
        <span class="bthumb bthumb-empty">BYE</span>
        <span class="bteam-copy">
          <span class="bcap">Auto-advance</span>
        </span>
      </span>`;
    }

    return `<span class="bteam">
      <span class="bthumb bthumb-empty">TBD</span>
      <span class="bteam-copy">
        <span class="bcap">Winner advances</span>
      </span>
    </span>`;
  }

  function renderBracket() {
    if (!state.bracket) return;
    const next = getNextPlayable();
    if (!next) {
      showChampion();
      return;
    }

    const { rounds, mode } = state.bracket;
    const lastRound = rounds.length - 1;
    const playable = getAllMatches().filter((m) => m.status !== "bye");
    const doneCount = playable.filter((m) => m.status === "done").length;
    const remaining = playable.length - doneCount;
    const nextRoundName = roundName(next.roundIndex);

    els.bracketHeading.textContent = nextRoundName;
    els.bracketSub.textContent = `${remaining} match${remaining === 1 ? "" : "es"} left`;
    if (mode === "remix") {
      els.bracketModeNote.hidden = false;
      els.bracketModeNote.textContent = "Caption Remix";
    } else if (mode === "none") {
      els.bracketModeNote.hidden = false;
      els.bracketModeNote.textContent = "No captions";
    } else {
      els.bracketModeNote.hidden = true;
    }

    const roundHTML = rounds.map((matches, r) => {
      const matchHTML = matches.map((match, i) => {
        const isNext = next.roundIndex === r && next.matchIndex === i;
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
          <span class="bmatch-head">
            <span class="bmatch-label">Match ${i + 1}</span>
            <span class="bmatch-status">${statusText}</span>
          </span>
          ${bracketTeamHTML(match.a, match, "a")}
          ${bracketTeamHTML(match.b, match, "b")}
        `;

        if (isNext) {
          return `<button type="button" class="${classes}" data-bmatch="${r}-${i}" data-action="play-match" data-round="${r}" data-index="${i}" aria-label="Play match ${i + 1}">${inner}</button>`;
        }
        return `<div class="${classes}" data-bmatch="${r}-${i}">${inner}</div>`;
      }).join("");

      return `
        <div class="bracket-round" data-round="${r}">
          <div class="round-label">
            <strong>${esc(roundName(r))}</strong>
            <span>${matches.length} match${matches.length === 1 ? "" : "es"}</span>
          </div>
          <div class="round-matches" style="--matches:${matches.length}">${matchHTML}</div>
        </div>`;
    }).join("");

    els.bracketInner.style.setProperty("--r1", String(rounds[0].length));
    els.bracketInner.innerHTML = `<svg class="bracket-lines" id="bracket-lines" aria-hidden="true"></svg><div class="bracket">${roundHTML}</div>`;

    const totalPlayable = playable.length;
    els.bracketProgressLabel.textContent = `${doneCount} of ${totalPlayable} ${totalPlayable === 1 ? "match" : "matches"} decided`;

    let ctaLabel;
    if (next.roundIndex === lastRound) ctaLabel = "Play the final";
    else if (rounds[next.roundIndex].some((m) => m.status === "done")) ctaLabel = `Continue ${nextRoundName}`;
    else ctaLabel = `Start ${nextRoundName}`;
    els.nextMatchBtn.innerHTML = `<span>${esc(ctaLabel)}</span><svg class="icon" aria-hidden="true"><use href="#i-arrow-right"></use></svg>`;

    scheduleBracketLines();

    // If the bracket scrolls horizontally, bring the active round into view.
    requestAnimationFrame(() => {
      if (els.bracketWrap.scrollWidth > els.bracketWrap.clientWidth + 20 && next.roundIndex > 0) {
        const roundEl = els.bracketInner.querySelector(`.bracket-round[data-round="${next.roundIndex}"]`);
        if (roundEl) {
          try {
            els.bracketWrap.scrollTo({ left: Math.max(0, roundEl.offsetLeft - 18), behavior: "smooth" });
          } catch {
            els.bracketWrap.scrollLeft = Math.max(0, roundEl.offsetLeft - 18);
          }
        }
      }
    });
  }

  function showBracket() {
    if (!state.bracket) {
      showScreen("setup");
      return;
    }
    const next = getNextPlayable();
    if (!next) {
      showChampion();
      return;
    }
    showScreen("bracket");
    renderBracket();
    requestAnimationFrame(() => {
      try { els.nextMatchBtn.focus({ preventScroll: true }); } catch {}
    });
  }

  let bracketLineFrame = null;

  function scheduleBracketLines() {
    if (bracketLineFrame) cancelAnimationFrame(bracketLineFrame);
    bracketLineFrame = requestAnimationFrame(() => {
      bracketLineFrame = null;
      drawBracketLines();
    });
  }

  function drawBracketLines() {
    if (!state.bracket || state.screen !== "bracket") return;
    const svg = $("#bracket-lines");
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
     Match screen
     --------------------------------------------------------- */

  function startMatch(roundIndex, matchIndex) {
    if (!state.bracket) return;
    const match = state.bracket.rounds?.[roundIndex]?.[matchIndex];
    if (!match || match.status !== "pending" || !match.a || !match.b) return;
    if (state.runtime && state.runtime.lockTimer) {
      clearTimeout(state.runtime.lockTimer);
    }
    state.runtime = {
      roundIndex,
      matchIndex,
      locked: false,
      winnerSide: null,
      tiebreak: false,
      lockTimer: null,
      resultShown: false,
      next: null,
      nextAction: null
    };
    showScreen("match");
    renderMatch();
    safePlay("whoosh");
    requestAnimationFrame(() => {
      try { els.lockBtn.focus({ preventScroll: true }); } catch {}
    });
  }

  function fillContender(side, card) {
    const map = side === "a"
      ? { img: els.leftImg, blur: els.leftBlur, caption: els.leftCaption, credit: els.leftCredit, avatar: els.leftAvatar, button: els.leftCard }
      : { img: els.rightImg, blur: els.rightBlur, caption: els.rightCaption, credit: els.rightCredit, avatar: els.rightAvatar, button: els.rightCard };

    const noCaptions = currentMode() === "none";
    map.img.src = card.image;
    map.img.alt = noCaptions ? `Photo by ${card.author || "Mystery maker"}` : card.caption;
    map.blur.style.backgroundImage = bgUrl(card.image);
    map.caption.textContent = noCaptions ? "" : card.caption;
    map.caption.hidden = noCaptions;
    map.credit.textContent = creditLong(card);
    map.avatar.textContent = initial(card.author);
    map.button.setAttribute("aria-label", noCaptions
      ? `Vote for photo by ${card.author || "Mystery maker"}`
      : `Vote for ${card.caption} — ${creditLong(card)}`);
  }

  function renderMatch() {
    const runtime = state.runtime;
    if (!runtime || !state.bracket) return;
    const match = state.bracket.rounds[runtime.roundIndex][runtime.matchIndex];

    els.roundPill.textContent = roundName(runtime.roundIndex);

    const totalPlayable = getAllMatches().filter((m) => m.status !== "bye").length;
    let ordinal = 0;
    let counted = 0;
    outer:
    for (let r = 0; r < state.bracket.rounds.length; r++) {
      for (const m of state.bracket.rounds[r]) {
        if (m.status === "bye") continue;
        counted++;
        if (r === runtime.roundIndex && m.index === runtime.matchIndex) {
          ordinal = counted;
          break outer;
        }
      }
    }
    els.matchProgressLabel.textContent = `Match ${ordinal} of ${totalPlayable}`;

    fillContender("a", match.a);
    fillContender("b", match.b);

    els.arena.classList.remove("is-locking");
    [els.leftCard, els.rightCard].forEach((card) => {
      card.disabled = false;
      card.classList.remove("is-winner", "is-loser", "vote-pop");
    });
    els.leftFloat.innerHTML = "";
    els.rightFloat.innerHTML = "";
    els.resultOverlay.hidden = true;
    els.resultTie.hidden = true;
    els.lockBtn.disabled = false;
    els.lockBtn.classList.remove("is-shaking");
    els.exitMatchBtn.disabled = false;
    els.matchAnnouncer.textContent = "";
    updateVoteUI();
  }

  function updateVoteUI() {
    const runtime = state.runtime;
    if (!runtime || !state.bracket) return;
    const match = state.bracket.rounds[runtime.roundIndex][runtime.matchIndex];
    const total = match.votesA + match.votesB;
    const leftPct = total ? Math.round((match.votesA / total) * 100) : 50;
    const rightPct = total ? 100 - leftPct : 50;

    els.votesLeft.textContent = String(match.votesA);
    els.votesRight.textContent = String(match.votesB);
    els.tugLeft.style.width = `${leftPct}%`;
    els.tugRight.style.width = `${rightPct}%`;
    els.tugTrack.classList.toggle("is-empty", total === 0);
    els.votesLeft.classList.toggle("is-leading", total > 0 && match.votesA > match.votesB);
    els.votesRight.classList.toggle("is-leading", total > 0 && match.votesB > match.votesA);
    els.tugTrack.classList.toggle("vote-track-leader-left", total > 0 && match.votesA > match.votesB);
    els.tugTrack.classList.toggle("vote-track-leader-right", total > 0 && match.votesB > match.votesA);
  }

  function spawnVoteFloat(side) {
    const layer = side === "a" ? els.leftFloat : els.rightFloat;
    if (!layer) return;
    while (layer.children.length > 10) layer.firstElementChild.remove();
    const f = document.createElement("span");
    f.className = `vote-float${side === "a" ? " is-left" : ""}`;
    f.textContent = "+1";
    f.style.left = `${25 + Math.random() * 50}%`;
    f.style.top = `${42 + Math.random() * 18}%`;
    f.style.setProperty("--drift", `${(Math.random() * 64 - 32).toFixed(0)}px`);
    f.style.setProperty("--tilt", `${(Math.random() * 28 - 14).toFixed(0)}deg`);
    layer.appendChild(f);
    setTimeout(() => f.remove(), 820);
  }

  function castVote(side) {
    const runtime = state.runtime;
    if (!runtime || runtime.locked || !state.bracket) return;
    const match = state.bracket.rounds[runtime.roundIndex][runtime.matchIndex];
    if (side === "a") match.votesA += 1;
    else match.votesB += 1;
    state.bracket.totalVotes = (state.bracket.totalVotes || 0) + 1;

    updateVoteUI();
    safePlay(side === "a" ? "voteLeft" : "voteRight");
    spawnVoteFloat(side);

    const card = side === "a" ? els.leftCard : els.rightCard;
    card.classList.remove("vote-pop");
    void card.offsetWidth;
    card.classList.add("vote-pop");
    setTimeout(() => card.classList.remove("vote-pop"), 340);
  }

  function lockIn() {
    const runtime = state.runtime;
    if (!runtime || runtime.locked || !state.bracket) return;
    const match = state.bracket.rounds[runtime.roundIndex][runtime.matchIndex];
    const total = match.votesA + match.votesB;
    if (total === 0) {
      shake(els.lockBtn);
      safePlay("error");
      toast("Cast at least one vote.", "warn");
      return;
    }

    runtime.locked = true;
    runtime.tiebreak = match.votesA === match.votesB;
    runtime.winnerSide = runtime.tiebreak
      ? (Math.random() < 0.5 ? "a" : "b")
      : (match.votesA > match.votesB ? "a" : "b");

    els.lockBtn.disabled = true;
    els.exitMatchBtn.disabled = true;
    els.leftCard.disabled = true;
    els.rightCard.disabled = true;
    els.arena.classList.add("is-locking");
    els.matchAnnouncer.textContent = runtime.tiebreak
      ? "The vote is tied! Flipping a coin to decide the winner."
      : "Votes are locked. Revealing the winner!";
    safePlay("lock");

    const delay = runtime.tiebreak ? 1150 : 820;
    runtime.lockTimer = setTimeout(() => {
      runtime.lockTimer = null;
      revealResult();
    }, delay);
  }

  function revealResult() {
    const runtime = state.runtime;
    if (!runtime || !state.bracket) return;
    const match = state.bracket.rounds[runtime.roundIndex][runtime.matchIndex];
    if (!match || !match.a || !match.b) return;

    const side = runtime.winnerSide;
    const winner = side === "a" ? match.a : match.b;
    const votesFor = side === "a" ? match.votesA : match.votesB;
    const totalVotes = match.votesA + match.votesB;

    match.winner = winner;
    match.winnerSide = side;
    match.tiebreak = runtime.tiebreak;
    match.status = "done";
    propagateWinner(runtime.roundIndex, runtime.matchIndex, winner);

    els.arena.classList.remove("is-locking");
    els.leftCard.classList.toggle("is-winner", side === "a");
    els.leftCard.classList.toggle("is-loser", side !== "a");
    els.rightCard.classList.toggle("is-winner", side === "b");
    els.rightCard.classList.toggle("is-loser", side !== "b");

    const noCaptions = currentMode() === "none";
    els.resultImg.src = winner.image;
    els.resultImg.alt = noCaptions ? `Photo by ${winner.author || "Mystery maker"}` : winner.caption;
    els.resultBlur.style.backgroundImage = bgUrl(winner.image);
    els.resultCaption.textContent = noCaptions ? "" : winner.caption;
    els.resultCaption.hidden = noCaptions;
    els.resultCredit.textContent = creditLong(winner);
    els.resultVotes.textContent = `${votesFor} of ${totalVotes} vote${totalVotes === 1 ? "" : "s"}`;
    els.resultTie.hidden = !runtime.tiebreak;

    const next = getNextPlayable();
    let action;
    let label;
    if (!next) {
      action = "champion";
      label = "Crown the champion";
    } else if (next.roundIndex > runtime.roundIndex) {
      action = "bracket";
      label = "See the bracket";
    } else {
      action = "match";
      label = "Next match";
    }
    runtime.next = next;
    runtime.nextAction = action;
    runtime.resultShown = true;

    els.resultNextBtn.innerHTML = `<span>${label}</span><svg class="icon" aria-hidden="true"><use href="#i-arrow-right"></use></svg>`;
    els.resultOverlay.hidden = false;

    safePlay("win");
    confetti.burst(0.5, 0.42, runtime.tiebreak ? 180 : 140, { speed: 14, spread: Math.PI * 1.7 });
    setTimeout(() => {
      if (state.screen === "match") confetti.cannons(60);
    }, 300);

    els.matchAnnouncer.textContent = noCaptions
      ? `Photo by ${winner.author || "Mystery maker"} wins with ${votesFor} of ${totalVotes} votes.`
      : `${winner.caption} wins with ${votesFor} of ${totalVotes} votes.`;
    requestAnimationFrame(() => {
      try { els.resultNextBtn.focus({ preventScroll: true }); } catch {}
    });
  }

  function resultNext() {
    const runtime = state.runtime;
    if (!runtime || !runtime.resultShown) return;
    const action = runtime.nextAction;
    const next = runtime.next;
    runtime.resultShown = false;
    els.resultOverlay.hidden = true;

    if (action === "champion") {
      state.runtime = null;
      showChampion();
    } else if (action === "bracket") {
      state.runtime = null;
      showBracket();
    } else if (next) {
      startMatch(next.roundIndex, next.matchIndex);
    } else {
      state.runtime = null;
      showBracket();
    }
  }

  function exitMatch() {
    const runtime = state.runtime;
    if (!runtime || runtime.locked) return;
    state.runtime = null;
    showBracket();
  }

  /* ---------------------------------------------------------
     Champion
     --------------------------------------------------------- */

  function showChampion() {
    if (!state.bracket) {
      showScreen("setup");
      return;
    }
    const rounds = state.bracket.rounds;
    const finalMatch = rounds[rounds.length - 1]?.[0];
    if (!finalMatch || !finalMatch.winner) {
      showBracket();
      return;
    }
    const winner = finalMatch.winner;
    const allMatches = getAllMatches();
    const wins = allMatches.filter((m) =>
      m.status === "done" && m.winner && m.winner.entryId === winner.entryId
    ).length;
    const votesReceived = allMatches.reduce((sum, m) => {
      if (m.status !== "done" || !m.winner || m.winner.entryId !== winner.entryId) return sum;
      return sum + (m.winnerSide === "a" ? m.votesA : m.votesB);
    }, 0);
    const totalVotes = allMatches.reduce((sum, m) => sum + (m.votesA || 0) + (m.votesB || 0), 0);

    const noCaptions = currentMode() === "none";
    els.champImg.src = winner.image;
    els.champImg.alt = noCaptions ? `Photo by ${winner.author || "Mystery maker"}` : winner.caption;
    els.champBlur.style.backgroundImage = bgUrl(winner.image);
    els.champCaption.textContent = noCaptions ? "" : winner.caption;
    els.champCaption.hidden = noCaptions;
    els.champCredit.textContent = creditLong(winner);
    els.champWins.textContent = String(wins);
    els.champVotesReceived.textContent = String(votesReceived);
    els.champTotalVotes.textContent = String(totalVotes);

    state.champion = { card: winner, wins, votesReceived, totalVotes };

    showScreen("champion");
    safePlay("fanfare");
    confetti.celebrate(9000);
    requestAnimationFrame(() => {
      try { els.rematchBtn.focus({ preventScroll: true }); } catch {}
    });
  }

  function rematch() {
    if (state.entries.length < 2) return;
    if (!buildBracket()) return;
    showBracket();
    safePlay("whoosh");
    if (state.mode === "remix") {
      safePlay("remix");
      toast("Rematch. Captions reshuffled.", "remix");
    } else {
      toast("Rematch. Bracket reshuffled.", "success");
    }
  }

  async function leaveShowToSetup() {
    if (state.screen === "setup") return;
    if (state.screen === "champion") {
      state.bracket = null;
      state.runtime = null;
      state.champion = null;
      showScreen("setup");
      renderLineup();
      safePlay("click");
      return;
    }
    const ok = await askConfirm({
      title: "Leave the bracket?",
      text: "Bracket progress will be lost. Your photos are saved.",
      okLabel: "Leave",
      cancelLabel: "Cancel"
    });
    if (!ok) return;
    state.bracket = null;
    state.runtime = null;
    state.champion = null;
    showScreen("setup");
    renderLineup();
    safePlay("remove");
  }

  function editLineupFromShow() {
    state.bracket = null;
    state.runtime = null;
    state.champion = null;
    showScreen("setup");
    renderLineup();
    safePlay("click");
  }

  /* ---------------------------------------------------------
     Champion share card
     --------------------------------------------------------- */

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    if (typeof ctx.roundRect === "function") {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, rr);
      return;
    }
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawImageCover(ctx, img, x, y, w, h) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;
    const scale = Math.max(w / iw, h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = x + (w - dw) / 2;
    const dy = y + (h - dh) / 2;
    // Draw with the 5-arg form so images rasterize cleanly at full size.
    ctx.drawImage(img, dx, dy, dw, dh);
  }

  function wrapCanvasText(ctx, text, maxWidth, maxLines) {
    const words = String(text).split(/\s+/).filter(Boolean);
    const lines = [];
    let line = "";
    let index = 0;
    while (index < words.length) {
      const test = line ? `${line} ${words[index]}` : words[index];
      if (ctx.measureText(test).width <= maxWidth || !line) {
        line = test;
        index++;
      } else {
        lines.push(line);
        line = "";
        if (lines.length === maxLines) break;
      }
    }
    if (line && lines.length < maxLines) {
      lines.push(line);
      index = words.length;
    }
    if (index < words.length && lines.length === maxLines) {
      let last = lines[maxLines - 1];
      while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
        last = last.slice(0, -1);
      }
      lines[maxLines - 1] = `${last.trimEnd()}…`;
    }
    return lines;
  }

  async function downloadChampionCard() {
    const champ = state.champion;
    if (!champ) return;
    try {
      if (document.fonts && document.fonts.ready) {
        try { await document.fonts.ready; } catch {}
      }
      const img = await loadImageElement(champ.card.image);
      const W = 1080;
      const H = 1350;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("No canvas context");

      // Background
      ctx.fillStyle = "#f7f8f4";
      ctx.fillRect(0, 0, W, H);

      // Palette bar
      const bar = ["#29bf12", "#abff4f", "#08bdbd", "#f21b3f", "#ff9914"];
      const segW = W / bar.length;
      bar.forEach((color, i) => {
        ctx.fillStyle = color;
        ctx.fillRect(i * segW, 0, segW, 10);
      });

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // Brand
      ctx.fillStyle = "#586354";
      ctx.font = "600 26px 'Chakra Petch', Arial, sans-serif";
      ctx.fillText("SNAP CLASH", W / 2, 78);

      // Title
      ctx.fillStyle = "#10150f";
      ctx.font = '400 118px "Russo One", "Arial Black", Impact, sans-serif';
      ctx.fillText("CHAMPION", W / 2, 178);

      // Photo frame
      const px = 110;
      const py = 262;
      const pw = 860;
      const ph = 620;
      ctx.save();
      roundRectPath(ctx, px - 14, py - 14, pw + 28, ph + 28, 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#d5ddd1";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      roundRectPath(ctx, px, py, pw, ph, 0);
      ctx.clip();
      drawImageCover(ctx, img, px, py, pw, ph);
      ctx.restore();

      // Caption (auto-fit) — omitted in No captions mode
      if (currentMode() === "none") {
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#10150f";
        ctx.font = '400 46px "Russo One", "Arial Black", Impact, sans-serif';
        ctx.fillText((champ.card.author || "Mystery maker").toUpperCase(), W / 2, 1012);
        ctx.fillStyle = "#586354";
        ctx.font = "500 26px 'Chakra Petch', Arial, sans-serif";
        ctx.fillText("WINNING PHOTO", W / 2, 1066);
      } else {
        let fontSize = 48;
        let lines = [];
        while (fontSize >= 28) {
          ctx.font = `600 ${fontSize}px 'Chakra Petch', Arial, sans-serif`;
          lines = wrapCanvasText(ctx, champ.card.caption, 850, 3);
          const fits = lines.join(" ").replace(/…$/, "") === champ.card.caption.replace(/\s+/g, " ").trim() || !lines[lines.length - 1].endsWith("…");
          if (fits) break;
          fontSize -= 4;
        }
        const lineH = fontSize * 1.22;
        let ty = 974;
        ctx.textBaseline = "top";
        ctx.fillStyle = "#10150f";
        lines.forEach((line, i) => {
          ctx.fillText(line, W / 2, ty + i * lineH);
        });
        ty += lines.length * lineH + 10;

        // Credit
        ctx.font = "500 26px 'Chakra Petch', Arial, sans-serif";
        ctx.fillStyle = "#586354";
        ctx.fillText(creditLong(champ.card).toUpperCase(), W / 2, ty);
      }

      // Stats bar
      const sy = 1222;
      ctx.save();
      roundRectPath(ctx, 96, sy, W - 192, 76, 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#d5ddd1";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      ctx.textBaseline = "middle";
      ctx.fillStyle = "#166f08";
      ctx.font = "600 28px 'Chakra Petch', Arial, sans-serif";
      const winsLabel = `${champ.wins} ${champ.wins === 1 ? "WIN" : "WINS"}`;
      const receivedLabel = `${champ.votesReceived} ${champ.votesReceived === 1 ? "VOTE" : "VOTES"}`;
      const totalLabel = `${champ.totalVotes} TOTAL ${champ.totalVotes === 1 ? "VOTE" : "VOTES"}`;
      ctx.fillText(`${winsLabel}  •  ${receivedLabel}  •  ${totalLabel}`, W / 2, sy + 39);

      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png");
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "snap-clash-champion.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      safePlay("pop");
      toast("Winner card downloaded!", "success");
    } catch (err) {
      console.error("Winner card generation failed", err);
      toast("Could not generate the winner card.", "warn");
      safePlay("error");
    }
  }

  /* ---------------------------------------------------------
     Header, fullscreen, sound, keyboard
     --------------------------------------------------------- */

  function updateSoundUI() {
    const muted = Sound.isMuted();
    els.soundBtn.classList.toggle("is-muted", muted);
    els.soundBtn.setAttribute("aria-pressed", muted ? "false" : "true");
    els.soundBtn.setAttribute("aria-label", muted ? "Unmute sound" : "Mute sound");
    els.soundBtn.title = muted ? "Unmute sound" : "Mute sound";
    const use = els.soundIcon.querySelector("use");
    if (use) use.setAttribute("href", muted ? "#i-volume-x" : "#i-volume");
  }

  function toggleSound() {
    const nextMuted = !Sound.isMuted();
    Sound.setMuted(nextMuted);
    state.muted = nextMuted;
    updateSoundUI();
    scheduleSave();
    if (!nextMuted) safePlay("pop");
  }

  function updateFullscreenUI() {
    const isFs = !!document.fullscreenElement;
    const span = els.fullscreenBtn.querySelector("span");
    if (span) span.textContent = isFs ? "Exit fullscreen" : "Fullscreen";
    els.fullscreenBtn.setAttribute("aria-label", isFs ? "Exit fullscreen" : "Enter fullscreen");
  }

  async function toggleFullscreen() {
    safePlay("click");
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else {
        toast("Fullscreen is not supported in this browser.", "warn");
      }
    } catch {
      toast("Fullscreen was blocked by the browser.", "warn");
    }
  }

  function onKeyDown(event) {
    if (document.querySelector("dialog[open]")) return;
    if (event.defaultPrevented) return;
    const target = event.target;
    const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);

    if (state.screen === "match") {
      const runtime = state.runtime;
      if (!runtime) return;
      if (runtime.resultShown) {
        if (event.key === "Enter" || event.key === " ") {
          if (document.activeElement === els.resultNextBtn) return;
          event.preventDefault();
          safePlay("click");
          resultNext();
        }
        return;
      }
      if (runtime.locked) return;
      if (event.repeat) return;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (key === "a" || key === "ArrowLeft") {
        if (typing) return;
        event.preventDefault();
        castVote("a");
        return;
      }
      if (key === "d" || key === "ArrowRight") {
        if (typing) return;
        event.preventDefault();
        castVote("b");
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        lockIn();
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        exitMatch();
      }
      return;
    }

    if (state.screen === "bracket" && !typing) {
      if (event.key === "Enter" && document.activeElement !== els.nextMatchBtn) {
        const next = getNextPlayable();
        if (next && (!document.activeElement || document.activeElement === document.body)) {
          event.preventDefault();
          safePlay("click");
          startMatch(next.roundIndex, next.matchIndex);
        }
      }
    }
  }

  /* ---------------------------------------------------------
     Event bindings
     --------------------------------------------------------- */

  function bindEvents() {
    // Header
    els.brandBtn.addEventListener("click", () => {
      if (state.screen === "setup") {
        safePlay("click");
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        leaveShowToSetup();
      }
    });

    els.howBtn.addEventListener("click", () => {
      safePlay("click");
      openDialog(els.howDialog);
    });

    els.howDialog.addEventListener("click", (e) => {
      if (e.target === els.howDialog || e.target.closest("[data-close-dialog]")) {
        closeDialog(els.howDialog);
      }
    });

    els.soundBtn.addEventListener("click", toggleSound);
    els.fullscreenBtn.addEventListener("click", toggleFullscreen);
    document.addEventListener("fullscreenchange", updateFullscreenUI);

    // Mode selection
    if (els.modeSelect) {
      els.modeSelect.addEventListener("change", () => setMode(els.modeSelect.value));
    }

    // Entry form
    els.entryForm.addEventListener("submit", handleAddEntry);
    els.captionInput.addEventListener("input", updateCaptionCount);
    els.promptBtn.addEventListener("click", pickPrompt);

    els.browseBtn.addEventListener("click", () => els.fileInput.click());
    els.changeImageBtn.addEventListener("click", () => els.fileInput.click());
    els.clearImageBtn.addEventListener("click", () => {
      clearPendingImage();
      safePlay("click");
    });
    els.fileInput.addEventListener("change", () => {
      const file = els.fileInput.files && els.fileInput.files[0];
      els.fileInput.value = "";
      if (file) handleFile(file);
    });

    ["dragenter", "dragover"].forEach((evt) => {
      els.dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        els.dropzone.classList.add("is-dragover");
      });
    });
    ["dragleave", "dragend"].forEach((evt) => {
      els.dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        els.dropzone.classList.remove("is-dragover");
      });
    });
    els.dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      e.stopPropagation();
      els.dropzone.classList.remove("is-dragover");
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleFile(file);
    });
    window.addEventListener("dragover", (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files")) e.preventDefault();
    });
    window.addEventListener("drop", (e) => {
      if (Array.from(e.dataTransfer?.types || []).includes("Files")) e.preventDefault();
    });
    document.addEventListener("paste", (e) => {
      if (state.screen !== "setup") return;
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (const item of items) {
        if (item.type && item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleFile(file);
            return;
          }
        }
      }
    });

    // Photo actions
    els.lineupGrid.addEventListener("click", (e) => {
      const actionEl = e.target.closest("[data-action]");
      if (!actionEl) return;
      const action = actionEl.dataset.action;
      if (action === "remove-entry") {
        removeEntry(actionEl.dataset.id);
      } else if (action === "focus-add") {
        safePlay("click");
        els.addCard.scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => {
          try { els.browseBtn.focus({ preventScroll: true }); } catch {}
        }, 320);
      }
    });

    els.lineupTools.addEventListener("click", (e) => {
      const actionEl = e.target.closest("[data-action]");
      if (!actionEl) return;
      if (actionEl.dataset.action === "clear-lineup") {
        safePlay("click");
        clearLineup();
      }
    });

    // Start show
    els.startBtn.addEventListener("click", startShow);

    // Bracket
    els.bracketEditBtn.addEventListener("click", leaveShowToSetup);
    els.nextMatchBtn.addEventListener("click", () => {
      const next = getNextPlayable();
      if (!next) return;
      safePlay("click");
      startMatch(next.roundIndex, next.matchIndex);
    });
    els.bracketWrap.addEventListener("click", (e) => {
      const btn = e.target.closest('[data-action="play-match"]');
      if (!btn) return;
      const r = Number(btn.dataset.round);
      const i = Number(btn.dataset.index);
      if (!Number.isFinite(r) || !Number.isFinite(i)) return;
      safePlay("click");
      startMatch(r, i);
    });

    // Match
    els.exitMatchBtn.addEventListener("click", () => {
      safePlay("click");
      exitMatch();
    });
    els.leftCard.addEventListener("click", () => castVote("a"));
    els.rightCard.addEventListener("click", () => castVote("b"));
    els.lockBtn.addEventListener("click", lockIn);
    els.resultNextBtn.addEventListener("click", () => {
      safePlay("click");
      resultNext();
    });

    // Champion
    els.rematchBtn.addEventListener("click", () => {
      safePlay("click");
      rematch();
    });
    els.saveCardBtn.addEventListener("click", downloadChampionCard);
    els.champEditBtn.addEventListener("click", editLineupFromShow);

    // Confirm dialog
    els.confirmOk.addEventListener("click", () => settleConfirm(true));
    els.confirmCancel.addEventListener("click", () => settleConfirm(false));
    els.confirmDialog.addEventListener("click", (e) => {
      if (e.target === els.confirmDialog) settleConfirm(false);
    });
    els.confirmDialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      settleConfirm(false);
    });
    els.confirmDialog.addEventListener("close", () => {
      if (!confirmSettled) settleConfirm(false);
    });

    // Keyboard + resize + persistence hooks
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", scheduleBracketLines);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") saveStateNow();
    });
    window.addEventListener("pagehide", () => {
      try { saveStateNow(); } catch {}
    });
  }

  /* ---------------------------------------------------------
     Init
     --------------------------------------------------------- */

  async function init() {
    bindEvents();

    const saved = await loadSavedState();
    if (saved) {
      state.muted = !!saved.muted;
      if (isValidMode(saved.mode)) state.mode = saved.mode;
      if (Array.isArray(saved.entries)) {
        state.entries = sanitizeEntries(saved.entries);
        state.hasSavedLineup = true;
      }
    }

    if (!state.hasSavedLineup) {
      state.entries = [];
      state.hasSavedLineup = true;
      scheduleSave();
    }

    Sound.setMuted(state.muted);
    updateSoundUI();
    renderModeSelection();
    renderLineup();
    updateStartPanel();
    updateCaptionCount();
    updateDropzoneUI();
    updateFullscreenUI();
    showScreen("setup");
  }

  init();
})();
