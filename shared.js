/* =========================================================
   SNAP CLASH — shared browser helpers
   ========================================================= */
(function () {
  "use strict";

  const Snap = (window.Snap = {});

  /* ---------------------------------------------------------
     Basics
     --------------------------------------------------------- */

  Snap.esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[ch]));

  Snap.initial = (name) => {
    const text = String(name || "").trim();
    if (!text) return "?";
    const parts = text.split(/\s+/).filter(Boolean);
    if (parts.length > 1) return (parts[0][0] + parts[1][0]).toUpperCase();
    return Array.from(text)[0].toUpperCase();
  };

  Snap.formatCode = (raw) => String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);

  Snap.errorMessage = (err, fallback = "Something went wrong.") => {
    if (!err) return fallback;
    return err.message || fallback;
  };

  Snap.api = async (endpoint, body) => {
    let res;
    try {
      res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body || {})
      });
    } catch {
      throw new Error("Can’t reach the game server. Check your connection.");
    }
    let data = null;
    try { data = await res.json(); } catch {}
    if (!res.ok) {
      const err = new Error((data && data.error) || "Something went wrong.");
      err.status = res.status;
      throw err;
    }
    return data || {};
  };

  Snap.getInfo = async () => {
    try {
      const res = await fetch("/api/info", { cache: "no-store" });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  };

  Snap.copyText = async (text) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return !!ok;
    } catch {
      return false;
    }
  };

  /* ---------------------------------------------------------
     Bracket helpers
     --------------------------------------------------------- */

  Snap.roundName = (rounds, roundIndex) => {
    const total = rounds.length;
    const fromFinal = total - 1 - roundIndex;
    const teams = Math.pow(2, fromFinal + 1);
    if (teams === 2) return "The Final";
    if (teams === 4) return "Semifinals";
    if (teams === 8) return "Quarterfinals";
    if (teams === 16) return "Round of 16";
    return `Round of ${teams}`;
  };

  Snap.getNextPlayable = (bracket) => {
    if (!bracket) return null;
    const rounds = bracket.rounds;
    for (let r = 0; r < rounds.length; r++) {
      for (let i = 0; i < rounds[r].length; i++) {
        const m = rounds[r][i];
        if (m.status === "pending" && m.a && m.b) {
          return { roundIndex: r, matchIndex: i, match: m };
        }
      }
    }
    return null;
  };

  Snap.matchCounts = (match) => {
    let a = 0;
    let b = 0;
    for (const side of Object.values((match && match.votes) || {})) {
      if (side === "a") a++;
      else if (side === "b") b++;
    }
    return { a, b, total: a + b };
  };

  Snap.matchEligiblePlayers = (state, match) => {
    if (!state || !match) return [];
    const a = state.photos[match.a];
    const b = state.photos[match.b];
    if (!a || !b) return [];
    if (state.players.length <= 2) return [...state.players];
    return state.players.filter((p) => p.id !== a.ownerId && p.id !== b.ownerId);
  };

  Snap.matchOrdinal = (state, roundIndex, matchIndex) => {
    if (!state || !state.bracket) return { ordinal: 1, total: 1 };
    let total = 0;
    let ordinal = 0;
    let found = false;
    for (const round of state.bracket.rounds) {
      for (const m of round) {
        if (m.status === "bye") continue;
        total++;
        if (!found && m.roundIndex === roundIndex && m.index === matchIndex) {
          ordinal = total;
          found = true;
        }
      }
    }
    return { ordinal: ordinal || 1, total: total || 1 };
  };

  /* ---------------------------------------------------------
     Toasts
     --------------------------------------------------------- */

  Snap.toast = (message, type = "info") => {
    let stack = document.getElementById("snap-toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.id = "snap-toast-stack";
      stack.className = "toast-stack";
      stack.setAttribute("aria-live", "polite");
      document.body.appendChild(stack);
    }
    const icons = { success: "✓", warn: "!", info: "✦" };
    const node = document.createElement("div");
    node.className = `toast toast-${type}`;
    const icon = document.createElement("span");
    icon.className = "toast-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = icons[type] || icons.info;
    const text = document.createElement("span");
    text.textContent = message;
    node.append(icon, text);
    stack.appendChild(node);
    while (stack.children.length > 4) stack.firstElementChild.remove();
    setTimeout(() => {
      node.classList.add("is-out");
      setTimeout(() => node.remove(), 260);
    }, 3200);
  };

  /* ---------------------------------------------------------
     Image compression
     --------------------------------------------------------- */

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Could not read that file."));
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not decode that image."));
      img.src = src;
    });
  }

  Snap.compressImage = async (file, opts = {}) => {
    if (!file) throw new Error("Choose a photo first.");
    if (!file.type || !file.type.startsWith("image/")) {
      throw new Error("That file isn’t an image. Try JPG, PNG, WebP or GIF.");
    }
    if (file.size > 30 * 1024 * 1024) {
      throw new Error("That photo is over 30 MB. Pick a smaller one.");
    }
    const maxDim = opts.maxDim || 1200;
    const quality = opts.quality || 0.82;
    const raw = await readFileAsDataUrl(file);
    const img = await loadImage(raw);
    const w0 = img.naturalWidth || img.width;
    const h0 = img.naturalHeight || img.height;
    if (!w0 || !h0) throw new Error("That image has no dimensions.");
    const scale = Math.min(1, maxDim / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * scale));
    const h = Math.max(1, Math.round(h0 * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser couldn’t process that image.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    let out = canvas.toDataURL("image/webp", quality);
    if (!out.startsWith("data:image/webp")) {
      const fallback = document.createElement("canvas");
      fallback.width = w;
      fallback.height = h;
      const fctx = fallback.getContext("2d");
      if (!fctx) throw new Error("Your browser couldn’t process that image.");
      fctx.fillStyle = "#14112b";
      fctx.fillRect(0, 0, w, h);
      fctx.drawImage(img, 0, 0, w, h);
      out = fallback.toDataURL("image/jpeg", quality);
    }
    return out;
  };

  /* ---------------------------------------------------------
     Sound engine (Web Audio, no files)
     --------------------------------------------------------- */

  const Sound = (() => {
    let ctx = null;
    let master = null;
    let sfxBus = null;
    let musicBus = null;
    let noiseBuffer = null;
    let muted = false;
    try { muted = localStorage.getItem("snap-clash-muted") === "1"; } catch {}
    let musicOn = false;
    let musicTimer = null;
    let musicStep = 0;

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
        master.gain.value = muted ? 0 : 0.8;
        master.connect(ctx.destination);

        sfxBus = ctx.createGain();
        sfxBus.gain.value = 0.9;
        sfxBus.connect(master);

        musicBus = ctx.createGain();
        musicBus.gain.value = 0.2;
        musicBus.connect(master);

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
        type = "sine", dur = 0.15, vol = 0.2, when = 0,
        slide = null, dest = null, attack = 0.006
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
        dur = 0.2, vol = 0.12, when = 0, freq = 1800,
        slide = null, q = 0.8, type = "bandpass", dest = null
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
      click() { tone(600, { type: "triangle", dur: 0.06, vol: 0.11 }); },
      pop() { tone(420, { type: "sine", dur: 0.12, vol: 0.2, slide: 760 }); },
      join() {
        tone(523.25, { type: "triangle", dur: 0.11, vol: 0.16 });
        tone(783.99, { type: "triangle", dur: 0.18, vol: 0.16, when: 0.09 });
      },
      ready() {
        tone(587.33, { type: "triangle", dur: 0.1, vol: 0.16 });
        tone(880, { type: "triangle", dur: 0.16, vol: 0.16, when: 0.08 });
      },
      unready() { tone(320, { type: "triangle", dur: 0.15, vol: 0.14, slide: 190 }); },
      upload() {
        tone(523.25, { type: "triangle", dur: 0.08, vol: 0.15 });
        tone(659.25, { type: "triangle", dur: 0.08, vol: 0.15, when: 0.06 });
        tone(880, { type: "triangle", dur: 0.14, vol: 0.15, when: 0.12 });
      },
      error() {
        tone(155, { type: "sawtooth", dur: 0.14, vol: 0.12 });
        tone(130, { type: "sawtooth", dur: 0.2, vol: 0.1, when: 0.12 });
      },
      vote() {
        tone(480, { type: "triangle", dur: 0.08, vol: 0.2, slide: 720 });
        noise({ dur: 0.045, vol: 0.04, freq: 2800, type: "highpass" });
      },
      whoosh() { noise({ dur: 0.44, vol: 0.13, freq: 350, slide: 2800, q: 0.9 }); },
      lock() {
        noise({ dur: 0.5, vol: 0.16, freq: 300, slide: 3400, q: 0.8 });
        tone(82, { type: "sine", dur: 0.45, vol: 0.3, slide: 48, when: 0.38 });
      },
      tick() { tone(880, { type: "square", dur: 0.04, vol: 0.06 }); },
      win() {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          tone(f, { type: "triangle", dur: 0.32, vol: 0.17, when: i * 0.085 })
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
      }
    };

    function play(name, arg) {
      if (muted) return;
      const fn = sfx[name];
      if (fn) {
        try { fn(arg); } catch {}
      }
    }

    const BASS = [110, 87.31, 130.81, 98];
    const ARP = [440, 523.25, 659.25, 783.99, 880, 659.25, 587.33, 523.25];

    function musicTick() {
      if (!musicOn || muted) return;
      const c = ensureCtx();
      if (!c) return;
      const step = musicStep;
      const bar = Math.floor(step / 8) % 4;
      if (step % 4 === 0) {
        tone(BASS[bar], { type: "triangle", dur: 0.3, vol: 0.16, when: 0.01, dest: musicBus, attack: 0.02 });
      }
      if (step % 8 === 6) {
        tone(BASS[bar] * 2, { type: "triangle", dur: 0.18, vol: 0.06, when: 0.01, dest: musicBus });
      }
      if (step % 2 === 1) {
        const idx = (step * 3 + bar * 2) % ARP.length;
        tone(ARP[idx] * (bar === 1 ? 0.75 : 1), { type: "square", dur: 0.09, vol: 0.03, when: 0.01, dest: musicBus });
      }
      if (step % 2 === 0) noise({ dur: 0.03, vol: 0.014, freq: 7500, type: "highpass", when: 0.01, dest: musicBus });
      if (step % 8 === 4) noise({ dur: 0.11, vol: 0.065, freq: 170, q: 1.1, type: "lowpass", when: 0.01, dest: musicBus });
      musicStep = (step + 1) % 32;
    }

    function startMusic() {
      const c = ensureCtx();
      musicOn = true;
      if (musicTimer) {
        if (c && c.state === "suspended") c.resume().catch(() => {});
        return;
      }
      try { musicTick(); } catch {}
      musicTimer = setInterval(musicTick, 150);
    }

    function stopMusic() {
      musicOn = false;
      if (musicTimer) {
        clearInterval(musicTimer);
        musicTimer = null;
      }
      musicStep = 0;
    }

    function setMuted(next) {
      muted = !!next;
      if (master) master.gain.value = muted ? 0 : 0.8;
      try { localStorage.setItem("snap-clash-muted", muted ? "1" : "0"); } catch {}
    }

    return {
      play,
      startMusic,
      stopMusic,
      setMuted,
      isMuted: () => muted
    };
  })();

  Snap.Sound = Sound;

  /* ---------------------------------------------------------
     Confetti factory
     --------------------------------------------------------- */

  Snap.createConfetti = () => {
    const canvas = document.createElement("canvas");
    canvas.className = "confetti-canvas";
    canvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    const colors = ["#FFD23F", "#FF5B4D", "#3DDC97", "#78E3FF", "#FF7AC6", "#9D8CFF", "#FFF6E6"];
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

    function ensureLoop() {
      if (!raf) raf = requestAnimationFrame(loop);
    }

    function addParticles(x, y, count, opts = {}) {
      const {
        angle = -Math.PI / 2, spread = Math.PI * 0.8, speed = 13,
        gravity = 0.26, life = 130
      } = opts;
      const n = reduceMotion ? Math.min(count, 16) : count;
      for (let i = 0; i < n; i++) {
        const a = angle + (Math.random() - 0.5) * spread;
        const sp = speed * (0.45 + Math.random() * 0.85);
        const roll = Math.random();
        particles.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          size: 5 + Math.random() * 8,
          color: colors[Math.floor(Math.random() * colors.length)],
          rot: Math.random() * Math.PI * 2,
          vr: (Math.random() - 0.5) * 0.3,
          shape: roll < 0.28 ? "circle" : roll < 0.58 ? "ribbon" : "rect",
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
  };
})();
