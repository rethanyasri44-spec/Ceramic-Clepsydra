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
      this.playerX = this.clamp(this.playerX || this.width / 2, this.bowlWidth / 2 + 12, this.width - this.bowlWidth / 2 - 12);
      this.bowlY = this.height - Math.max(100, Math.min(140, this.height * 0.17));
      this.makeAmbient();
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
      this.playerX = this.clamp(this.playerX, this.bowlWidth / 2 + 12, this.width - this.bowlWidth / 2 - 12);

      this.spawnClock -= dt;
      if (this.spawnClock <= 0) {
        this.spawnItem();
        this.spawnClock = Math.max(.43, .9 - this.elapsed * .004) + Math.random() * .24;
      }

      for (const item of this.items) {
        item.y += item.speed * dt;
        item.rotation += item.spin * dt;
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
      this.items = this.items.filter((item) => !item.caught && item.y < this.height + 40);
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
      this.drawWaterChannels(time);
      this.drawKilnFloor(h);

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
      const top = 104;
      const bottom = this.bowlY - 85;
      ctx.save();
      ctx.lineCap = "round";
      for (let i = 1; i <= count; i += 1) {
        const x = spacing * i;
        ctx.strokeStyle = "rgba(182, 143, 102, .16)";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x, bottom);
        ctx.stroke();
        ctx.strokeStyle = "rgba(222, 169, 117, .26)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x - 4, top + 8);
        ctx.lineTo(x - 4, bottom - 4);
        ctx.stroke();
        ctx.fillStyle = "rgba(213, 135, 77, .35)";
        ctx.beginPath();
        ctx.ellipse(x, top + 4, 8, 4, 0, 0, TAU);
        ctx.fill();
        const beadY = top + ((time * 44 + i * 91) % Math.max(1, bottom - top));
        ctx.globalAlpha = .58;
        ctx.fillStyle = "#8fc7c4";
        ctx.beginPath();
        ctx.ellipse(x, beadY, 2, 4, 0, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }

    drawKilnFloor(h) {
      const ctx = this.ctx;
      const y = h - 58;
      const floor = ctx.createLinearGradient(0, y, 0, h);
      floor.addColorStop(0, "rgba(144, 83, 48, .12)");
      floor.addColorStop(1, "rgba(12, 10, 9, .9)");
      ctx.fillStyle = floor;
      ctx.fillRect(0, y, this.width, h - y);
      ctx.strokeStyle = "rgba(201, 140, 88, .15)";
      ctx.lineWidth = 1;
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
