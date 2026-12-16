(() => {
  "use strict";

  const START_LIVES = 3;
  const GATE_OPEN_DURATION = 1.2;
  const GATE_CLOSE_DURATION = .55;
  const BLOCK_SIZE = 46;
  const BLOCK_INTERACTION_RANGE = 138;
  const BLOCK_MAGNET_RANGE = 155;
  const BLOCK_SNAP_GAP = 22;
  const BLOCK_PAIR_TOLERANCE = 4;
  const BRIDGE_FORM_DURATION = .45;
  const CRACK_WARNING_DURATION = 2.2;
  const CRACK_ACTIVE_DURATION = 2.4;
  const CRACK_SCORCH_DURATION = 1.8;
  const CRACK_SCORCH_THRESHOLD = .55;
  const PROGRESS_STORAGE_KEY = "ceramic-clepsydra-highest-unlocked-v1";
  const STATS_STORAGE_KEY = "ceramic-clepsydra-stats-v1";
  const SETTINGS_STORAGE_KEY = "ceramic-clepsydra-settings-v1";
  const THERMAL_CRACK_PATTERNS = Object.freeze([
    { name: "LINE", segments: [{ offset: 0, scale: 1 }] },
    { name: "FORK", segments: [
      { offset: 0, scale: .32 },
      { offset: -.34, scale: .28 },
      { offset: .34, scale: .28 }
    ] },
    { name: "SPLIT", segments: [
      { offset: -.25, scale: .34 },
      { offset: .25, scale: .34 }
    ] }
  ]);
  const THERMAL_CRACK_LANES = [.12, .31, .5, .69, .88];
  const BLOCK_KEY_SPEED = 240;
  const POLARITY = Object.freeze({
    POSITIVE: "positive",
    NEGATIVE: "negative"
  });
  const TAU = Math.PI * 2;
  const GAME_STATE = Object.freeze({
    MENU: "MENU",
    LEVEL_INTRO: "LEVEL_INTRO",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    LEVEL_COMPLETE: "LEVEL_COMPLETE",
    GAME_OVER: "GAME_OVER"
  });
  const LEVELS = Object.freeze([
    {
      name: "THE FIRST FIRING",
      sourceTargetWater: 25,
      targetWater: 75,
      gateWindow: 12,
      sourceCapacity: 100,
      balanceTolerance: 3,
      flowRate: 3.5,
      duration: 90,
      spawnBase: .9,
      spawnMinimum: .43,
      spawnJitter: .24,
      hazardChance: .2,
      emberSpeed: 190,
      extraPlatforms: false,
      thermalCracks: false,
      showBeginnerGuide: true,
      hasReserveNode: false,
      reserveTargetWater: 0,
      requiredPairs: 1,
      requiredBlockConnections: [
        { a: 1, b: 2, bayIndex: null }
      ]
    },
    {
      name: "THE BRONZE TEMPERING",
      sourceTargetWater: 25,
      targetWater: 40,
      reserveTargetWater: 35,
      gateWindow: 9,
      hasReserveNode: true,
      sourceCapacity: 100,
      balanceTolerance: 2,
      flowRate: 4.5,
      duration: 110,
      spawnBase: .95,
      spawnMinimum: .58,
      spawnJitter: .18,
      hazardChance: .1,
      emberSpeed: 190,
      startingLives: 5,
      hitInvulnerability: 2.4,
      spawnProtection: 3,
      extraPlatforms: true,
      thermalCracks: true,
      showBeginnerGuide: false,
      challengeStage: true,
      optionalChallenge: {
        reserveTarget: 35,
        holdDuration: 5,
        gateBonus: 3
      },
      blockMagnetRange: 48,
      requiredPairs: 3,
      requiredBlockConnections: [
        { a: 1, b: 2, bayIndex: 0 },
        { a: 3, b: 4, bayIndex: 1 },
        { a: 5, b: 6, bayIndex: 2 }
      ]
    },
    {
      name: "THE HIDDEN AQUEDUCT",
      sourceTargetWater: 20,
      targetWater: 45,
      reserveTargetWater: 35,
      gateWindow: 8,
      hasReserveNode: true,
      sourceCapacity: 100,
      balanceTolerance: 2,
      flowRate: 5,
      duration: 125,
      spawnBase: .82,
      spawnMinimum: .45,
      spawnJitter: .16,
      hazardChance: .16,
      emberSpeed: 205,
      startingLives: 6,
      hitInvulnerability: 2.2,
      spawnProtection: 3,
      extraPlatforms: true,
      platformCount: 4,
      movingPlatforms: [1, 3],
      hiddenMechanism: true,
      thermalCracks: true,
      showBeginnerGuide: false,
      challengeStage: true,
      optionalChallenge: {
        reserveTarget: 35,
        holdDuration: 4,
        gateBonus: 4
      },
      blockMagnetRange: 44,
      requiredPairs: 4,
      requiredBlockConnections: [
        { a: 1, b: 2, bayIndex: 0 },
        { a: 3, b: 4, bayIndex: 1 },
        { a: 5, b: 6, bayIndex: 2 },
        { a: 7, b: 8, bayIndex: 3 }
      ]
    }
  ]);
  const ALLOWED_TRANSITIONS = Object.freeze({
    MENU: [GAME_STATE.LEVEL_INTRO],
    LEVEL_INTRO: [GAME_STATE.PLAYING, GAME_STATE.MENU],
    PLAYING: [GAME_STATE.PAUSED, GAME_STATE.LEVEL_COMPLETE, GAME_STATE.GAME_OVER, GAME_STATE.MENU],
    PAUSED: [GAME_STATE.PLAYING, GAME_STATE.MENU],
    LEVEL_COMPLETE: [GAME_STATE.PLAYING, GAME_STATE.LEVEL_INTRO, GAME_STATE.MENU],
    GAME_OVER: [GAME_STATE.PLAYING, GAME_STATE.LEVEL_INTRO, GAME_STATE.MENU]
  });

  class GameStateManager {
    constructor(onTransition) {
      this.current = GAME_STATE.MENU;
      this.onTransition = onTransition;
    }

    is(state) {
      return this.current === state;
    }

    transition(next) {
      if (this.current === next) return;
      if (!Object.values(GAME_STATE).includes(next)) {
        throw new Error(`Unknown game state: ${next}`);
      }
      if (!ALLOWED_TRANSITIONS[this.current].includes(next)) {
        throw new Error(`Invalid game state transition: ${this.current} -> ${next}`);
      }
      this.current = next;
      this.onTransition(next);
    }
  }

  class CeramicClepsydra {
    constructor() {
      this.canvas = document.getElementById("game-canvas");
      this.ctx = this.canvas.getContext("2d");
      if (!this.ctx) throw new Error("Canvas 2D is not available in this browser.");

      this.ui = {
        hud: document.getElementById("hud"),
        start: document.getElementById("start-screen"),
        levelSelect: document.getElementById("level-select-screen"),
        levelIntro: document.getElementById("level-intro-screen"),
        levelTransition: document.getElementById("level-transition"),
        howTo: document.getElementById("how-to-screen"),
        settings: document.getElementById("settings-screen"),
        pause: document.getElementById("pause-screen"),
        end: document.getElementById("end-screen"),
        levelLabel: document.getElementById("level-label"),
        sourceWater: document.getElementById("source-water-count"),
        sourceWaterTarget: document.getElementById("source-water-target"),
        sourceWaterFill: document.getElementById("source-water-fill"),
        sourceWaterMeter: document.getElementById("source-water-meter"),
        sourceWaterStat: document.getElementById("source-water-stat"),
        sourceWaterTargetMarker: document.getElementById("source-water-target-marker"),
        sourceWaterStatus: document.getElementById("source-water-status"),
        reserveWaterStat: document.getElementById("reserve-water-stat"),
        reserveWater: document.getElementById("reserve-water-count"),
        reserveWaterTarget: document.getElementById("reserve-water-target"),
        reserveWaterFill: document.getElementById("reserve-water-fill"),
        reserveWaterMeter: document.getElementById("reserve-water-meter"),
        reserveWaterTargetMarker: document.getElementById("reserve-water-target-marker"),
        reserveWaterStatus: document.getElementById("reserve-water-status"),
        water: document.getElementById("water-count"),
        waterTarget: document.getElementById("water-target"),
        waterFill: document.getElementById("water-fill"),
        waterMeter: document.getElementById("water-meter"),
        waterStat: document.getElementById("water-stat"),
        waterTargetMarker: document.getElementById("water-target-marker"),
        waterStatus: document.getElementById("water-status"),
        time: document.getElementById("time-count"),
        timeStat: document.getElementById("time-count").closest(".stat"),
        timeFill: document.getElementById("time-fill"),
        gateWindowStat: document.getElementById("gate-window-stat"),
        gateWindow: document.getElementById("gate-window-count"),
        hudObjective: document.getElementById("hud-objective"),
        hudPolarity: document.getElementById("hud-polarity"),
        hudPolaritySignal: document.getElementById("hud-polarity").parentElement,
        hudGate: document.getElementById("hud-gate"),
        hudGateSignal: document.getElementById("hud-gate").parentElement,
        hudThermal: document.getElementById("hud-thermal"),
        hudThermalSignal: document.getElementById("hud-thermal-signal"),
        lives: document.getElementById("lives-count"),
        endEyebrow: document.getElementById("end-eyebrow"),
        endMark: document.getElementById("end-mark"),
        endTitle: document.getElementById("end-title"),
        endCopy: document.getElementById("end-copy"),
        endPrimary: document.getElementById("end-primary-button"),
        endPrimaryLabel: document.getElementById("end-primary-label"),
        endRestart: document.getElementById("end-restart-button"),
        endMenu: document.getElementById("end-menu-button"),
        introEyebrow: document.getElementById("intro-eyebrow"),
        introTitle: document.getElementById("intro-title"),
        introCopy: document.getElementById("intro-copy"),
        introObjectives: document.getElementById("intro-objectives"),
        beginLevel: document.getElementById("begin-level-button"),
        introBack: document.getElementById("intro-back-button"),
        levelOneButton: document.getElementById("level-1-button"),
        levelTwoButton: document.getElementById("level-2-button"),
        levelThreeButton: document.getElementById("level-3-button"),
        levelOneState: document.getElementById("level-1-state"),
        levelTwoState: document.getElementById("level-2-state"),
        levelThreeState: document.getElementById("level-3-state"),
        pauseButton: document.getElementById("pause-button"),
        soundToggle: document.getElementById("sound-toggle"),
        soundMuted: document.getElementById("sound-muted"),
        soundVolume: document.getElementById("sound-volume"),
        soundVolumeValue: document.getElementById("sound-volume-value"),
        ambienceVolume: document.getElementById("ambience-volume"),
        ambienceVolumeValue: document.getElementById("ambience-volume-value"),
        musicVolume: document.getElementById("music-volume"),
        musicVolumeValue: document.getElementById("music-volume-value"),
        hintsEnabled: document.getElementById("hints-enabled"),
        reducedMotion: document.getElementById("reduced-motion"),
        levelGuide: document.getElementById("level-guide"),
        objectiveEyebrow: document.getElementById("objective-eyebrow"),
        guideEyebrow: document.getElementById("guide-eyebrow"),
        guideControls: document.getElementById("guide-controls"),
        objectivePairs: document.getElementById("objective-pairs"),
        objectivePairsText: document.getElementById("objective-pairs-text"),
        objectiveBalance: document.getElementById("objective-balance"),
        objectiveBalanceText: document.getElementById("objective-balance-text"),
        objectiveExit: document.getElementById("objective-exit"),
        objectiveExitText: document.getElementById("objective-exit-text"),
        objectiveOptional: document.getElementById("objective-optional"),
        objectiveOptionalText: document.getElementById("objective-optional-text"),
        guideCard: document.getElementById("guide-card"),
        guideCopy: document.getElementById("guide-copy"),
        hintButton: document.getElementById("hint-button"),
        hintCard: document.getElementById("hint-card"),
        hintCopy: document.getElementById("hint-copy"),
        campaignProgressValue: document.getElementById("campaign-progress-value"),
        campaignProgressFill: document.getElementById("campaign-progress-fill"),
        pauseLevel: document.getElementById("pause-level"),
        pauseTime: document.getElementById("pause-time"),
        pauseBridge: document.getElementById("pause-bridge"),
        pauseHints: document.getElementById("pause-hints"),
        completionStats: document.getElementById("completion-stats"),
        statPuzzleTime: document.getElementById("stat-puzzle-time"),
        statBridgeLinks: document.getElementById("stat-bridge-links"),
        statLivesLeft: document.getElementById("stat-lives-left"),
        statHintsUsed: document.getElementById("stat-hints-used"),
        status: document.getElementById("status-note"),
        footer: document.getElementById("footer-note")
      };

      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this.menuView = "main";
      this.levelIndex = 0;
      this.highestUnlockedLevel = this.loadProgress();
      this.pendingLevelIndex = 0;
      this.pendingLevelResetLives = false;
      this.levelTransitionPhase = "";
      this.keys = new Set();
      this.shiftPressed = false;
      this.items = [];
      this.thermalCracks = [];
      this.hiddenMechanisms = [];
      this.hiddenMechanismActive = false;
      this.blocks = [];
      this.magnetLinks = [];
      this.blockConnections = [];
      this.invalidPairLinks = [];
      this.bridges = [];
      this.pairedCount = 0;
      this.polarityMatched = false;
      this.wasKeyboardMovingBlock = false;
      this.selectedBlockId = null;
      this.hoveredBlockId = null;
      this.draggingBlockId = null;
      this.dragOffset = { x: 0, y: 0 };
      this.dragTarget = { x: 0, y: 0 };
      this.particles = [];
      this.ambient = [];
      this.water = 0;
      this.reserveWater = 0;
      this.sourceWater = LEVELS[0].sourceCapacity;
      this.lives = START_LIVES;
      this.timeLeft = LEVELS[0].duration;
      this.spawnClock = 0;
      this.elapsed = 0;
      this.flash = 0;
      this.valveOpen = false;
      this.drainOpen = false;
      this.valve2Open = false;
      this.drain2Open = false;
      this.gateUnlocking = false;
      this.gateOpen = false;
      this.gateClosing = false;
      this.gateAnimationTime = 0;
      this.gateWindowTimeLeft = 0;
      this.gateWindowExpired = false;
      this.gateDisplayedTenths = -1;
      this.gateLastCountdownSecond = 0;
      this.hudSignalClock = 0;
      this.lastHudSignals = "";
      this.optionalChallengeProgress = 0;
      this.optionalChallengeComplete = false;
      this.optionalGateBonus = 0;
      this.hintCount = 0;
      this.hintVisible = false;
      this.hideHint();
      this.mouseDrainValve = null;
      this.mouseDrainPointerId = null;
      this.audioContext = null;
      this.audioMaster = null;
      this.audioEffects = null;
      this.audioAmbience = null;
      this.audioMusic = null;
      this.audioMusic = null;
      this.soundMuted = false;
      this.soundEffectsVolume = Number(this.ui.soundVolume.value);
      this.ambienceVolume = Number(this.ui.ambienceVolume.value);
      this.musicVolume = Number(this.ui.musicVolume.value);
      this.hintsEnabled = this.ui.hintsEnabled.checked;
      this.hintCount = 0;
      this.hintVisible = false;
      this.waterDripClock = 0;
      this.soundSequence = 0;
      this.valveNotice = "";
      this.valveNoticeTime = 0;
      this.noticeTone = "";
      this.lastFrame = 0;
      this.lastDrawTime = 0;
      this.resizeFrame = 0;
      this.maxParticles = 220;
      this.visible = !document.hidden;
      this.player = {
        x: 0, y: 0, width: 38, height: 50, vx: 0, vy: 0,
        grounded: true, facing: 1, state: "idle", animationTime: 0,
        jumpBuffer: 0, coyoteTime: 0, invulnerable: 0
      };
      this.environment = { left: 12, right: 12, groundY: 0, platforms: [] };
      this.reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      this.ui.reducedMotion.checked = this.reduceMotion;
      this.ui.soundMuted.checked = this.soundMuted;
      this.updateSoundControl();
      this.loadSettings();
      this.levelStats = this.loadLevelStats();
      this.stateManager = new GameStateManager(() => this.renderState());

      this.bindEvents();
      this.installCanvasCompatibility();
      this.resize();
      this.makeAmbient();
      this.updateLevelSelect();
      this.updateHud();
      this.renderState();
      this.frame = this.frame.bind(this);
      requestAnimationFrame(this.frame);
    }

    installCanvasCompatibility() {
      if (typeof this.ctx.roundRect === "function") return;
      this.ctx.roundRect = (x, y, width, height, radius) => {
        const r = typeof radius === "number" ? radius : 0;
        const ctx = this.ctx;
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + width - r, y);
        ctx.quadraticCurveTo(x + width, y, x + width, y + r);
        ctx.lineTo(x + width, y + height - r);
        ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
        ctx.lineTo(x + r, y + height);
        ctx.quadraticCurveTo(x, y + height, x, y + height - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
      };
    }

    bindEvents() {
      window.addEventListener("resize", () => {
        if (this.resizeFrame) cancelAnimationFrame(this.resizeFrame);
        this.resizeFrame = requestAnimationFrame(() => {
          this.resizeFrame = 0;
          this.resize();
        });
      });
      document.addEventListener("visibilitychange", () => {
        this.visible = !document.hidden;
        this.lastFrame = 0;
        if (!this.visible) {
          this.keys.clear();
          this.stopPointerDrain();
          this.pause();
        }
      });
      window.addEventListener("keydown", (event) => {
        const key = event.key.toLowerCase();
        this.shiftPressed = event.shiftKey;
        if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(event.key)) event.preventDefault();
        if (event.key === "Tab" && this.stateManager.is(GAME_STATE.PLAYING) && this.blocks.length > 0) {
          event.preventDefault();
          if (!event.repeat) this.cycleSelectedBlock(event.shiftKey ? -1 : 1);
          return;
        }
        if ((key === "w" || event.code === "Space") && !event.repeat && this.stateManager.is(GAME_STATE.PLAYING)) {
          this.player.jumpBuffer = .16;
        }
        if (key === "e" && !event.repeat && this.stateManager.is(GAME_STATE.PLAYING)) {
          this.toggleSiphonValve();
        }
        if (key === "q" && !event.repeat && this.stateManager.is(GAME_STATE.PLAYING)) {
          this.startSiphonDrain();
        }
        if (key === "r" && !event.repeat && this.stateManager.is(GAME_STATE.PLAYING)) {
          this.toggleValve2();
        }
        if (key === "t" && !event.repeat && this.stateManager.is(GAME_STATE.PLAYING)) {
          this.startValve2Drain();
        }
        if (key === "f" && !event.repeat && this.stateManager.is(GAME_STATE.PLAYING)) {
          this.selectNearestBlock();
        }
        if (key === "h" && !event.repeat && this.stateManager.is(GAME_STATE.PLAYING)) {
          this.toggleHint();
        }
        if (key === "c" && !event.repeat && this.stateManager.is(GAME_STATE.PLAYING)) {
          this.toggleHiddenMechanism();
        }
        if (key === "x" && !event.repeat && this.stateManager.is(GAME_STATE.PLAYING) && this.selectedBlockId !== null) {
          this.deselectBlock();
        }
        if (/^[1-9]$/.test(key) && !event.repeat && this.stateManager.is(GAME_STATE.PLAYING)) {
          this.selectBlockByIndex(Number(key) - 1);
        }
        this.keys.add(key);
        if (event.key === "Escape") this.togglePause();
      });
      window.addEventListener("keyup", (event) => {
        const key = event.key.toLowerCase();
        this.shiftPressed = event.shiftKey;
        this.keys.delete(key);
        if (key === "q" && this.drainOpen) this.stopSiphonDrain();
        if (key === "t" && this.drain2Open) this.stopValve2Drain();
        if (this.stateManager.is(GAME_STATE.PLAYING) &&
            (key === "w" || event.code === "Space") && this.player.vy < -140) {
          this.player.vy *= .55;
        }
      });
      window.addEventListener("blur", () => {
        this.stopPointerDrain();
        this.pause();
      });

      this.canvas.addEventListener("pointerdown", (event) => this.handlePointerDown(event));
      this.canvas.addEventListener("contextmenu", (event) => event.preventDefault());
      window.addEventListener("pointermove", (event) => this.handlePointerMove(event));
      window.addEventListener("pointerup", (event) => this.handlePointerUp(event));
      window.addEventListener("pointercancel", (event) => this.handlePointerUp(event));
      this.canvas.addEventListener("lostpointercapture", () => this.stopPointerDrain());

      document.getElementById("start-button").addEventListener("click", () => {
        this.initializeAudio();
        this.startNewGame();
      });
      document.getElementById("level-select-button").addEventListener("click", () => this.setMenuView("levels"));
      document.getElementById("level-select-back-button").addEventListener("click", () => this.setMenuView("main"));
      this.ui.levelOneButton.addEventListener("click", () => this.beginLevelIntro(0));
      this.ui.levelTwoButton.addEventListener("click", () => this.beginLevelIntro(1));
      this.ui.levelThreeButton.addEventListener("click", () => this.beginLevelIntro(2));
      this.ui.beginLevel.addEventListener("click", () => {
        this.initializeAudio();
        this.transitionToLevel(this.pendingLevelIndex, this.pendingLevelResetLives);
      });
      this.ui.introBack.addEventListener("click", () => this.returnToLevelSelect());
      this.ui.levelTransition.addEventListener("animationend", (event) => {
        if (event.target !== this.ui.levelTransition) return;
        if (this.levelTransitionPhase === "cover") {
          this.levelTransitionPhase = "reveal";
          this.loadLevel(this.pendingLevelIndex, this.pendingLevelResetLives);
          this.ui.levelTransition.classList.remove("transition-cover");
          this.ui.levelTransition.classList.add("transition-reveal");
        } else if (this.levelTransitionPhase === "reveal") {
          this.levelTransitionPhase = "";
          this.ui.levelTransition.classList.remove("transition-cover", "transition-reveal");
          this.ui.levelTransition.hidden = true;
        }
      });
      document.getElementById("how-to-button").addEventListener("click", () => this.setMenuView("how-to"));
      document.getElementById("settings-button").addEventListener("click", () => this.setMenuView("settings"));
      document.getElementById("how-to-back-button").addEventListener("click", () => this.setMenuView("main"));
      document.getElementById("settings-back-button").addEventListener("click", () => this.setMenuView("main"));
      this.ui.reducedMotion.addEventListener("change", () => {
        this.reduceMotion = this.ui.reducedMotion.checked;
        this.saveSettings();
      });
      this.ui.soundMuted.addEventListener("change", () => {
        this.soundMuted = this.ui.soundMuted.checked;
        this.updateAudioMix();
        this.updateSoundControl();
        this.saveSettings();
      });
      this.ui.soundVolume.addEventListener("input", () => {
        this.soundEffectsVolume = Number(this.ui.soundVolume.value);
        this.ui.soundVolumeValue.value = `${Math.round(this.soundEffectsVolume * 100)}%`;
        this.updateAudioMix();
        this.saveSettings();
      });
      this.ui.ambienceVolume.addEventListener("input", () => {
        this.ambienceVolume = Number(this.ui.ambienceVolume.value);
        this.ui.ambienceVolumeValue.value = `${Math.round(this.ambienceVolume * 100)}%`;
        this.ui.musicVolumeValue.value = `${Math.round(this.musicVolume * 100)}%`;
        this.updateAudioMix();
        this.saveSettings();
      });
      this.ui.musicVolume.addEventListener("input", () => {
        this.musicVolume = Number(this.ui.musicVolume.value);
        this.ui.musicVolumeValue.value = `${Math.round(this.musicVolume * 100)}%`;
        this.saveSettings();
        this.updateAudioMix();
      });
      this.ui.hintsEnabled.addEventListener("change", () => {
        this.hintsEnabled = this.ui.hintsEnabled.checked;
        if (!this.hintsEnabled) this.hideHint();
        this.saveSettings();
      });
      this.ui.hintButton.addEventListener("click", () => this.toggleHint());
      document.getElementById("resume-button").addEventListener("click", () => {
        this.lastFrame = 0;
        this.stateManager.transition(GAME_STATE.PLAYING);
      });
      document.getElementById("restart-button").addEventListener("click", () => this.restartLevel());
      document.getElementById("pause-menu-button").addEventListener("click", () => this.returnToMenu());
      this.ui.endPrimary.addEventListener("click", () => this.handleEndPrimaryAction());
      this.ui.endRestart.addEventListener("click", () => this.restartLevel());
      this.ui.endMenu.addEventListener("click", () => this.returnToMenu());
      this.ui.pauseButton.addEventListener("click", () => this.togglePause());
      this.ui.soundToggle.addEventListener("click", () => {
        this.soundMuted = !this.soundMuted;
        this.ui.soundMuted.checked = this.soundMuted;
        this.updateAudioMix();
        this.updateSoundControl();
        this.saveSettings();
      });
    }

    resize() {
      this.width = window.innerWidth;
      this.height = window.innerHeight;
      const pixelBudget = this.width * this.height * 1.25;
      const preferredDpr = window.devicePixelRatio || 1;
      this.dpr = pixelBudget > 2200000
        ? Math.min(preferredDpr, 1.25)
        : Math.min(preferredDpr, 1.5);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.layoutEnvironment();
      this.player.x = this.clamp(this.player.x || this.getPlayerSpawnX(), this.environment.left, this.environment.right - this.player.width);
      if (!this.stateManager.is(GAME_STATE.PLAYING) || this.player.grounded) {
        this.player.y = this.environment.groundY - this.player.height;
        this.player.vy = 0;
        this.player.grounded = true;
      } else if (this.player.y + this.player.height > this.environment.groundY) {
        this.player.y = this.environment.groundY - this.player.height;
        this.player.vy = 0;
        this.player.grounded = true;
      }
      for (const block of this.blocks) {
        block.x = this.clamp(block.x, this.environment.left, this.environment.right - block.width);
        block.y = this.clamp(block.y, 108, this.environment.groundY - block.height);
      }
      this.makeAmbient();
    }

    layoutEnvironment() {
      const shelfWidth = Math.min(142, Math.max(this.currentLevel().extraPlatforms ? 64 : 44, this.width * .13));
      const upperY = Math.max(150, Math.min(this.height * .45, this.height - 240));
      const lowerY = Math.max(upperY + 70, Math.min(this.height * .67, this.height - 155));
      const blockSize = this.width < 560 ? 38 : BLOCK_SIZE;
      const minStageWidth = blockSize * 2 + 22;
      const sideClearance = shelfWidth + 12;
      const keepSideShelves = !this.currentLevel().extraPlatforms ||
        this.width - sideClearance * 2 >= minStageWidth * 3 + this.player.width * 2;
      const platforms = keepSideShelves ? [upperY, lowerY].flatMap((y, index) => {
        const width = shelfWidth * (index === 0 ? .78 : 1);
        return [
          { x: 0, y, width, height: 15, side: "left" },
          { x: this.width - width, y, width, height: 15, side: "right" }
        ];
      }) : [];
      if (this.currentLevel().extraPlatforms) {
        const stageStart = keepSideShelves ? sideClearance : 12;
        const availableWidth = this.width - stageStart * 2;
        const platformCount = this.currentLevel().platformCount || 3;
        const stageWidth = Math.min(280, Math.max(minStageWidth, Math.min(this.width * .2, availableWidth / platformCount)));
        const stageGap = (availableWidth - stageWidth * platformCount) / Math.max(1, platformCount - 1);
        const stageY = platformCount === 4 ? [.60, .50, .43, .38] : [.60, .48, .41];
        for (let stage = 0; stage < platformCount; stage += 1) {
          const baseX = stageStart + stage * (stageWidth + stageGap);
          const moving = (this.currentLevel().movingPlatforms || []).includes(stage);
          platforms.push({
            x: baseX,
            baseX,
            y: Math.max(150, this.height * stageY[stage]),
            width: stageWidth,
            height: 15,
            side: "center",
            moving,
            moveRange: moving ? Math.min(42, Math.max(18, stageGap * .28)) : 0,
            phase: stage * 1.7
          });
        }
      }
      const groundY = this.height - 58;
      const vesselHeight = Math.min(76, Math.max(62, this.height * .085));
      const valveX = this.width - Math.min(112, Math.max(70, this.width * .09));
      const valveY = Math.min(lowerY - 30, groundY - vesselHeight - 110);
      const sourceY = Math.max(162, Math.min(190, Math.min(this.height * .23, valveY - 72)));
      this.environment = {
        left: 12,
        right: this.width - 12,
        groundY,
        platforms,
        siphon: {
          source: { x: valveX, y: sourceY },
          valve: { x: valveX, y: valveY, radius: Math.max(220, this.height * .3) },
          vessel: {
            x: valveX,
            y: groundY,
            width: Math.min(92, Math.max(70, this.width * .12)),
            height: vesselHeight
          }
        }
      };
    }

    getPlayerSpawnX() {
      if (this.currentLevel().extraPlatforms) {
        const firstBay = this.getBridgeBay(0);
        const secondBay = this.getBridgeBay(1);
        if (firstBay && secondBay) {
          const gapStart = firstBay.x + firstBay.width;
          const gapWidth = secondBay.x - gapStart;
          if (gapWidth >= this.player.width) {
            return this.clamp(
              gapStart + (gapWidth - this.player.width) / 2,
              this.environment.left,
              this.environment.right - this.player.width
            );
          }
        }
      }
      return this.clamp(this.width * .18 - this.player.width / 2, this.environment.left + 12, this.environment.right - this.player.width - 12);
    }

    getExitGateBounds() {
      const width = Math.min(128, Math.max(90, this.width * .11));
      const height = Math.min(152, Math.max(112, this.height * .19));
      const x = (this.width - width) / 2;
      const y = this.environment.groundY - height - 6;
      return { x, y, width, height };
    }

    isPlayerAtExitGate() {
      if (!this.gateOpen) return false;
      const gate = this.getExitGateBounds();
      const player = this.player;
      return player.x + player.width > gate.x + 18 &&
        player.x < gate.x + gate.width - 18 &&
        player.y + player.height >= gate.y + 10 &&
        player.y <= gate.y + gate.height + 10;
    }

    makeAmbient() {
      const count = this.reduceMotion
        ? 12
        : Math.max(18, Math.min(48, Math.round(this.width * this.height / 26000)));
      this.ambient = Array.from({ length: count }, () => ({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        size: .5 + Math.random() * 1.8,
        speed: 5 + Math.random() * 19,
        sway: Math.random() * TAU,
        alpha: .12 + Math.random() * .42
      }));
    }

    currentLevel() {
      return LEVELS[this.levelIndex];
    }

    loadProgress() {
      try {
        const savedLevel = Number(window.localStorage.getItem(PROGRESS_STORAGE_KEY));
        if (Number.isInteger(savedLevel)) {
          return this.clamp(savedLevel, 0, LEVELS.length - 1);
        }
      } catch (error) {
        console.warn("Campaign progress could not be loaded.", error);
      }
      return 0;
    }

    saveProgress() {
      try {
        window.localStorage.setItem(PROGRESS_STORAGE_KEY, String(this.highestUnlockedLevel));
      } catch (error) {
        console.warn("Campaign progress could not be saved.", error);
      }
    }

    loadLevelStats() {
      try {
        const parsed = JSON.parse(window.localStorage.getItem(STATS_STORAGE_KEY) || "[]");
        return Array.isArray(parsed) ? parsed : [];
      } catch (error) {
        console.warn("Puzzle statistics could not be loaded.", error);
        return [];
      }
    }

    saveLevelStats() {
      try {
        window.localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(this.levelStats));
      } catch (error) {
        console.warn("Puzzle statistics could not be saved.", error);
      }
    }

    recordLevelCompletion() {
      const elapsed = Math.max(0, this.currentLevel().duration - this.timeLeft);
      const entry = {
        completedAt: Date.now(),
        elapsed,
        lives: this.lives,
        hints: this.hintCount,
        optionalChallenge: this.optionalChallengeComplete
      };
      const existing = this.levelStats[this.levelIndex] || { completions: 0, bestTime: Infinity, bestLives: 0 };
      const next = {
        completions: (existing.completions || 0) + 1,
        bestTime: Math.min(existing.bestTime || Infinity, elapsed),
        bestLives: Math.max(existing.bestLives || 0, this.lives)
      };
      this.levelStats[this.levelIndex] = next;
      this.saveLevelStats();
    }

    loadSettings() {
      try {
        const saved = JSON.parse(window.localStorage.getItem(SETTINGS_STORAGE_KEY) || "{}");
        if (typeof saved.reducedMotion === "boolean") {
          this.reduceMotion = saved.reducedMotion;
          this.ui.reducedMotion.checked = saved.reducedMotion;
        }
        if (typeof saved.muted === "boolean") {
          this.soundMuted = saved.muted;
          this.ui.soundMuted.checked = saved.muted;
        }
        if (Number.isFinite(saved.effects)) this.soundEffectsVolume = this.clamp(saved.effects, 0, 1);
        if (Number.isFinite(saved.ambience)) this.ambienceVolume = this.clamp(saved.ambience, 0, 1);
        if (Number.isFinite(saved.music)) this.musicVolume = this.clamp(saved.music, 0, 1);
        if (typeof saved.hintsEnabled === "boolean") this.hintsEnabled = saved.hintsEnabled;
        this.ui.soundVolume.value = String(this.soundEffectsVolume);
        this.ui.ambienceVolume.value = String(this.ambienceVolume);
        this.ui.musicVolume.value = String(this.musicVolume);
        this.ui.hintsEnabled.checked = this.hintsEnabled;
        this.updateSoundControl();
        this.updateAudioMix();
      } catch (error) {
        console.warn("Settings could not be loaded.", error);
      }
    }

    saveSettings() {
      try {
        window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({
          reducedMotion: this.reduceMotion,
          muted: this.soundMuted,
          effects: this.soundEffectsVolume,
          ambience: this.ambienceVolume,
          music: this.musicVolume,
          hintsEnabled: this.hintsEnabled
        }));
      } catch (error) {
        console.warn("Settings could not be saved.", error);
      }
    }

    unlockNextLevel() {
      if (this.levelIndex >= LEVELS.length - 1 || this.highestUnlockedLevel > this.levelIndex) return;
      this.highestUnlockedLevel = this.levelIndex + 1;
      this.saveProgress();
      this.updateLevelSelect();
    }

    updateLevelSelect() {
      const levels = [
        { button: this.ui.levelOneButton, state: this.ui.levelOneState },
        { button: this.ui.levelTwoButton, state: this.ui.levelTwoState },
        { button: this.ui.levelThreeButton, state: this.ui.levelThreeState }
      ];
      levels.forEach(({ button, state }, index) => {
        const unlocked = index <= this.highestUnlockedLevel;
        const stats = this.levelStats[index];
        button.disabled = !unlocked;
        button.setAttribute("aria-label", `Level ${index + 1}: ${LEVELS[index].name.replace("THE ", "")}, ${unlocked ? "unlocked" : "locked"}`);
        state.textContent = unlocked ? index < this.highestUnlockedLevel ? "COMPLETE" : "UNLOCKED" : "LOCKED";
        if (unlocked && stats?.completions) {
          const best = Number.isFinite(stats.bestTime) ? this.formatTime(stats.bestTime) : "--:--";
          state.textContent = `${stats.completions}× · BEST ${best}`;
        }
      });
      const completed = this.levelStats.filter((stats) => stats?.completions > 0).length;
      this.ui.campaignProgressValue.textContent = `${completed} / ${LEVELS.length} COMPLETE`;
      this.ui.campaignProgressFill.style.width = `${completed / LEVELS.length * 100}%`;
    }

    renderLevelIntro() {
      const level = LEVELS[this.pendingLevelIndex];
      this.ui.introEyebrow.textContent = `LEVEL ${this.pendingLevelIndex + 1} · ${level.name}`;
      this.ui.introTitle.textContent = level.name.replace(/^THE /, "").toLowerCase()
        .replace(/\b\w/g, (letter) => letter.toUpperCase());
      if (level.hasReserveNode) {
        this.ui.introCopy.textContent = this.pendingLevelIndex === 2
          ? "The hidden aqueduct combines timed platforms, concealed kiln mechanisms, a four-bay polarity route, and a three-node water relay."
          : "The bronze tempering demands a coordinated relay: divide the source into a reserve, then feed the receiver without losing the keeper to the kiln's spreading fissures.";
        this.ui.introObjectives.innerHTML = this.pendingLevelIndex === 2
          ? `
          <div><b>WATER RELAY</b><span>Source ${level.sourceTargetWater}% · Reserve ${level.reserveTargetWater}% · Receiver ${level.targetWater}%</span></div>
          <div><b>POLARITY BRIDGES</b><span>Join #1↔#2, #3↔#4, #5↔#6, and #7↔#8 across four timed bays.</span></div>
          <div><b>HIDDEN MECHANISM</b><span>Find the concealed left-hand glyph and press <b>C</b> to lock the moving platforms.</span></div>
          <div><b>THERMAL CRACKS</b><span>Reserve cooling and the hidden aqueduct both reduce fissure heat.</span></div>
          <div><b>EXIT</b><span>Reach the center gate during its ${level.gateWindow}-second window. Time or lives reaching zero ends the attempt.</span></div>`
          : `
          <div><b>WATER RELAY</b><span>Source ${level.sourceTargetWater}% · Reserve ${level.reserveTargetWater}% · Receiver ${level.targetWater}%</span></div>
          <div><b>POLARITY BRIDGES</b><span>Join #1↔#2, #3↔#4, and #5↔#6 in Bays 1–3.</span></div>
          <div><b>THERMAL CRACKS</b><span>Read warnings, move out of danger, and restore scorched links.</span></div>
          <div><b>EXIT</b><span>Reach the center gate during its ${level.gateWindow}-second window. Time or lives reaching zero ends the attempt.</span></div>`;
      } else {
        this.ui.introCopy.textContent = "Learn the old siphon and the keeper's first polarity bridge. Balance the source and receiver, then reach the ceramic gate before its brief opening seals.";
        this.ui.introObjectives.innerHTML = `
          <div><b>WATER</b><span>Balance Source ${level.sourceTargetWater}% and Receiver ${level.targetWater}% (±${level.balanceTolerance}%).</span></div>
          <div><b>POLARITY BRIDGE</b><span>Connect opposite-polarity blocks #1 and #2.</span></div>
          <div><b>EXIT</b><span>Reach the center gate during its ${level.gateWindow}-second window. Time or lives reaching zero ends the attempt.</span></div>`;
      }
      this.ui.beginLevel.textContent = "Begin level";
    }

    beginLevelIntro(index) {
      if (!Number.isInteger(index) || index < 0 || index >= LEVELS.length || index > this.highestUnlockedLevel) return;
      this.pendingLevelIndex = index;
      this.pendingLevelResetLives = true;
      this.renderLevelIntro();
      this.stateManager.transition(GAME_STATE.LEVEL_INTRO);
    }

    returnToLevelSelect() {
      this.menuView = "levels";
      this.updateLevelSelect();
      this.stateManager.transition(GAME_STATE.MENU);
    }

    transitionToLevel(index, resetLives) {
      if (!Number.isInteger(index) || index < 0 || index >= LEVELS.length || this.levelTransitionPhase) return;
      this.pendingLevelIndex = index;
      this.pendingLevelResetLives = resetLives;
      this.ui.levelTransition.hidden = false;
      this.ui.levelTransition.classList.remove("transition-cover", "transition-reveal");
      void this.ui.levelTransition.offsetWidth;
      this.ui.levelTransition.classList.add("transition-cover");
      this.levelTransitionPhase = "cover";
    }

    startNewGame() {
      this.lives = START_LIVES;
      this.beginLevelIntro(0);
    }

    restartLevel() {
      this.transitionToLevel(this.levelIndex, true);
    }

    loadLevel(index, resetLives) {
      if (!Number.isInteger(index) || index < 0 || index >= LEVELS.length) {
        throw new RangeError(`Unknown level index: ${index}`);
      }
      this.levelIndex = index;
      this.layoutEnvironment();
      this.water = 0;
      this.reserveWater = 0;
      if (resetLives) this.lives = this.currentLevel().startingLives || START_LIVES;
      const level = this.currentLevel();
      this.timeLeft = level.duration;
      this.spawnClock = level.spawnBase * .7;
      this.elapsed = 0;
      this.items = [];
      this.thermalCracks = [];
      this.hiddenMechanisms = [];
      this.hiddenMechanismActive = false;
      if (level.hiddenMechanism) {
        this.hiddenMechanisms = [{
          id: 1,
          x: this.environment.left + 34,
          y: this.environment.groundY - 30,
          radius: 64,
          active: false,
          revealed: false
        }];
      }
      this.blocks = [];
      this.magnetLinks = [];
      this.blockConnections = [];
      this.invalidPairLinks = [];
      this.bridges = [];
      this.pairedCount = 0;
      this.polarityMatched = false;
      this.wasKeyboardMovingBlock = false;
      this.selectedBlockId = null;
      this.hoveredBlockId = null;
      this.draggingBlockId = null;
      this.shiftPressed = false;
      this.canvas.style.cursor = "";
      this.particles = [];
      this.keys.clear();
      this.sourceWater = this.currentLevel().sourceCapacity;
      this.valveOpen = false;
      this.drainOpen = false;
      this.valve2Open = false;
      this.drain2Open = false;
      this.gateUnlocking = false;
      this.gateOpen = false;
      this.gateClosing = false;
      this.gateAnimationTime = 0;
      this.gateWindowTimeLeft = 0;
      this.gateWindowExpired = false;
      this.gateDisplayedTenths = -1;
      this.gateLastCountdownSecond = 0;
      this.hudSignalClock = 0;
      this.lastHudSignals = "";
      this.waterDripClock = 0;
      this.optionalChallengeProgress = 0;
      this.optionalChallengeComplete = false;
      this.optionalGateBonus = 0;
      this.mouseDrainValve = null;
      this.mouseDrainPointerId = null;
      this.valveNotice = "";
      this.valveNoticeTime = 0;
      this.noticeTone = "";
      this.player.x = this.getPlayerSpawnX();
      this.player.y = this.environment.groundY - this.player.height;
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.grounded = true;
      this.player.facing = 1;
      this.player.state = "idle";
      this.player.animationTime = 0;
      this.player.jumpBuffer = 0;
      this.player.coyoteTime = .12;
      this.player.invulnerable = level.spawnProtection || 0;
      this.flash = 0;
      this.spawnLevelBlocks();
      this.spawnThermalCracks();
      this.evaluatePolarityConnections(false);
      this.stateManager.transition(GAME_STATE.PLAYING);
      this.updateHud();
    }

    setMenuView(view) {
      if (!["main", "levels", "how-to", "settings"].includes(view)) {
        throw new Error(`Unknown menu view: ${view}`);
      }
      this.menuView = view;
      if (view === "levels") this.updateLevelSelect();
      this.renderState();
    }

    returnToMenu() {
      this.menuView = "main";
      this.keys.clear();
      this.draggingBlockId = null;
      this.shiftPressed = false;
      this.canvas.style.cursor = "";
      this.stateManager.transition(GAME_STATE.MENU);
    }

    continueToNextLevel() {
      if (!this.stateManager.is(GAME_STATE.LEVEL_COMPLETE) ||
          this.levelIndex >= LEVELS.length - 1 ||
          this.levelIndex + 1 > this.highestUnlockedLevel) return;
      this.beginLevelIntro(this.levelIndex + 1);
    }

    handleEndPrimaryAction() {
      if (this.stateManager.is(GAME_STATE.LEVEL_COMPLETE)) {
        this.continueToNextLevel();
      } else if (this.stateManager.is(GAME_STATE.GAME_OVER)) {
        this.restartLevel();
      }
    }

    renderState() {
      const state = this.stateManager.current;
      const inMenu = state === GAME_STATE.MENU;
      this.ui.start.hidden = !inMenu || this.menuView !== "main";
      this.ui.levelSelect.hidden = !inMenu || this.menuView !== "levels";
      this.ui.levelIntro.hidden = state !== GAME_STATE.LEVEL_INTRO;
      this.ui.howTo.hidden = !inMenu || this.menuView !== "how-to";
      this.ui.settings.hidden = !inMenu || this.menuView !== "settings";
      this.ui.pause.hidden = state !== GAME_STATE.PAUSED;
      this.ui.end.hidden = state !== GAME_STATE.LEVEL_COMPLETE && state !== GAME_STATE.GAME_OVER;
      this.ui.hud.hidden = inMenu || state === GAME_STATE.LEVEL_INTRO;
      this.ui.pauseButton.hidden = state !== GAME_STATE.PLAYING;
      this.ui.soundToggle.hidden = inMenu || state === GAME_STATE.LEVEL_INTRO;
      this.ui.footer.hidden = inMenu || state === GAME_STATE.PLAYING || state === GAME_STATE.LEVEL_INTRO;
      this.ui.levelGuide.hidden = state !== GAME_STATE.PLAYING;
      this.ui.guideCard.hidden = !this.currentLevel().showBeginnerGuide && !this.currentLevel().challengeStage;
      this.ui.guideControls.hidden = this.currentLevel().challengeStage;
      this.ui.status.hidden = state !== GAME_STATE.PLAYING;
      this.ui.gateWindowStat.hidden = !this.gateOpen;
      if (state === GAME_STATE.LEVEL_INTRO) this.renderLevelIntro();
      if (state === GAME_STATE.LEVEL_COMPLETE || state === GAME_STATE.GAME_OVER) this.showResult();
    }

    togglePause() {
      if (this.stateManager.is(GAME_STATE.PLAYING)) this.pause();
      else if (this.stateManager.is(GAME_STATE.PAUSED)) {
        this.lastFrame = 0;
        this.stateManager.transition(GAME_STATE.PLAYING);
      }
    }

    pause() {
      if (!this.stateManager.is(GAME_STATE.PLAYING)) return;
      this.keys.clear();
      this.draggingBlockId = null;
      this.mouseDrainValve = null;
      this.mouseDrainPointerId = null;
      this.shiftPressed = false;
      this.canvas.style.cursor = "";
      this.player.jumpBuffer = 0;
      if (this.drainOpen) this.stopSiphonDrain();
      if (this.drain2Open) this.stopValve2Drain();
      this.stateManager.transition(GAME_STATE.PAUSED);
      this.updatePauseSummary();
    }

    updatePauseSummary() {
      this.ui.pauseLevel.textContent = `${this.levelIndex + 1 ? ["I", "II", "III"][this.levelIndex] : "I"} · ${this.currentLevel().name.replace(/^THE /, "")}`;
      this.ui.pauseTime.textContent = `${Math.max(0, Math.ceil(this.timeLeft))}s`;
      this.ui.pauseBridge.textContent = `${this.pairedCount} / ${this.currentLevel().requiredPairs}`;
      this.ui.pauseHints.textContent = String(this.hintCount);
    }

    showResult() {
      const level = this.currentLevel();
      const completed = this.stateManager.is(GAME_STATE.LEVEL_COMPLETE);
      const finalLevel = this.levelIndex === LEVELS.length - 1;
      this.ui.end.dataset.result = completed ? "victory" : "failure";
      this.ui.endMark.textContent = completed ? "✦" : "×";
      this.ui.endPrimary.hidden = !completed || finalLevel;
      this.ui.endRestart.hidden = false;
      this.ui.endMenu.hidden = false;
      this.ui.endRestart.textContent = `Retry Level ${this.levelIndex + 1}`;
      this.ui.endMenu.textContent = "Main Menu";
      this.ui.completionStats.hidden = false;
      const elapsed = Math.max(0, this.currentLevel().duration - this.timeLeft);
      this.ui.statPuzzleTime.textContent = this.formatTime(elapsed);
      this.ui.statBridgeLinks.textContent = `${this.pairedCount} / ${this.currentLevel().requiredPairs}`;
      this.ui.statLivesLeft.textContent = String(this.lives);
      this.ui.statHintsUsed.textContent = String(this.hintCount);
      if (completed) {
        this.ui.endEyebrow.textContent = level.challengeStage ? "FINAL TEMPER · VICTORY" : "FIRST FIRING · VICTORY";
        this.ui.endTitle.textContent = finalLevel ? "The bronze holds." : "The keeper passes.";
        this.ui.endCopy.textContent = level.hasReserveNode
          ? `The keeper reached the exit with Source ${Math.floor(this.sourceWater)}%, Reserve ${Math.floor(this.reserveWater)}%, and Receiver ${Math.floor(this.water)}% balanced, all ${level.requiredPairs} polarity bridges stable, and the ${this.getGateWindowDuration()}-second gate window active.${this.optionalChallengeComplete ? ` The optional coolant challenge earned a ${level.optionalChallenge.gateBonus}-second bonus.` : ""}`
          : `The keeper balanced Source ${Math.floor(this.sourceWater)}% and Receiver ${Math.floor(this.water)}%, connected the opposite-polarity bridge, and reached the exit during the ${level.gateWindow}-second opening. Level 2 is now unlocked.`;
        this.ui.endPrimaryLabel.textContent = "Next Level";
      } else {
        this.ui.endEyebrow.textContent = level.challengeStage ? "FINAL TEMPER · ATTEMPT ENDED" : "THE FIRING · ATTEMPT ENDED";
        this.ui.endTitle.textContent = this.lives <= 0 ? "The keeper has fallen." : "The measure ran out.";
        const cause = this.lives <= 0
          ? `The keeper lost all ${level.startingLives || START_LIVES} lives.`
          : "The level timer reached zero.";
        const nodes = level.hasReserveNode
          ? `Source ${Math.floor(this.sourceWater)}%, Reserve ${Math.floor(this.reserveWater)}%, Receiver ${Math.floor(this.water)}%.`
          : `Source ${Math.floor(this.sourceWater)}%, Receiver ${Math.floor(this.water)}%.`;
        this.ui.endCopy.textContent = `${cause} ${nodes} Retry to reset this level, or return to the menu.`;
      }
    }

    updateHud() {
      const level = this.currentLevel();
      const capacity = level.sourceCapacity;
      const sourceStatus = this.waterStatus(this.sourceWater, level.sourceTargetWater);
      const receiverStatus = this.waterStatus(this.water, level.targetWater);
      const sourcePercent = this.clamp(this.sourceWater / capacity * 100, 0, 100);
      const waterPercent = this.clamp(this.water / capacity * 100, 0, 100);
      this.ui.sourceWater.textContent = String(Math.floor(this.sourceWater));
      this.ui.sourceWaterTarget.textContent = String(level.sourceTargetWater);
      this.ui.sourceWaterFill.style.width = `${sourcePercent}%`;
      this.ui.sourceWaterTargetMarker.style.left = `${this.clamp(level.sourceTargetWater / capacity * 100, 0, 100)}%`;
      this.ui.sourceWaterStat.dataset.state = sourceStatus;
      this.ui.sourceWaterStatus.textContent = sourceStatus === "correct" ? "IN TARGET" : sourceStatus.toUpperCase();
      this.ui.sourceWaterMeter.setAttribute("aria-valuemax", String(capacity));
      this.ui.sourceWaterMeter.setAttribute("aria-valuenow", String(Math.round(sourcePercent)));
      this.ui.sourceWaterMeter.setAttribute("aria-valuetext", `${Math.floor(this.sourceWater)} percent, ${sourceStatus}`);
      this.ui.reserveWaterStat.hidden = !level.hasReserveNode;
      if (level.hasReserveNode) {
        const reserveStatus = this.waterStatus(this.reserveWater, level.reserveTargetWater);
        const reservePercent = this.clamp(this.reserveWater / capacity * 100, 0, 100);
        this.ui.reserveWater.textContent = String(Math.floor(this.reserveWater));
        this.ui.reserveWaterTarget.textContent = String(level.reserveTargetWater);
        this.ui.reserveWaterFill.style.width = `${reservePercent}%`;
        this.ui.reserveWaterTargetMarker.style.left = `${this.clamp(level.reserveTargetWater / capacity * 100, 0, 100)}%`;
        this.ui.reserveWaterStat.dataset.state = reserveStatus;
        this.ui.reserveWaterStatus.textContent = reserveStatus === "correct" ? "IN TARGET" : reserveStatus.toUpperCase();
        this.ui.reserveWaterMeter.setAttribute("aria-valuemax", String(capacity));
        this.ui.reserveWaterMeter.setAttribute("aria-valuenow", String(Math.round(reservePercent)));
        this.ui.reserveWaterMeter.setAttribute("aria-valuetext", `${Math.floor(this.reserveWater)} percent, ${reserveStatus}`);
      }
      this.ui.water.textContent = String(Math.floor(this.water));
      this.ui.waterTarget.textContent = String(level.targetWater);
      this.ui.waterFill.style.width = `${waterPercent}%`;
      this.ui.waterTargetMarker.style.left = `${this.clamp(level.targetWater / capacity * 100, 0, 100)}%`;
      this.ui.waterStat.dataset.state = receiverStatus;
      this.ui.waterStatus.textContent = receiverStatus === "correct" ? "IN TARGET" : receiverStatus.toUpperCase();
      this.ui.waterMeter.setAttribute("aria-valuemax", String(capacity));
      this.ui.waterMeter.setAttribute("aria-valuenow", String(Math.round(waterPercent)));
      this.ui.waterMeter.setAttribute("aria-valuetext", `${Math.floor(this.water)} percent, ${receiverStatus}`);
      this.ui.time.textContent = String(Math.max(0, Math.ceil(this.timeLeft)));
      const levelDuration = level.duration;
      this.ui.timeStat.dataset.state = this.timeLeft <= 15 ? "urgent" : "active";
      this.ui.time.setAttribute("aria-label", `${Math.max(0, Math.ceil(this.timeLeft))} seconds remaining`);
      this.ui.timeFill.style.transform = `scaleX(${this.clamp(this.timeLeft / levelDuration, 0, 1)})`;
      this.ui.gateWindow.textContent = this.gateWindowTimeLeft.toFixed(1);
      this.ui.gateWindowStat.dataset.state = this.gateWindowTimeLeft <= 3 ? "urgent" : "active";
      this.ui.gateWindowStat.hidden = !this.gateOpen;
      this.gateDisplayedTenths = Math.ceil(this.gateWindowTimeLeft * 10);
      this.ui.levelLabel.textContent = `LEVEL ${this.levelIndex + 1} · ${level.name.replace("THE ", "")}`;
      const maximumLives = level.startingLives || START_LIVES;
      const remainingLives = this.clamp(this.lives, 0, maximumLives);
      this.ui.lives.textContent = `${remainingLives > 0 ? "◆ ".repeat(remainingLives).trim() : "—"}${" ◇".repeat(maximumLives - remainingLives)}`;
      this.ui.lives.setAttribute("aria-label", `${this.lives} keeper lives`);
      this.updateObjectiveAndGuide();
      this.updateHudSignals();
    }

    updateObjectiveAndGuide() {
      const level = this.currentLevel();
      const pairsDone = this.isPolarityMatched();
      const valvesClosed = !this.valveOpen && !this.drainOpen && !this.valve2Open && !this.drain2Open;
      const waterDone = this.gateUnlocking || this.gateOpen || (valvesClosed && this.isWaterBalanced());
      const reachedExit = this.stateManager.is(GAME_STATE.LEVEL_COMPLETE);
      this.ui.objectiveEyebrow.textContent = level.challengeStage ? "FINAL TEMPER CHALLENGE" : "OBJECTIVE";
      this.ui.guideEyebrow.textContent = level.challengeStage ? "PLAN THE THREE-NODE RELAY" : "WATER & VALVE MECHANISM";
      const bridgeRoute = level.requiredBlockConnections.map((connection) =>
        `#${connection.a}↔#${connection.b}`
      ).join(" → ");
      this.ui.objectivePairs.dataset.state = pairsDone ? "done" : "active";
      this.ui.objectivePairsText.textContent = pairsDone
        ? `Bridge path complete (${this.pairedCount}/${level.requiredPairs})`
        : `Build bridge route ${bridgeRoute} (${this.pairedCount}/${level.requiredPairs})`;
      this.ui.objectiveBalance.dataset.state = waterDone ? "done" : "active";
      this.ui.objectiveBalanceText.textContent = waterDone
        ? "Water nodes balanced within target"
        : level.hasReserveNode
          ? `Balance 3 nodes (Src ${level.sourceTargetWater}% · Res ${level.reserveTargetWater}% · Rcv ${level.targetWater}%)`
          : `Balance both nodes (Source ${level.sourceTargetWater}% · Receiver ${level.targetWater}% ±${level.balanceTolerance}%)`;
      this.ui.objectiveExit.dataset.state = reachedExit ? "done" : (this.gateUnlocking || this.gateOpen) ? "active" : "pending";
      this.ui.objectiveExitText.textContent = reachedExit
        ? "Reached the open Ceramic Exit Gate"
        : this.gateOpen
          ? "Gate window active · reach the Ceramic Exit Gate"
          : this.gateUnlocking
            ? "Ceramic Exit Gate is opening…"
            : this.gateWindowExpired
              ? "Gate sealed · change and rebalance the water"
            : "Reach the Ceramic Exit Gate (locked)";
      this.ui.objectiveOptional.hidden = !level.optionalChallenge;
      if (level.optionalChallenge) {
        const challenge = level.optionalChallenge;
        const progress = Math.min(this.optionalChallengeProgress, challenge.holdDuration);
        this.ui.objectiveOptional.dataset.state = this.optionalChallengeComplete ? "done" : "active";
        this.ui.objectiveOptionalText.textContent = this.optionalChallengeComplete
          ? `Coolant stable · +${challenge.gateBonus}s gate window earned`
          : `Optional · hold Reserve at ${challenge.reserveTarget}% with valves closed (${progress.toFixed(1)}/${challenge.holdDuration}s) · +${challenge.gateBonus}s`;
      }

      if (level.challengeStage) {
        if (this.gateOpen) {
          this.ui.guideCopy.innerHTML = `Gate window: <b>${this.gateWindowTimeLeft.toFixed(1)}s</b>. Reach the center exit before it seals; lose if the clock or all keeper lives run out.`;
        } else if (this.gateUnlocking) {
          this.ui.guideCopy.innerHTML = `Final step: the exit is opening. Run to the center gate and enter before the ${this.getGateWindowDuration()}-second window expires.`;
        } else if (this.gateWindowExpired) {
          this.ui.guideCopy.innerHTML = "The gate sealed. Shift and rebalance the three nodes, reconnect all three numbered bays, then activate the gate again.";
        } else if (!pairsDone) {
          this.ui.guideCopy.innerHTML = this.levelIndex === 2
            ? "Build <b>#1↔#2 → #3↔#4 → #5↔#6 → #7↔#8</b> across four bays. Find the concealed left-hand glyph and press <b>C</b> to lock timed platforms. Keep Reserve near <b>35%</b> to cool cracks."
            : "Build <b>#1↔#2 → #3↔#4 → #5↔#6</b> in Bays 1–3. Move near a block before dragging or selecting it; move <b>MOVE</b>-marked blocks clear, then restore their bay links. Keep Reserve near <b>35%</b> to cool cracks. Optional: hold it in the target band with both valves closed for 5 seconds to earn +3 gate seconds.";
        } else if (!waterDone) {
          this.ui.guideCopy.innerHTML = "Relay water Source → Reserve → Receiver to <b>25% / 35% / 40%</b>. Use <kbd>E</kbd>/<kbd>R</kbd> or click a valve to transfer; hold <kbd>Q</kbd>/<kbd>T</kbd> or right-click to return water. Close both valves. Optional: stabilize Reserve in its 35% target band for 5 seconds to earn +3 gate seconds.";
        } else {
          this.ui.guideCopy.innerHTML = `Bridge and water targets are ready. Keep Reserve near 35% to cool fissures; if a crack breaks a bridge, restore it. Reach the center exit during the ${this.getGateWindowDuration()}-second gate window.`;
        }
        return;
      }

      if (!level.showBeginnerGuide) return;
      if (this.gateOpen) {
        this.ui.guideCopy.innerHTML = `Gate open for <b>${Math.ceil(this.gateWindowTimeLeft)} seconds</b>! Run to the center <b>Ceramic Gate</b> before it seals.`;
      } else if (this.gateUnlocking) {
        this.ui.guideCopy.innerHTML = "All objectives verified! The center <b>Ceramic Gate</b> is sliding open—head toward the center.";
      } else if (this.gateWindowExpired) {
        this.ui.guideCopy.innerHTML = "The gate window has passed. Change the water levels, then rebalance and close every valve to open it again.";
      } else if (this.valveOpen && this.drainOpen) {
        this.ui.guideCopy.innerHTML = this.isWaterBalanced()
          ? "Both nodes are in target! Release <kbd>Q</kbd> now to lock the balance."
          : "Returning water from Receiver to Source. Release <kbd>Q</kbd> inside the target band.";
      } else if (this.valveOpen) {
        if (this.isWaterBalanced()) {
          this.ui.guideCopy.innerHTML = "Both nodes are in target! Press <kbd>E</kbd> now to close the valve.";
        } else if (this.isOverTransferred()) {
          this.ui.guideCopy.innerHTML = "Receiver overfilled! Press <kbd>E</kbd> to stop, then hold <kbd>Q</kbd> to return water to Source.";
        } else {
          this.ui.guideCopy.innerHTML = "Water is flowing from Source to Receiver. Press <kbd>E</kbd> again when both meters turn green.";
        }
      } else if (!pairsDone && waterDone) {
        this.ui.guideCopy.innerHTML = "Water balanced! Move block <kbd>#1</kbd> (+) beside block <kbd>#2</kbd> (−) to form the bridge.";
      } else if (!pairsDone) {
        this.ui.guideCopy.innerHTML = "Move block <kbd>#1</kbd> (+) beside block <kbd>#2</kbd> (−) to form the bridge, then balance water at the <b>Bronze Valve</b>.";
      } else if (this.isOverTransferred()) {
        this.ui.guideCopy.innerHTML = "Too much water transferred. Stand by the Bronze Valve and hold <kbd>Q</kbd> to return water.";
      } else if (this.isNearSiphonValve()) {
        this.ui.guideCopy.innerHTML = "Press <kbd>E</kbd> at the Bronze Valve to start transferring water between Source and Receiver.";
      } else {
        this.ui.guideCopy.innerHTML = "Bridge stable! Walk right to the <b>Bronze Valve</b>, press <kbd>E</kbd> to fill, then <kbd>E</kbd> again in target.";
      }
    }

    updateHudSignals() {
      const level = this.currentLevel();
      let objective;
      if (this.gateOpen) {
        objective = "Reach the center gate before it seals";
      } else if (this.gateUnlocking || this.gateClosing) {
        objective = this.gateUnlocking ? "Exit gate opening · move to the center" : "Gate closing · reset the puzzle";
      } else if (!this.isPolarityMatched()) {
        objective = `Build the bridge route (${this.pairedCount}/${level.requiredPairs} connected)`;
      } else if (!this.isWaterBalanced() || this.valveOpen || this.valve2Open) {
        objective = level.hasReserveNode
          ? `Balance Source ${level.sourceTargetWater}% · Reserve ${level.reserveTargetWater}% · Receiver ${level.targetWater}%`
          : `Balance Source ${level.sourceTargetWater}% · Receiver ${level.targetWater}%`;
      } else {
        objective = this.gateWindowExpired
          ? "Shift water, rebalance, then reopen the gate"
          : "Keep water and bridge stable";
      }

      const polarity = `${this.pairedCount} / ${level.requiredPairs} CONNECTED`;
      this.ui.hudPolaritySignal.dataset.state = this.isPolarityMatched() ? "done" : "active";

      let gate;
      let gateState = "active";
      if (this.gateOpen) {
        gate = `OPEN · ${this.gateWindowTimeLeft.toFixed(1)}s`;
        if (this.gateWindowTimeLeft <= 3) gateState = "urgent";
      } else if (this.gateUnlocking) {
        gate = "OPENING";
      } else if (this.gateClosing) {
        gate = "CLOSING";
      } else if (this.gateWindowExpired) {
        gate = "SEALED · REBALANCE";
        gateState = "urgent";
      } else if (this.isPuzzleReady()) {
        gate = "READY";
        gateState = "done";
      } else {
        gate = "LOCKED";
      }
      this.ui.hudGateSignal.dataset.state = gateState;

      const warning = this.thermalCracks
        .filter((crack) => crack.state === "warning")
        .sort((a, b) => a.timer - b.timer)[0];
      const active = this.thermalCracks.find((crack) => crack.state === "active");
      let thermal = "ALL CLEAR";
      let thermalState = "quiet";
      if (warning) {
        thermal = `${THERMAL_CRACK_PATTERNS[warning.patternIndex].name} IN ${Math.max(0, warning.timer).toFixed(1)}s`;
        thermalState = warning.timer <= .8 ? "urgent" : "warning";
      } else if (active) {
        thermal = `${THERMAL_CRACK_PATTERNS[active.patternIndex].name} ACTIVE · MOVE`;
        thermalState = "urgent";
      }
      this.ui.hudThermalSignal.dataset.state = thermalState;

      const stateKey = `${objective}|${polarity}|${gate}|${thermal}`;
      if (stateKey === this.lastHudSignals) return;
      this.lastHudSignals = stateKey;
      this.ui.hudObjective.textContent = objective;
      this.ui.hudPolarity.textContent = polarity;
      this.ui.hudGate.textContent = gate;
      this.ui.hudThermal.textContent = thermal;
    }

    frame(timestamp) {
      if (!this.visible) {
        this.lastFrame = 0;
        requestAnimationFrame(this.frame);
        return;
      }
      if (this.width !== window.innerWidth || this.height !== window.innerHeight) {
        this.resize();
      }
      const dt = this.lastFrame ? Math.min((timestamp - this.lastFrame) / 1000, .04) : 0;
      this.lastFrame = timestamp;
      if (this.stateManager.is(GAME_STATE.PLAYING) || timestamp - this.lastDrawTime >= 16) {
        this.update(dt);
        this.draw(timestamp / 1000);
        this.lastDrawTime = timestamp;
      }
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

      if (!this.stateManager.is(GAME_STATE.PLAYING)) return;
      this.hudSignalClock -= dt;
      if (this.hudSignalClock <= 0) {
        this.hudSignalClock = .1;
        this.updateHudSignals();
      }

      let particleCount = 0;
      for (const particle of this.particles) {
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        particle.vy += 24 * dt;
        particle.life -= dt;
        if (particle.life > 0) {
          this.particles[particleCount++] = particle;
        }
      }
      this.particles.length = particleCount;
      if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 2.8);

      this.elapsed += dt;
      this.timeLeft -= dt;
      this.updateMovingPlatforms(dt);
      this.updateBlocks(dt);
      this.updatePlayer(dt);
      this.player.invulnerable = Math.max(0, this.player.invulnerable - dt);
      this.updateThermalCracks(dt);
      if (!this.stateManager.is(GAME_STATE.PLAYING)) return;
      this.updateSiphon(dt);
      if (this.gateUnlocking || this.gateClosing) this.updateGate(dt);
      if (this.gateOpen) this.updateGateWindow(dt);
      if (this.gateOpen && this.isPlayerAtExitGate()) {
        this.completeLevel();
        return;
      }
      if (!this.stateManager.is(GAME_STATE.PLAYING)) return;

      this.spawnClock -= dt;
      if (this.spawnClock <= 0) {
        this.spawnItem();
        const level = this.currentLevel();
        this.spawnClock = Math.max(level.spawnMinimum, level.spawnBase - this.elapsed * .004) + Math.random() * level.spawnJitter;
      }

      let activeItemCount = 0;
      for (const item of this.items) {
        item.y += item.speed * dt;
        item.rotation += item.spin * dt;
        if (this.intersectsPlayer(item)) {
          item.caught = true;
          if (this.player.invulnerable <= 0) {
            this.lives -= 1;
            this.flash = 1;
            this.player.invulnerable = this.currentLevel().hitInvulnerability || 1.15;
            this.player.vx = item.x < this.player.x + this.player.width / 2 ? 220 : -220;
            this.player.vy = -320;
            this.player.grounded = false;
            this.player.coyoteTime = 0;
            this.burst(item.x, item.y, "#e07b43", 15);
            if (this.lives <= 0) {
              this.updateHud();
              this.stateManager.transition(GAME_STATE.GAME_OVER);
              break;
            }
          }
          this.updateHud();
          item.caught = true;
        }
        if (!item.caught && (this.resolveBlockHazardCollision(item) || this.resolveGroundCollision(item))) {
          item.caught = true;
        }
        if (!item.caught) {
          this.items[activeItemCount++] = item;
        }
      }
      this.items.length = activeItemCount;
      if (this.timeLeft <= 0 && this.stateManager.is(GAME_STATE.PLAYING)) {
        this.timeLeft = 0;
        this.updateHud();
        this.stateManager.transition(GAME_STATE.GAME_OVER);
      } else if (Math.floor(this.timeLeft) !== Math.floor(this.timeLeft + dt)) {
        this.updateHud();
      }
    }

    updateMovingPlatforms(dt) {
      for (const platform of this.environment.platforms) {
        if (!platform.moving) continue;
        const previousX = platform.x;
        if (!this.hiddenMechanismActive) {
          platform.x = platform.baseX + Math.sin(this.elapsed * .72 + platform.phase) * platform.moveRange;
        } else {
          platform.x = platform.baseX;
        }
        const dx = platform.x - previousX;
        if (dx === 0) continue;
        const playerOnPlatform = this.player.grounded &&
          this.player.y + this.player.height >= platform.y - 2 &&
          this.player.y + this.player.height <= platform.y + 8 &&
          this.player.x + this.player.width > platform.x &&
          this.player.x < platform.x + platform.width;
        if (playerOnPlatform) this.player.x = this.clamp(this.player.x + dx, this.environment.left, this.environment.right - this.player.width);
        for (const block of this.blocks) {
          const blockOnPlatform = block.y + block.height >= platform.y - 2 &&
            block.y + block.height <= platform.y + 8 &&
            block.x + block.width > previousX &&
            block.x < previousX + platform.width;
          if (blockOnPlatform) block.x = this.clamp(block.x + dx, this.environment.left, this.environment.right - block.width);
        }
      }

      for (const mechanism of this.hiddenMechanisms) {
        const dx = this.player.x + this.player.width / 2 - mechanism.x;
        const dy = this.player.y + this.player.height / 2 - mechanism.y;
        mechanism.revealed = Math.hypot(dx, dy) <= mechanism.radius;
      }
    }

    toggleHiddenMechanism() {
      const mechanism = this.hiddenMechanisms.find((item) => item.revealed);
      if (!mechanism) {
        this.valveNotice = "NO CONCEALED MECHANISM WITHIN REACH";
        this.valveNoticeTime = 1.2;
        return;
      }
      mechanism.active = !mechanism.active;
      this.hiddenMechanismActive = mechanism.active;
      this.valveNotice = mechanism.active
        ? "HIDDEN AQUEDUCT DISCOVERED · MOVING PLATFORMS LOCKED"
        : "HIDDEN AQUEDUCT SEAL RELEASED · PLATFORMS RESUME";
      this.noticeTone = mechanism.active ? "valid" : "";
      this.valveNoticeTime = 2.2;
      this.burst(mechanism.x, mechanism.y, mechanism.active ? "#91d0a6" : "#cf9c69", 12);
      this.playGateTone(mechanism.active ? "connect" : "valve");
      this.updateHud();
    }

    isNearSiphonValve() {
      const { valve } = this.environment.siphon;
      const playerX = this.player.x + this.player.width / 2;
      const playerY = this.player.y + this.player.height / 2;
      return Math.hypot(playerX - valve.x, playerY - valve.y) <= valve.radius;
    }

    getGateWindowDuration() {
      return this.currentLevel().gateWindow + this.optionalGateBonus;
    }

    toggleSiphonValve() {
      if (this.gateUnlocking || this.gateClosing) return;
      if (!this.isNearSiphonValve()) {
        this.valveNotice = "MOVE CLOSER TO THE BRONZE VALVE";
        this.valveNoticeTime = 1.6;
        return;
      }
      if (!this.gateOpen && !this.gateWindowExpired && !this.valveOpen && this.isWaterBalanced()) {
        this.beginGateUnlock();
        return;
      }
      if (this.valveOpen) {
        this.valveOpen = false;
        this.drainOpen = false;
        this.playGateTone("valve");
        if (this.isWaterBalanced()) {
          this.updateHud();
          this.beginGateUnlock();
          return;
        }
        this.valveNotice = this.isOverTransferred()
          ? "IMBALANCED · HOLD Q TO RETURN WATER"
          : "NODES NOT BALANCED · KEEP FILLING";
        this.valveNoticeTime = 1.6;
        this.updateHud();
        return;
      }
      if (this.isOverTransferred() && !this.currentLevel().hasReserveNode) {
        this.valveNotice = "IMBALANCED · HOLD Q TO RETURN WATER";
        this.valveNoticeTime = 1.6;
        return;
      }
      if (this.sourceWater <= 0) {
        this.valveNotice = "THE SOURCE IS EMPTY";
        this.valveNoticeTime = 1.6;
        return;
      }
      this.valveOpen = true;
      this.drainOpen = false;
      this.playGateTone("valve");
      this.valveNotice = this.currentLevel().hasReserveNode
        ? "VALVE 1 OPEN · SOURCE → RESERVE"
        : "SIPHON OPEN · FILLING RECEIVER";
      this.valveNoticeTime = 1.6;
      this.updateHud();
    }

    startSiphonDrain() {
      if (this.gateUnlocking || this.gateClosing) return;
      if (!this.isNearSiphonValve()) {
        this.valveNotice = "MOVE CLOSER TO THE BRONZE VALVE";
        this.valveNoticeTime = 1.6;
        return;
      }
      if (!this.gateOpen && !this.gateWindowExpired && !this.valveOpen && this.isPuzzleReady()) {
        this.beginGateUnlock();
        return;
      }
      const level = this.currentLevel();
      const emptySource = level.hasReserveNode ? this.reserveWater <= 0 : this.water <= 0;
      if (emptySource) {
        this.valveNotice = level.hasReserveNode ? "RESERVE NODE IS EMPTY" : "THE RECEIVING VESSEL IS EMPTY";
        this.valveNoticeTime = 1.6;
        return;
      }
      this.valveOpen = true;
      this.drainOpen = true;
      this.playGateTone("valve");
      this.valveNotice = level.hasReserveNode
        ? "RETURNING RESERVE → SOURCE · RELEASE Q TO STOP"
        : "RETURNING WATER · RELEASE Q TO STOP";
      this.valveNoticeTime = 1.6;
      this.updateHud();
    }

    stopSiphonDrain() {
      this.valveOpen = false;
      this.drainOpen = false;
      this.playGateTone("valve");
      if (this.isWaterBalanced()) {
        this.updateHud();
        this.beginGateUnlock();
      } else {
        this.updateHud();
      }
    }

    waterStatus(water, target) {
      const tolerance = this.currentLevel().balanceTolerance;
      if (water < target - tolerance) return "low";
      if (water > target + tolerance) return "excessive";
      return "correct";
    }

    isWaterBalanced() {
      const level = this.currentLevel();
      const sourceOk = this.waterStatus(this.sourceWater, level.sourceTargetWater) === "correct";
      const receiverOk = this.waterStatus(this.water, level.targetWater) === "correct";
      if (!level.hasReserveNode) return sourceOk && receiverOk;
      return sourceOk && receiverOk && this.waterStatus(this.reserveWater, level.reserveTargetWater) === "correct";
    }

    isOverTransferred() {
      const level = this.currentLevel();
      return this.water > level.targetWater + level.balanceTolerance ||
        this.sourceWater < level.sourceTargetWater - level.balanceTolerance;
    }

    isPolarityMatched() {
      return this.currentLevel().requiredBlockConnections.every((requirement) =>
        this.blockConnections.some((connection) =>
          (connection.aId === requirement.a && connection.bId === requirement.b) ||
          (connection.aId === requirement.b && connection.bId === requirement.a)
        )
      );
    }

    isPuzzleReady() {
      return this.isPolarityMatched() &&
        !this.valveOpen && !this.drainOpen &&
        !this.valve2Open && !this.drain2Open &&
        this.isWaterBalanced();
    }

    toggleValve2() {
      const level = this.currentLevel();
      if (!level.hasReserveNode || this.gateUnlocking || this.gateClosing) return;
      if (!this.isNearSiphonValve()) {
        this.valveNotice = "MOVE CLOSER TO THE BRONZE VALVES";
        this.valveNoticeTime = 1.6;
        return;
      }
      if (this.valve2Open) {
        this.valve2Open = false;
        this.drain2Open = false;
        this.playGateTone("valve");
        this.valveNotice = "VALVE 2 CLOSED";
        this.valveNoticeTime = 1.2;
        this.updateHud();
        return;
      }
      if (this.reserveWater <= 0) {
        this.valveNotice = "RESERVE NODE IS EMPTY · USE E TO FILL RESERVE";
        this.valveNoticeTime = 1.6;
        return;
      }
      this.valve2Open = true;
      this.drain2Open = false;
      this.playGateTone("valve");
      this.valveNotice = "VALVE 2 OPEN · RESERVE → RECEIVER";
      this.valveNoticeTime = 1.6;
      this.updateHud();
    }

    startValve2Drain() {
      const level = this.currentLevel();
      if (!level.hasReserveNode || this.gateUnlocking || this.gateClosing) return;
      if (!this.isNearSiphonValve()) {
        this.valveNotice = "MOVE CLOSER TO THE BRONZE VALVES";
        this.valveNoticeTime = 1.6;
        return;
      }
      if (this.water <= 0) {
        this.valveNotice = "RECEIVER NODE IS EMPTY";
        this.valveNoticeTime = 1.6;
        return;
      }
      this.valve2Open = true;
      this.drain2Open = true;
      this.playGateTone("valve");
      this.valveNotice = "RETURNING RECEIVER → RESERVE · RELEASE T TO STOP";
      this.valveNoticeTime = 1.6;
      this.updateHud();
    }

    stopValve2Drain() {
      this.valve2Open = false;
      this.drain2Open = false;
      this.playGateTone("valve");
      this.updateHud();
    }

    updateSiphon(dt) {
      this.updateValveHint(dt);
      const level = this.currentLevel();
      let changed = false;

      if (this.valveOpen) {
        if (level.hasReserveNode) {
          const transferred = this.drainOpen
            ? Math.min(level.flowRate * dt, this.reserveWater, level.sourceCapacity - this.sourceWater)
            : Math.min(level.flowRate * dt, this.sourceWater, level.sourceCapacity - this.reserveWater);
          if (transferred <= 0) {
            if (this.drainOpen) this.stopSiphonDrain();
            else this.valveOpen = false;
          } else {
            this.reserveWater = this.clamp(this.reserveWater + (this.drainOpen ? -transferred : transferred), 0, level.sourceCapacity);
            this.sourceWater = this.clamp(this.sourceWater + (this.drainOpen ? transferred : -transferred), 0, level.sourceCapacity);
            changed = true;
          }
        } else {
          const transferred = this.drainOpen
            ? Math.min(level.flowRate * dt, this.water, level.sourceCapacity - this.sourceWater)
            : Math.min(level.flowRate * dt, this.sourceWater, level.sourceCapacity - this.water);
          if (transferred <= 0) {
            if (this.drainOpen) this.stopSiphonDrain();
            else this.valveOpen = false;
          } else {
            this.water = this.clamp(this.water + (this.drainOpen ? -transferred : transferred), 0, level.sourceCapacity);
            this.sourceWater = this.clamp(this.sourceWater + (this.drainOpen ? transferred : -transferred), 0, level.sourceCapacity);
            changed = true;
          }
        }
      }

      if (level.hasReserveNode && this.valve2Open) {
        const transferred = this.drain2Open
          ? Math.min(level.flowRate * dt, this.water, level.sourceCapacity - this.reserveWater)
          : Math.min(level.flowRate * dt, this.reserveWater, level.sourceCapacity - this.water);
        if (transferred <= 0) {
          if (this.drain2Open) this.stopValve2Drain();
          else this.valve2Open = false;
        } else {
          this.water = this.clamp(this.water + (this.drain2Open ? -transferred : transferred), 0, level.sourceCapacity);
          this.reserveWater = this.clamp(this.reserveWater + (this.drain2Open ? transferred : -transferred), 0, level.sourceCapacity);
          changed = true;
        }
      }

      if (changed) {
        this.updateHud();
        this.waterDripClock += dt;
        if (this.waterDripClock >= .42) {
          this.waterDripClock %= .42;
          this.playGateTone("drip");
        }
      } else {
        this.waterDripClock = 0;
      }
      this.updateOptionalChallenge(dt);
      if (this.gateWindowExpired && !this.isWaterBalanced()) this.gateWindowExpired = false;
      if (this.gateOpen && (!this.isWaterBalanced() || !this.isPolarityMatched())) {
        this.closeGate("WATER OR BRIDGE SHIFTED · GATE SEALED");
        this.gateWindowExpired = false;
      }
      if (!this.gateWindowExpired && this.isPuzzleReady()) this.beginGateUnlock();
      this.updateObjectiveAndGuide();
    }

    updateOptionalChallenge(dt) {
      const challenge = this.currentLevel().optionalChallenge;
      if (!challenge || this.optionalChallengeComplete ||
          this.gateUnlocking || this.gateOpen || this.gateClosing) return;
      const valvesClosed = !this.valveOpen && !this.drainOpen && !this.valve2Open && !this.drain2Open;
      const reserveStable = this.waterStatus(this.reserveWater, challenge.reserveTarget) === "correct";
      if (!valvesClosed || !reserveStable) {
        this.optionalChallengeProgress = 0;
        return;
      }
      this.optionalChallengeProgress = Math.min(challenge.holdDuration, this.optionalChallengeProgress + dt);
      if (this.optionalChallengeProgress < challenge.holdDuration) return;

      this.optionalChallengeComplete = true;
      this.optionalGateBonus = challenge.gateBonus;
      this.valveNotice = `COOLANT CHALLENGE COMPLETE · +${challenge.gateBonus}s GATE WINDOW`;
      this.noticeTone = "valid";
      this.valveNoticeTime = 2.4;
      const [firstValve] = this.getSiphonValvePositions();
      this.burst(firstValve.x, firstValve.y, "#91d0a6", 14);
      this.playGateTone("open");
    }

    beginGateUnlock() {
      if (!this.stateManager.is(GAME_STATE.PLAYING) || this.timeLeft <= 0 ||
          this.gateUnlocking || this.gateClosing || this.gateOpen ||
          this.gateWindowExpired || !this.isPuzzleReady()) return;
      this.gateUnlocking = true;
      this.gateAnimationTime = 0;
      this.valveOpen = false;
      this.drainOpen = false;
      this.valve2Open = false;
      this.drain2Open = false;
      this.valveNotice = "PUZZLE VERIFIED · EXIT GATE OPENING";
      this.noticeTone = "valid";
      this.valveNoticeTime = GATE_OPEN_DURATION;
      this.ui.status.textContent = this.valveNotice;
      this.updateHud();
    }

    updateGate(dt) {
      if (this.gateClosing) {
        this.gateAnimationTime = Math.min(GATE_CLOSE_DURATION, this.gateAnimationTime + dt);
        if (this.gateAnimationTime >= GATE_CLOSE_DURATION) {
          this.gateClosing = false;
          this.gateAnimationTime = 0;
        }
        return;
      }
      if (!this.gateUnlocking) return;
      if (!this.isWaterBalanced() || !this.isPolarityMatched()) {
        this.closeGate("BALANCE LOST · GATE SEALED");
        return;
      }
      this.gateAnimationTime = Math.min(GATE_OPEN_DURATION, this.gateAnimationTime + dt);
      if (this.gateAnimationTime >= GATE_OPEN_DURATION) {
        this.gateUnlocking = false;
        this.gateOpen = true;
        this.gateWindowTimeLeft = this.getGateWindowDuration();
        this.gateDisplayedTenths = Math.ceil(this.gateWindowTimeLeft * 10);
        this.gateLastCountdownSecond = Math.ceil(this.gateWindowTimeLeft);
        this.playGateTone("open");
        this.valveNotice = "EXIT GATE OPEN · WALK TO THE CENTER GATE";
        this.valveNoticeTime = 2.4;
        const gate = this.getExitGateBounds();
        this.burst(gate.x + gate.width / 2, gate.y + gate.height / 2, "#91d0a6", 18);
        this.updateHud();
      }
    }

    updateGateWindow(dt) {
      if (!this.isWaterBalanced() || !this.isPolarityMatched()) {
        this.closeGate("WATER OR BRIDGE SHIFTED · GATE SEALED");
        this.gateWindowExpired = false;
        return;
      }
      this.gateWindowTimeLeft = Math.max(0, this.gateWindowTimeLeft - dt);
      const tenths = Math.ceil(this.gateWindowTimeLeft * 10);
      if (tenths !== this.gateDisplayedTenths) {
        this.gateDisplayedTenths = tenths;
        this.ui.gateWindow.textContent = this.gateWindowTimeLeft.toFixed(1);
        this.ui.gateWindowStat.dataset.state = this.gateWindowTimeLeft <= 3 ? "urgent" : "active";
      }
      const seconds = Math.ceil(this.gateWindowTimeLeft);
      if (seconds !== this.gateLastCountdownSecond && seconds <= 3 && seconds > 0) {
        this.playGateTone("tick");
      }
      this.gateLastCountdownSecond = seconds;
      if (this.gateWindowTimeLeft <= 0) {
        this.gateWindowExpired = true;
        this.closeGate("WINDOW EXPIRED · CHANGE AND REBALANCE WATER");
      }
    }

    closeGate(notice) {
      if (!this.gateOpen && !this.gateUnlocking) return;
      const wasOpen = this.gateOpen;
      this.gateOpen = false;
      this.gateUnlocking = false;
      this.gateClosing = true;
      this.gateAnimationTime = 0;
      this.gateWindowTimeLeft = 0;
      this.gateDisplayedTenths = -1;
      if (wasOpen) this.playGateTone("close");
      if (notice) {
        this.valveNotice = notice;
        this.noticeTone = "error";
        this.valveNoticeTime = 2.2;
      }
      this.updateHud();
    }

    initializeAudio() {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass || this.audioContext) return;
      try {
        this.audioContext = new AudioContextClass();
        this.audioMaster = this.audioContext.createGain();
        this.audioEffects = this.audioContext.createGain();
        this.audioAmbience = this.audioContext.createGain();
        this.audioMusic = this.audioContext.createGain();
        this.audioEffects.connect(this.audioMaster);
        this.audioAmbience.connect(this.audioMaster);
        this.audioMusic.connect(this.audioMaster);
        this.audioMaster.connect(this.audioContext.destination);
        this.createFurnaceAmbience();
        this.updateAudioMix();
        if (this.audioContext.state === "suspended") {
          this.audioContext.resume().catch((error) => console.warn("Gate audio could not be started.", error));
        }
      } catch (error) {
        this.audioContext = null;
        this.audioMaster = null;
        this.audioEffects = null;
        this.audioAmbience = null;
        console.warn("Game audio is unavailable in this browser.", error);
      }
    }

    createFurnaceAmbience() {
      if (!this.audioContext || !this.audioAmbience) return;
      const sampleCount = this.audioContext.sampleRate * 2;
      const buffer = this.audioContext.createBuffer(1, sampleCount, this.audioContext.sampleRate);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i += 1) channel[i] = Math.random() * 2 - 1;
      const noise = this.audioContext.createBufferSource();
      const filter = this.audioContext.createBiquadFilter();
      const noiseGain = this.audioContext.createGain();
      noise.buffer = buffer;
      noise.loop = true;
      filter.type = "lowpass";
      filter.frequency.value = 230;
      noiseGain.gain.value = .55;
      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(this.audioAmbience);
      noise.start();

      const rumble = this.audioContext.createOscillator();
      const rumbleGain = this.audioContext.createGain();
      rumble.type = "sine";
      rumble.frequency.value = 48;
      rumbleGain.gain.value = .12;
      rumble.connect(rumbleGain);
      rumbleGain.connect(this.audioAmbience);
      rumble.start();

      const drone = this.audioContext.createOscillator();
      const droneGain = this.audioContext.createGain();
      drone.type = "triangle";
      drone.frequency.value = 65.41;
      droneGain.gain.value = .08;
      drone.connect(droneGain);
      droneGain.connect(this.audioMusic);
      drone.start();

      const overtone = this.audioContext.createOscillator();
      const overtoneGain = this.audioContext.createGain();
      overtone.type = "sine";
      overtone.frequency.value = 98;
      overtoneGain.gain.value = .035;
      overtone.connect(overtoneGain);
      overtoneGain.connect(this.audioMusic);
      overtone.start();
    }

    updateAudioMix() {
      if (!this.audioContext || !this.audioMaster || !this.audioEffects || !this.audioAmbience || !this.audioMusic) return;
      const now = this.audioContext.currentTime;
      this.audioMaster.gain.setTargetAtTime(this.soundMuted ? 0 : 1, now, .025);
      this.audioEffects.gain.setTargetAtTime(this.soundEffectsVolume, now, .025);
      this.audioAmbience.gain.setTargetAtTime(this.ambienceVolume, now, .08);
      this.audioMusic.gain.setTargetAtTime(this.musicVolume, now, .08);
    }

    updateSoundControl() {
      this.ui.soundToggle.setAttribute("aria-pressed", String(this.soundMuted));
      this.ui.soundToggle.setAttribute("aria-label", this.soundMuted ? "Unmute sound" : "Mute sound");
      this.ui.soundToggle.textContent = this.soundMuted ? "×" : "♫";
      this.ui.soundVolumeValue.value = `${Math.round(this.soundEffectsVolume * 100)}%`;
      this.ui.ambienceVolumeValue.value = `${Math.round(this.ambienceVolume * 100)}%`;
      this.ui.musicVolumeValue.value = `${Math.round(this.musicVolume * 100)}%`;
    }

    playGateTone(kind) {
      if (!this.audioContext || !this.audioEffects || this.soundMuted) return;
      const notes = kind === "open" ? [523.25, 659.25, 783.99]
        : kind === "tick" ? [587.33]
          : kind === "valve" ? [440, 523.25]
            : kind === "connect" ? [659.25, 783.99, 987.77]
              : kind === "drip" ? [880 - (this.soundSequence++ % 4) * 55]
                : kind === "warning" ? [740, 740]
                  : kind === "crack" ? [116, 92]
                    : [392, 261.63];
      const now = this.audioContext.currentTime;
      notes.forEach((frequency, index) => {
        const oscillator = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();
        const start = now + index * (kind === "warning" ? .09 : .11);
        oscillator.type = kind === "crack" ? "triangle" : "sine";
        oscillator.frequency.setValueAtTime(frequency, start);
        if (kind === "drip") oscillator.frequency.exponentialRampToValueAtTime(Math.max(120, frequency * .56), start + .11);
        if (kind === "crack") oscillator.frequency.exponentialRampToValueAtTime(Math.max(45, frequency * .62), start + .22);
        gain.gain.setValueAtTime(.0001, start);
        const peak = kind === "tick" || kind === "valve" || kind === "warning" || kind === "drip" ? .025 : .045;
        const duration = kind === "crack" ? .28 : kind === "drip" ? .14 : .18;
        gain.gain.exponentialRampToValueAtTime(peak, start + .018);
        gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
        oscillator.connect(gain);
        gain.connect(this.audioEffects);
        oscillator.start(start);
        oscillator.stop(start + duration + .01);
      });
    }

    completeLevel() {
      if (!this.stateManager.is(GAME_STATE.PLAYING) || !this.gateOpen) return;
      const gate = this.getExitGateBounds();
      this.burst(gate.x + gate.width / 2, gate.y + gate.height * .6, "#b9e3c2", 24);
      this.recordLevelCompletion();
      this.unlockNextLevel();
      this.updateHud();
      this.stateManager.transition(GAME_STATE.LEVEL_COMPLETE);
    }

    updateValveHint(dt) {
      const selected = this.getSelectedBlock();
      let tone = "";
      if (this.valveNoticeTime > 0) {
        this.valveNoticeTime = Math.max(0, this.valveNoticeTime - dt);
        this.ui.status.textContent = this.valveNotice;
        tone = this.noticeTone;
      } else if (this.draggingBlockId !== null && selected) {
        const sign = selected.polarity === POLARITY.POSITIVE ? "+" : "−";
        this.ui.status.textContent = `MOVING ${selected.polarity.toUpperCase()} (${sign}) BLOCK · RELEASE TO PLACE`;
      } else if (this.gateOpen) {
        this.ui.status.textContent = `GATE WINDOW · ${Math.ceil(this.gateWindowTimeLeft)}s · REACH THE CENTER`;
        tone = "valid";
      } else if (this.gateUnlocking) {
        this.ui.status.textContent = "PUZZLE VERIFIED · EXIT GATE OPENING";
        tone = "valid";
      } else if (this.invalidPairLinks.length > 0) {
        const invalid = this.invalidPairLinks[0];
        this.ui.status.textContent = invalid.reason === "same-polarity"
          ? "INVALID LINK · SAME POLARITY CANNOT FORM A BRIDGE"
          : invalid.reason === "wrong-zone"
            ? "RIGHT PAIR · WRONG BAY · PLACE IT IN ITS MARKED ZONE"
            : "WRONG BLOCKS · MATCH THE NUMBERED PAIR";
        tone = "error";
      } else {
        const warningCrack = this.thermalCracks
          .filter((crack) => crack.state === "warning")
          .sort((a, b) => a.timer - b.timer)[0];
        const hidden = this.hiddenMechanisms.find((mechanism) => mechanism.revealed);
        if (hidden) {
          this.ui.status.textContent = hidden.active
            ? "HIDDEN AQUEDUCT ACTIVE · PRESS C TO RELEASE THE SEAL"
            : "CONCEALED GLYPH FOUND · PRESS C TO LOCK MOVING PLATFORMS";
          tone = "valid";
        } else if (warningCrack) {
          const pattern = THERMAL_CRACK_PATTERNS[warningCrack.patternIndex];
          this.ui.status.textContent = `⚠ ${pattern.name} CRACK IN ${Math.max(0, warningCrack.timer).toFixed(1)}s · MOVE EXPOSED BLOCKS`;
          tone = "error";
        } else if (this.hoveredBlockId !== null && !selected) {
          const hovered = this.blocks.find((block) => block.id === this.hoveredBlockId);
          if (hovered) {
            this.ui.status.textContent = this.isNearBlock(hovered)
              ? `CLICK OR DRAG BLOCK #${hovered.id} TO PICK IT UP`
              : `MOVE CLOSER TO PICK UP BLOCK #${hovered.id}`;
          }
        } else if (this.isNearSiphonValve()) {
          const nearestValve = this.getNearestSiphonValve();
          if (this.currentLevel().hasReserveNode && nearestValve.id === 2) {
            this.ui.status.textContent = this.valve2Open
              ? this.drain2Open ? "V2 RETURNING · RELEASE T OR RIGHT-CLICK TO STOP" : "V2 OPEN · PRESS R OR CLICK TO CLOSE"
              : "V2 · PRESS R OR CLICK TO SEND RESERVE → RECEIVER · HOLD T / RIGHT-CLICK TO RETURN";
          } else {
            this.ui.status.textContent = this.valveOpen
              ? this.drainOpen
                ? this.isWaterBalanced() ? "IN TARGET · RELEASE Q TO LOCK BALANCE" : "RELEASING Q STOPS RETURN FLOW"
                : this.isWaterBalanced() ? "IN TARGET · PRESS E TO CLOSE VALVE"
                  : this.isOverTransferred() ? "OVERFILLED · PRESS E THEN HOLD Q TO RETURN" : "PRESS E OR CLICK TO STOP SOURCE → RESERVE FLOW"
              : this.isOverTransferred() ? "HOLD Q OR RIGHT-CLICK TO RETURN WATER TO SOURCE"
                : this.currentLevel().hasReserveNode
                  ? "V1 · PRESS E OR CLICK TO TRANSFER SOURCE → RESERVE · HOLD Q / RIGHT-CLICK TO RETURN"
                  : "PRESS E OR CLICK TO TRANSFER WATER · HOLD Q / RIGHT-CLICK TO RETURN";
          }
      } else if (selected && !this.valveOpen) {
        this.ui.status.textContent = this.isNearBlock(selected)
          ? this.getBlockSelectionPrompt(selected)
          : `MOVE CLOSER TO BLOCK #${selected.id}`;
      } else if (this.valveOpen) {
        this.ui.status.textContent = this.isWaterBalanced()
          ? `IN TARGET (${Math.floor(this.water)}%) · RETURN TO VALVE & PRESS E`
          : `SIPHON OPEN · RECEIVER ${Math.floor(this.water)}%`;
      } else if (!this.isPolarityMatched() && this.isWaterBalanced()) {
        this.ui.status.textContent = `BUILD THE NUMBERED BRIDGE ROUTE (${this.pairedCount}/${this.currentLevel().requiredPairs}) TO OPEN GATE`;
      } else {
        this.ui.status.textContent = "WALK RIGHT TO THE BRONZE VALVE";
      }
      }
      this.ui.status.dataset.state = tone;
    }

    updatePlayer(dt) {
      const player = this.player;
      const blockUsingArrows = this.shiftPressed && this.selectedBlockId !== null;
      const movingLeft = this.keys.has("a") || (!blockUsingArrows && this.keys.has("arrowleft"));
      const movingRight = this.keys.has("d") || (!blockUsingArrows && this.keys.has("arrowright"));
      const direction = (movingRight ? 1 : 0) - (movingLeft ? 1 : 0);

      if (direction !== 0) {
        player.vx += direction * 1900 * dt;
        player.vx = this.clamp(player.vx, -300, 300);
        player.facing = direction;
      } else {
        player.vx *= Math.exp(-10 * dt);
        if (Math.abs(player.vx) < 5) player.vx = 0;
      }

      player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);
      player.coyoteTime = player.grounded ? .12 : Math.max(0, player.coyoteTime - dt);
      if (player.jumpBuffer > 0 && player.coyoteTime > 0) {
        player.vy = -980;
        player.grounded = false;
        player.coyoteTime = 0;
        player.jumpBuffer = 0;
      }

      const stableBridges = this.bridges.filter((b) => {
        const a = this.blocks.find((block) => block.id === b.aId);
        const other = this.blocks.find((block) => block.id === b.bId);
        return b.stable && b.progress >= .85 && a && other &&
          a.scorchTime <= 0 && other.scorchTime <= 0;
      });
      const solidBlocks = this.blocks.filter((block) => block.scorchTime <= 0);
      const previousX = player.x;
      player.x += player.vx * dt;
      for (const solid of [...this.environment.platforms, ...solidBlocks, ...stableBridges]) {
        const isBlock = Boolean(solid.polarity);
        const yPad = isBlock ? 2 : 0;
        const overlapsY = player.y < solid.y + solid.height - yPad && player.y + player.height > solid.y + yPad;
        if (!overlapsY || player.x + player.width <= solid.x || player.x >= solid.x + solid.width) continue;
        if (player.vx > 0 && previousX + player.width <= solid.x + 2) {
          player.x = solid.x - player.width;
          player.vx = 0;
        } else if (player.vx < 0 && previousX >= solid.x + solid.width - 2) {
          player.x = solid.x + solid.width;
          player.vx = 0;
        }
      }
      player.x = this.clamp(player.x, this.environment.left, this.environment.right - player.width);

      const previousY = player.y;
      const previousBottom = previousY + player.height;
      player.vy = Math.min(1000, player.vy + 1700 * dt);
      player.y += player.vy * dt;
      player.grounded = false;

      if (player.vy >= 0) {
        let landing = null;
        for (const solid of [...this.environment.platforms, ...solidBlocks, ...stableBridges]) {
          const overlapsX = player.x + player.width > solid.x + 2 && player.x < solid.x + solid.width - 2;
          const crossedTop = previousBottom <= solid.y + 4 && player.y + player.height >= solid.y;
          if (overlapsX && crossedTop && (!landing || solid.y < landing.y)) landing = solid;
        }
        if (landing) {
          player.y = landing.y - player.height;
          player.vy = 0;
          player.grounded = true;
        } else if (player.y + player.height >= this.environment.groundY) {
          player.y = this.environment.groundY - player.height;
          player.vy = 0;
          player.grounded = true;
        }
      } else {
        for (const block of this.blocks) {
          const overlapsX = player.x + player.width > block.x + 2 && player.x < block.x + block.width - 2;
          const crossedBottom = previousY >= block.y + block.height - 4 && player.y < block.y + block.height;
          if (overlapsX && crossedBottom) {
            player.y = block.y + block.height;
            player.vy = 0;
          }
        }
      }

      player.state = !player.grounded ? "jumping" : Math.abs(player.vx) > 18 ? "walking" : "idle";
      player.animationTime += dt * (player.state === "walking" ? 12 : player.state === "idle" ? 2 : 5);
    }

    spawnLevelBlocks() {
      const size = this.width < 560 ? 38 : BLOCK_SIZE;
      const groundY = this.environment.groundY;
      const leftShelf = this.environment.platforms.find((p) => p.side === "left" && p.y > this.height * .5)
        || this.environment.platforms[2];
      const blocks = [];
      let nextId = 1;
      const addBlock = (polarity, x, y) => {
        blocks.push({
          id: nextId++,
          polarity,
          x: this.clamp(x, this.environment.left, this.environment.right - size),
          y: this.clamp(y, 108, groundY - size),
          width: size,
          height: size,
          vx: 0,
          vy: 0,
          grounded: true,
          pairedWithId: null,
          pairError: false,
          heatExposure: 0,
          scorchTime: 0
        });
      };

      if (this.levelIndex === 0) {
        const shelfX = leftShelf ? leftShelf.x + Math.max(8, (leftShelf.width - size) / 2) : this.environment.left + 12;
        const shelfY = leftShelf ? leftShelf.y - size : groundY - size * 2 - 40;
        addBlock(POLARITY.POSITIVE, this.environment.left + 12, groundY - size);
        addBlock(POLARITY.NEGATIVE, shelfX, shelfY);
      } else {
        const polarities = [
          POLARITY.POSITIVE,
          POLARITY.NEGATIVE,
          POLARITY.NEGATIVE,
          POLARITY.POSITIVE,
          POLARITY.POSITIVE,
          POLARITY.NEGATIVE,
          POLARITY.NEGATIVE,
          POLARITY.POSITIVE
        ];
        for (const requirement of this.currentLevel().requiredBlockConnections) {
          const platform = this.getBridgeBay(requirement.bayIndex);
          const gap = Math.max(5, Math.min(20, platform.width - size * 2 - 6));
          addBlock(polarities[requirement.a - 1], platform.x + 3, platform.y - size);
          addBlock(polarities[requirement.b - 1], platform.x + 3 + size + gap, platform.y - size);
        }
      }

      this.blocks = blocks;
      this.validateBlockPuzzle();
    }

    validateBlockPuzzle() {
      const level = this.currentLevel();
      const requirements = level.requiredBlockConnections;
      if (!Array.isArray(requirements) || requirements.length !== level.requiredPairs) {
        throw new Error(`Invalid polarity puzzle configuration for ${level.name}.`);
      }
      const usedBlocks = new Set();
      for (const requirement of requirements) {
        const a = this.blocks.find((block) => block.id === requirement.a);
        const b = this.blocks.find((block) => block.id === requirement.b);
        if (!a || !b || a.id === b.id || a.polarity === b.polarity ||
            usedBlocks.has(requirement.a) || usedBlocks.has(requirement.b)) {
          throw new Error(`Invalid required block pair in ${level.name}.`);
        }
        usedBlocks.add(requirement.a);
        usedBlocks.add(requirement.b);
        if (requirement.bayIndex !== null) {
          const platform = this.getBridgeBay(requirement.bayIndex);
          if (!platform || platform.side !== "center" || platform.width < a.width + b.width) {
            throw new Error(`Bridge bay cannot fit its required blocks in ${level.name}.`);
          }
        }
      }
    }

    getRequiredBlockConnection(aId, bId) {
      return this.currentLevel().requiredBlockConnections.find((connection) =>
        (connection.a === aId && connection.b === bId) ||
        (connection.a === bId && connection.b === aId)
      ) || null;
    }

    getBridgeBay(bayIndex) {
      return this.environment.platforms.filter((platform) => platform.side === "center")[bayIndex] || null;
    }

    getBlockMagnetRange() {
      return this.currentLevel().blockMagnetRange || BLOCK_MAGNET_RANGE;
    }

    isPairInsideZone(requirement, a, b, geometry) {
      if (requirement.bayIndex === null) return true;
      const platform = this.getBridgeBay(requirement.bayIndex);
      if (!platform || geometry.orientation !== "horizontal") return false;
      const tolerance = BLOCK_PAIR_TOLERANCE;
      const bothOnPlatform = Math.abs(a.y + a.height - platform.y) <= tolerance &&
        Math.abs(b.y + b.height - platform.y) <= tolerance;
      const withinPlatform = a.x >= platform.x - 1 && b.x >= platform.x - 1 &&
        a.x + a.width <= platform.x + platform.width + 1 &&
        b.x + b.width <= platform.x + platform.width + 1;
      return bothOnPlatform && withinPlatform;
    }

    getCanvasPoint(event) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top
      };
    }

    getSiphonValvePositions() {
      const { source, valve, vessel } = this.environment.siphon;
      if (!this.currentLevel().hasReserveNode) return [{ id: 1, x: valve.x, y: valve.y }];
      const sourceBottom = source.y + 52;
      const vesselTop = vessel.y - vessel.height + 8;
      const reserveY = (sourceBottom + vesselTop) / 2 - 20;
      const reserveHeight = 40;
      return [
        { id: 1, x: valve.x, y: (sourceBottom + reserveY) / 2 },
        { id: 2, x: valve.x, y: (reserveY + reserveHeight + vesselTop) / 2 }
      ];
    }

    getNearestSiphonValve() {
      const playerX = this.player.x + this.player.width / 2;
      const playerY = this.player.y + this.player.height / 2;
      return this.getSiphonValvePositions()
        .map((valve) => ({ ...valve, distance: Math.hypot(playerX - valve.x, playerY - valve.y) }))
        .sort((a, b) => a.distance - b.distance)[0];
    }

    getValveAtPoint(x, y) {
      const hitRadius = 20;
      return this.getSiphonValvePositions().find((valve) =>
        Math.hypot(x - valve.x, y - valve.y) <= hitRadius
      ) || null;
    }

    getBlockAtPoint(x, y) {
      for (let i = this.blocks.length - 1; i >= 0; i -= 1) {
        const block = this.blocks[i];
        if (x >= block.x && x <= block.x + block.width && y >= block.y && y <= block.y + block.height) {
          return block;
        }
      }
      return null;
    }

    getSelectedBlock() {
      if (this.selectedBlockId === null) return null;
      return this.blocks.find((block) => block.id === this.selectedBlockId) || null;
    }

    isNearBlock(block) {
      if (!block) return false;
      const playerX = this.player.x + this.player.width / 2;
      const playerY = this.player.y + this.player.height / 2;
      const blockX = block.x + block.width / 2;
      const blockY = block.y + block.height / 2;
      return Math.hypot(playerX - blockX, playerY - blockY) <= BLOCK_INTERACTION_RANGE;
    }

    getBlockSelectionPrompt(block) {
      const sign = block.polarity === POLARITY.POSITIVE ? "+" : "−";
      const requirement = this.currentLevel().requiredBlockConnections.find((connection) =>
        connection.a === block.id || connection.b === block.id
      );
      const partnerId = requirement
        ? requirement.a === block.id ? requirement.b : requirement.a
        : "—";
      const bay = requirement && requirement.bayIndex !== null
        ? ` · PLACE IN BAY ${this.currentLevel().requiredBlockConnections.indexOf(requirement) + 1}`
        : "";
      return `BLOCK #${block.id} (${sign}) · PAIR WITH #${partnerId}${bay} · DRAG OR IJKL`;
    }

    announceBlockSelection(block) {
      if (!block) return;
      this.valveNotice = this.getBlockSelectionPrompt(block);
      this.valveNoticeTime = 1.8;
    }

    selectBlock(block) {
      if (block && !this.isNearBlock(block)) {
        this.valveNotice = `MOVE CLOSER TO BLOCK #${block.id}`;
        this.valveNoticeTime = 1.4;
        return false;
      }
      this.selectedBlockId = block ? block.id : null;
      if (block) this.announceBlockSelection(block);
      return true;
    }

    deselectBlock() {
      this.selectedBlockId = null;
      this.draggingBlockId = null;
      this.canvas.style.cursor = this.hoveredBlockId ? "grab" : "";
    }

    cycleSelectedBlock(step) {
      const ordered = this.blocks
        .filter((block) => this.isNearBlock(block))
        .sort((a, b) => (a.x - b.x) || (a.y - b.y));
      if (ordered.length === 0) {
        this.valveNotice = "MOVE CLOSER TO A POLARITY BLOCK";
        this.valveNoticeTime = 1.4;
        return;
      }
      const idx = ordered.findIndex((b) => b.id === this.selectedBlockId);
      const nextIdx = idx === -1 ? (step > 0 ? 0 : ordered.length - 1) : (idx + step + ordered.length) % ordered.length;
      this.selectBlock(ordered[nextIdx]);
    }

    selectBlockByIndex(index) {
      if (index < 0 || index >= this.blocks.length) return;
      this.selectBlock(this.blocks[index]);
    }

    selectNearestBlock() {
      if (this.blocks.length === 0) return;
      const px = this.player.x + this.player.width / 2;
      const py = this.player.y + this.player.height / 2;
      let nearest = null;
      let bestDist = Infinity;
      for (const block of this.blocks) {
        const dist = Math.hypot(block.x + block.width / 2 - px, block.y + block.height / 2 - py);
        if (dist <= BLOCK_INTERACTION_RANGE && dist < bestDist) {
          bestDist = dist;
          nearest = block;
        }
      }
      if (nearest) this.selectBlock(nearest);
      else {
        this.valveNotice = "MOVE CLOSER TO A POLARITY BLOCK";
        this.valveNoticeTime = 1.4;
      }
    }

    handlePointerDown(event) {
      if (!this.stateManager.is(GAME_STATE.PLAYING)) return;
      const point = this.getCanvasPoint(event);
      const valve = this.getValveAtPoint(point.x, point.y);
      if (valve) {
        event.preventDefault();
        if (event.button === 2) {
          if (valve.id === 1) this.startSiphonDrain();
          else this.startValve2Drain();
          const draining = valve.id === 1 ? this.drainOpen : this.drain2Open;
          if (draining) {
            this.mouseDrainValve = valve.id;
            this.mouseDrainPointerId = event.pointerId;
            try { this.canvas.setPointerCapture(event.pointerId); } catch {}
          }
        } else if (event.button === 0) {
          if (valve.id === 1) this.toggleSiphonValve();
          else this.toggleValve2();
        }
        return;
      }
      if (event.button !== 0) return;
      const block = this.getBlockAtPoint(point.x, point.y);
      if (!block) {
        this.deselectBlock();
        return;
      }
      if (!this.selectBlock(block)) return;
      this.selectedBlockId = block.id;
      this.draggingBlockId = block.id;
      this.dragOffset.x = point.x - block.x;
      this.dragOffset.y = point.y - block.y;
      this.dragTarget.x = block.x;
      this.dragTarget.y = block.y;
      block.vx = 0;
      block.vy = 0;
      try { this.canvas.setPointerCapture(event.pointerId); } catch {}
      this.canvas.style.cursor = "grabbing";
    }

    handlePointerMove(event) {
      if (!this.stateManager.is(GAME_STATE.PLAYING)) {
        this.hoveredBlockId = null;
        this.canvas.style.cursor = "";
        return;
      }
      const point = this.getCanvasPoint(event);
      const hovered = this.getBlockAtPoint(point.x, point.y);
      const hoveredValve = this.getValveAtPoint(point.x, point.y);
      this.hoveredBlockId = hovered ? hovered.id : null;
      if (this.draggingBlockId !== null) {
        this.dragTarget.x = point.x - this.dragOffset.x;
        this.dragTarget.y = point.y - this.dragOffset.y;
        this.canvas.style.cursor = "grabbing";
      } else if (hoveredValve) {
        this.canvas.style.cursor = this.isNearSiphonValve() ? "pointer" : "not-allowed";
      } else {
        this.canvas.style.cursor = hovered ? this.isNearBlock(hovered) ? "grab" : "not-allowed" : "";
      }
    }

    handlePointerUp(event) {
      if (this.mouseDrainValve !== null &&
          (!event || event.pointerId === this.mouseDrainPointerId)) {
        this.stopPointerDrain();
      }
      if (this.draggingBlockId === null) return;
      const dragged = this.blocks.find((b) => b.id === this.draggingBlockId) || null;
      this.draggingBlockId = null;
      try {
        if (event && typeof event.pointerId === "number" && this.canvas.hasPointerCapture?.(event.pointerId)) {
          this.canvas.releasePointerCapture(event.pointerId);
        }
      } catch {}
      this.canvas.style.cursor = this.hoveredBlockId ? "grab" : "";
      if (dragged) {
        this.trySnapBlockPair(dragged);
        this.evaluatePolarityConnections(true);
      }
    }

    stopPointerDrain() {
      const valve = this.mouseDrainValve;
      this.mouseDrainValve = null;
      this.mouseDrainPointerId = null;
      if (valve === 1 && this.drainOpen) this.stopSiphonDrain();
      else if (valve === 2 && this.drain2Open) this.stopValve2Drain();
    }

    moveBlockWithCollisions(block, dx, dy) {
      const minY = 108;
      const maxX = this.environment.right - block.width;
      const maxY = this.environment.groundY - block.height;
      const solids = [...this.environment.platforms, ...this.blocks.filter((other) => other.id !== block.id), this.player];

      if (dx !== 0) {
        const prevX = block.x;
        block.x = this.clamp(block.x + dx, this.environment.left, maxX);
        if (block.x === this.environment.left || block.x === maxX) block.vx = 0;
        for (const solid of solids) {
          const overlapsY = block.y < solid.y + solid.height && block.y + block.height > solid.y;
          if (!overlapsY || block.x + block.width <= solid.x || block.x >= solid.x + solid.width) continue;
          if (dx > 0 && prevX + block.width <= solid.x + 2) {
            block.x = solid.x - block.width;
          } else if (dx < 0 && prevX >= solid.x + solid.width - 2) {
            block.x = solid.x + solid.width;
          } else {
            const pushLeft = (block.x + block.width / 2) < (solid.x + solid.width / 2);
            block.x = pushLeft ? solid.x - block.width : solid.x + solid.width;
          }
          block.x = this.clamp(block.x, this.environment.left, maxX);
          block.vx = 0;
        }
      }

      if (dy !== 0) {
        const prevY = block.y;
        block.y = this.clamp(block.y + dy, minY, maxY);
        if (block.y === maxY) {
          block.vy = 0;
          block.grounded = true;
        } else {
          block.grounded = false;
        }
        if (block.y === minY && dy < 0) block.vy = 0;
        for (const solid of solids) {
          const overlapsX = block.x < solid.x + solid.width && block.x + block.width > solid.x;
          if (!overlapsX || block.y + block.height <= solid.y || block.y >= solid.y + solid.height) continue;
          if (dy > 0 && prevY + block.height <= solid.y + 4) {
            block.y = solid.y - block.height;
            block.grounded = true;
          } else if (dy < 0 && prevY >= solid.y + solid.height - 4) {
            block.y = solid.y + solid.height;
          } else {
            const pushUp = (block.y + block.height / 2) < (solid.y + solid.height / 2);
            block.y = pushUp ? solid.y - block.height : solid.y + solid.height;
          }
          block.y = this.clamp(block.y, minY, maxY);
          block.vy = 0;
        }
      }
    }

    updateBlocks(dt) {
      if (this.blocks.length === 0) return;

      const selected = this.getSelectedBlock();
      const kbLeft = this.keys.has("j") || (this.shiftPressed && this.keys.has("arrowleft"));
      const kbRight = this.keys.has("l") || (this.shiftPressed && this.keys.has("arrowright"));
      const kbUp = this.keys.has("i") || (this.shiftPressed && this.keys.has("arrowup"));
      const kbDown = this.keys.has("k") || (this.shiftPressed && this.keys.has("arrowdown"));
      const kbDirX = (kbRight ? 1 : 0) - (kbLeft ? 1 : 0);
      const kbDirY = (kbDown ? 1 : 0) - (kbUp ? 1 : 0);
      const keyboardMovingSelected = Boolean(selected && this.isNearBlock(selected) &&
        this.draggingBlockId === null && (kbDirX !== 0 || kbDirY !== 0));
      const magnetRange = this.getBlockMagnetRange();

      const magnetLinks = [];
      for (let i = 0; i < this.blocks.length; i += 1) {
        for (let j = i + 1; j < this.blocks.length; j += 1) {
          const a = this.blocks[i];
          const b = this.blocks[j];
          const dx = (b.x + b.width / 2) - (a.x + a.width / 2);
          const dy = (b.y + b.height / 2) - (a.y + a.height / 2);
          const dist = Math.hypot(dx, dy);
          if (dist <= 0 || dist > magnetRange) continue;

          const samePolarity = a.polarity === b.polarity;
          const attracts = !samePolarity && Boolean(this.getRequiredBlockConnection(a.id, b.id));
          const strength = 1 - dist / magnetRange;
          magnetLinks.push({ a, b, type: attracts ? "attract" : "repel", strength });

          if (Math.abs(dy) < a.height * 1.15) {
            const sign = dx >= 0 ? 1 : -1;
            const accel = (attracts ? 280 : 340) * strength;
            const aPinned = a.id === this.draggingBlockId || (keyboardMovingSelected && a.id === selected.id);
            const bPinned = b.id === this.draggingBlockId || (keyboardMovingSelected && b.id === selected.id);
            if (!attracts) {
              if (!aPinned) a.vx -= sign * accel * dt;
              if (!bPinned) b.vx += sign * accel * dt;
            } else {
              if (!aPinned) a.vx += sign * accel * dt;
              if (!bPinned) b.vx -= sign * accel * dt;
            }
          }
        }
      }
      this.magnetLinks = magnetLinks;

      for (const block of this.blocks) {
        if (block.id === this.draggingBlockId) {
          const totalDx = this.dragTarget.x - block.x;
          const totalDy = this.dragTarget.y - block.y;
          const steps = Math.max(1, Math.ceil(Math.hypot(totalDx, totalDy) / 10));
          for (let step = 0; step < steps; step += 1) {
            this.moveBlockWithCollisions(block, totalDx / steps, totalDy / steps);
          }
          block.vx = 0;
          block.vy = 0;
          continue;
        }

        if (keyboardMovingSelected && block.id === selected.id) {
          block.vx = kbDirX * BLOCK_KEY_SPEED;
          if (kbDirY !== 0) {
            block.vy = kbDirY * BLOCK_KEY_SPEED;
          } else {
            block.vy = Math.min(900, block.vy + 1500 * dt);
          }
        } else {
          block.vx *= Math.exp(-9 * dt);
          if (Math.abs(block.vx) < 4) block.vx = 0;
          block.vy = Math.min(900, block.vy + 1500 * dt);
        }

        this.moveBlockWithCollisions(block, block.vx * dt, block.vy * dt);
      }

      if (this.wasKeyboardMovingBlock && !keyboardMovingSelected && selected) {
        this.trySnapBlockPair(selected);
      }
      this.wasKeyboardMovingBlock = keyboardMovingSelected;

      if (this.draggingBlockId === null) {
        this.evaluatePolarityConnections(true);
      }

      // Same-polarity pairs must not create stable connections: actively push apart if touching/close
      for (const err of this.invalidPairLinks) {
        if (err.reason !== "same-polarity") continue;
        const a = this.blocks.find((b) => b.id === err.aId);
        const b = this.blocks.find((b) => b.id === err.bId);
        if (!a || !b) continue;
        const aPinned = a.id === this.draggingBlockId || (keyboardMovingSelected && a.id === selected.id);
        const bPinned = b.id === this.draggingBlockId || (keyboardMovingSelected && b.id === selected.id);
        const sign = (b.x + b.width / 2) >= (a.x + a.width / 2) ? 1 : -1;
        if (!aPinned && Math.abs(a.vx) < 90) a.vx -= sign * 115;
        if (!bPinned && Math.abs(b.vx) < 90) b.vx += sign * 115;
      }

      this.updateBridges(dt);
    }

    rectsOverlap(a, b) {
      return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
    }

    canPlaceBlockAt(block, x, y) {
      if (x < this.environment.left || x + block.width > this.environment.right) return false;
      if (y < 108 || y + block.height > this.environment.groundY) return false;
      const candidate = { x, y, width: block.width, height: block.height };
      for (const platform of this.environment.platforms) {
        if (this.rectsOverlap(candidate, platform)) return false;
      }
      for (const other of this.blocks) {
        if (other.id !== block.id && this.rectsOverlap(candidate, other)) return false;
      }
      if (this.rectsOverlap(candidate, this.player)) return false;
      return true;
    }

    getConnectionGeometry(a, b, maxGap) {
      const vertOverlap = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      const horizOverlap = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      if (vertOverlap >= Math.min(a.height, b.height) * .55) {
        const gap = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width));
        if (gap >= -1 && gap <= maxGap) {
          const left = a.x < b.x ? a : b;
          const right = a.x < b.x ? b : a;
          return {
            orientation: "horizontal",
            gap: Math.max(0, gap),
            alignmentError: Math.abs(a.y - b.y),
            seamX: (left.x + left.width + right.x) / 2,
            seamY: (Math.max(a.y, b.y) + Math.min(a.y + a.height, b.y + b.height)) / 2
          };
        }
      }
      if (horizOverlap >= Math.min(a.width, b.width) * .55) {
        const gap = Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height));
        if (gap >= -1 && gap <= maxGap) {
          const top = a.y < b.y ? a : b;
          const bottom = a.y < b.y ? b : a;
          return {
            orientation: "vertical",
            gap: Math.max(0, gap),
            alignmentError: Math.abs(a.x - b.x),
            seamX: (Math.max(a.x, b.x) + Math.min(a.x + a.width, b.x + b.width)) / 2,
            seamY: (top.y + top.height + bottom.y) / 2
          };
        }
      }
      return null;
    }

    trySnapBlockPair(block) {
      if (!block) return false;
      let best = null;
      for (const other of this.blocks) {
        if (other.id === block.id || other.polarity === block.polarity) continue;
        const requirement = this.getRequiredBlockConnection(block.id, other.id);
        if (!requirement) continue;
        if (other.pairedWithId !== null && other.pairedWithId !== block.id) continue;
        const geom = this.getConnectionGeometry(block, other, BLOCK_SNAP_GAP);
        if (!geom || !this.isPairInsideZone(requirement, block, other, geom)) continue;
        const score = geom.gap + geom.alignmentError * .5;
        if (!best || score < best.score) best = { other, geom, score };
      }
      if (!best) return false;

      const { other, geom } = best;
      const candidates = geom.orientation === "horizontal"
        ? [
            { x: block.x < other.x ? other.x - block.width : other.x + other.width, y: other.y },
            { x: block.x < other.x ? other.x - block.width : other.x + other.width, y: block.y }
          ]
        : [
            { x: other.x, y: block.y < other.y ? other.y - block.height : other.y + other.height },
            { x: block.x, y: block.y < other.y ? other.y - block.height : other.y + other.height }
          ];

      for (const pos of candidates) {
        if (this.canPlaceBlockAt(block, pos.x, pos.y)) {
          block.x = pos.x;
          block.y = pos.y;
          block.vx = 0;
          block.vy = 0;
          other.vx = 0;
          other.vy = 0;
          return true;
        }
      }
      return false;
    }

    evaluatePolarityConnections(announceChanges = true) {
      const prevPairs = this.pairedCount;
      const prevErrorCount = this.invalidPairLinks.length;
      for (const block of this.blocks) {
        block.pairedWithId = null;
        block.pairError = false;
      }

      const candidates = [];
      const invalidLinks = [];
      for (let i = 0; i < this.blocks.length; i += 1) {
        for (let j = i + 1; j < this.blocks.length; j += 1) {
          const a = this.blocks[i];
          const b = this.blocks[j];
          if (a.id === this.draggingBlockId || b.id === this.draggingBlockId) continue;
          if (a.scorchTime > 0 || b.scorchTime > 0) continue;
          if (a.polarity !== b.polarity) {
            const geom = this.getConnectionGeometry(a, b, BLOCK_PAIR_TOLERANCE);
            if (!geom) continue;
            const requirement = this.getRequiredBlockConnection(a.id, b.id);
            if (!requirement || !this.isPairInsideZone(requirement, a, b, geom)) {
              a.pairError = true;
              b.pairError = true;
              invalidLinks.push({
                aId: a.id,
                bId: b.id,
                seamX: geom.seamX,
                seamY: geom.seamY,
                reason: requirement ? "wrong-zone" : "wrong-pair"
              });
              continue;
            }
            candidates.push({ a, b, geom, score: geom.gap + geom.alignmentError });
          } else {
            const geom = this.getConnectionGeometry(a, b, 10);
            if (geom) {
              a.pairError = true;
              b.pairError = true;
              invalidLinks.push({
                aId: a.id,
                bId: b.id,
                seamX: geom.seamX,
                seamY: geom.seamY,
                reason: "same-polarity"
              });
            }
          }
        }
      }

      candidates.sort((u, v) => u.score - v.score);
      const used = new Set();
      const connections = [];
      for (const cand of candidates) {
        if (used.has(cand.a.id) || used.has(cand.b.id)) continue;
        used.add(cand.a.id);
        used.add(cand.b.id);
        cand.a.pairedWithId = cand.b.id;
        cand.b.pairedWithId = cand.a.id;
        connections.push({
          aId: cand.a.id,
          bId: cand.b.id,
          orientation: cand.geom.orientation,
          seamX: cand.geom.seamX,
          seamY: cand.geom.seamY
        });
      }

      this.blockConnections = connections;
      this.invalidPairLinks = invalidLinks;
      this.pairedCount = connections.length;

      if (announceChanges) {
        const required = this.currentLevel().requiredPairs;
        if (this.pairedCount > prevPairs) {
          const newest = connections[connections.length - 1];
          const requirement = newest && this.getRequiredBlockConnection(newest.aId, newest.bId);
          const bay = requirement && requirement.bayIndex !== null
            ? `BAY ${this.currentLevel().requiredBlockConnections.indexOf(requirement) + 1} · `
            : "";
          if (newest) this.burst(newest.seamX, newest.seamY, "#91d0a6", 12);
          this.playGateTone("connect");
          this.valveNotice = `${bay}#${newest.aId} ↔ #${newest.bId} CONNECTED · PATH ${this.pairedCount}/${required}`;
          this.noticeTone = "valid";
          this.valveNoticeTime = 2.0;
        } else if (this.pairedCount < prevPairs) {
          this.valveNotice = `BRIDGE PATH CHANGED · ${this.pairedCount}/${required} BAYS CONNECTED`;
          this.noticeTone = "";
          this.valveNoticeTime = 1.6;
        } else if (invalidLinks.length > 0 && prevErrorCount === 0) {
          const err = invalidLinks[0];
          this.burst(err.seamX, err.seamY, "#eb7256", 10);
          this.valveNotice = err.reason === "same-polarity"
            ? "INVALID LINK · SAME POLARITY CANNOT FORM A BRIDGE"
            : err.reason === "wrong-zone"
              ? "RIGHT PAIR · WRONG BAY · PLACE IT IN ITS MARKED ZONE"
              : "WRONG BLOCKS · MATCH THE NUMBERED PAIR";
          this.noticeTone = "error";
          this.valveNoticeTime = 1.8;
        }
      }

      if (this.pairedCount !== prevPairs || invalidLinks.length !== prevErrorCount) {
        this.updatePuzzleState();
      }
    }

    updatePuzzleState() {
      this.polarityMatched = this.isPolarityMatched();
      this.updateHud();
      if (this.isPuzzleReady()) {
        this.beginGateUnlock();
      }
    }

    updateBridges(dt) {
      const existingByKey = new Map(this.bridges.map((br) => [br.key, br]));
      const nextBridges = [];
      for (const conn of this.blockConnections) {
        const a = this.blocks.find((b) => b.id === conn.aId);
        const b = this.blocks.find((b) => b.id === conn.bId);
        if (!a || !b) continue;
        const key = `${Math.min(a.id, b.id)}-${Math.max(a.id, b.id)}`;
        const prev = existingByKey.get(key);
        const progress = prev ? Math.min(1, prev.progress + dt / BRIDGE_FORM_DURATION) : Math.min(1, dt / BRIDGE_FORM_DURATION);
        const x = Math.min(a.x, b.x);
        const y = Math.min(a.y, b.y);
        const width = Math.max(a.x + a.width, b.x + b.width) - x;
        nextBridges.push({
          key,
          aId: a.id,
          bId: b.id,
          x,
          y,
          width,
          height: 12,
          seamX: conn.seamX,
          seamY: conn.seamY,
          stable: true,
          progress
        });
      }
      this.bridges = nextBridges;
    }

    resolveBlockHazardCollision(item) {
      for (const block of this.blocks) {
        if (item.x + item.radius >= block.x &&
            item.x - item.radius <= block.x + block.width &&
            item.y + item.radius >= block.y &&
            item.y - item.radius <= block.y + block.height) {
          item.caught = true;
          const sparkColor = block.polarity === POLARITY.POSITIVE ? "#f6ba79" : "#8fdce6";
          this.burst(item.x, block.y - 2, sparkColor, 7);
          return true;
        }
      }
      return false;
    }

    intersectsPlayer(item) {
      const player = this.player;
      return item.x + item.radius >= player.x &&
        item.x - item.radius <= player.x + player.width &&
        item.y + item.radius >= player.y &&
        item.y - item.radius <= player.y + player.height;
    }

    spawnItem() {
      const level = this.currentLevel();
      if (this.items.length >= 12) return;
      const hazardChance = Math.min(.44, level.hazardChance + this.elapsed * .002);
      if (Math.random() >= hazardChance) return;
      const margin = Math.min(90, this.width * .12);
      this.items.push({
        x: margin + Math.random() * Math.max(1, this.width - margin * 2),
        y: 112 + Math.random() * Math.min(55, this.height * .08),
        radius: 9,
        speed: level.emberSpeed + Math.min(115, this.elapsed * 1.8) + Math.random() * 35,
        rotation: Math.random() * TAU,
        spin: (Math.random() - .5) * 2.8,
        caught: false
      });
    }

    resolveGroundCollision(item) {
      if (item.y + item.radius < this.environment.groundY) return false;
      item.caught = true;
      this.burst(item.x, this.environment.groundY - 2, "#e58b50", 5);
      return true;
    }

    burst(x, y, color, count) {
      const available = Math.max(0, this.maxParticles - this.particles.length);
      const burstCount = Math.min(count, available);
      for (let i = 0; i < burstCount; i += 1) {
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
      this.drawThermalCracks(time);
      this.drawBlocks(time);
      this.drawItems();
      this.drawPlayer();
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

      const sideLight = ctx.createLinearGradient(0, 0, w, 0);
      sideLight.addColorStop(0, "rgba(199, 119, 69, .10)");
      sideLight.addColorStop(.28, "rgba(199, 119, 69, 0)");
      sideLight.addColorStop(.72, "rgba(199, 119, 69, 0)");
      sideLight.addColorStop(1, "rgba(199, 119, 69, .10)");
      ctx.fillStyle = sideLight;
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
      this.drawHiddenMechanisms(time);
      this.drawSiphonMechanism(time);
      this.drawSteamEffects(time);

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
      this.drawCeramicGate(time);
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
        ctx.save();
        ctx.shadowColor = "rgba(0, 0, 0, .55)";
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 7;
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
        ctx.restore();

        ctx.save();
        ctx.globalAlpha = .42;
        ctx.strokeStyle = "#c09a70";
        ctx.lineWidth = 1;
        for (let groove = x + width * .18; groove < x + width - 12; groove += Math.max(24, width / 5)) {
          ctx.beginPath();
          ctx.moveTo(groove, y + 5);
          ctx.quadraticCurveTo(groove + 5, y + 8, groove + 10, y + 4);
          ctx.stroke();
        }
        ctx.restore();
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

    drawCeramicGate(time = 0) {
      const ctx = this.ctx;
      const { x, y, width, height } = this.getExitGateBounds();
      const progress = this.gateOpen ? 1 : this.gateUnlocking
        ? this.clamp(this.gateAnimationTime / GATE_OPEN_DURATION, 0, 1)
        : this.gateClosing
          ? 1 - this.clamp(this.gateAnimationTime / GATE_CLOSE_DURATION, 0, 1)
          : 0;
      const easedProgress = 1 - Math.pow(1 - progress, 3);
      const innerX = x + 7;
      const innerY = y + 7;
      const innerWidth = width - 14;
      const innerHeight = height - 14;
      const panelWidth = innerWidth / 2 + 1;
      const panelShift = easedProgress * panelWidth;
      const stateLabel = this.gateOpen ? "OPEN" : this.gateUnlocking ? "UNLOCKING" : this.gateClosing ? "CLOSING" : "LOCKED";
      const pulse = this.reduceMotion ? 0 : Math.sin(time * 3.5) * .12;

      ctx.save();
      ctx.shadowColor = this.gateOpen || this.gateUnlocking ? "rgba(145, 208, 166, .8)" : "rgba(0, 0, 0, .55)";
      ctx.shadowBlur = this.gateOpen ? 22 : this.gateUnlocking ? 18 : 10;
      const frame = ctx.createLinearGradient(x, y, x + width, y);
      frame.addColorStop(0, "#43291f");
      frame.addColorStop(.24, "#d0a36d");
      frame.addColorStop(.5, "#765039");
      frame.addColorStop(.76, "#d0a36d");
      frame.addColorStop(1, "#43291f");
      ctx.fillStyle = frame;
      ctx.beginPath();
      ctx.roundRect(x, y, width, height, 8);
      ctx.fill();
      ctx.shadowBlur = 0;
      if (progress > .05) {
        const portal = ctx.createRadialGradient(
          this.width / 2, innerY + innerHeight * .55, 6,
          this.width / 2, innerY + innerHeight * .55, innerHeight * .75
        );
        portal.addColorStop(0, `rgba(191, 240, 204, ${(.65 + pulse) * easedProgress})`);
        portal.addColorStop(.55, `rgba(98, 174, 134, ${(.4 + pulse * .6) * easedProgress})`);
        portal.addColorStop(1, "rgba(19, 13, 10, .94)");
        ctx.fillStyle = portal;
      } else {
        ctx.fillStyle = "rgba(19, 13, 10, .94)";
      }
      ctx.beginPath();
      ctx.roundRect(innerX, innerY, innerWidth, innerHeight, 4);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(innerX, innerY, innerWidth, innerHeight, 4);
      ctx.clip();
      const leftPanel = ctx.createLinearGradient(innerX, 0, innerX + panelWidth, 0);
      leftPanel.addColorStop(0, "#482b22");
      leftPanel.addColorStop(.5, "#b36d49");
      leftPanel.addColorStop(1, "#69402d");
      ctx.fillStyle = leftPanel;
      ctx.beginPath();
      ctx.roundRect(innerX - panelShift, innerY, panelWidth, innerHeight, 3);
      ctx.fill();
      const rightPanel = ctx.createLinearGradient(innerX + panelWidth, 0, innerX + innerWidth, 0);
      rightPanel.addColorStop(0, "#69402d");
      rightPanel.addColorStop(.5, "#b36d49");
      rightPanel.addColorStop(1, "#482b22");
      ctx.fillStyle = rightPanel;
      ctx.beginPath();
      ctx.roundRect(innerX + panelWidth - 1 + panelShift, innerY, panelWidth, innerHeight, 3);
      ctx.fill();

      ctx.strokeStyle = "rgba(235, 192, 143, .7)";
      ctx.lineWidth = 1;
      for (let panel = 0; panel < 2; panel += 1) {
        const panelX = panel === 0 ? innerX - panelShift : innerX + panelWidth - 1 + panelShift;
        const centerX = panelX + panelWidth / 2;
        ctx.strokeRect(panelX + 6, innerY + 7, panelWidth - 12, innerHeight - 14);
        for (const motifY of [innerY + 17, innerY + innerHeight - 17]) {
          ctx.beginPath();
          ctx.arc(centerX, motifY, 3, 0, TAU);
          ctx.stroke();
        }
      }
      ctx.restore();

      if (progress < .72) {
        const lockAlpha = 1 - easedProgress;
        ctx.globalAlpha = lockAlpha;
        ctx.fillStyle = this.gateUnlocking ? "#9bd5ae" : "#c99a65";
        ctx.strokeStyle = "rgba(38, 24, 17, .9)";
        ctx.lineWidth = 2;
        const lockX = this.width / 2;
        const lockY = y + height * .53;
        ctx.beginPath();
        ctx.arc(lockX, lockY - 2, 4, Math.PI, 0);
        ctx.stroke();
        ctx.fillRect(lockX - 5, lockY - 1, 10, 9);
        ctx.fillStyle = "#281b14";
        ctx.beginPath();
        ctx.arc(lockX, lockY + 2, 1.4, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      ctx.strokeStyle = this.gateOpen ? "#a8e0b8" : "rgba(241, 202, 154, .85)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x, y, width, height, 8);
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.font = "8px 'DM Mono', monospace";
      ctx.letterSpacing = "1px";
      ctx.fillStyle = this.gateUnlocking || this.gateOpen ? "#b9e3c2" : "rgba(235, 197, 153, .86)";
      ctx.fillText(`EXIT GATE · ${stateLabel}`, this.width / 2, y - 10);
      if (this.gateOpen) {
        const bob = this.reduceMotion ? 0 : Math.sin(time * 4) * 3;
        ctx.font = "9px 'DM Mono', monospace";
        ctx.fillStyle = this.gateWindowTimeLeft <= 3 ? "#ffb8a3" : "#d9f7df";
        ctx.fillText(`WINDOW ${this.gateWindowTimeLeft.toFixed(1)}s · ENTER GATE`, this.width / 2, y - 25 + bob);
        const timerWidth = 52;
        ctx.fillStyle = "rgba(16, 12, 10, .8)";
        ctx.fillRect(this.width / 2 - timerWidth / 2, y - 20, timerWidth, 2);
        ctx.fillStyle = this.gateWindowTimeLeft <= 3 ? "#e58b65" : "#91d0a6";
        ctx.fillRect(
          this.width / 2 - timerWidth / 2,
          y - 20,
          timerWidth * this.gateWindowTimeLeft / this.getGateWindowDuration(),
          2
        );
      }
      ctx.restore();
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

      ctx.save();
      ctx.globalCompositeOperation = "screen";
      const emberCount = 18;
      for (let ember = 0; ember < emberCount; ember += 1) {
        const seed = ember * 1.618 + flickerTime * (.35 + ember % 4 * .06);
        const ex = innerX + innerWidth * ((ember * 37 % 100) / 100);
        const rise = (seed % 1) * innerHeight * .82;
        const ey = bottom - rise;
        const alpha = this.reduceMotion ? .2 : (1 - rise / (innerHeight * .82)) * (.35 + (ember % 3) * .12);
        ctx.fillStyle = `rgba(255, 180, 91, ${alpha})`;
        ctx.beginPath();
        ctx.arc(ex + Math.sin(seed * 3.1) * 5, ey, .6 + ember % 2 * .5, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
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
        if (platform.side === "center") return;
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

    drawSiphonMechanism(time) {
      const ctx = this.ctx;
      const siphon = this.environment.siphon;
      const { source, valve, vessel } = siphon;
      const sourceWidth = Math.min(78, Math.max(60, this.width * .075));
      const sourceHeight = 52;
      const sourceBottom = source.y + sourceHeight;
      const vesselTop = vessel.y - vessel.height + 8;
      const animated = this.stateManager.is(GAME_STATE.PLAYING) && !this.reduceMotion;

      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(70, 50, 36, .95)";
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(source.x, sourceBottom);
      ctx.lineTo(source.x, valve.y - 15);
      ctx.stroke();
      ctx.strokeStyle = "rgba(184, 137, 88, .8)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(source.x - 2, sourceBottom + 2);
      ctx.lineTo(source.x - 2, valve.y - 16);
      ctx.stroke();
      ctx.strokeStyle = this.valveOpen ? "rgba(133, 197, 190, .8)" : "rgba(115, 86, 59, .8)";
      ctx.lineWidth = 2;
      for (let clampY = sourceBottom + 40; clampY < valve.y - 30; clampY += 76) {
        ctx.beginPath();
        ctx.moveTo(source.x - 7, clampY);
        ctx.lineTo(source.x + 7, clampY);
        ctx.stroke();
      }
      ctx.restore();

      this.drawSiphonSource(source.x, source.y, sourceWidth, sourceHeight, time, animated);
      if (this.currentLevel().hasReserveNode) {
        const reserveY = (sourceBottom + vesselTop) / 2 - 20;
        const reserveH = 40;
        const v1Y = (sourceBottom + reserveY) / 2;
        const v2Y = (reserveY + reserveH + vesselTop) / 2;
        this.drawSiphonValve(valve.x, v1Y, time, animated, this.valveOpen);
        if (this.valveOpen) {
          if (this.drainOpen) this.drawSiphonStream(valve.x, reserveY, v1Y + 14, time, animated);
          else this.drawSiphonStream(valve.x, v1Y + 14, reserveY, time, animated);
        }
        this.drawReserveVessel(source.x, reserveY, sourceWidth, reserveH);
        this.drawSiphonValve(valve.x, v2Y, time, animated, this.valve2Open);
        if (this.valve2Open) {
          if (this.drain2Open) this.drawSiphonStream(valve.x, vesselTop, v2Y + 14, time, animated);
          else this.drawSiphonStream(valve.x, v2Y + 14, vesselTop, time, animated);
        }
        ctx.save();
        ctx.font = "7px 'DM Mono', monospace";
        ctx.textAlign = "right";
        ctx.fillStyle = "rgba(240, 215, 177, .85)";
        ctx.fillText("V1 · E/Q", valve.x - 18, v1Y + 3);
        ctx.fillText("V2 · R/T", valve.x - 18, v2Y + 3);
        ctx.restore();
      } else {
        this.drawSiphonValve(valve.x, valve.y, time, animated, this.valveOpen);
        if (this.valveOpen) {
          if (this.drainOpen) this.drawSiphonStream(valve.x, vesselTop, valve.y + 16, time, animated);
          else this.drawSiphonStream(valve.x, valve.y + 16, vesselTop, time, animated);
        }
      }
      this.drawSiphonVessel(vessel.x, vessel.y, vessel.width, vessel.height, time, animated);

      ctx.save();
      ctx.textAlign = "center";
      ctx.font = "8px 'DM Mono', monospace";
      ctx.letterSpacing = "1px";
      const valvePrompt = this.gateUnlocking || this.gateOpen
        ? "BALANCED"
        : this.isNearSiphonValve()
          ? this.valveOpen
            ? this.drainOpen ? "RELEASE Q · STOP" : this.isWaterBalanced() ? "E · LOCK BALANCE" : "E · CLOSE VALVE"
            : this.isOverTransferred() ? "HOLD Q · RETURN" : "E · FILL"
          : this.valveOpen ? this.drainOpen ? "RETURNING" : "FLOWING" : "BRONZE VALVE";
      const promptW = ctx.measureText(valvePrompt).width + 12;
      ctx.fillStyle = "rgba(16, 12, 10, .78)";
      ctx.beginPath();
      ctx.roundRect(valve.x - promptW / 2, valve.y - 34, promptW, 14, 3);
      ctx.fill();
      ctx.fillStyle = this.isNearSiphonValve() ? "#f0d7b1" : "rgba(235, 200, 158, .9)";
      ctx.fillText(valvePrompt, valve.x, valve.y - 24);
      if (!this.gateUnlocking && !this.gateOpen && !this.isNearSiphonValve() && !this.valveOpen) {
        const ringAlpha = this.reduceMotion ? .35 : .28 + Math.sin(time * 3.2) * .16;
        ctx.strokeStyle = `rgba(226, 165, 102, ${ringAlpha})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(valve.x, valve.y, 19 + (this.reduceMotion ? 0 : Math.sin(time * 3.2) * 2), 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawSteamEffects(time) {
      const ctx = this.ctx;
      const siphon = this.environment.siphon;
      if (!siphon) return;
      const animate = this.stateManager.is(GAME_STATE.PLAYING) && !this.reduceMotion;
      const sources = [];
      if (this.valveOpen || this.valve2Open) {
        sources.push({ x: siphon.source.x, y: siphon.source.y - 8, strength: 1 });
      }
      if (this.isWaterBalanced()) {
        sources.push({ x: siphon.vessel.x, y: siphon.vessel.y - siphon.vessel.height, strength: .6 });
      }
      if (sources.length === 0) return;

      ctx.save();
      ctx.lineCap = "round";
      for (const source of sources) {
        for (let wisp = 0; wisp < 4; wisp += 1) {
          const phase = animate ? time * (.28 + wisp * .025) + wisp * 1.7 : wisp * 1.7;
          const rise = 18 + (phase * 13 + wisp * 8) % 38;
          const sx = source.x + (wisp - 1.5) * 5;
          const xOffset = Math.sin(phase * 2.1 + wisp) * (5 + wisp);
          ctx.globalAlpha = .12 * source.strength * (1 - rise / 70);
          ctx.strokeStyle = "#d7eee6";
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(sx, source.y);
          ctx.bezierCurveTo(
            sx + xOffset * .5,
            source.y - rise * .32,
            sx - xOffset,
            source.y - rise * .68,
            sx + xOffset * .7,
            source.y - rise
          );
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    drawReserveVessel(x, y, width, height) {
      const ctx = this.ctx;
      const level = this.currentLevel();
      const fill = this.reserveWater / level.sourceCapacity;
      const status = this.waterStatus(this.reserveWater, level.reserveTargetWater);
      ctx.save();
      ctx.fillStyle = "#523829";
      ctx.strokeStyle = "rgba(232, 191, 142, .75)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x - width / 2, y, width, height, 4);
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x - width / 2 + 4, y + 4, width - 8, height - 8, 2);
      ctx.clip();
      const liqH = Math.max(0, height - 8) * fill;
      if (liqH > 0) {
        ctx.fillStyle = status === "excessive" ? "rgba(246, 176, 127, .92)"
          : status === "correct" ? "rgba(130, 212, 160, .92)" : "rgba(128, 200, 224, .92)";
        ctx.fillRect(x - width / 2 + 4, y + height - 4 - liqH, width - 8, liqH);
      }
      const targetY = y + height - 4 - (height - 8) * level.reserveTargetWater / level.sourceCapacity;
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = "rgba(255, 235, 190, .9)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x - width / 2 + 6, targetY);
      ctx.lineTo(x + width / 2 - 6, targetY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      ctx.fillStyle = status === "correct" ? "#a6e2b7" : "rgba(227, 188, 144, .86)";
      ctx.font = "7px 'DM Mono', monospace";
      ctx.textAlign = "right";
      ctx.fillText(`RESERVE (${Math.floor(this.reserveWater)}/${level.reserveTargetWater}%)`, x - width / 2 - 8, y + height / 2 + 3);
      ctx.restore();
    }

    drawSiphonSource(x, y, width, height, time, animated) {
      const ctx = this.ctx;
      ctx.save();
      const level = this.currentLevel();
      const sourceFill = this.sourceWater / level.sourceCapacity;
      const status = this.waterStatus(this.sourceWater, level.sourceTargetWater);
      const tank = ctx.createLinearGradient(x - width / 2, y, x + width / 2, y + height);
      tank.addColorStop(0, "#c09161");
      tank.addColorStop(.22, "#765239");
      tank.addColorStop(1, "#38271f");
      ctx.fillStyle = tank;
      ctx.beginPath();
      ctx.roundRect(x - width / 2, y, width, height, 5);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x - width / 2 + 5, y + 5, width - 10, height - 10, 3);
      ctx.clip();
      const liquidHeight = Math.max(0, height - 10) * sourceFill;
      if (liquidHeight > 0) {
        const water = ctx.createLinearGradient(0, y + height - liquidHeight, 0, y + height);
        if (status === "excessive") {
          water.addColorStop(0, "rgba(246, 176, 127, .95)");
          water.addColorStop(1, "rgba(132, 58, 48, .96)");
        } else if (status === "correct") {
          water.addColorStop(0, "rgba(178, 232, 183, .95)");
          water.addColorStop(1, "rgba(49, 112, 90, .96)");
        } else {
          water.addColorStop(0, "rgba(156, 211, 232, .92)");
          water.addColorStop(1, "rgba(43, 107, 128, .96)");
        }
        ctx.fillStyle = water;
        ctx.fillRect(x - width / 2 + 5, y + height - 5 - liquidHeight, width - 10, liquidHeight);
        ctx.globalAlpha = .76;
        ctx.fillStyle = status === "excessive" ? "#ffd5b6"
          : status === "correct" ? "#daffd6" : "#c6eef5";
        ctx.beginPath();
        ctx.ellipse(x, y + height - 5 - liquidHeight, width * .38, 2.5, 0, 0, TAU);
        ctx.fill();
      }
      const targetY = y + height - 5 - (height - 10) * level.sourceTargetWater / level.sourceCapacity;
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = "rgba(255, 235, 190, .9)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x - width / 2 + 8, targetY);
      ctx.lineTo(x + width / 2 - 8, targetY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      ctx.strokeStyle = "rgba(232, 191, 142, .75)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x - width / 2, y, width, height, 5);
      ctx.stroke();
      ctx.fillStyle = "#b88b5d";
      ctx.fillRect(x - width * .4, y - 3, width * .8, 4);
      ctx.fillStyle = status === "correct" ? "#a6e2b7" : "rgba(227, 188, 144, .82)";
      ctx.font = "7px 'DM Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText(`NODE 1 · SOURCE (${Math.floor(this.sourceWater)}/${level.sourceTargetWater}%)`, x, y - 9);
      if (animated && this.valveOpen) {
        ctx.globalAlpha = .7 + Math.sin(time * 3) * .2;
        ctx.fillStyle = "#b5e5dc";
        ctx.beginPath();
        ctx.arc(x + width * .33, y + height * .35, 1.8, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    drawSiphonValve(x, y, time, animated, open) {
      const ctx = this.ctx;
      const glow = open ? (animated ? .55 + Math.sin(time * 4) * .12 : .5) : .15;
      ctx.save();
      ctx.shadowColor = open ? "rgba(127, 207, 194, .8)" : "rgba(202, 143, 83, .4)";
      ctx.shadowBlur = open ? 15 : 7;
      ctx.strokeStyle = open ? "#91c9c0" : "#b38a5a";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, TAU);
      ctx.stroke();
      ctx.lineWidth = 2;
      for (let spoke = 0; spoke < 6; spoke += 1) {
        const angle = spoke * TAU / 6 + (open && animated ? time * .24 : 0);
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(angle) * 4, y + Math.sin(angle) * 4);
        ctx.lineTo(x + Math.cos(angle) * 11, y + Math.sin(angle) * 11);
        ctx.stroke();
      }
      ctx.fillStyle = open ? `rgba(148, 213, 203, ${glow})` : "#79583b";
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    drawSiphonStream(x, startY, endY, time, animated) {
      const ctx = this.ctx;
      const streamTime = animated ? time : 0;
      const sway = animated ? Math.sin(time * 5) * 2.2 : 0;
      ctx.save();
      ctx.lineCap = "round";
      ctx.shadowColor = "rgba(106, 211, 202, .85)";
      ctx.shadowBlur = 12;
      ctx.strokeStyle = "rgba(96, 191, 189, .78)";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(x, startY);
      ctx.bezierCurveTo(x + sway, startY + (endY - startY) * .34, x - sway, startY + (endY - startY) * .72, x, endY);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(203, 240, 218, .92)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 1, startY + 2);
      ctx.bezierCurveTo(x + sway - 1, startY + (endY - startY) * .34, x - sway - 1, startY + (endY - startY) * .72, x - 1, endY - 2);
      ctx.stroke();
      for (let drop = 0; drop < 6; drop += 1) {
        const progress = (streamTime * 1.15 + drop / 6) % 1;
        const dropY = startY + progress * (endY - startY);
        const dropX = x + Math.sin(progress * Math.PI * 2 + streamTime * 2) * 2.5;
        ctx.fillStyle = "rgba(180, 231, 220, .96)";
        ctx.beginPath();
        ctx.ellipse(dropX, dropY, 1.5, 2.5, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    drawSiphonVessel(x, groundY, width, height, time, animated) {
      const ctx = this.ctx;
      ctx.save();
      const level = this.currentLevel();
      const top = groundY - height;
      const half = width / 2;
      const fill = this.water / level.sourceCapacity;
      const waterHeight = Math.max(0, height - 18) * fill;
      const surfaceY = groundY - 8 - waterHeight;
      const clay = ctx.createLinearGradient(x - half, 0, x + half, 0);
      clay.addColorStop(0, "#492b21");
      clay.addColorStop(.25, "#a46140");
      clay.addColorStop(.52, "#ce9360");
      clay.addColorStop(.78, "#844b33");
      clay.addColorStop(1, "#3b251d");
      ctx.fillStyle = clay;
      ctx.beginPath();
      ctx.moveTo(x - half, top + 8);
      ctx.quadraticCurveTo(x - half + 3, groundY - 5, x - half * .55, groundY - 2);
      ctx.quadraticCurveTo(x, groundY + 3, x + half * .55, groundY - 2);
      ctx.quadraticCurveTo(x + half - 3, groundY - 5, x + half, top + 8);
      ctx.closePath();
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x - half + 7, top + 9);
      ctx.lineTo(x - half + 10, groundY - 9);
      ctx.quadraticCurveTo(x, groundY - 5, x + half - 10, groundY - 9);
      ctx.lineTo(x + half - 7, top + 9);
      ctx.closePath();
      ctx.clip();
      if (waterHeight > 0) {
        const status = this.waterStatus(this.water, level.targetWater);
        const liquid = ctx.createLinearGradient(0, surfaceY, 0, groundY);
        if (status === "excessive") {
          liquid.addColorStop(0, "rgba(246, 176, 127, .95)");
          liquid.addColorStop(.45, "rgba(205, 107, 77, .92)");
          liquid.addColorStop(1, "rgba(132, 58, 48, .96)");
        } else if (status === "correct") {
          liquid.addColorStop(0, "rgba(178, 232, 183, .95)");
          liquid.addColorStop(.45, "rgba(99, 174, 133, .92)");
          liquid.addColorStop(1, "rgba(49, 112, 90, .96)");
        } else {
          liquid.addColorStop(0, "rgba(153, 217, 232, .92)");
          liquid.addColorStop(.45, "rgba(81, 163, 180, .9)");
          liquid.addColorStop(1, "rgba(43, 107, 128, .96)");
        }
        ctx.fillStyle = liquid;
        ctx.fillRect(x - half, surfaceY, width, groundY - surfaceY);
        ctx.fillStyle = status === "excessive" ? "rgba(255, 213, 182, .9)"
          : status === "correct" ? "rgba(218, 255, 214, .9)" : "rgba(198, 238, 245, .84)";
        ctx.beginPath();
        ctx.ellipse(x, surfaceY + (animated ? Math.sin(time * 3) * 1.3 : 0), half * .72, 3.2, 0, 0, TAU);
        ctx.fill();
      }
      const targetY = groundY - 8 - (height - 18) * level.targetWater / level.sourceCapacity;
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = "rgba(255, 235, 190, .9)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x - half + 12, targetY);
      ctx.lineTo(x + half - 12, targetY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      ctx.strokeStyle = "rgba(230, 184, 133, .84)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - half, top + 8);
      ctx.quadraticCurveTo(x - half + 3, groundY - 5, x - half * .55, groundY - 2);
      ctx.quadraticCurveTo(x, groundY + 3, x + half * .55, groundY - 2);
      ctx.quadraticCurveTo(x + half - 3, groundY - 5, x + half, top + 8);
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(x, top + 8, half, 5, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = "rgba(241, 202, 154, .52)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(x, top + 8, half - 5, 2.5, 0, Math.PI, TAU);
      ctx.stroke();
      ctx.fillStyle = "rgba(236, 190, 140, .75)";
      ctx.fillRect(x - half * .58, groundY - 13, width * .16, 2);
      ctx.fillRect(x + half * .42, groundY - 13, width * .16, 2);
      const receiverStatus = this.waterStatus(this.water, level.targetWater);
      ctx.fillStyle = receiverStatus === "correct" ? "#a6e2b7" : "rgba(246, 226, 190, .82)";
      ctx.font = "7px 'DM Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText(`NODE 2 · RECEIVER (${Math.floor(this.water)}/${level.targetWater}%)`, x, top - 8);
      ctx.restore();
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
      ctx.fillStyle = "rgba(151, 105, 68, .035)";
      ctx.fillRect(x, y, width, height);
      ctx.strokeStyle = "rgba(220, 163, 103, .105)";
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
          const brickShade = ctx.createLinearGradient(xx, yy, xx + width * .19, yy + rowHeight);
          brickShade.addColorStop(0, "rgba(255, 219, 163, .018)");
          brickShade.addColorStop(.5, "rgba(255, 219, 163, 0)");
          brickShade.addColorStop(1, "rgba(43, 25, 18, .11)");
          ctx.fillStyle = brickShade;
          ctx.fillRect(xx + 2, yy + 2, width * .19 - 4, rowHeight - 4);
        }
      }
      ctx.strokeStyle = "rgba(232, 168, 105, .09)";
      ctx.lineWidth = 1;
      for (let crack = 0; crack < 5; crack += 1) {
        const cx = x + width * (.12 + crack * .19);
        const cy = y + height * (.16 + (crack % 3) * .21);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx - 4, cy + 12);
        ctx.lineTo(cx + 3, cy + 23);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawWaterChannels(time) {
      const ctx = this.ctx;
      const count = this.width < 560 ? 3 : 5;
      const spacing = this.width / (count + 1);
      const top = Math.max(118, Math.min(150, this.height * .18));
      const bottom = Math.max(top + 80, this.environment.groundY - 112);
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
      floor.addColorStop(0, "rgba(170, 107, 63, .20)");
      floor.addColorStop(.28, "rgba(82, 55, 40, .34)");
      floor.addColorStop(1, "rgba(12, 10, 9, .96)");
      ctx.fillStyle = floor;
      ctx.fillRect(0, y, this.width, h - y);
      ctx.strokeStyle = "rgba(226, 170, 112, .55)";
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
      const reflection = ctx.createRadialGradient(this.width / 2, y + 18, 4, this.width / 2, y + 18, this.width * .24);
      reflection.addColorStop(0, "rgba(241, 123, 59, .16)");
      reflection.addColorStop(.55, "rgba(151, 72, 36, .07)");
      reflection.addColorStop(1, "rgba(151, 72, 36, 0)");
      ctx.fillStyle = reflection;
      ctx.fillRect(this.width * .26, y, this.width * .48, h - y);
    }

    drawItems() {
      const ctx = this.ctx;
      for (const item of this.items) {
        ctx.save();
        ctx.translate(item.x, item.y);
        ctx.rotate(item.rotation);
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

    drawPlayer() {
      const ctx = this.ctx;
      const player = this.player;
      const walking = player.state === "walking" && !this.reduceMotion;
      const jumping = player.state === "jumping";
      const step = walking ? Math.sin(player.animationTime) : 0;
      const bob = this.reduceMotion ? 0 : player.state === "idle"
        ? Math.sin(player.animationTime) * 1.2
        : walking ? Math.abs(step) * 1.3 : 0;
      const centerX = player.x + player.width / 2;
      const footY = player.y + player.height;

      ctx.save();
      ctx.globalAlpha = player.invulnerable > 0 && Math.floor(player.invulnerable * 12) % 2 === 0 ? .42 : 1;
      ctx.fillStyle = `rgba(11, 8, 7, ${player.grounded ? .42 : .2})`;
      ctx.beginPath();
      ctx.ellipse(centerX, footY + 2, player.grounded ? 20 : 13, 4, 0, 0, TAU);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = player.invulnerable > 0 && Math.floor(player.invulnerable * 12) % 2 === 0 ? .42 : 1;
      ctx.translate(centerX, player.y + bob);
      if (walking) ctx.rotate(step * .035);
      const breath = this.reduceMotion ? 0 : Math.sin(player.animationTime * .65) * .012;
      ctx.scale(player.facing * (1 + breath), 1 - Math.abs(breath));
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      const armSwing = walking ? step * 5 : 0;
      const armLift = jumping ? -9 : 0;
      const legSwing = walking ? step * 5 : 0;
      ctx.strokeStyle = "#573626";
      ctx.lineWidth = 4;
      ctx.beginPath();
      if (jumping) {
        ctx.moveTo(-8, 29);
        ctx.quadraticCurveTo(-16, 22, -15, 15);
        ctx.moveTo(8, 29);
        ctx.quadraticCurveTo(16, 22, 15, 15);
      } else {
        ctx.moveTo(-8, 29);
        ctx.lineTo(-14, 33 + armSwing + armLift);
        ctx.moveTo(8, 29);
        ctx.lineTo(14, 33 - armSwing + armLift);
      }
      ctx.stroke();
      ctx.fillStyle = "#c17d50";
      ctx.beginPath();
      ctx.arc(jumping ? -15 : -14, jumping ? 15 : 33 + armSwing + armLift, 3, 0, TAU);
      ctx.arc(jumping ? 15 : 14, jumping ? 15 : 33 - armSwing + armLift, 3, 0, TAU);
      ctx.fill();

      ctx.strokeStyle = "#573626";
      ctx.lineWidth = 5;
      ctx.beginPath();
      if (jumping) {
        ctx.moveTo(-5, 42);
        ctx.lineTo(-8, 46);
        ctx.lineTo(-3, 48);
        ctx.moveTo(5, 42);
        ctx.lineTo(8, 46);
        ctx.lineTo(3, 48);
      } else {
        ctx.moveTo(-5, 41);
        ctx.lineTo(-6 - legSwing, 48);
        ctx.moveTo(5, 41);
        ctx.lineTo(6 + legSwing, 48);
      }
      ctx.stroke();

      const body = ctx.createLinearGradient(-12, 0, 12, 0);
      body.addColorStop(0, "#603729");
      body.addColorStop(.35, "#c27b50");
      body.addColorStop(.66, "#a45c3d");
      body.addColorStop(1, "#482a22");
      ctx.shadowColor = "rgba(202, 105, 53, .45)";
      ctx.shadowBlur = 13;
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(-7, 23);
      ctx.quadraticCurveTo(-14, 30, -10, 40);
      ctx.quadraticCurveTo(0, 46, 10, 40);
      ctx.quadraticCurveTo(14, 30, 7, 23);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(255, 210, 158, .48)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-6, 26);
      ctx.quadraticCurveTo(0, 29, 7, 25);
      ctx.stroke();
      ctx.strokeStyle = "rgba(236, 183, 128, .75)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-9, 36);
      ctx.quadraticCurveTo(0, 39, 9, 36);
      ctx.stroke();

      const head = ctx.createLinearGradient(-11, 3, 11, 21);
      head.addColorStop(0, "#dba16b");
      head.addColorStop(.48, "#bd744b");
      head.addColorStop(1, "#75412e");
      ctx.fillStyle = head;
      ctx.beginPath();
      ctx.moveTo(-7, 7);
      ctx.lineTo(-6, 3);
      ctx.lineTo(6, 3);
      ctx.lineTo(7, 7);
      ctx.quadraticCurveTo(12, 12, 10, 18);
      ctx.quadraticCurveTo(8, 23, 0, 23);
      ctx.quadraticCurveTo(-8, 23, -10, 18);
      ctx.quadraticCurveTo(-12, 12, -7, 7);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#e2b27a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 5, 7, 2.5, 0, 0, TAU);
      ctx.stroke();

      ctx.fillStyle = "#32231c";
      ctx.beginPath();
      ctx.ellipse(-3.5, 14, 1.2, jumping ? 1.8 : 2.1, 0, 0, TAU);
      ctx.ellipse(3.5, 14, 1.2, jumping ? 1.8 : 2.1, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "rgba(70, 38, 28, .8)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 17, 2, .15, Math.PI - .15);
      ctx.stroke();

      ctx.fillStyle = "rgba(239, 177, 121, .68)";
      ctx.beginPath();
      ctx.arc(-7, 15, 1.5, 0, TAU);
      ctx.arc(7, 15, 1.5, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    spawnThermalCracks() {
      const level = this.currentLevel();
      if (!level.thermalCracks) {
        this.thermalCracks = [];
        return;
      }
      this.thermalCracks = Array.from({ length: 3 }, (_, index) => ({
        id: index + 1,
        laneIndex: index * 2,
        patternIndex: index,
        state: "dormant",
        timer: 7 + index * 1.2,
        hitPlayer: false
      }));
    }

    getThermalDifficulty() {
      return this.clamp(this.elapsed / Math.max(1, this.currentLevel().duration * .82), 0, 1);
    }

    getThermalCoolingFactor() {
      const level = this.currentLevel();
      if (!level.hasReserveNode || level.reserveTargetWater <= 0) {
        return this.hiddenMechanismActive ? .25 : 0;
      }
      const reserveCooling = this.clamp(this.reserveWater / level.reserveTargetWater, 0, 1);
      return this.clamp(reserveCooling + (this.hiddenMechanismActive ? .25 : 0), 0, 1);
    }

    getThermalCrackSpread(crack) {
      if (crack.state === "warning") {
        return .2 + .3 * (1 - this.clamp(crack.timer / crack.warningDuration, 0, 1));
      }
      if (crack.state === "active") {
        return .5 + .5 * (1 - this.clamp(crack.timer / crack.activeDuration, 0, 1));
      }
      return 0;
    }

    getThermalCrackSegments(crack, spread) {
      if (spread <= 0) return [];
      const worldWidth = this.environment.right - this.environment.left;
      const difficulty = this.getThermalDifficulty();
      const cooling = this.getThermalCoolingFactor();
      const envelopeWidth = Math.min(
        worldWidth * .3,
        Math.max(36, worldWidth * (.14 + difficulty * .14) * spread * (1 - cooling * .18))
      );
      const lane = THERMAL_CRACK_LANES[crack.laneIndex];
      const center = this.clamp(
        this.environment.left + worldWidth * lane,
        this.environment.left + envelopeWidth / 2,
        this.environment.right - envelopeWidth / 2
      );
      const pattern = THERMAL_CRACK_PATTERNS[crack.patternIndex];
      return pattern.segments.map(({ offset, scale }) => {
        const width = envelopeWidth * scale;
        const x = center + envelopeWidth * offset - width / 2;
        const left = this.clamp(x, this.environment.left, this.environment.right);
        const right = this.clamp(x + width, this.environment.left, this.environment.right);
        return { x: left, width: right - left };
      }).filter((segment) => segment.width > 0);
    }

    getThermalCrackHeight(spread) {
      return (30 + (110 + 190 * this.getThermalDifficulty()) * spread) *
        (1 - this.getThermalCoolingFactor() * .18);
    }

    isBlockInThermalZone(block, crack, spread) {
      const hotTop = this.environment.groundY - this.getThermalCrackHeight(spread);
      return this.getThermalCrackSegments(crack, spread).some((segment) =>
        block.x + block.width > segment.x &&
        block.x < segment.x + segment.width &&
        block.y + block.height > hotTop &&
        block.y < this.environment.groundY
      );
    }

    isBlockInThermalPreview(block) {
      return this.thermalCracks.some((crack) => {
        if (crack.state !== "warning") return false;
        return this.isBlockInThermalZone(block, crack, 1);
      });
    }

    updateThermalCracks(dt) {
      if (this.thermalCracks.length === 0) return;
      const groundY = this.environment.groundY;
      const player = this.player;
      const difficulty = this.getThermalDifficulty();

      for (const crack of this.thermalCracks) {
        crack.timer -= dt;
        if (crack.timer <= 0) {
          if (crack.state === "dormant") {
            crack.state = "warning";
            crack.warningDuration = CRACK_WARNING_DURATION - difficulty * .8;
            crack.timer = crack.warningDuration;
            this.playGateTone("warning");
            const centerX = this.environment.left + (this.environment.right - this.environment.left) *
              THERMAL_CRACK_LANES[crack.laneIndex];
            this.burst(centerX, groundY - 4, "#f2a25a", 6);
          } else if (crack.state === "warning") {
            crack.state = "active";
            crack.activeDuration = CRACK_ACTIVE_DURATION + difficulty * .8;
            crack.timer = crack.activeDuration;
            crack.hitPlayer = false;
            this.playGateTone("crack");
            this.burst(this.environment.left + (this.environment.right - this.environment.left) *
              THERMAL_CRACK_LANES[crack.laneIndex], groundY - 6, "#ff7847", 12);
          } else {
            crack.state = "dormant";
            crack.patternIndex = (crack.patternIndex + 1) % THERMAL_CRACK_PATTERNS.length;
            crack.laneIndex = (crack.laneIndex + crack.id + 1) % THERMAL_CRACK_LANES.length;
            crack.timer = Math.max(1.7, 3.8 - difficulty * 1.9);
          }
        }

        if (crack.state === "active" && !crack.hitPlayer) {
          const spread = this.getThermalCrackSpread(crack);
          const segments = this.getThermalCrackSegments(crack, spread);
          const hotTop = groundY - this.getThermalCrackHeight(spread);
          const overlapsHeat = segments.some((segment) =>
            player.x + player.width > segment.x &&
            player.x < segment.x + segment.width &&
            player.y + player.height > hotTop &&
            player.y < groundY
          );
          if (overlapsHeat && player.invulnerable <= 0) {
            crack.hitPlayer = true;
            this.lives -= 1;
            this.flash = 1;
            player.invulnerable = this.currentLevel().hitInvulnerability || 1.15;
            player.vy = -420;
            player.vx = player.x + player.width / 2 <
              this.environment.left + (this.environment.right - this.environment.left) *
              THERMAL_CRACK_LANES[crack.laneIndex] ? -200 : 200;
            player.grounded = false;
            player.coyoteTime = 0;
            this.valveNotice = `BURNED BY ${THERMAL_CRACK_PATTERNS[crack.patternIndex].name} CRACK!`;
            this.noticeTone = "error";
            this.valveNoticeTime = 1.8;
            this.burst(player.x + player.width / 2, player.y + player.height, "#ff683b", 16);
            this.updateHud();
            if (this.lives <= 0) {
              this.stateManager.transition(GAME_STATE.GAME_OVER);
              return;
            }
          }
        }
      }

      let puzzleChanged = false;
      const activeCracks = this.thermalCracks.filter((crack) => crack.state === "active");
      for (const block of this.blocks) {
        const wasScorched = block.scorchTime > 0;
        block.scorchTime = Math.max(0, block.scorchTime - dt);
        const exposed = activeCracks.some((crack) => {
          const spread = this.getThermalCrackSpread(crack);
          return this.isBlockInThermalZone(block, crack, spread);
        });
        if (exposed && block.scorchTime <= 0) {
          block.heatExposure += dt;
          if (block.heatExposure >= CRACK_SCORCH_THRESHOLD) {
            block.heatExposure = 0;
            block.scorchTime = CRACK_SCORCH_DURATION;
            puzzleChanged = true;
            this.valveNotice = `BLOCK #${block.id} OVERHEATED · MOVE IT CLEAR OF THE CRACK`;
            this.noticeTone = "error";
            this.valveNoticeTime = 1.8;
            this.playGateTone("close");
            this.burst(block.x + block.width / 2, block.y + block.height / 2, "#ff7847", 10);
          }
        } else {
          block.heatExposure = Math.max(0, block.heatExposure - dt * 1.5);
        }
        if (wasScorched && block.scorchTime === 0) puzzleChanged = true;
      }
      if (puzzleChanged) this.evaluatePolarityConnections(false);
    }

    drawHiddenMechanisms(time) {
      if (this.hiddenMechanisms.length === 0) return;
      const ctx = this.ctx;
      for (const mechanism of this.hiddenMechanisms) {
        const visible = mechanism.revealed || mechanism.active;
        ctx.save();
        ctx.translate(mechanism.x, mechanism.y);
        ctx.globalAlpha = visible ? 1 : .16;
        ctx.fillStyle = mechanism.active ? "#91d0a6" : "#806149";
        ctx.beginPath();
        ctx.moveTo(-13, 14);
        ctx.lineTo(-9, -8);
        ctx.quadraticCurveTo(0, -18, 9, -8);
        ctx.lineTo(13, 14);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = mechanism.active ? "#c9f1ce" : "rgba(224, 188, 132, .7)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = mechanism.active ? "#d4f2d2" : "#d8b07a";
        ctx.beginPath();
        ctx.arc(0, 1 + (mechanism.active ? 4 : -2), 4, 0, TAU);
        ctx.fill();
        if (visible) {
          ctx.textAlign = "center";
          ctx.font = "7px 'DM Mono', monospace";
          ctx.fillStyle = mechanism.active ? "#b9ecc8" : "#f0d7b1";
          ctx.fillText(mechanism.active ? "AQUEDUCT LOCKED" : "HIDDEN GLYPH · C", 0, -21);
        }
        ctx.restore();
      }
    }

    drawThermalCracks(time) {
      if (this.thermalCracks.length === 0) return;
      const ctx = this.ctx;
      const y = this.environment.groundY;
      const anim = this.reduceMotion ? 0 : time;
      const visibleCracks = this.thermalCracks.filter((crack) =>
        crack.state === "warning" || crack.state === "active"
      );
      const dangerSegments = [];
      for (const crack of visibleCracks) {
        const spread = this.getThermalCrackSpread(crack);
        const segments = this.getThermalCrackSegments(crack, spread);
        const previewSegments = crack.state === "warning"
          ? this.getThermalCrackSegments(crack, 1)
          : segments;
        dangerSegments.push(...previewSegments);
        const heatHeight = this.getThermalCrackHeight(spread);
        const hotTop = y - heatHeight;
        const previewTop = y - this.getThermalCrackHeight(1);
        const pattern = THERMAL_CRACK_PATTERNS[crack.patternIndex];
        const cx = this.environment.left + (this.environment.right - this.environment.left) *
          THERMAL_CRACK_LANES[crack.laneIndex];
        ctx.save();

        for (const segment of segments) {
          const gradient = ctx.createLinearGradient(0, hotTop, 0, y);
          if (crack.state === "active") {
            const intensity = .18 + Math.sin(anim * 11 + crack.id) * .04;
            gradient.addColorStop(0, `rgba(255, 124, 56, ${intensity})`);
            gradient.addColorStop(1, "rgba(255, 77, 42, .76)");
            ctx.fillStyle = gradient;
            ctx.fillRect(segment.x, hotTop, segment.width, heatHeight);
          } else {
            gradient.addColorStop(0, "rgba(249, 183, 87, .04)");
            gradient.addColorStop(1, "rgba(249, 145, 58, .22)");
            ctx.fillStyle = gradient;
            ctx.fillRect(segment.x, hotTop, segment.width, heatHeight);
          }

          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.strokeStyle = crack.state === "active" ? "#ffb08a" : "#ffd27a";
          ctx.lineWidth = crack.state === "active" ? 3 : 2;
          ctx.beginPath();
          ctx.moveTo(segment.x, y + 1);
          ctx.lineTo(segment.x + segment.width * .28, y + 5);
          ctx.lineTo(segment.x + segment.width * .52, y - 1);
          ctx.lineTo(segment.x + segment.width * .74, y + 5);
          ctx.lineTo(segment.x + segment.width, y + 1);
          ctx.stroke();

          if (crack.state === "active") {
            const flameCount = Math.max(2, Math.floor(segment.width / 28));
            for (let flame = 0; flame < flameCount; flame += 1) {
              const fx = segment.x + segment.width * ((flame + .5) / flameCount);
              const fh = 12 + (this.reduceMotion ? 0 : Math.sin(anim * 15 + flame) * 5);
              ctx.fillStyle = "rgba(255, 154, 68, .84)";
              ctx.beginPath();
              ctx.moveTo(fx - 4, y + 1);
              ctx.lineTo(fx, y - fh);
              ctx.lineTo(fx + 4, y + 1);
              ctx.closePath();
              ctx.fill();
            }
          }
        }

        if (crack.state === "warning") {
          ctx.strokeStyle = "rgba(255, 203, 121, .8)";
          ctx.lineWidth = 1;
          ctx.setLineDash([5, 4]);
          for (const segment of previewSegments) {
            ctx.strokeRect(segment.x, previewTop, segment.width, y - previewTop);
          }
          ctx.setLineDash([]);
        }

        if (crack.state === "warning") {
          const frac = 1 - this.clamp(crack.timer / crack.warningDuration, 0, 1);
          const labelY = Math.max(112, previewTop - 14);
          ctx.fillStyle = "rgba(22, 14, 10, .85)";
          ctx.fillRect(cx - 42, labelY, 84, 5);
          ctx.fillStyle = "#f5b04f";
          ctx.fillRect(cx - 42, labelY, 84 * frac, 5);
          ctx.font = "8px 'DM Mono', monospace";
          ctx.textAlign = "center";
          ctx.fillStyle = "#ffd88a";
          ctx.fillText(`${pattern.name} · MOVE BLOCKS`, cx, labelY - 4);
        } else {
          ctx.font = "8px 'DM Mono', monospace";
          ctx.textAlign = "center";
          ctx.fillStyle = "#ffb89e";
          ctx.fillText(`${pattern.name} · SPREADING`, cx, Math.max(112, hotTop - 8));
        }
        ctx.restore();
      }

      if (dangerSegments.length > 0) {
        const sorted = dangerSegments.sort((a, b) => a.x - b.x);
        let safeStart = this.environment.left;
        ctx.save();
        ctx.setLineDash([3, 5]);
        ctx.strokeStyle = "rgba(123, 213, 192, .66)";
        ctx.fillStyle = "rgba(153, 235, 213, .86)";
        ctx.font = "7px 'DM Mono', monospace";
        ctx.textAlign = "center";
        for (const segment of sorted) {
          if (segment.x - safeStart > 54) {
            const safeCenter = (safeStart + segment.x) / 2;
            ctx.beginPath();
            ctx.moveTo(safeStart + 3, y + 10);
            ctx.lineTo(segment.x - 3, y + 10);
            ctx.stroke();
            if (segment.x - safeStart > 86) ctx.fillText("COOL", safeCenter, y + 21);
          }
          safeStart = Math.max(safeStart, segment.x + segment.width);
        }
        if (this.environment.right - safeStart > 54) {
          ctx.beginPath();
          ctx.moveTo(safeStart + 3, y + 10);
          ctx.lineTo(this.environment.right - 3, y + 10);
          ctx.stroke();
          if (this.environment.right - safeStart > 86) {
            ctx.fillText("COOL", (safeStart + this.environment.right) / 2, y + 21);
          }
        }
        ctx.restore();
      }
    }

    drawBlocks(time) {
      const ctx = this.ctx;
      this.drawBridgeZones();
      for (const link of this.magnetLinks) {
        const ax = link.a.x + link.a.width / 2;
        const ay = link.a.y + link.a.height / 2;
        const bx = link.b.x + link.b.width / 2;
        const by = link.b.y + link.b.height / 2;
        ctx.save();
        ctx.strokeStyle = link.type === "attract"
          ? `rgba(145, 224, 178, ${.22 + link.strength * .45})`
          : `rgba(242, 162, 102, ${.22 + link.strength * .45})`;
        ctx.lineWidth = 1.5 + link.strength * 1.2;
        ctx.setLineDash(link.type === "attract" ? [5, 4] : [2, 4]);
        if (!this.reduceMotion) {
          ctx.lineDashOffset = (link.type === "attract" ? -1 : 1) * time * 26;
        }
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.restore();
      }

      for (const block of this.blocks) {
        this.drawPolarityBlock(block, time);
      }

      this.drawBridges(time);

      for (const err of this.invalidPairLinks) {
        ctx.save();
        ctx.strokeStyle = "#eb7256";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(err.seamX, err.seamY, 10, 0, TAU);
        ctx.fillStyle = "rgba(46, 16, 12, .9)";
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(err.seamX - 4, err.seamY - 4);
        ctx.lineTo(err.seamX + 4, err.seamY + 4);
        ctx.moveTo(err.seamX + 4, err.seamY - 4);
        ctx.lineTo(err.seamX - 4, err.seamY + 4);
        ctx.stroke();
        ctx.restore();
      }
    }

    drawBridgeZones() {
      const ctx = this.ctx;
      const requirements = this.currentLevel().requiredBlockConnections;
      const zones = requirements.map((requirement, index) => ({
        requirement,
        index,
        platform: requirement.bayIndex === null
          ? null
          : this.getBridgeBay(requirement.bayIndex),
        connected: this.blockConnections.some((connection) =>
          (connection.aId === requirement.a && connection.bId === requirement.b) ||
          (connection.aId === requirement.b && connection.bId === requirement.a)
        )
      })).filter((zone) => zone.platform);
      if (zones.length === 0) return;

      const blockSize = this.width < 560 ? 38 : BLOCK_SIZE;
      ctx.save();
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 5]);
      for (let i = 1; i < zones.length; i += 1) {
        const previous = zones[i - 1];
        const current = zones[i];
        ctx.strokeStyle = previous.connected && current.connected
          ? "rgba(145, 208, 166, .62)"
          : "rgba(207, 151, 94, .42)";
        ctx.beginPath();
        ctx.moveTo(previous.platform.x + previous.platform.width, previous.platform.y - blockSize / 2);
        ctx.lineTo(current.platform.x, current.platform.y - blockSize / 2);
        ctx.stroke();
      }

      ctx.setLineDash([4, 3]);
      for (const zone of zones) {
        const { platform, requirement, index, connected } = zone;
        const x = platform.x + 3;
        const y = platform.y - blockSize - 4;
        const width = platform.width - 6;
        const height = blockSize + 8;
        ctx.fillStyle = connected ? "rgba(145, 208, 166, .12)" : "rgba(207, 151, 94, .06)";
        ctx.fillRect(x, y, width, height);
        ctx.strokeStyle = connected ? "rgba(145, 208, 166, .88)" : "rgba(220, 174, 116, .76)";
        ctx.strokeRect(x, y, width, height);
        ctx.setLineDash([]);
        ctx.textAlign = "center";
        ctx.font = "7px 'DM Mono', monospace";
        ctx.fillStyle = connected ? "#b9ecc8" : "#f0d7b1";
        ctx.fillText(`BAY ${index + 1} · #${requirement.a} ↔ #${requirement.b}`, platform.x + platform.width / 2, y - 5);
        ctx.setLineDash([4, 3]);
      }
      ctx.restore();
    }

    drawBridges(time) {
      const ctx = this.ctx;
      for (const bridge of this.bridges) {
        const eased = 1 - Math.pow(1 - bridge.progress, 3);
        const spanW = bridge.width * eased;
        const centerX = bridge.x + bridge.width / 2;
        const leftX = centerX - spanW / 2;
        const deckY = bridge.y - 3;
        const pulse = this.reduceMotion ? 0 : Math.sin(time * 3.5) * .12;

        ctx.save();
        ctx.shadowColor = `rgba(145, 208, 166, ${.55 + pulse})`;
        ctx.shadowBlur = 14;
        const grad = ctx.createLinearGradient(leftX, deckY, leftX + spanW, deckY + bridge.height);
        grad.addColorStop(0, "#5da87a");
        grad.addColorStop(.5, "#b5ebc5");
        grad.addColorStop(1, "#5da87a");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(leftX, deckY, spanW, 7, 3);
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.strokeStyle = "#e4ffec";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(leftX + 3, deckY + 1.5);
        ctx.lineTo(leftX + spanW - 3, deckY + 1.5);
        ctx.stroke();

        if (bridge.progress >= .85) {
          ctx.fillStyle = "rgba(18, 42, 28, .92)";
          ctx.strokeStyle = "#91d0a6";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(bridge.seamX, bridge.seamY, 8, 0, TAU);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(bridge.seamX - 3.5, bridge.seamY);
          ctx.lineTo(bridge.seamX - 1, bridge.seamY + 2.8);
          ctx.lineTo(bridge.seamX + 4, bridge.seamY - 2.5);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    drawPolarityBlock(block, time) {
      const ctx = this.ctx;
      const { x, y, width, height, polarity } = block;
      const positive = polarity === POLARITY.POSITIVE;
      const selected = block.id === this.selectedBlockId;
      const hovered = block.id === this.hoveredBlockId;
      const dragging = block.id === this.draggingBlockId;
      const threatened = this.isBlockInThermalPreview(block);
      const cx = x + width / 2;
      const cy = y + height / 2;
      const pulse = this.reduceMotion ? 0 : Math.sin(time * 4 + block.id) * .12;

      ctx.save();
      ctx.shadowColor = positive
        ? `rgba(240, 146, 74, ${selected ? .72 : .35})`
        : `rgba(108, 206, 224, ${selected ? .72 : .35})`;
      ctx.shadowBlur = selected ? 18 : hovered ? 12 : 8;

      const body = ctx.createLinearGradient(x, y, x + width, y + height);
      if (positive) {
        body.addColorStop(0, "#f2b068");
        body.addColorStop(.45, "#c96f3b");
        body.addColorStop(1, "#6b331d");
      } else {
        body.addColorStop(0, "#8ad8e3");
        body.addColorStop(.45, "#3b7f92");
        body.addColorStop(1, "#1c3c4a");
      }
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.roundRect(x, y, width, height, 7);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Distinct ceramic face pattern: warm sun-diamond for positive, cool wave-bands for negative
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x + 3, y + 3, width - 6, height - 6, 5);
      ctx.clip();
      ctx.strokeStyle = positive ? "rgba(255, 226, 178, .28)" : "rgba(202, 245, 255, .28)";
      ctx.lineWidth = 1.2;
      if (positive) {
        ctx.beginPath();
        ctx.moveTo(cx, y + 5);
        ctx.lineTo(x + width - 5, cy);
        ctx.lineTo(cx, y + height - 5);
        ctx.lineTo(x + 5, cy);
        ctx.closePath();
        ctx.stroke();
      } else {
        for (const offsetY of [-9, 9]) {
          ctx.beginPath();
          ctx.moveTo(x + 5, cy + offsetY);
          ctx.quadraticCurveTo(cx, cy + offsetY + (offsetY < 0 ? 4 : -4), x + width - 5, cy + offsetY);
          ctx.stroke();
        }
      }
      ctx.restore();

      if (threatened || block.heatExposure > 0 || block.scorchTime > 0) {
        ctx.fillStyle = block.scorchTime > 0
          ? "rgba(255, 82, 45, .52)"
          : `rgba(255, 151, 66, ${threatened ? .2 : .18 + block.heatExposure * .35})`;
        ctx.beginPath();
        ctx.roundRect(x + 3, y + 3, width - 6, height - 6, 5);
        ctx.fill();
        ctx.font = "7px 'DM Mono', monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = "#fff0d4";
        ctx.fillText(block.scorchTime > 0 ? "HOT" : threatened ? "MOVE" : "HEATING", cx, y - 5);
      }

      // Recessed center medallion for clear polarity symbol
      ctx.fillStyle = positive ? "rgba(49, 24, 15, .74)" : "rgba(15, 34, 43, .76)";
      ctx.beginPath();
      ctx.arc(cx, cy, width * .29, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = positive ? "rgba(255, 215, 160, .65)" : "rgba(182, 239, 250, .65)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Crisp geometric + or - polarity symbol
      const arm = width * .16;
      ctx.lineCap = "round";
      ctx.strokeStyle = positive ? "#fff1d4" : "#e7fbff";
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(cx - arm, cy);
      ctx.lineTo(cx + arm, cy);
      if (positive) {
        ctx.moveTo(cx, cy - arm);
        ctx.lineTo(cx, cy + arm);
      }
      ctx.stroke();

      // Outer border & hover/selection/pairing cues
      ctx.strokeStyle = block.pairError
        ? "#eb7256"
        : block.pairedWithId !== null
          ? "#91d0a6"
          : selected
            ? (positive ? "#ffe7ba" : "#c4f6ff")
            : hovered
              ? "rgba(255, 240, 214, .85)"
              : (positive ? "rgba(255, 212, 158, .72)" : "rgba(176, 236, 245, .72)");
      ctx.lineWidth = (selected || block.pairError || block.pairedWithId !== null) ? 2.4 : hovered ? 2 : 1.5;
      ctx.beginPath();
      ctx.roundRect(x, y, width, height, 7);
      ctx.stroke();

      ctx.fillStyle = "rgba(18, 13, 10, .78)";
      ctx.beginPath();
      ctx.roundRect(x + 4, y + 4, 13, 12, 3);
      ctx.fill();
      ctx.font = "7px 'DM Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#fff1d4";
      ctx.fillText(String(block.id), x + 10.5, y + 12.5);

      if (selected) {
        const pad = 4 + (dragging ? 1 : pulse * 4);
        const corner = 7;
        ctx.strokeStyle = positive ? "#ffdca3" : "#b5f2ff";
        ctx.lineWidth = 2;
        for (const [sx, sy, dxSign, dySign] of [
          [x - pad, y - pad, 1, 1],
          [x + width + pad, y - pad, -1, 1],
          [x - pad, y + height + pad, 1, -1],
          [x + width + pad, y + height + pad, -1, -1]
        ]) {
          ctx.beginPath();
          ctx.moveTo(sx + dxSign * corner, sy);
          ctx.lineTo(sx, sy);
          ctx.lineTo(sx, sy + dySign * corner);
          ctx.stroke();
        }
        ctx.font = "8px 'DM Mono', monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = positive ? "#ffe4b5" : "#c7f5ff";
        ctx.fillText(positive ? "+ SELECTED" : "− SELECTED", cx, y - 9);
      }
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

    formatTime(seconds) {
      const safe = Math.max(0, Math.ceil(seconds));
      const minutes = Math.floor(safe / 60);
      const remainder = safe % 60;
      return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
    }

    toggleHint() {
      if (!this.hintsEnabled) {
        this.valveNotice = "HINTS ARE DISABLED IN SETTINGS";
        this.valveNoticeTime = 1.8;
        return;
      }
      if (this.hintVisible) {
        this.hideHint();
        return;
      }
      this.hintCount += 1;
      let hint;
      if (!this.isPolarityMatched()) {
        const next = this.currentLevel().requiredBlockConnections.find((connection) =>
          !this.blockConnections.some((link) =>
            (link.aId === connection.a && link.bId === connection.b) ||
            (link.aId === connection.b && link.bId === connection.a)
          )
        );
        hint = next
          ? next.bayIndex === null
            ? `Move blocks #${next.a} and #${next.b} close together. Opposite symbols attract; wrong or same-polarity pairs do not form a bridge.`
            : `Connect blocks #${next.a} and #${next.b} inside Bay ${next.bayIndex + 1}. Opposite symbols attract; wrong bays repel.`
          : "Recheck the numbered bridge route.";
      } else if (!this.isWaterBalanced()) {
        hint = this.currentLevel().hasReserveNode
          ? `Balance all three nodes: Source ${this.currentLevel().sourceTargetWater}%, Reserve ${this.currentLevel().reserveTargetWater}%, Receiver ${this.currentLevel().targetWater}%. Close both valves before the gate can open.`
          : `Move the Bronze Valve until Source reaches ${this.currentLevel().sourceTargetWater}% and Receiver reaches ${this.currentLevel().targetWater}%.`;
      } else if (this.hiddenMechanismActive === false && this.currentLevel().hiddenMechanism) {
        hint = "The concealed glyph near the left side can lock the moving platforms. Return left and press C.";
      } else if (this.gateWindowExpired || this.gateOpen) {
        hint = "The center gate is the exit. During the open window, move straight through the arch before the timer expires.";
      } else {
        hint = "Your bridge and water targets are ready. Close every valve and keep the puzzle stable until the gate begins to open.";
      }
      this.hintVisible = true;
      this.ui.hintCopy.textContent = hint;
      this.ui.hintCard.hidden = false;
      this.ui.hintButton.setAttribute("aria-expanded", "true");
      this.ui.hintButton.querySelector("span:nth-child(2)").textContent = "Hide hint";
    }

    hideHint() {
      this.hintVisible = false;
      if (!this.ui.hintCard) return;
      this.ui.hintCard.hidden = true;
      this.ui.hintButton.setAttribute("aria-expanded", "false");
      const label = this.ui.hintButton.querySelector("span:nth-child(2)");
      if (label) label.textContent = "Request a hint";
    }

    clamp(value, min, max) {
      return Math.max(min, Math.min(max, value));
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    new CeramicClepsydra();
  }, { once: true });
})();
