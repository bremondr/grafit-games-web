// Easter egg: two little characters in a transparent fixed layer over the whole page.
//
//   blue  = the repairer (arrow keys, Space jumps), turns the string lights ON at the top,
//   red   = the breaker  (W A S D, W also jumps on the ground), turns them OFF at the top.
//
// Down on the strip in the footer they run, jump onto the footer text and push it around. The left
// and right edge of the viewport are walls: hold the direction into a wall and the character clings
// to it, then climbs up and down (sprite turned by 90 degrees, feet on the wall). At the very top,
// at the height of the string lights, it does its job.
//
// Layout contract (index.html / calendar.css): #postavicky is a fixed, click-through, aria-hidden layer
// with two .postavicka sprites (12x20 px frames, 9 frames per sheet), #footerTrack is the strip,
// #footerText the text that gets pushed, .lights the string of lights.
// Sprite frames (guessed from the sheets): 0,1,2 = walk cycle (arms up), 4 = standing, 7 = in the air.
(() => {
  "use strict";

  const layer = document.getElementById("postavicky");
  const track = document.getElementById("footerTrack");
  const text = document.getElementById("footerText");
  const lights = document.querySelector(".lights");
  if (!layer || !track || !text) {
    return;
  }
  // Phones and tablets have no keyboard: the layer is hidden by CSS, nothing runs here.
  if (window.matchMedia("(hover: none) and (pointer: coarse)").matches) {
    return;
  }

  const STEP = 1000 / 60; // physics runs at a fixed 60 Hz whatever the display refresh rate
  const ACCEL = 0.28;
  const FRICTION = 0.86;
  // Week 2 (theme-2) has an ice floor: slow to get going, long to stop.
  const ICE_ACCEL = 0.1;
  const ICE_FRICTION = 0.982;
  const MAX_SPEED = 3.4;
  const GRAVITY = 0.3;
  const JUMP_FORCE = 5.5;
  const CLIMB_SPEED = 3; // about as fast as walking
  const WALL_JUMP_VX = 3;
  const REATTACH_BLOCK = 12; // frames after leaving a wall during which it cannot grab again
  const TEXT_PLATFORM_MARGIN = 5;
  const LIGHTS_BOTTOM = 55; // the strand in XMasLights.png: 22 of 64 rows at 320 px / 128 px = 2.5x
  const ACTION_COOLDOWN = 1100; // ms between two switches by the same character
  const WALK_CYCLE = [0, 1, 2, 1];
  const WORK_CYCLE = [0, 1, 2, 1]; // arms up: patting snow
  const TIRED_AFTER = 10000; // ms without a key: the character nods off
  const SLEEP_AFTER = 18000; // ms without a key: it lies down and sleeps
  const BUILD_AFTER = 6000; // week 3: ms of quiet before the two start building the snowman
  const BUILD_PAUSE = 2500; // ms between two stages of the snowman
  const WORK_MS = 4500; // ms one stage takes
  const SNOWMAN_STAGES = 4;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const DEFS = [
    {
      id: "modra",
      action: "on",
      jumpOnUp: false,
      keys: { left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown", jump: "Space" },
    },
    {
      id: "cervena",
      action: "off",
      jumpOnUp: true,
      keys: { left: "KeyA", right: "KeyD", up: "KeyW", down: "KeyS", jump: null },
    },
  ];
  const KEYMAP = {};
  DEFS.forEach((def, index) => {
    Object.entries(def.keys).forEach(([control, code]) => {
      if (code) {
        KEYMAP[code] = { index, control };
      }
    });
  });

  const env = { width: 0, floor: 0, feet: 0 };
  const textState = { x: 0, vx: 0, width: 150, lastEdge: null };
  const chars = DEFS.map((def) => ({
    def,
    el: layer.querySelector(`.postavicka--${def.id}`),
    ctl: { left: false, right: false, up: false, down: false, jump: false },
    fw: 36,
    fh: 60,
    x: 0, // left edge (upright)
    h: 0, // height of the feet above the floor
    vx: 0,
    vy: 0, // up is positive
    grounded: true,
    onText: false,
    facing: 1,
    wall: 0, // 0 free, -1 left wall, 1 right wall
    cy: 0, // vertical centre in viewport pixels while on a wall
    climbDir: -1,
    phase: 0,
    block: 0,
    nextAction: 0,
    lastTransform: "",
    lastFrame: -1,
    rest: 0, // 0 awake, 1 tired (nodding), 2 asleep (lying down)
    idleSince: performance.now(),
    auto: null, // {phase: "walk" | "work", targetX, faceDir, lead, until}: building the snowman on its own
    z: null,
  }));
  if (chars.some((c) => !c.el)) {
    return;
  }

  let raf = 0;
  let lastTime = 0;
  let acc = 0;
  let blocked = false;
  let lastBuildEnd = 0;
  const snowman = { el: null, ctx: null, active: false, stage: 0, drawn: -1, x: 0 };

  // ---------- environment ----------

  function measureSprites() {
    chars.forEach((c) => {
      c.fw = c.el.offsetWidth || c.fw;
      c.fh = c.el.offsetHeight || c.fh;
    });
    env.feet = parseFloat(getComputedStyle(layer).getPropertyValue("--feet")) || 12;
  }

  function measureFrame() {
    env.width = document.documentElement.clientWidth || window.innerWidth || 0;
    env.floor = track.getBoundingClientRect().bottom - env.feet;
    textState.width = text.offsetWidth || textState.width;
  }

  function maxTextX() {
    return Math.max(env.width - textState.width, 0);
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function init() {
    measureSprites();
    measureFrame();
    textState.x = maxTextX() / 2;
    const blueLeft = Math.random() < 0.5;
    chars.forEach((c, i) => {
      const left = (i === 0) === blueLeft;
      c.x = left ? 0 : Math.max(env.width - c.fw, 0);
      c.facing = left ? 1 : -1;
    });
    window.addEventListener("keydown", onKeyDown);
    setInterval(housekeeping, 1000);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", releaseAll);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", wake, { passive: true });
    window.addEventListener("load", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    wake();
  }

  function onResize() {
    const oldWidth = env.width || 1;
    measureSprites();
    measureFrame();
    const scale = env.width / oldWidth;
    textState.x = clamp(textState.x * scale, 0, maxTextX());
    chars.forEach((c) => {
      c.x = clamp(c.x * scale, 0, Math.max(env.width - c.fw, 0));
      if (c.wall) {
        c.cy = clamp(c.cy, c.fw / 2, Math.max(env.floor - c.fw / 2, c.fw / 2));
      }
    });
    wake();
  }

  function onVisibility() {
    if (document.hidden) {
      releaseAll();
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    } else {
      wake();
    }
  }

  // ---------- resting, sleeping and the snowman ----------

  // A key of one character wakes only that character (the other keeps dozing or sleeping).
  // Building the snowman stops for both, because it needs both; the one that was building was busy, not idle.
  function noteActivity(index) {
    const now = performance.now();
    chars.forEach((c, i) => {
      if (i === index) {
        c.rest = 0;
        c.idleSince = now;
        c.auto = null;
      } else if (c.auto) {
        c.auto = null;
        c.idleSince = now;
      }
    });
  }

  function placeZ(c, x, y) {
    if (!c.z) {
      c.z = document.createElement("span");
      c.z.className = "postavicka-z";
      c.z.textContent = "z Z";
      layer.appendChild(c.z);
    }
    c.z.style.left = `${Math.round(x)}px`;
    c.z.style.top = `${Math.round(y)}px`;
    c.z.classList.add("on");
  }

  function stepAuto(c) {
    const a = c.auto;
    const now = performance.now();
    c.h = 0;
    c.vy = 0;
    c.grounded = true;
    c.onText = false;
    if (a.phase === "walk") {
      const dx = a.targetX - (c.x + c.fw / 2);
      const speed = 1.8;
      if (Math.abs(dx) <= speed) {
        c.x += dx;
        c.vx = 0;
        c.facing = a.faceDir;
        a.phase = "work";
        a.until = now + WORK_MS;
      } else {
        c.vx = Math.sign(dx) * speed;
        c.x += c.vx;
        c.facing = c.vx > 0 ? 1 : -1;
        c.phase += Math.abs(c.vx);
      }
    } else {
      c.vx = 0;
      c.phase += 1;
      if (now >= a.until) {
        c.auto = null;
        c.idleSince = now;
        if (a.lead) {
          snowman.stage = Math.min(snowman.stage + 1, SNOWMAN_STAGES);
          lastBuildEnd = now;
        }
      }
    }
  }

  function snowmanPixel() {
    return (chars[0].fw || 48) / 12;
  }

  // The snowman in week 3 (a finished one stays in week 4). Pixel art on a small canvas, drawn stage by stage.
  function drawSnowman() {
    const W = 15;
    const H = 26;
    if (!snowman.el) {
      snowman.el = document.createElement("canvas");
      snowman.el.className = "snowman";
      snowman.el.width = W;
      snowman.el.height = H;
      snowman.el.setAttribute("aria-hidden", "true");
      layer.appendChild(snowman.el);
      snowman.ctx = snowman.el.getContext("2d");
    }
    const g = snowman.ctx;
    g.clearRect(0, 0, W, H);
    const disc = (cx, cy, r, fill) => {
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
          if (d <= r + 1) {
            g.fillStyle = d > r ? "#1b2630" : fill(x + 0.5 - cx, y + 0.5 - cy, r);
            g.fillRect(x, y, 1, 1);
          }
        }
      }
    };
    const snow = (dx, dy, r) => (dx + dy > r * 0.7 ? "#b6d2e6" : "#f4fbff");
    const stage = snowman.stage;
    if (stage >= 1) disc(7.5, 20.5, 5, snow);
    if (stage >= 2) disc(7.5, 13.5, 3.8, snow);
    if (stage >= 3) disc(7.5, 8, 3, snow);
    if (stage >= 4) {
      g.fillStyle = "#1b2630"; // coal eyes
      g.fillRect(6, 7, 1, 1);
      g.fillRect(9, 7, 1, 1);
      g.fillStyle = "#f08a24"; // carrot
      g.fillRect(8, 8, 3, 1);
      g.fillStyle = "#e0463c"; // scarf in the colours of the two characters
      g.fillRect(5, 10, 3, 1);
      g.fillStyle = "#4f8fdc";
      g.fillRect(8, 10, 3, 1);
      g.fillStyle = "#e0463c";
      g.fillRect(10, 11, 1, 2);
      g.fillStyle = "#1b2630"; // hat
      g.fillRect(5, 4, 6, 1);
      g.fillRect(6, 1, 4, 3);
    }
  }

  function initialSnowmanStage() {
    const day = typeof resolvePageDay === "function" ? resolvePageDay() : 13;
    return clamp(Math.floor((day - 13) / 2), 0, 2); // days 13-14 nothing yet, 15-16 a ball, 17-18 two
  }

  function syncSnowman() {
    const theme = document.documentElement.dataset.theme;
    const active = theme === "theme-3" || theme === "theme-4";
    if (active !== snowman.active) {
      snowman.active = active;
      if (active) {
        snowman.stage = theme === "theme-4" ? SNOWMAN_STAGES : initialSnowmanStage();
        snowman.drawn = -1;
      }
    }
    if (!active) {
      if (snowman.el) snowman.el.style.display = "none";
      return;
    }
    snowman.x = Math.round(env.width * 0.72);
    if (snowman.drawn !== snowman.stage) {
      const grew = snowman.drawn >= 0;
      drawSnowman();
      snowman.drawn = snowman.stage;
      if (grew) {
        snowman.el.classList.remove("snowman--pop");
        void snowman.el.offsetWidth;
        snowman.el.classList.add("snowman--pop");
      }
    }
    if (!snowman.el) return;
    const px = snowmanPixel();
    snowman.el.style.display = snowman.stage > 0 ? "block" : "none";
    snowman.el.style.width = `${15 * px}px`;
    snowman.el.style.height = `${26 * px}px`;
    snowman.el.style.left = `${Math.round(snowman.x - 7.5 * px)}px`;
    snowman.el.style.top = `${Math.round(env.floor - 26 * px)}px`;
  }

  function startBuilding() {
    const gap = 7.5 * snowmanPixel() + chars[0].fw / 2 + 6;
    chars.forEach((c, i) => {
      const side = i === 0 ? -1 : 1; // blue stands left of the snowman, red right
      c.rest = 0;
      c.auto = { phase: "walk", targetX: snowman.x + side * gap, faceDir: -side, lead: i === 0, until: 0 };
    });
    wake();
  }

  // Once a second: who is tired, who sleeps, is it time to build.
  function housekeeping() {
    if (document.hidden || blocked || anyKeyDown()) {
      return;
    }
    const now = performance.now();
    syncSnowman();
    let changed = false;
    chars.forEach((c) => {
      if (c.wall || c.auto || !c.grounded || c.h > 0 || c.onText) {
        return;
      }
      const idle = now - c.idleSince;
      const rest = idle > SLEEP_AFTER ? 2 : idle > TIRED_AFTER ? 1 : 0;
      if (rest !== c.rest) {
        c.rest = rest;
        changed = true;
      }
    });
    const ready = chars.every((c) => !c.wall && !c.auto && c.grounded && c.h === 0 && !c.onText);
    const wait = now - lastBuildEnd < 20000 ? BUILD_PAUSE : BUILD_AFTER;
    if (
      ready &&
      snowman.active &&
      snowman.stage < SNOWMAN_STAGES &&
      now - lastBuildEnd > BUILD_PAUSE &&
      chars.every((c) => now - c.idleSince > wait)
    ) {
      startBuilding();
      return;
    }
    if (changed) {
      wake();
    }
  }

  // ---------- keyboard ----------

  function isTypingTarget(element) {
    if (!element || !element.tagName) {
      return false;
    }
    const tag = element.tagName.toLowerCase();
    return tag === "input" || tag === "textarea" || tag === "select" || element.isContentEditable;
  }

  function inPuzzle(element) {
    return Boolean(element && element.closest && element.closest("#puzzlePanel"));
  }

  // True when something else owns the keyboard: a typing field, an open dialog (the game runs in it),
  // or the puzzle (it has its own arrow / Enter / letter handling).
  function keyboardTaken(target) {
    return (
      isTypingTarget(target) ||
      isTypingTarget(document.activeElement) ||
      Boolean(document.querySelector("dialog[open]")) ||
      inPuzzle(target) ||
      inPuzzle(document.activeElement)
    );
  }

  // Space activates a focused button or link; do not steal it from them.
  function spaceBelongsToFocus() {
    const active = document.activeElement;
    return Boolean(active && active.matches && active.matches("button, a[href], summary, [role='button'], [role='link']"));
  }

  function onKeyDown(event) {
    if (event.ctrlKey || event.altKey || event.metaKey) {
      return;
    }
    const mapped = KEYMAP[event.code];
    if (!mapped) {
      return;
    }
    if (keyboardTaken(event.target)) {
      return;
    }
    if (event.code === "Space" && spaceBelongsToFocus()) {
      return;
    }
    chars[mapped.index].ctl[mapped.control] = true;
    noteActivity(mapped.index);
    // Only keys we really use; Up/Down keep scrolling the page until the blue one hangs on a wall.
    const scrolls = event.code === "ArrowUp" || event.code === "ArrowDown";
    if (!scrolls || chars[0].wall !== 0) {
      if (event.code.startsWith("Arrow") || event.code === "Space") {
        event.preventDefault();
      }
    }
    wake();
  }

  function onKeyUp(event) {
    const mapped = KEYMAP[event.code];
    if (mapped) {
      chars[mapped.index].ctl[mapped.control] = false;
    }
  }

  function releaseAll() {
    chars.forEach((c) => {
      c.ctl.left = c.ctl.right = c.ctl.up = c.ctl.down = c.ctl.jump = false;
    });
  }

  function anyKeyDown() {
    return chars.some((c) => c.ctl.left || c.ctl.right || c.ctl.up || c.ctl.down || c.ctl.jump);
  }

  // ---------- string lights ----------

  function lightsAreOn() {
    return !lights || !lights.classList.contains("lights-off");
  }

  function setLights(on, flash) {
    if (!lights || lightsAreOn() === on) {
      return;
    }
    lights.classList.toggle("lights-off", !on);
    lights.classList.toggle("lights-on", on);
    if (flash && !reducedMotion.matches) {
      lights.classList.remove("lights-flash");
      void lights.offsetWidth; // restart the animation
      lights.classList.add("lights-flash");
      setTimeout(() => lights.classList.remove("lights-flash"), 900);
    }
  }

  // ---------- physics ----------

  function stepChar(c) {
    if (c.auto) {
      stepAuto(c);
      return;
    }
    if (c.wall) {
      stepWall(c);
      return;
    }
    const ctl = c.ctl;
    if (c.block > 0) {
      c.block -= 1;
    }
    const icy = document.documentElement.dataset.theme === "theme-2";
    const accel = icy ? ICE_ACCEL : ACCEL;
    if (ctl.left) {
      c.vx = Math.max(c.vx - accel, -MAX_SPEED);
    }
    if (ctl.right) {
      c.vx = Math.min(c.vx + accel, MAX_SPEED);
    }
    if (!ctl.left && !ctl.right) {
      c.vx *= icy ? ICE_FRICTION : FRICTION;
      if (Math.abs(c.vx) < 0.01) {
        c.vx = 0;
      }
    }
    if ((ctl.jump || (c.def.jumpOnUp && ctl.up)) && c.grounded) {
      c.vy = JUMP_FORCE;
      c.grounded = false;
    }
    if (!c.grounded) {
      c.vy -= GRAVITY;
    }
    c.h += c.vy;

    const platformHeight = c.fh * 0.5;
    const centre = c.x + c.fw / 2;
    const overText =
      centre > textState.x - TEXT_PLATFORM_MARGIN && centre < textState.x + textState.width + TEXT_PLATFORM_MARGIN;
    if (overText && c.vy <= 0 && Math.abs(c.h - platformHeight) <= c.fh * 0.35) {
      c.h = platformHeight;
      c.vy = 0;
      c.grounded = true;
      c.onText = true;
    } else if (c.h <= 0) {
      c.h = 0;
      c.vy = Math.max(c.vy, 0);
      c.grounded = true;
      c.onText = false;
    } else {
      c.grounded = false;
      c.onText = false;
    }

    c.x += c.vx;
    const maxX = Math.max(env.width - c.fw, 0);
    if (c.x <= 0 || c.x >= maxX) {
      const side = c.x <= 0 ? -1 : 1;
      c.x = side < 0 ? 0 : maxX;
      c.vx = 0;
      const into = side < 0 ? ctl.left && !ctl.right : ctl.right && !ctl.left;
      if (into && c.block === 0) {
        attach(c, side);
      }
    }
    if (c.vx > 0.1) {
      c.facing = 1;
    } else if (c.vx < -0.1) {
      c.facing = -1;
    }
    c.phase += Math.abs(c.vx);
    if (!c.wall) {
      pushText(c);
    }
  }

  function attach(c, side) {
    c.wall = side;
    c.vx = 0;
    c.vy = 0;
    c.grounded = false;
    c.onText = false;
    c.climbDir = -1;
    const top = c.fw / 2;
    c.cy = clamp(env.floor - c.h - c.fh / 2, top, Math.max(env.floor - c.fw / 2, top));
  }

  function detach(c, vx, vy) {
    const side = c.wall;
    c.x = side < 0 ? 0 : Math.max(env.width - c.fw, 0);
    c.h = Math.max(env.floor - (c.cy + c.fh / 2), 0);
    c.vx = vx;
    c.vy = vy;
    c.grounded = c.h <= 0 && vy <= 0;
    c.wall = 0;
    c.block = REATTACH_BLOCK;
    c.facing = vx > 0 ? 1 : vx < 0 ? -1 : c.facing;
  }

  function stepWall(c) {
    const ctl = c.ctl;
    const side = c.wall;
    const into = side < 0 ? ctl.left : ctl.right;
    const away = side < 0 ? ctl.right : ctl.left;
    const awayDir = -side;
    if (ctl.jump) {
      detach(c, awayDir * WALL_JUMP_VX, JUMP_FORCE * 0.9);
      return;
    }
    if (away && !into) {
      detach(c, awayDir * 2, 0);
      return;
    }
    const dir = (ctl.down ? 1 : 0) - (ctl.up ? 1 : 0);
    if (dir) {
      c.cy += dir * CLIMB_SPEED;
      c.climbDir = dir;
      c.phase += CLIMB_SPEED;
    }
    const minCy = c.fw / 2;
    const maxCy = Math.max(env.floor - c.fw / 2, minCy);
    if (c.cy < minCy) {
      c.cy = minCy;
    }
    if (c.cy >= maxCy) {
      c.cy = maxCy;
      if (ctl.down) {
        detach(c, 0, 0);
        return;
      }
    }
    if (c.cy - c.fw / 2 <= LIGHTS_BOTTOM) {
      const now = performance.now();
      if (now >= c.nextAction) {
        c.nextAction = now + ACTION_COOLDOWN;
        setLights(c.def.action === "on", true);
      }
    }
  }

  // Walking into the text pushes it; both characters can push at once, also against each other.
  function pushText(c) {
    const textMin = textState.x;
    const textMax = textState.x + textState.width;
    const charMin = c.x;
    const charMax = c.x + c.fw;
    const overlapsVertically = c.h < c.fh * 0.25;
    if (!(charMax > textMin && charMin < textMax) || !overlapsVertically || c.onText) {
      return;
    }
    let direction = 0;
    if (c.vx > 0.05) {
      direction = 1;
    } else if (c.vx < -0.05) {
      direction = -1;
    } else if (c.ctl.right && !c.ctl.left) {
      direction = 1;
    } else if (c.ctl.left && !c.ctl.right) {
      direction = -1;
    }
    if (!direction) {
      return;
    }
    const overlap = direction > 0 ? charMax - textMin : textMax - charMin;
    textState.vx += direction * Math.min(Math.max(Math.abs(c.vx) * 0.4, 0.18), 1);
    c.x += direction > 0 ? -overlap : overlap;
  }

  function tick() {
    textState.vx *= 0.9;
    chars.forEach(stepChar);
    textState.x += textState.vx;
    const max = maxTextX();
    if (textState.x < 0) {
      textState.x = 0;
      textState.vx = 0;
    } else if (textState.x > max) {
      textState.x = max;
      textState.vx = 0;
    }
    let edge = null;
    if (textState.x <= 0) {
      edge = "left";
    } else if (textState.x >= max) {
      edge = "right";
    }
    if (edge && edge !== textState.lastEdge) {
      setLights(true, true);
    }
    textState.lastEdge = edge;
  }

  // ---------- drawing ----------

  function pickFrame(c) {
    if (c.wall) {
      if (c.cy - c.fw / 2 <= LIGHTS_BOTTOM) {
        return 7;
      }
      const moving = c.ctl.up !== c.ctl.down;
      return moving ? WALK_CYCLE[Math.floor(c.phase / 8) % 4] : 1;
    }
    if (!c.grounded) {
      return 7;
    }
    if (c.auto && c.auto.phase === "work") {
      return WORK_CYCLE[Math.floor(c.phase / 8) % 4];
    }
    if (Math.abs(c.vx) > 0.1) {
      return WALK_CYCLE[Math.floor(c.phase / 8) % 4];
    }
    if (c.rest === 1) {
      return Math.floor(performance.now() / 1200) % 2 ? 3 : 4; // nodding
    }
    return 4;
  }

  function render() {
    chars.forEach((c) => {
      let cx;
      let cy;
      let rotation = "";
      if (c.wall) {
        cx = c.wall < 0 ? c.fh / 2 : env.width - c.fh / 2;
        cy = c.cy;
        // Feet on the wall, looking along the direction of travel.
        const up = c.climbDir < 0;
        if (c.wall < 0) {
          rotation = up ? "rotate(90deg) scaleX(-1)" : "rotate(90deg)";
        } else {
          rotation = up ? "rotate(-90deg)" : "rotate(-90deg) scaleX(-1)";
        }
      } else if (c.rest === 2 && c.grounded && c.h === 0) {
        // asleep: lying on its back, face up, head towards the side it looked away from
        cx = clamp(c.x + c.fw / 2, c.fh / 2, Math.max(env.width - c.fh / 2, c.fh / 2));
        cy = env.floor - c.fw / 2;
        rotation = c.facing < 0 ? "rotate(90deg) scaleX(-1)" : "rotate(-90deg)";
        placeZ(c, cx + (c.facing < 0 ? c.fh / 2 : -c.fh / 2), cy - c.fw);
      } else {
        cx = c.x + c.fw / 2;
        cy = env.floor - c.h - c.fh / 2;
        rotation = c.facing < 0 ? "scaleX(-1)" : "";
      }
      if (c.z && !(c.rest === 2 && c.grounded && c.h === 0 && !c.wall)) {
        c.z.classList.remove("on");
      }
      const transform = `translate3d(${Math.round(cx - c.fw / 2)}px, ${Math.round(cy - c.fh / 2)}px, 0) ${rotation}`;
      if (transform !== c.lastTransform) {
        c.el.style.transform = transform;
        c.lastTransform = transform;
      }
      const frame = pickFrame(c);
      if (frame !== c.lastFrame) {
        c.el.style.setProperty("--frame", String(frame));
        c.lastFrame = frame;
      }
    });
    text.style.left = `${Math.round(textState.x)}px`;
    syncSnowman();
  }

  function isBusy() {
    if (anyKeyDown() || Math.abs(textState.vx) > 0.01) {
      return true;
    }
    return chars.some((c) => c.auto || c.rest === 1 || (!c.wall && (c.vx !== 0 || c.vy !== 0 || !c.grounded)));
  }

  function frame(time) {
    raf = 0;
    if (document.hidden) {
      return;
    }
    if (!lastTime) {
      lastTime = time;
    }
    acc += Math.min(time - lastTime, 100);
    lastTime = time;
    measureFrame();
    // A dialog (the game lives in it) took the keyboard: let go of everything that is held.
    blocked = Boolean(document.querySelector("dialog[open]"));
    if (blocked && anyKeyDown()) {
      releaseAll();
    }
    let steps = 0;
    while (acc >= STEP && steps < 6) {
      tick();
      acc -= STEP;
      steps += 1;
    }
    if (steps === 6) {
      acc = 0;
    }
    render();
    if (isBusy()) {
      raf = requestAnimationFrame(frame);
    } else {
      lastTime = 0;
      acc = 0;
    }
  }

  // The loop sleeps when nothing moves and no key is held; keys, scrolling and resizing wake it.
  function wake() {
    if (!raf && !document.hidden) {
      lastTime = 0;
      acc = 0;
      raf = requestAnimationFrame(frame);
    }
  }

  init();
})();
