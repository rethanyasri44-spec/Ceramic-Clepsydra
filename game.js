(() => {
  "use strict";

  const TARGET_WATER = 18;
  const START_TIME = 75;
  const START_LIVES = 3;
  const TAU = Math.PI * 2;

  class CeramicClepsydra {
    constructor() {
      this.canvas = document.getElementById("game-canvas");
      this.ctx = this.canvas.getContext("2d");
      if (!this.ctx) throw new Error("Canvas 2D is not available in this browser.");

      this.ui = {
        hud: document.getElementById("hud"),
        start: document.getElementById("start-screen"),
        howTo: document.getElementById("how-to-screen"),
        settings: document.getElementById("settings-screen"),
        pause: document.getElementById("pause-screen"),
        end: document.getElementById("end-screen"),
        water: document.getElementById("water-count"),
        waterFill: document.getElementById("water-fill"),
        time: document.getElementById("time-count"),
        lives: document.getElementById("lives-count"),
        endEyebrow: document.getElementById("end-eyebrow"),
        endTitle: document.getElementById("end-title"),
        endCopy: document.getElementById("end-copy"),
        pauseButton: document.getElementById("pause-button"),
        reducedMotion: document.getElementById("reduced-motion"),
        status: document.getElementById("status-note"),
        footer: document.getElementById("footer-note")
      };

      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this.phase = "ready";
      this.keys = new Set();
      this.items = [];
      this.particles = [];
      this.ambient = [];
      this.water = 0;
      this.lives = START_LIVES;
      this.timeLeft = START_TIME;
      this.spawnClock = 0;
      this.elapsed = 0;
      this.flash = 0;
      this.lastFrame = 0;
      this.pointerX = null;
      this.playerX = 0;
      this.bowlY = 0;
      this.bowlWidth = 112;
      this.bowlHeight = 42;
      this.environment = { left: 12, right: 12, groundY: 0, platforms: [] };
      this.reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      this.ui.reducedMotion.checked = this.reduceMotion;

      this.bindEvents();
      this.resize();
      this.makeAmbient();
      this.updateHud();
      this.frame = this.frame.bind(this);
      requestAnimationFrame(this.frame);
    }

    bindEvents() {
      window.addEventListener("resize", () => this.resize());
      window.addEventListener("keydown", (event) => {
        if (["ArrowLeft", "ArrowRight", " "].includes(event.key)) event.preventDefault();
        this.keys.add(event.key.toLowerCase());
        if (event.key === "Escape") this.togglePause();
      });
      window.addEventListener("keyup", (event) => this.keys.delete(event.key.toLowerCase()));
      window.addEventListener("blur", () => {
        this.keys.clear();
        if (this.phase === "running") this.setPhase("paused");
      });
      this.canvas.addEventListener("pointermove", (event) => {
        this.pointerX = event.clientX;
      });
      this.canvas.addEventListener("pointerdown", (event) => {
        this.pointerX = event.clientX;
      });

      document.getElementById("start-button").addEventListener("click", () => this.start());
      document.getElementById("how-to-button").addEventListener("click", () => this.setPhase("how-to"));
      document.getElementById("settings-button").addEventListener("click", () => this.setPhase("settings"));
      document.getElementById("how-to-back-button").addEventListener("click", () => this.setPhase("ready"));
      document.getElementById("settings-back-button").addEventListener("click", () => this.setPhase("ready"));
      this.ui.reducedMotion.addEventListener("change", () => {
        this.reduceMotion = this.ui.reducedMotion.checked;
      });
      document.getElementById("resume-button").addEventListener("click", () => this.setPhase("running"));
      document.getElementById("restart-button").addEventListener("click", () => this.start());
      document.getElementById("play-again-button").addEventListener("click", () => this.start());
      this.ui.pauseButton.addEventListener("click", () => this.togglePause());
    }

    resize() {
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.bowlY = this.height - Math.max(100, Math.min(140, this.height * 0.17));
      this.layoutEnvironment();
      this.playerX = this.clamp(this.playerX || this.width / 2, this.environment.left + this.bowlWidth / 2, this.environment.right - this.bowlWidth / 2);
      this.makeAmbient();
    }

    layoutEnvironment() {
      const shelfWidth = Math.min(142, Math.max(44, this.width * .13));
      const upperY = Math.max(150, Math.min(this.height * .45, this.height - 240));
      const lowerY = Math.max(upperY + 70, Math.min(this.height * .67, this.height - 155));
      this.environment = {
        left: 12,
        right: this.width - 12,
        groundY: this.height - 58,
        platforms: [upperY, lowerY].flatMap((y, index) => {
          const width = shelfWidth * (index === 0 ? .78 : 1);
          return [
            { x: 0, y, width, height: 15, side: "left" },
            { x: this.width - width, y, width, height: 15, side: "right" }
          ];
        })
      };
    }

    makeAmbient() {
      const count = Math.max(24, Math.min(70, Math.round(this.width * this.height / 17000)));
      this.ambient = Array.from({ length: count }, () => ({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        size: .5 + Math.random() * 1.8,
        speed: 5 + Math.random() * 19,
        sway: Math.random() * TAU,
        alpha: .12 + Math.random() * .42
      }));
    }

    start() {
      this.water = 0;
      this.lives = START_LIVES;
      this.timeLeft = START_TIME;
      this.spawnClock = .7;
      this.elapsed = 0;
      this.items = [];
      this.particles = [];
      this.playerX = this.width / 2;
      this.pointerX = null;
      this.setPhase("running");
      this.updateHud();
    }

    setPhase(phase) {
      this.phase = phase;
      this.ui.start.hidden = phase !== "ready";
      this.ui.howTo.hidden = phase !== "how-to";
      this.ui.settings.hidden = phase !== "settings";
      this.ui.pause.hidden = phase !== "paused";
      this.ui.end.hidden = phase !== "won" && phase !== "lost";
      this.ui.hud.hidden = phase === "ready" || phase === "how-to" || phase === "settings";
      this.ui.footer.hidden = ["ready", "how-to", "settings", "running"].includes(phase);
      this.ui.status.hidden = phase !== "running";
      if (phase === "won" || phase === "lost") this.showResult(phase);
    }

    togglePause() {
      if (this.phase === "running") this.setPhase("paused");
      else if (this.phase === "paused") this.setPhase("running");
    }

    showResult(result) {
      const won = result === "won";
      this.ui.endEyebrow.textContent = won ? "THE WATER CLOCK ENDURES" : "THE LAST DROP FALLS";
      this.ui.endTitle.textContent = won ? "Time is yours." : "The kiln grows quiet.";
      this.ui.endCopy.textContent = won
        ? `You gathered all ${TARGET_WATER} drops with ${Math.ceil(this.timeLeft)} seconds to spare. The old clock keeps its measure.`
        : this.lives <= 0
          ? `The vessel could not withstand the embers. You gathered ${this.water} of ${TARGET_WATER} drops.`
          : `The water ran out of time. You gathered ${this.water} of ${TARGET_WATER} drops.`;
    }

    updateHud() {
      this.ui.water.textContent = String(this.water);
      this.ui.waterFill.style.width = `${Math.min(100, this.water / TARGET_WATER * 100)}%`;
      this.ui.time.textContent = String(Math.max(0, Math.ceil(this.timeLeft)));
      this.ui.lives.textContent = `${this.lives > 0 ? "◆ ".repeat(this.lives).trim() : "—"}${" ◇".repeat(START_LIVES - this.lives)}`;
      this.ui.lives.setAttribute("aria-label", `${this.lives} vessel lives`);
    }

    frame(timestamp) {
      const dt = this.lastFrame ? Math.min((timestamp - this.lastFrame) / 1000, .04) : 0;
      this.lastFrame = timestamp;
      this.update(dt);
      this.draw(timestamp / 1000);
      requestAnimationFrame(this.frame);
    }

    update(dt) {
      for (const mote of this.ambient) {
        if (!this.reduceMotion) {
          mote.y -= mote.speed * dt;
          mote.sway += dt;
        }
        if (mote.y < -4) {
          mote.y = this.height + 4;
          mote.x = Math.random() * this.width;
        }
      }

      this.particles = this.particles.filter((particle) => {
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        particle.vy += 24 * dt;
        particle.life -= dt;
        return particle.life > 0;
      });
      if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 2.8);
      if (this.phase !== "running") return;

      this.elapsed += dt;
      this.timeLeft -= dt;
      const moveLeft = this.keys.has("a") || this.keys.has("arrowleft");
      const moveRight = this.keys.has("d") || this.keys.has("arrowright");
      if (moveLeft || moveRight) {
        this.pointerX = null;
        this.playerX += ((moveRight ? 1 : 0) - (moveLeft ? 1 : 0)) * 430 * dt;
      } else if (this.pointerX !== null) {
        this.playerX += (this.pointerX - this.playerX) * Math.min(1, dt * 12);
      }
      this.playerX = this.clamp(this.playerX, this.environment.left + this.bowlWidth / 2, this.environment.right - this.bowlWidth / 2);

      this.spawnClock -= dt;
      if (this.spawnClock <= 0) {
        this.spawnItem();
        this.spawnClock = Math.max(.43, .9 - this.elapsed * .004) + Math.random() * .24;
      }

      for (const item of this.items) {
        item.y += item.speed * dt;
        item.rotation += item.spin * dt;
        if (this.resolveGroundCollision(item)) continue;
        if (item.y + item.radius >= this.bowlY - 5 && item.y - item.radius <= this.bowlY + 13 &&
            Math.abs(item.x - this.playerX) < this.bowlWidth * .42) {
          item.caught = true;
          if (item.type === "water") {
            this.water += 1;
            this.burst(item.x, this.bowlY - 9, "#a2d4d0", 10);
            if (this.water >= TARGET_WATER) {
              this.updateHud();
              this.setPhase("won");
              break;
            }
          } else {
            this.lives -= 1;
            this.flash = 1;
            this.burst(item.x, this.bowlY - 8, "#e07b43", 15);
            if (this.lives <= 0) {
              this.updateHud();
              this.setPhase("lost");
              break;
            }
          }
          this.updateHud();
        }
      }
      this.items = this.items.filter((item) => !item.caught);
      if (this.timeLeft <= 0 && this.phase === "running") {
        this.timeLeft = 0;
        this.updateHud();
        this.setPhase("lost");
      } else if (Math.floor(this.timeLeft) !== Math.floor(this.timeLeft + dt)) {
        this.updateHud();
      }
    }

    spawnItem() {
      const hazardChance = Math.min(.38, .2 + this.elapsed * .002);
      const type = Math.random() < hazardChance ? "ember" : "water";
      const margin = Math.min(90, this.width * .12);
      this.items.push({
        type,
        x: margin + Math.random() * Math.max(1, this.width - margin * 2),
        y: 112 + Math.random() * Math.min(55, this.height * .08),
        radius: type === "water" ? 7 : 9,
        speed: (type === "water" ? 145 : 190) + Math.min(115, this.elapsed * 1.8) + Math.random() * 35,
        rotation: Math.random() * TAU,
        spin: (Math.random() - .5) * 2.8,
        caught: false
      });
    }

    resolveGroundCollision(item) {
      if (item.y + item.radius < this.environment.groundY) return false;
      item.caught = true;
      const color = item.type === "water" ? "#8fc7c4" : "#e58b50";
      this.burst(item.x, this.environment.groundY - 2, color, 5);
      return true;
    }

    burst(x, y, color, count) {
      for (let i = 0; i < count; i += 1) {
        const angle = Math.random() * TAU;
        const speed = 28 + Math.random() * 105;
        this.particles.push({
          x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 28,
          life: .35 + Math.random() * .45, maxLife: .8, size: 1.3 + Math.random() * 2.3, color
        });
      }
    }

    draw(time) {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      ctx.clearRect(0, 0, w, h);
      this.drawKiln(time);
      this.drawEmbers(time);
      this.drawItems();
      this.drawVessel(time);
      this.drawParticles();
      if (this.flash > 0) {
        ctx.fillStyle = `rgba(190, 75, 35, ${this.flash * .12})`;
        ctx.fillRect(0, 0, w, h);
      }
    }

    drawKiln(time) {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#17110e");
      bg.addColorStop(.55, "#241811");
      bg.addColorStop(1, "#100d0b");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const furnacePulse = this.reduceMotion ? 0 : Math.sin(time * 1.5) * .045;
      const glow = ctx.createRadialGradient(w / 2, h * .72, 10, w / 2, h * .72, w * .62);
      glow.addColorStop(0, `rgba(167, 73, 34, ${.23 + furnacePulse})`);
      glow.addColorStop(.48, `rgba(114, 48, 27, ${.1 + furnacePulse * .5})`);
      glow.addColorStop(1, "rgba(12, 9, 8, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      const archWidth = Math.min(w * .86, 900);
      const archHeight = Math.min(h * .74, 650);
      const archX = (w - archWidth) / 2;
      const archY = Math.max(90, h * .14);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(archX, h);
      ctx.lineTo(archX, archY + archHeight * .42);
      ctx.quadraticCurveTo(archX, archY, w / 2, archY);
      ctx.quadraticCurveTo(archX + archWidth, archY, archX + archWidth, archY + archHeight * .42);
      ctx.lineTo(archX + archWidth, h);
      ctx.closePath();
      ctx.strokeStyle = "rgba(195, 139, 86, .17)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      this.drawBrickwork(archX, archY, archWidth, archHeight);
      this.drawKilnColumns(archX, archY, archWidth, archHeight);
      this.drawWaterChannels(time);
      this.drawMechanicalGates();
      this.drawStonePlatforms();
      this.drawKilnFloor(h);
      this.drawFurnace(time);
      this.drawPlatformPottery(time);

      const vignette = ctx.createRadialGradient(w / 2, h * .48, Math.min(w, h) * .17, w / 2, h * .48, Math.max(w, h) * .76);
      vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
      vignette.addColorStop(1, "rgba(0, 0, 0, .55)");
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, w, h);

      for (const mote of this.ambient) {
        const shimmer = this.reduceMotion ? 1 : .7 + Math.sin(time * 1.4 + mote.sway) * .3;
        ctx.globalAlpha = mote.alpha * shimmer;
        ctx.fillStyle = "#e89a5c";
        ctx.beginPath();
        ctx.arc(mote.x + Math.sin(mote.sway) * 7, mote.y, mote.size, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    drawKilnColumns(x, y, width, height) {
      const ctx = this.ctx;
      const top = y + height * .32;
      const bottom = this.environment.groundY;
      const columnWidth = Math.max(15, Math.min(31, this.width * .027));
      for (const centerX of [x + width * .055, x + width * .945]) {
        const left = centerX - columnWidth / 2;
        const stone = ctx.createLinearGradient(left, 0, left + columnWidth, 0);
        stone.addColorStop(0, "rgba(75, 49, 37, .82)");
        stone.addColorStop(.35, "rgba(130, 88, 59, .66)");
        stone.addColorStop(.7, "rgba(83, 54, 41, .8)");
        stone.addColorStop(1, "rgba(39, 29, 24, .86)");
        ctx.fillStyle = stone;
        ctx.fillRect(left, top, columnWidth, bottom - top);
        ctx.strokeStyle = "rgba(224, 172, 119, .23)";
        ctx.lineWidth = 1;
        for (const groove of [-.25, .25]) {
          ctx.beginPath();
          ctx.moveTo(centerX + columnWidth * groove, top + 8);
          ctx.lineTo(centerX + columnWidth * groove, bottom - 8);
          ctx.stroke();
        }
        ctx.fillStyle = "#79563d";
        ctx.fillRect(left - 5, top - 7, columnWidth + 10, 9);
        ctx.fillRect(left - 7, bottom - 20, columnWidth + 14, 20);
        ctx.fillStyle = "rgba(231, 183, 126, .28)";
        ctx.fillRect(left - 7, bottom - 20, columnWidth + 14, 2);
      }
    }

    drawStonePlatforms() {
      const ctx = this.ctx;
      for (const platform of this.environment.platforms) {
        const { x, y, width, height } = platform;
        const stone = ctx.createLinearGradient(0, y, 0, y + height + 12);
        stone.addColorStop(0, "#987553");
        stone.addColorStop(.18, "#694d38");
        stone.addColorStop(1, "#30241d");
        ctx.fillStyle = stone;
        ctx.beginPath();
        ctx.moveTo(x, y + 3);
        ctx.lineTo(x + 7, y);
        ctx.lineTo(x + width - 8, y);
        ctx.lineTo(x + width, y + 4);
        ctx.lineTo(x + width - 3, y + height);
        ctx.lineTo(x + 3, y + height);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(232, 191, 142, .35)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 7, y + 1);
        ctx.lineTo(x + width - 8, y + 1);
        ctx.stroke();
        ctx.strokeStyle = "rgba(25, 18, 14, .45)";
        ctx.beginPath();
        ctx.moveTo(x + 9, y + height - 4);
        ctx.lineTo(x + width - 9, y + height - 4);
        ctx.stroke();
      }
    }

    drawMechanicalGates() {
      const ctx = this.ctx;
      const gateY = Math.max(170, Math.min(this.height * .43, this.height - 230));
      const gateHeight = Math.min(104, this.height * .2);
      const gateWidth = Math.min(34, this.width * .1);
      for (const side of ["left", "right"]) {
        const x = side === "left" ? this.width * .055 : this.width * .945 - gateWidth;
        const frame = ctx.createLinearGradient(x, 0, x + gateWidth, 0);
        frame.addColorStop(0, "#39291f");
        frame.addColorStop(.5, "#a17b51");
        frame.addColorStop(1, "#3a2a20");
        ctx.fillStyle = frame;
        ctx.fillRect(x, gateY, gateWidth, gateHeight);
        ctx.fillStyle = "rgba(15, 12, 10, .78)";
        ctx.fillRect(x + 5, gateY + 6, gateWidth - 10, gateHeight - 12);
        ctx.strokeStyle = "rgba(212, 169, 112, .7)";
        ctx.lineWidth = 2;
        for (let bar = 0; bar < 3; bar += 1) {
          const barX = x + 10 + bar * ((gateWidth - 20) / 2);
          ctx.beginPath();
          ctx.moveTo(barX, gateY + 8);
          ctx.lineTo(barX, gateY + gateHeight - 8);
          ctx.stroke();
        }
        for (const railY of [gateY + 8, gateY + gateHeight / 2, gateY + gateHeight - 8]) {
          ctx.fillStyle = "#b68b58";
          ctx.fillRect(x + 2, railY - 2, gateWidth - 4, 4);
        }
        this.drawGear(x + gateWidth / 2, gateY + gateHeight + 13, 10, 8);
      }
    }

    drawGear(x, y, radius, teeth) {
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = "#9c754c";
      ctx.strokeStyle = "rgba(38, 27, 19, .8)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let tooth = 0; tooth < teeth * 2; tooth += 1) {
        const angle = tooth * Math.PI / teeth;
        const outer = tooth % 2 === 0 ? radius : radius * .77;
        const px = Math.cos(angle) * outer;
        const py = Math.sin(angle) * outer;
        if (tooth === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#3b2b20";
      ctx.beginPath();
      ctx.arc(0, 0, radius * .28, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    drawFurnace(time) {
      const ctx = this.ctx;
      const width = Math.min(236, Math.max(142, this.width * .4));
      const height = Math.min(174, Math.max(112, this.height * .25));
      const x = (this.width - width) / 2;
      const bottom = this.environment.groundY + 3;
      const y = bottom - height;
      const flickerTime = this.reduceMotion ? 0 : time;

      const glow = ctx.createRadialGradient(this.width / 2, bottom - height * .44, 4, this.width / 2, bottom - height * .44, width * .88);
      glow.addColorStop(0, "rgba(226, 104, 49, .24)");
      glow.addColorStop(1, "rgba(119, 51, 30, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(x - width * .55, y - 25, width * 2.1, height + 55);

      this.traceArch(ctx, x, y, width, height);
      const masonry = ctx.createLinearGradient(x, y, x + width, bottom);
      masonry.addColorStop(0, "#514033");
      masonry.addColorStop(.5, "#96724f");
      masonry.addColorStop(1, "#39291f");
      ctx.fillStyle = masonry;
      ctx.fill();
      ctx.strokeStyle = "rgba(224, 181, 133, .48)";
      ctx.lineWidth = 2;
      ctx.stroke();

      const inset = Math.max(9, width * .075);
      const innerX = x + inset;
      const innerY = y + inset;
      const innerWidth = width - inset * 2;
      const innerHeight = height - inset;
      this.traceArch(ctx, innerX, innerY, innerWidth, innerHeight);
      ctx.save();
      ctx.clip();
      const fireBed = ctx.createLinearGradient(0, innerY, 0, bottom);
      fireBed.addColorStop(0, "#1a100d");
      fireBed.addColorStop(.62, "#381b12");
      fireBed.addColorStop(1, "#7a321a");
      ctx.fillStyle = fireBed;
      ctx.fillRect(innerX, innerY, innerWidth, innerHeight + inset);

      const fireGlow = ctx.createRadialGradient(this.width / 2, bottom - 18, 1, this.width / 2, bottom - 18, innerWidth * .72);
      fireGlow.addColorStop(0, "rgba(255, 171, 75, .9)");
      fireGlow.addColorStop(.35, "rgba(234, 91, 37, .52)");
      fireGlow.addColorStop(1, "rgba(120, 35, 18, 0)");
      ctx.fillStyle = fireGlow;
      ctx.fillRect(innerX, innerY, innerWidth, innerHeight);

      const flameCount = 5;
      for (let flame = 0; flame < flameCount; flame += 1) {
        const fraction = (flame + .5) / flameCount;
        const flameX = innerX + innerWidth * fraction;
        const sway = this.reduceMotion ? 0 : Math.sin(flickerTime * 5 + flame * 2.1) * innerWidth * .045;
        const flameHeight = innerHeight * (.42 + (flame % 3) * .1 + (this.reduceMotion ? 0 : Math.sin(flickerTime * 4 + flame) * .06));
        const flameWidth = innerWidth * (.23 + (flame % 2) * .05);
        const flameGradient = ctx.createLinearGradient(0, bottom - flameHeight, 0, bottom);
        flameGradient.addColorStop(0, "#ffd27a");
        flameGradient.addColorStop(.38, "#f18a3d");
        flameGradient.addColorStop(1, "#b84220");
        ctx.fillStyle = flameGradient;
        ctx.beginPath();
        ctx.moveTo(flameX - flameWidth / 2, bottom + 2);
        ctx.bezierCurveTo(flameX - flameWidth * .75, bottom - flameHeight * .42, flameX + sway - flameWidth * .08, bottom - flameHeight * .58, flameX + sway, bottom - flameHeight);
        ctx.bezierCurveTo(flameX + sway + flameWidth * .34, bottom - flameHeight * .54, flameX + flameWidth * .75, bottom - flameHeight * .35, flameX + flameWidth / 2, bottom + 2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      ctx.strokeStyle = "rgba(235, 190, 134, .52)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 4, bottom - 2);
      ctx.lineTo(x + width - 4, bottom - 2);
      ctx.stroke();
      this.drawGear(x + 11, y + height * .52, 7, 8);
      this.drawGear(x + width - 11, y + height * .52, 7, 8);
    }

    traceArch(ctx, x, y, width, height) {
      ctx.beginPath();
      ctx.moveTo(x, y + height);
      ctx.lineTo(x, y + height * .43);
      ctx.quadraticCurveTo(x, y, x + width / 2, y);
      ctx.quadraticCurveTo(x + width, y, x + width, y + height * .43);
      ctx.lineTo(x + width, y + height);
      ctx.closePath();
    }

    drawPlatformPottery(time) {
      const platforms = this.environment.platforms;
      platforms.forEach((platform, index) => {
        const left = platform.side === "left";
        const x = platform.x + platform.width * (left ? .68 : .32);
        this.drawDecorativeVessel(x, platform.y, index % 2 === 0 ? .9 : 1.05, index);
      });

      const pipeCount = this.width < 560 ? 3 : 5;
      const spacing = this.width / (pipeCount + 1);
      const vesselY = Math.max(150, Math.min(245, this.height * .29));
      this.drawStorageVessel(spacing, vesselY, .78, time);
      this.drawStorageVessel(this.width - spacing, vesselY, .78, time);
    }

    drawDecorativeVessel(x, platformY, scale, style) {
      const ctx = this.ctx;
      const height = 37 * scale;
      const width = 25 * scale;
      const colors = style % 2
        ? ["#d0a16c", "#87553a", "#422c23"]
        : ["#b8784e", "#6f4230", "#34231d"];
      const glaze = ctx.createLinearGradient(x - width / 2, 0, x + width / 2, 0);
      glaze.addColorStop(0, colors[2]);
      glaze.addColorStop(.38, colors[0]);
      glaze.addColorStop(.7, colors[1]);
      glaze.addColorStop(1, colors[2]);
      ctx.save();
      ctx.translate(x, platformY);
      ctx.scale(scale, scale);
      ctx.fillStyle = glaze;
      ctx.beginPath();
      ctx.moveTo(-7, -height + 1);
      ctx.lineTo(-6, -height - 5);
      ctx.lineTo(6, -height - 5);
      ctx.lineTo(7, -height + 1);
      ctx.quadraticCurveTo(8, -height + 9, 14, -height + 17);
      ctx.quadraticCurveTo(18, -height + 27, 11, -2);
      ctx.quadraticCurveTo(0, 3, -11, -2);
      ctx.quadraticCurveTo(-18, -height + 27, -14, -height + 17);
      ctx.quadraticCurveTo(-8, -height + 9, -7, -height + 1);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(236, 193, 139, .68)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, -height + 1, 7, 2.5, 0, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-11, -height + 15);
      ctx.quadraticCurveTo(0, -height + 20, 11, -height + 15);
      ctx.stroke();
      ctx.fillStyle = "rgba(231, 187, 131, .6)";
      ctx.fillRect(-10, -5, 20, 2);
      ctx.restore();
    }

    drawStorageVessel(x, y, scale, time) {
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      ctx.strokeStyle = "rgba(177, 133, 87, .7)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-2, -3);
      ctx.lineTo(-2, 1);
      ctx.lineTo(-22, 1);
      ctx.stroke();
      ctx.fillStyle = "#9b714c";
      ctx.beginPath();
      ctx.ellipse(-23, 1, 4, 4, 0, 0, TAU);
      ctx.fill();
      ctx.translate(0, 12);
      const clay = ctx.createLinearGradient(-14, 0, 14, 0);
      clay.addColorStop(0, "#493126");
      clay.addColorStop(.42, "#c18a5d");
      clay.addColorStop(.72, "#80543b");
      clay.addColorStop(1, "#39271e");
      ctx.fillStyle = clay;
      ctx.beginPath();
      ctx.moveTo(-5, -12);
      ctx.lineTo(-4, -19);
      ctx.lineTo(4, -19);
      ctx.lineTo(5, -12);
      ctx.quadraticCurveTo(15, -6, 13, 7);
      ctx.quadraticCurveTo(11, 20, 0, 20);
      ctx.quadraticCurveTo(-11, 20, -13, 7);
      ctx.quadraticCurveTo(-15, -6, -5, -12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(232, 184, 130, .72)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, -12, 5, 2, 0, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 17, 8, 2, 0, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = .65;
      ctx.fillStyle = "#80bdb9";
      ctx.beginPath();
      ctx.ellipse(0, 5 + (this.reduceMotion ? 0 : Math.sin(time * 2 + x) * 1.2), 8, 3, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    drawBrickwork(x, y, width, height) {
      const ctx = this.ctx;
      const rows = 7;
      const rowHeight = Math.max(20, height / rows);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - 2, y - 2, width + 4, height + 12);
      ctx.clip();
      ctx.strokeStyle = "rgba(196, 137, 83, .075)";
      ctx.lineWidth = 1;
      for (let row = 0; row <= rows; row += 1) {
        const yy = y + row * rowHeight;
        ctx.beginPath();
        ctx.moveTo(x - 30, yy);
        ctx.lineTo(x + width + 30, yy);
        ctx.stroke();
        const offset = row % 2 ? width * .16 : 0;
        for (let col = -1; col < 7; col += 1) {
          const xx = x + col * width * .19 + offset;
          ctx.beginPath();
          ctx.moveTo(xx, yy);
          ctx.lineTo(xx, yy + rowHeight);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    drawWaterChannels(time) {
      const ctx = this.ctx;
      const count = this.width < 560 ? 3 : 5;
      const spacing = this.width / (count + 1);
      const top = Math.max(118, Math.min(150, this.height * .18));
      const bottom = Math.max(top + 80, Math.min(this.bowlY - 85, this.environment.groundY - 112));
      const firstX = spacing;
      const lastX = this.width - spacing;
      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(102, 70, 47, .82)";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(firstX, top);
      ctx.lineTo(lastX, top);
      ctx.stroke();
      ctx.strokeStyle = "rgba(204, 157, 105, .6)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(firstX, top - 4);
      ctx.lineTo(lastX, top - 4);
      ctx.stroke();

      for (let i = 1; i <= count; i += 1) {
        const x = spacing * i;
        ctx.strokeStyle = "rgba(78, 55, 39, .88)";
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x, bottom);
        ctx.stroke();
        ctx.strokeStyle = "rgba(181, 136, 91, .57)";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(x, top + 7);
        ctx.lineTo(x, bottom - 4);
        ctx.stroke();
        ctx.strokeStyle = "rgba(229, 188, 140, .53)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x - 2, top + 8);
        ctx.lineTo(x - 2, bottom - 5);
        ctx.stroke();
        for (let clampY = top + 48; clampY < bottom - 12; clampY += 82) {
          ctx.fillStyle = "#9c774f";
          ctx.fillRect(x - 7, clampY, 14, 4);
          ctx.fillStyle = "rgba(236, 195, 141, .45)";
          ctx.fillRect(x - 6, clampY, 12, 1);
        }
        ctx.fillStyle = "#b88b5d";
        ctx.beginPath();
        ctx.ellipse(x, top, 7, 4, 0, 0, TAU);
        ctx.fill();
        const flowTime = this.reduceMotion ? 0 : time;
        const beadY = top + ((flowTime * 44 + i * 91) % Math.max(1, bottom - top));
        ctx.globalAlpha = .72;
        ctx.fillStyle = "#91c9c4";
        ctx.shadowColor = "rgba(108, 204, 198, .75)";
        ctx.shadowBlur = 7;
        ctx.beginPath();
        ctx.ellipse(x, beadY, 2.2, 4.5, 0, 0, TAU);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }

    drawKilnFloor(h) {
      const ctx = this.ctx;
      const y = this.environment.groundY;
      const floor = ctx.createLinearGradient(0, y, 0, h);
      floor.addColorStop(0, "rgba(144, 83, 48, .12)");
      floor.addColorStop(1, "rgba(12, 10, 9, .9)");
      ctx.fillStyle = floor;
      ctx.fillRect(0, y, this.width, h - y);
      ctx.strokeStyle = "rgba(212, 157, 101, .42)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
      const spacing = 80;
      for (let x = (this.width % spacing) / 2; x < this.width; x += spacing) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 24, h);
        ctx.stroke();
      }
    }

    drawItems() {
      const ctx = this.ctx;
      for (const item of this.items) {
        ctx.save();
        ctx.translate(item.x, item.y);
        ctx.rotate(item.rotation);
        if (item.type === "water") {
          ctx.shadowColor = "rgba(117, 204, 201, .8)";
          ctx.shadowBlur = 16;
          const gradient = ctx.createLinearGradient(0, -item.radius, 0, item.radius * 1.3);
          gradient.addColorStop(0, "#d5eece");
          gradient.addColorStop(.42, "#82c5c0");
          gradient.addColorStop(1, "#497e84");
          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.moveTo(0, -item.radius * 1.4);
          ctx.bezierCurveTo(item.radius * .7, -item.radius * .25, item.radius, item.radius * .25, item.radius * .7, item.radius * .8);
          ctx.quadraticCurveTo(0, item.radius * 1.45, -item.radius * .7, item.radius * .8);
          ctx.bezierCurveTo(-item.radius, item.radius * .25, -item.radius * .7, -item.radius * .25, 0, -item.radius * 1.4);
          ctx.fill();
        } else {
          ctx.shadowColor = "rgba(237, 100, 43, .9)";
          ctx.shadowBlur = 18;
          ctx.fillStyle = "#ec8748";
          ctx.beginPath();
          ctx.moveTo(0, -item.radius * 1.45);
          ctx.lineTo(item.radius * .72, -item.radius * .1);
          ctx.lineTo(item.radius * .45, item.radius * .8);
          ctx.lineTo(-item.radius * .42, item.radius * .8);
          ctx.lineTo(-item.radius * .72, -item.radius * .1);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = "#ffd08a";
          ctx.beginPath();
          ctx.arc(0, 1, 2, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    drawEmbers(time) {
      const ctx = this.ctx;
      const count = Math.max(4, Math.min(9, Math.round(this.width / 170)));
      const floorY = this.height - 59;
      const animationTime = this.reduceMotion ? 0 : time;
      for (let i = 0; i < count; i += 1) {
        const x = (this.width / (count + 1)) * (i + 1);
        const pulse = .55 + Math.sin(animationTime * 2.4 + i * 1.7) * .2;
        const glow = ctx.createRadialGradient(x, floorY, 1, x, floorY, 46);
        glow.addColorStop(0, `rgba(208, 99, 48, ${pulse * .24})`);
        glow.addColorStop(1, "rgba(208, 99, 48, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(x - 46, floorY - 46, 92, 92);
        ctx.fillStyle = `rgba(232, 132, 66, ${pulse * .72})`;
        ctx.beginPath();
        ctx.ellipse(x, floorY - 2, 2 + pulse * 1.4, 1.2, 0, 0, TAU);
        ctx.fill();
      }
    }

    drawVessel(time) {
      const ctx = this.ctx;
      const x = this.playerX;
      const y = this.bowlY;
      const half = this.bowlWidth / 2;
      const sway = this.phase === "running" && !this.reduceMotion ? Math.sin(time * 2.1) * 1.3 : 0;
      ctx.save();
      ctx.translate(x, y + sway);
      ctx.shadowColor = "rgba(202, 105, 53, .28)";
      ctx.shadowBlur = 25;

      const body = ctx.createLinearGradient(0, -8, 0, this.bowlHeight);
      body.addColorStop(0, "#d59966");
      body.addColorStop(.16, "#9d593c");
      body.addColorStop(.7, "#743d2d");
      body.addColorStop(1, "#48291f");
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(-half, -4);
      ctx.quadraticCurveTo(-half + 8, this.bowlHeight * .72, -half * .58, this.bowlHeight);
      ctx.quadraticCurveTo(0, this.bowlHeight + 10, half * .58, this.bowlHeight);
      ctx.quadraticCurveTo(half - 8, this.bowlHeight * .72, half, -4);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = "#dca471";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(0, -4, half, 10, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255, 220, 171, .46)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, -5, half - 4, 6, 0, Math.PI, TAU);
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, -2, half - 5, 7, 0, 0, Math.PI);
      ctx.clip();
      const fillLevel = this.water / TARGET_WATER;
      if (fillLevel > 0) {
        ctx.fillStyle = "rgba(119, 181, 176, .7)";
        ctx.fillRect(-half, 7 + (1 - fillLevel) * 17, this.bowlWidth, this.bowlHeight);
      }
      ctx.restore();

      ctx.strokeStyle = "rgba(224, 172, 119, .55)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-half * .64, 13);
      ctx.quadraticCurveTo(0, 17, half * .64, 13);
      ctx.stroke();
      ctx.fillStyle = "#e2b27a";
      ctx.beginPath();
      ctx.arc(0, 22, 2.3, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    drawParticles() {
      const ctx = this.ctx;
      for (const particle of this.particles) {
        ctx.globalAlpha = Math.min(1, particle.life / particle.maxLife);
        ctx.fillStyle = particle.color;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    clamp(value, min, max) {
      return Math.max(min, Math.min(max, value));
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    new CeramicClepsydra();
  }, { once: true });
})();
