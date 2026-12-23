(() => {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  // HUD elements
  const scoreEl = document.getElementById("score-val");
  const comboEl = document.getElementById("combo-val");
  const bestEl = document.getElementById("best-val");
  const integrityBar = document.getElementById("integrity-bar");
  const integrityText = document.getElementById("integrity-text");
  const fluxBar = document.getElementById("flux-bar");
  const fluxText = document.getElementById("flux-text");

  // Overlays & buttons
  const homeScreen = document.getElementById("home-screen");
  const levelScreen = document.getElementById("level-screen");
  const howtoOverlay = document.getElementById("howto-overlay");
  const infoOverlay = document.getElementById("info-overlay");
  const pauseOverlay = document.getElementById("pause-overlay");
  const gameoverOverlay = document.getElementById("gameover-overlay");
  const levelcompleteOverlay = document.getElementById("levelcomplete-overlay");
  const finalScoreEl = document.getElementById("final-score");
  const finalBestEl = document.getElementById("final-best");
  const completeScoreEl = document.getElementById("complete-score");
  const subtitleEl = document.querySelector(".subtitle");

  const playBtn = document.getElementById("play-btn");
  const levelBackBtn = document.getElementById("level-back-btn");
  const levelBtns = document.querySelectorAll(".level-btn");
  const howtoBtn = document.getElementById("howto-btn");
  const infoBtn = document.getElementById("info-btn");
  const howtoCloseBtn = document.getElementById("howto-close-btn");
  const infoCloseBtn = document.getElementById("info-close-btn");
  const homeNavBtn = document.getElementById("home-nav-btn");
  const pauseHomeBtn = document.getElementById("pause-home-btn");
  const gameoverHomeBtn = document.getElementById("gameover-home-btn");
  const completeHomeBtn = document.getElementById("complete-home-btn");
  const nextLevelBtn = document.getElementById("next-level-btn");
  const resumeBtn = document.getElementById("resume-btn");
  const restartBtn = document.getElementById("restart-btn");
  const pauseBtn = document.getElementById("pause-btn");
  const muteBtn = document.getElementById("mute-btn");
  const embersLayer = document.getElementById("embers-layer");

  // Populate animated furnace embers on the home screen
  if (embersLayer) {
    for (let i = 0; i < 24; i++) {
      const ember = document.createElement("span");
      ember.className = "ember";
      const size = 3 + Math.random() * 5;
      ember.style.width = `${size}px`;
      ember.style.height = `${size}px`;
      ember.style.left = `${Math.random() * 100}%`;
      ember.style.animationDuration = `${3.2 + Math.random() * 4.5}s`;
      ember.style.animationDelay = `${Math.random() * 4}s`;
      ember.style.setProperty("--drift", `${(Math.random() - 0.5) * 90}px`);
      embersLayer.appendChild(ember);
    }
  }

  const W = canvas.width;
  const H = canvas.height;
  const CX = W / 2;
  const CY = H / 2;
  const RING_RADIUS = 72;

  // 4 radial foundry channels: Top (0), Right (1), Bottom (2), Left (3)
  const CHANNEL_ANGLES = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];

  // Audio synthesis (Web Audio API)
  let audioCtx = null;
  let muted = false;

  function ensureAudio() {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) audioCtx = new AudioContext();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  }

  function playTone(freq, type, duration, gainVal = 0.12, slideTo = null) {
    if (muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  const LEVELS = {
    1: { name: "LEVEL 01 // THE FIRST CONNECTION", baseSpeed: 130, spawnBase: 1.2, slagChance: 0.28, targetScore: 1000 },
    2: { name: "LEVEL 02 // DUAL ROTOR CHALLENGE", baseSpeed: 175, spawnBase: 0.98, slagChance: 0.36, targetScore: 2000 },
    3: { name: "LEVEL 03 // CRUCIBLE MASTER", baseSpeed: 225, spawnBase: 0.78, slagChance: 0.44, targetScore: 3500 },
  };
  let currentLevel = 1;
  let unlockedLevel = Number(localStorage.getItem("crucible_unlocked") || 1);

  function refreshLevelCards() {
    levelBtns.forEach((btn) => {
      const lvl = Number(btn.dataset.level);
      const isUnlocked = lvl <= unlockedLevel;
      btn.disabled = !isUnlocked;
      btn.classList.toggle("locked", !isUnlocked);
      const statusEl = btn.querySelector(".level-status");
      if (statusEl) {
        statusEl.textContent = isUnlocked ? "UNLOCKED" : "LOCKED";
        statusEl.classList.toggle("unlocked", isUnlocked);
      }
    });
  }
  refreshLevelCards();

  // Game State
  let state = "home"; // home | levels | howto | info | playing | paused | gameover
  let score = 0;
  let combo = 1;
  let bestScore = Number(localStorage.getItem("crucible_best") || 0);
  let integrity = 100;
  let flux = 0;

  let targetSlot = 0; // 0..3
  let hoveredSlot = -1;
  let currentAngle = CHANNEL_ANGLES[0];
  let screenShake = 0;
  let ventFlash = 0;
  let gearAngle = 0;
  let arcPulse = 0;
  let rotorAngle = 0;
  let rotorSpeed = 0;
  let rotor2Angle = 0;
  let rotor2Speed = 0;
  let interruptTimer = 0;
  let rotor1Connected = true;
  let rotor2Connected = true;

  // Level 2+ independent DC brush contact switches
  const dcSwitches = [
    { id: 1, label: "R1", x: CX - 155, y: CY - 135 },
    { id: 2, label: "R2", x: CX + 155, y: CY + 135 },
  ];

  // Interactive Mirror Panels (1 per channel) with clickable switches
  const mirrors = CHANNEL_ANGLES.map((ang, idx) => ({
    channel: idx,
    x: CX + Math.cos(ang) * 210,
    y: CY + Math.sin(ang) * 210,
    switchX: CX + Math.cos(ang) * 210 + (idx % 2 === 0 ? 44 : 0),
    switchY: CY + Math.sin(ang) * 210 + (idx % 2 === 1 ? 44 : 0),
    angle: 0, // rotates in exact 45 deg (Math.PI / 4) steps
    targetAngle: 0,
  }));

  // Offscreen static industrial background cache for 60fps performance
  const bgCanvas = document.createElement("canvas");
  bgCanvas.width = W;
  bgCanvas.height = H;
  const bgCtx = bgCanvas.getContext("2d");

  (function buildStaticFoundryBg() {
    bgCtx.fillStyle = "#090b0f";
    bgCtx.fillRect(0, 0, W, H);

    // Subtle industrial grid
    bgCtx.strokeStyle = "rgba(255, 255, 255, 0.03)";
    bgCtx.lineWidth = 1;
    for (let gx = 0; gx < W; gx += 45) {
      bgCtx.beginPath();
      bgCtx.moveTo(gx, 0);
      bgCtx.lineTo(gx, H);
      bgCtx.stroke();
    }
    for (let gy = 0; gy < H; gy += 45) {
      bgCtx.beginPath();
      bgCtx.moveTo(0, gy);
      bgCtx.lineTo(W, gy);
      bgCtx.stroke();
    }

    // Steel platforms / catwalks in the 4 corners
    const platforms = [
      [24, 24, 210, 56],
      [W - 234, 24, 210, 56],
      [24, H - 80, 210, 56],
      [W - 234, H - 80, 210, 56],
    ];
    for (const [px, py, pw, ph] of platforms) {
      bgCtx.fillStyle = "#141922";
      bgCtx.fillRect(px, py, pw, ph);
      bgCtx.strokeStyle = "#2b3444";
      bgCtx.lineWidth = 2;
      bgCtx.strokeRect(px, py, pw, ph);

      // Hazard stripe trim
      bgCtx.fillStyle = "rgba(255, 123, 0, 0.35)";
      bgCtx.fillRect(px + 2, py + ph - 6, pw - 4, 4);
    }

    // Electrical conduit pipes from corner platforms toward the center
    bgCtx.strokeStyle = "#222a36";
    bgCtx.lineWidth = 6;
    const conduits = [
      [130, 80, CX - 85, CY - 85],
      [W - 130, 80, CX + 85, CY - 85],
      [130, H - 80, CX - 85, CY + 85],
      [W - 130, H - 80, CX + 85, CY + 85],
    ];
    for (const [x1, y1, x2, y2] of conduits) {
      bgCtx.beginPath();
      bgCtx.moveTo(x1, y1);
      bgCtx.lineTo(x2, y2);
      bgCtx.stroke();
    }
  })();

  let entities = [];
  let particles = [];
  let crusts = []; // Cooling slag crust obstacles
  let spawnTimer = 0;
  let crustTimer = 6;
  let elapsed = 0;
  let lastTime = 0;

  bestEl.textContent = String(bestScore).padStart(6, "0");

  function resetGame() {
    score = 0;
    combo = 1;
    integrity = 100;
    flux = 0;
    targetSlot = 0;
    currentAngle = CHANNEL_ANGLES[0];
    screenShake = 0;
    ventFlash = 0;
    rotorAngle = 0;
    rotorSpeed = 0;
    rotor2Angle = 0;
    rotor2Speed = 0;
    interruptTimer = 0;
    rotor1Connected = true;
    rotor2Connected = true;
    entities = [];
    particles = [];
    crusts = [];
    spawnTimer = 0.6;
    crustTimer = 6.5;
    elapsed = 0;
    updateHUD();
  }

  function updateHUD() {
    scoreEl.textContent = String(score).padStart(6, "0");
    comboEl.textContent = `x${combo}`;
    bestEl.textContent = String(bestScore).padStart(6, "0");
    integrityBar.style.width = `${Math.max(0, integrity)}%`;
    integrityText.textContent = `${Math.max(0, Math.round(integrity))}%`;
    fluxBar.style.width = `${Math.min(100, flux)}%`;
    fluxText.textContent = `${Math.min(100, Math.round(flux))}%`;
  }

  function spawnParticles(x, y, color, count = 14, speed = 160) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.9) * speed;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        size: 2 + Math.random() * 3.5,
        color,
      });
    }
  }

  function spawnEntity() {
    const channel = Math.floor(Math.random() * 4);
    const angle = CHANNEL_ANGLES[channel];
    const dist = 360;
    const x = CX + Math.cos(angle) * dist;
    const y = CY + Math.sin(angle) * dist;

    const lvl = LEVELS[currentLevel];
    // Difficulty scaling
    const speed = lvl.baseSpeed + Math.min(200, elapsed * 3.2);
    const roll = Math.random();
    let kind = "alloy";
    if (roll < lvl.slagChance) kind = "slag";
    else if (roll > 0.9) kind = "flux";

    entities.push({
      channel,
      kind,
      x,
      y,
      vx: -Math.cos(angle) * speed,
      vy: -Math.sin(angle) * speed,
      radius: kind === "flux" ? 13 : 15,
      pulse: Math.random() * Math.PI * 2,
    });
  }

  function rotateCommutator(dir) {
    if (state !== "playing") return;
    targetSlot = (targetSlot + dir + 4) % 4;
    playTone(180, "triangle", 0.06, 0.08, 120);
  }

  function triggerFluxVent() {
    if (state !== "playing" || flux < 100) return;
    flux = 0;
    ventFlash = 1;
    screenShake = 12;
    playTone(420, "sawtooth", 0.35, 0.16, 90);

    // Clear all slag, crusts, and convert/collect alloy
    for (const c of crusts) {
      spawnParticles(c.x, c.y, "#38e8ff", 14, 180);
    }
    crusts = [];
    for (const e of entities) {
      if (e.kind === "slag") {
        spawnParticles(e.x, e.y, "#38e8ff", 16, 200);
      } else {
        score += 50 * combo;
        spawnParticles(e.x, e.y, "#ff9a2e", 16, 200);
      }
    }
    entities = [];
    integrity = Math.min(100, integrity + 15);
    updateHUD();
  }

  function update(dt) {
    gearAngle += dt * 0.45;
    if (arcPulse > 0) arcPulse = Math.max(0, arcPulse - dt * 3);
    if (interruptTimer > 0) interruptTimer = Math.max(0, interruptTimer - dt);

    // Smooth DC rotor rotation: spins when DC flows, coasts to a stop when interrupted
    const dcFlowing = state === "playing" && interruptTimer <= 0;
    const r1Active = dcFlowing && (currentLevel < 2 || rotor1Connected);
    const targetRotorSpeed = r1Active ? 3.2 : 0;
    rotorSpeed += (targetRotorSpeed - rotorSpeed) * Math.min(1, dt * (r1Active ? 3.5 : 5.0));
    rotorAngle += rotorSpeed * dt;

    // Secondary independent counter-rotating rotor for Level 2+ (Dual Rotor Challenge)
    const r2Active = dcFlowing && currentLevel >= 2 && rotor2Connected;
    const targetRotor2Speed = r2Active ? -4.4 : 0;
    rotor2Speed += (targetRotor2Speed - rotor2Speed) * Math.min(1, dt * (r2Active ? 3.0 : 5.0));
    rotor2Angle += rotor2Speed * dt;

    if (state !== "playing") return;
    elapsed += dt;

    // Smoothly interpolate commutator angle
    const desired = CHANNEL_ANGLES[targetSlot];
    let diff = desired - currentAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    currentAngle += diff * Math.min(1, dt * 18);

    // Smoothly interpolate mirror panel angles
    for (const m of mirrors) {
      m.angle += (m.targetAngle - m.angle) * Math.min(1, dt * 16);
    }

    // Spawn cooling slag crust obstacles with warning indicator
    crustTimer -= dt;
    if (crustTimer <= 0) {
      const ch = Math.floor(Math.random() * 4);
      if (!crusts.some((c) => c.channel === ch)) {
        const ang = CHANNEL_ANGLES[ch];
        crusts.push({
          channel: ch,
          x: CX + Math.cos(ang) * 145,
          y: CY + Math.sin(ang) * 145,
          warnTime: 1.4, // Warning phase before solidifying
          life: 5.5,
          pulse: 0,
        });
      }
      crustTimer = Math.max(4.5, 8.5 - elapsed * 0.05);
    }

    for (let i = crusts.length - 1; i >= 0; i--) {
      const c = crusts[i];
      c.pulse += dt * 8;
      if (c.warnTime > 0) {
        c.warnTime -= dt;
      } else {
        c.life -= dt;
        if (c.life <= 0) {
          spawnParticles(c.x, c.y, "#6b7280", 10, 90);
          crusts.splice(i, 1);
        }
      }
    }

    // Spawn entities
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnEntity();
      const interval = Math.max(0.35, LEVELS[currentLevel].spawnBase - elapsed * 0.012);
      spawnTimer = interval;
    }

    // Update entities
    for (let i = entities.length - 1; i >= 0; i--) {
      const e = entities[i];
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.pulse += dt * 6;

      // Ambient molten trail
      if (e.kind === "alloy" && Math.random() < 0.35) {
        particles.push({
          x: e.x + (Math.random() - 0.5) * 6,
          y: e.y + (Math.random() - 0.5) * 6,
          vx: (Math.random() - 0.5) * 25,
          vy: (Math.random() - 0.5) * 25,
          life: 0.28,
          maxLife: 0.28,
          size: 2.2,
          color: "#ff6a00",
        });
      }

      const distToCore = Math.hypot(e.x - CX, e.y - CY);

      // Mirror panel deflection check for Slag
      const mirror = mirrors[e.channel];
      const step45 = Math.round(mirror.targetAngle / (Math.PI / 4)) % 2 !== 0;
      if (e.kind === "slag" && step45 && Math.hypot(e.x - mirror.x, e.y - mirror.y) < 22) {
        score += 30;
        spawnParticles(mirror.x, mirror.y, "#38e8ff", 12, 160);
        playTone(300, "triangle", 0.08, 0.08, 460);
        entities.splice(i, 1);
        updateHUD();
        continue;
      }

      // Collision with solidified cooling slag crust obstacle
      const crust = crusts.find((c) => c.channel === e.channel && c.warnTime <= 0);
      if (crust && Math.hypot(e.x - crust.x, e.y - crust.y) < 22) {
        if (e.kind === "alloy") {
          combo = 1;
          integrity -= 5;
          screenShake = 5;
          spawnParticles(crust.x, crust.y, "#ff4d00", 12, 130);
          playTone(130, "sawtooth", 0.1, 0.08, 80);
          entities.splice(i, 1);
          updateHUD();
          if (integrity <= 0) {
            endGame();
            return;
          }
          continue;
        }
      }

      if (distToCore <= RING_RADIUS + 10) {
        const aligned =
          e.channel === targetSlot ||
          (currentLevel >= 2 && e.channel === (targetSlot + 2) % 4);

        if (e.kind === "alloy") {
          if (aligned) {
            score += 100 * combo;
            combo = Math.min(12, combo + 1);
            flux = Math.min(100, flux + 8);
            arcPulse = 1;
            spawnParticles(e.x, e.y, "#ffb347", 18, 180);
            playTone(320 + combo * 25, "sine", 0.11, 0.12, 540);
          } else {
            // Deflected off armor
            combo = 1;
            integrity -= 8;
            screenShake = 6;
            spawnParticles(e.x, e.y, "#ff4d00", 12, 130);
            playTone(110, "sawtooth", 0.14, 0.1, 70);
          }
        } else if (e.kind === "slag") {
          if (aligned) {
            // Slag entered open port — interrupts commutator DC connection!
            combo = 1;
            integrity -= 18;
            interruptTimer = 1.25;
            screenShake = 11;
            spawnParticles(e.x, e.y, "#ff3b30", 20, 210);
            playTone(95, "square", 0.22, 0.14, 55);
          } else {
            // Blocked by commutator shield!
            score += 25;
            spawnParticles(e.x, e.y, "#8b95a5", 10, 120);
            playTone(220, "triangle", 0.05, 0.06, 160);
          }
        } else if (e.kind === "flux") {
          if (aligned) {
            flux = Math.min(100, flux + 35);
            integrity = Math.min(100, integrity + 10);
            score += 150 * combo;
            spawnParticles(e.x, e.y, "#38e8ff", 20, 200);
            playTone(520, "sine", 0.18, 0.12, 820);
          } else {
            spawnParticles(e.x, e.y, "#38e8ff", 8, 100);
          }
        }

        entities.splice(i, 1);

        if (score > bestScore) {
          bestScore = score;
          localStorage.setItem("crucible_best", String(bestScore));
        }

        // Complete level when target score is reached with active DC & rotor
        if (score >= LEVELS[currentLevel].targetScore && interruptTimer <= 0) {
          completeLevel();
          return;
        }
        updateHUD();

        if (integrity <= 0) {
          endGame();
          return;
        }
      }
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 28);
    if (ventFlash > 0) ventFlash = Math.max(0, ventFlash - dt * 2.5);
  }

  function drawGear(x, y, radius, teeth, angle) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = "#171d26";
    ctx.strokeStyle = "#2b3444";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const r = i % 2 === 0 ? radius : radius - 8;
      const a = (i * Math.PI) / teeth;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.35, 0, Math.PI * 2);
    ctx.fillStyle = "#0b0e13";
    ctx.fill();
    ctx.restore();
  }

  function draw() {
    ctx.save();
    if (screenShake > 0) {
      ctx.translate(
        (Math.random() - 0.5) * screenShake,
        (Math.random() - 0.5) * screenShake
      );
    }

    // Blit pre-rendered industrial background
    ctx.drawImage(bgCanvas, 0, 0);

    // Rotating machinery gears
    drawGear(130, 150, 44, 10, gearAngle);
    drawGear(W - 130, H - 150, 44, 10, -gearAngle * 1.15);

    // Pulsing electrical conduits
    ctx.save();
    ctx.strokeStyle = arcPulse > 0 ? `rgba(56, 232, 255, ${0.35 + arcPulse * 0.65})` : "rgba(255, 136, 0, 0.25)";
    ctx.lineWidth = arcPulse > 0 ? 3 : 2;
    const conduits = [
      [130, 80, CX - 85, CY - 85],
      [W - 130, 80, CX + 85, CY - 85],
      [130, H - 80, CX - 85, CY + 85],
      [W - 130, H - 80, CX + 85, CY + 85],
    ];
    for (const [x1, y1, x2, y2] of conduits) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();

    // Draw 4 foundry channels
    for (let i = 0; i < 4; i++) {
      const ang = CHANNEL_ANGLES[i];
      ctx.save();
      ctx.translate(CX, CY);
      ctx.rotate(ang);

      // Channel trough
      ctx.fillStyle = "#12161d";
      ctx.fillRect(RING_RADIUS, -22, 320, 44);
      ctx.strokeStyle = "#262e3b";
      ctx.lineWidth = 2;
      ctx.strokeRect(RING_RADIUS, -22, 320, 44);

      // Glowing molten guide line
      ctx.strokeStyle =
        i === targetSlot
          ? "rgba(255, 136, 0, 0.65)"
          : i === hoveredSlot
          ? "rgba(255, 180, 70, 0.35)"
          : "rgba(255, 102, 0, 0.14)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(RING_RADIUS + 8, 0);
      ctx.lineTo(RING_RADIUS + 310, 0);
      ctx.stroke();
      ctx.restore();
    }

    // Draw cooling slag crust obstacles & warning indicators
    for (const c of crusts) {
      ctx.save();
      ctx.translate(c.x, c.y);
      if (c.warnTime > 0) {
        const alpha = 0.45 + 0.45 * Math.sin(c.pulse);
        ctx.strokeStyle = `rgba(255, 59, 48, ${alpha})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = `rgba(255, 59, 48, ${alpha})`;
        ctx.font = "bold 14px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("!", 0, 1);
      } else {
        ctx.fillStyle = "#374151";
        ctx.strokeStyle = "#9ca3af";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-16, -10);
        ctx.lineTo(4, -18);
        ctx.lineTo(18, -4);
        ctx.lineTo(12, 16);
        ctx.lineTo(-14, 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Interactive DC Brush Contact Switches for Level 2+
    if (currentLevel >= 2) {
      for (const sw of dcSwitches) {
        const connected = sw.id === 1 ? rotor1Connected : rotor2Connected;
        ctx.save();
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, 16, 0, Math.PI * 2);
        ctx.fillStyle = connected ? "#1b2838" : "#1a1418";
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = connected ? (sw.id === 1 ? "#ff9a2e" : "#38e8ff") : "#ff3b30";
        ctx.stroke();

        ctx.fillStyle = connected ? "#e6ebf2" : "#ff6b6b";
        ctx.font = "bold 11px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(sw.label, sw.x, sw.y);
        ctx.restore();
      }
    }

    // Draw interactive mirror panels & switches
    for (const m of mirrors) {
      const isDeflecting = Math.round(m.targetAngle / (Math.PI / 4)) % 2 !== 0;

      // Mirror panel
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      ctx.fillStyle = isDeflecting ? "#38e8ff" : "#5c687a";
      ctx.shadowColor = isDeflecting ? "#38e8ff" : "transparent";
      ctx.shadowBlur = isDeflecting ? 12 : 0;
      ctx.fillRect(-18, -3, 36, 6);
      ctx.strokeStyle = "#e6ebf2";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-18, -3, 36, 6);
      ctx.restore();

      // Switch button
      ctx.save();
      ctx.beginPath();
      ctx.arc(m.switchX, m.switchY, 11, 0, Math.PI * 2);
      ctx.fillStyle = isDeflecting ? "#ff8c1a" : "#1f2632";
      ctx.fill();
      ctx.strokeStyle = isDeflecting ? "#fff0b8" : "#4b5563";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // Draw entities
    for (const e of entities) {
      ctx.save();
      const glow = 12 + Math.sin(e.pulse) * 4;
      if (e.kind === "alloy") {
        ctx.shadowColor = "#ff6a00";
        ctx.shadowBlur = glow + 8;
        const grad = ctx.createRadialGradient(e.x - 3, e.y - 3, 2, e.x, e.y, e.radius);
        grad.addColorStop(0, "#fff4c2");
        grad.addColorStop(0.5, "#ff9a2e");
        grad.addColorStop(1, "#d93800");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.kind === "slag") {
        ctx.shadowColor = "#ff3b30";
        ctx.shadowBlur = 8;
        ctx.fillStyle = "#48505c";
        ctx.strokeStyle = "#8a95a5";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.shadowColor = "#38e8ff";
        ctx.shadowBlur = 16;
        ctx.fillStyle = "#38e8ff";
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Draw central Crucible & Commutator Ring
    ctx.save();
    ctx.translate(CX, CY);

    // Molten core pool
    const coreGrad = ctx.createRadialGradient(0, 0, 8, 0, 0, RING_RADIUS - 12);
    coreGrad.addColorStop(0, "#fff2bd");
    coreGrad.addColorStop(0.45, "#ff8800");
    coreGrad.addColorStop(1, "#8f2200");
    ctx.shadowColor = "#ff6a00";
    ctx.shadowBlur = 28;
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, RING_RADIUS - 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Smoothly spinning DC Rotor & Commutator Coils inside the core
    ctx.save();
    ctx.rotate(rotorAngle);
    const dcActive = state === "playing" && interruptTimer <= 0;
    ctx.strokeStyle = dcActive ? "rgba(255, 224, 130, 0.85)" : "rgba(120, 130, 145, 0.45)";
    ctx.lineWidth = 3;
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
      ctx.lineTo(Math.cos(a) * (RING_RADIUS - 18), Math.sin(a) * (RING_RADIUS - 18));
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fillStyle = dcActive ? "#fff3c4" : "#4b5563";
    ctx.fill();
    ctx.restore();

    // Secondary independent counter-rotating rotor for Level 2+ (Dual Rotor Challenge)
    if (currentLevel >= 2) {
      ctx.save();
      ctx.rotate(rotor2Angle);
      ctx.strokeStyle = dcActive ? "rgba(56, 232, 255, 0.8)" : "rgba(100, 116, 139, 0.4)";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, RING_RADIUS - 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Rotating armored commutator ring
    ctx.rotate(currentAngle);
    ctx.strokeStyle = "#3c4657";
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(0, 0, RING_RADIUS, 0.35, Math.PI * 2 - 0.35);
    ctx.stroke();

    // Glowing intake port markers
    ctx.strokeStyle = "#ff9a2e";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, RING_RADIUS + 8, -0.32, 0.32);
    ctx.stroke();

    // Second commutator intake port for Level 2+ (Dual Rotor Challenge)
    if (currentLevel >= 2) {
      ctx.strokeStyle = "#38e8ff";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, RING_RADIUS + 8, Math.PI - 0.32, Math.PI + 0.32);
      ctx.stroke();
    }

    ctx.restore();

    // Draw particles
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Thermal vent flash
    if (ventFlash > 0) {
      ctx.fillStyle = `rgba(56, 232, 255, ${ventFlash * 0.25})`;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.restore();
  }

  function loop(timestamp) {
    const dt = Math.min(0.05, (timestamp - lastTime) / 1000 || 0);
    lastTime = timestamp;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  function showScreen(screen) {
    const screens = {
      home: homeScreen,
      levels: levelScreen,
      howto: howtoOverlay,
      info: infoOverlay,
      paused: pauseOverlay,
      gameover: gameoverOverlay,
      levelcomplete: levelcompleteOverlay,
    };
    Object.values(screens).forEach((el) => el.classList.remove("active"));
    if (screens[screen]) screens[screen].classList.add("active");

    const inGame =
      screen === "playing" ||
      screen === "paused" ||
      screen === "gameover" ||
      screen === "levelcomplete";
    homeNavBtn.classList.toggle("hidden", !inGame);
    pauseBtn.classList.toggle("hidden", screen !== "playing" && screen !== "paused");
  }

  function startLevel(levelNum) {
    ensureAudio();
    currentLevel = levelNum;
    if (subtitleEl) subtitleEl.textContent = LEVELS[currentLevel].name;
    resetGame();
    state = "playing";
    showScreen("playing");
    playTone(260, "triangle", 0.2, 0.12, 420);
  }

  function goHome() {
    resetGame();
    state = "home";
    if (subtitleEl) subtitleEl.textContent = "SECTOR 04 // MOLTEN ALLOY ROUTING";
    showScreen("home");
  }

  function togglePause() {
    if (state === "playing") {
      state = "paused";
      showScreen("paused");
    } else if (state === "paused") {
      state = "playing";
      showScreen("playing");
    }
  }

  function endGame() {
    state = "gameover";
    finalScoreEl.textContent = score;
    finalBestEl.textContent = bestScore;
    showScreen("gameover");
    playTone(140, "sawtooth", 0.45, 0.18, 45);
  }

  function completeLevel() {
    state = "levelcomplete";
    if (unlockedLevel < Math.min(3, currentLevel + 1)) {
      unlockedLevel = currentLevel + 1;
      localStorage.setItem("crucible_unlocked", String(unlockedLevel));
      refreshLevelCards();
    }
    completeScoreEl.textContent = score;
    nextLevelBtn.classList.toggle("hidden", currentLevel >= 3);
    showScreen("levelcomplete");
    playTone(440, "triangle", 0.35, 0.16, 660);
  }

  // Input listeners
  window.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
      rotateCommutator(-1);
    } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
      rotateCommutator(1);
    } else if (e.code === "Space") {
      e.preventDefault();
      triggerFluxVent();
    } else if (e.key === "p" || e.key === "P") {
      togglePause();
    }
  });

  canvas.addEventListener("mousemove", (e) => {
    if (state !== "playing") {
      hoveredSlot = -1;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * W;
    const my = ((e.clientY - rect.top) / rect.height) * H;
    const ang = Math.atan2(my - CY, mx - CX);
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < 4; i++) {
      let d = Math.abs(ang - CHANNEL_ANGLES[i]);
      if (d > Math.PI) d = Math.PI * 2 - d;
      if (d < bestDiff) {
        bestDiff = d;
        bestIdx = i;
      }
    }
    hoveredSlot = bestIdx;
  });

  canvas.addEventListener("mouseleave", () => {
    hoveredSlot = -1;
  });

  canvas.addEventListener("click", (e) => {
    if (state !== "playing") return;
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * W;
    const my = ((e.clientY - rect.top) / rect.height) * H;

    // Check if player clicked any Level 2+ DC brush switch
    if (currentLevel >= 2) {
      for (const sw of dcSwitches) {
        if (Math.hypot(mx - sw.x, my - sw.y) <= 18) {
          if (sw.id === 1) rotor1Connected = !rotor1Connected;
          else rotor2Connected = !rotor2Connected;
          playTone(300, "square", 0.06, 0.09, 200);
          return;
        }
      }
    }

    // Check if player clicked any mirror switch
    for (const m of mirrors) {
      if (Math.hypot(mx - m.switchX, my - m.switchY) <= 16) {
        m.targetAngle += Math.PI / 4; // Rotate exactly 45 degrees
        playTone(240, "square", 0.05, 0.08, 320);
        return;
      }
    }

    const ang = Math.atan2(my - CY, mx - CX);
    // Snap to nearest of the 4 channels
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < 4; i++) {
      let d = Math.abs(ang - CHANNEL_ANGLES[i]);
      if (d > Math.PI) d = Math.PI * 2 - d;
      if (d < bestDiff) {
        bestDiff = d;
        bestIdx = i;
      }
    }
    targetSlot = bestIdx;
    playTone(180, "triangle", 0.06, 0.08, 120);
  });

  playBtn.addEventListener("click", () => {
    refreshLevelCards();
    state = "levels";
    showScreen("levels");
  });
  levelBackBtn.addEventListener("click", goHome);
  levelBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const lvl = Number(btn.dataset.level) || 1;
      if (lvl <= unlockedLevel) startLevel(lvl);
    });
  });
  howtoBtn.addEventListener("click", () => {
    state = "howto";
    showScreen("howto");
  });
  infoBtn.addEventListener("click", () => {
    state = "info";
    showScreen("info");
  });
  howtoCloseBtn.addEventListener("click", goHome);
  infoCloseBtn.addEventListener("click", goHome);
  homeNavBtn.addEventListener("click", goHome);
  pauseHomeBtn.addEventListener("click", goHome);
  gameoverHomeBtn.addEventListener("click", goHome);
  completeHomeBtn.addEventListener("click", goHome);
  nextLevelBtn.addEventListener("click", () => {
    if (currentLevel < 3) startLevel(currentLevel + 1);
  });
  resumeBtn.addEventListener("click", togglePause);
  restartBtn.addEventListener("click", () => startLevel(currentLevel));
  pauseBtn.addEventListener("click", togglePause);
  muteBtn.addEventListener("click", () => {
    muted = !muted;
    muteBtn.textContent = muted ? "AUDIO: OFF" : "AUDIO: ON";
  });

  requestAnimationFrame(loop);
})();
