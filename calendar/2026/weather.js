// Weather of the advent calendar: one scene per themed "week" (see themes.js).
//
//   theme-1 (days 1-6)    drifting fog and falling autumn leaves that pile up on the ground
//   theme-2 (days 7-12)   clear starry night, hoar frost: the doors of the calendar slowly freeze over
//   theme-3 (days 13-18)  snowfall with snow piling up on the ground
//   theme-4 (days 19-24)  the same snowfall plus a comet that comes closer every day
//
// Weather.mount(holder, { themeId, day, doors }) draws on a canvas inside `holder` (fixed, click-through,
// behind the page) and returns a teardown function. `day` is the day the page pretends to be on
// (the real date, or ?day=N when testing); it sets how far the frost has spread and how close the comet is.
// With prefers-reduced-motion everything runs at 40 % speed and the frost does not creep while the page is open.
const Weather = (() => {
  "use strict";

  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  const rand = (lo, hi) => lo + Math.random() * (hi - lo);

  // ---------------------------------------------------------------- fog (week 1)
  function fogScene(env) {
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 256;
    const sctx = sprite.getContext("2d");
    const grad = sctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, "rgba(205,214,203,1)");
    grad.addColorStop(0.5, "rgba(205,214,203,0.45)");
    grad.addColorStop(1, "rgba(205,214,203,0)");
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 256, 256);

    let banks = [];
    function build() {
      banks = [];
      const count = clamp(Math.round(env.width / 160), 5, 12);
      for (let i = 0; i < count; i++) {
        const w = rand(0.45, 0.9) * env.width;
        banks.push({
          x: rand(-w / 2, env.width),
          y: env.height * rand(0.35, 1.0),
          w,
          h: w * rand(0.28, 0.45),
          vx: rand(4, 11) * (Math.random() < 0.5 ? -1 : 1),
          alpha: rand(0.07, 0.16),
          phase: rand(0, 6.28),
        });
      }
    }
    return {
      resize: build,
      update(dt) {
        banks.forEach((b) => {
          b.x += b.vx * dt;
          if (b.x - b.w / 2 > env.width) b.x = -b.w / 2;
          if (b.x + b.w / 2 < 0) b.x = env.width + b.w / 2;
        });
      },
      draw(ctx, t) {
        banks.forEach((b) => {
          ctx.globalAlpha = b.alpha * (0.8 + 0.2 * Math.sin(t * 0.25 + b.phase));
          ctx.drawImage(sprite, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
        });
        ctx.globalAlpha = 1;
        // a thicker layer of mist lying on the ground
        const g = ctx.createLinearGradient(0, env.height - 180, 0, env.height);
        g.addColorStop(0, "rgba(205,214,203,0)");
        g.addColorStop(1, "rgba(205,214,203,0.16)");
        ctx.fillStyle = g;
        ctx.fillRect(0, env.height - 180, env.width, 180);
      },
    };
  }

  // ---------------------------------------------------------------- leaves (week 1)
  const LEAF_COLORS = ["#e8943a", "#cf6a22", "#a8431f", "#d9b13b", "#8a5a2b", "#b9772f"];

  function drawLeafShape(ctx, s) {
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.bezierCurveTo(s * 0.9, -s * 0.5, s * 0.7, s * 0.5, 0, s * 0.8);
    ctx.bezierCurveTo(-s * 0.7, s * 0.5, -s * 0.9, -s * 0.5, 0, -s);
    ctx.fill();
  }

  function leavesScene(env, day) {
    const target = Math.round(clamp(48 + day * 4, 50, 75));
    const leaves = [];
    // The pile on the ground: height per column plus the leaves lying on it (drawn on top of the pile).
    const MAX_LANDED = 220;
    let bins = [];
    let binWidth = 4;
    let landed = [];

    function spawn(leaf, anywhere) {
      leaf.x = rand(-20, env.width + 20);
      leaf.y = anywhere ? rand(-20, env.height) : rand(-60, -15);
      leaf.size = rand(8, 17);
      leaf.vy = rand(22, 52);
      leaf.swayAmp = rand(18, 46);
      leaf.swaySpeed = rand(0.5, 1.2);
      leaf.phase = rand(0, 6.28);
      leaf.angle = rand(0, 6.28);
      leaf.spin = rand(-1.2, 1.2);
      leaf.flip = rand(0, 6.28);
      leaf.flipSpeed = rand(1, 2.6);
      leaf.color = LEAF_COLORS[Math.floor(Math.random() * LEAF_COLORS.length)];
      return leaf;
    }
    for (let i = 0; i < target; i++) leaves.push(spawn({}, true));

    function groundHeight(px) {
      if (!bins.length) return 0;
      return bins[Math.max(0, Math.min(bins.length - 1, Math.floor(px / binWidth)))];
    }

    function addLeaf(leaf) {
      if (!bins.length) return;
      const idx = Math.floor(leaf.x / binWidth);
      const spread = Math.max(2, Math.round(leaf.size / binWidth));
      for (let k = -spread; k <= spread; k++) {
        const j = idx + k;
        if (j < 0 || j >= bins.length) continue;
        const weight = 1 - Math.abs(k) / (spread + 1);
        bins[j] = Math.min(env.height * 0.2, bins[j] + leaf.size * 0.55 * weight);
      }
      const center = Math.max(1, Math.min(bins.length - 2, idx));
      bins[center] = (bins[center - 1] + bins[center] + bins[center + 1]) / 3;
      landed.push({
        x: leaf.x,
        y: env.floorY - groundHeight(leaf.x) + leaf.size * 0.3,
        size: leaf.size * 0.8,
        angle: rand(-1.4, 1.4) + Math.PI / 2,
        color: leaf.color,
      });
      if (landed.length > MAX_LANDED) landed.shift();
    }

    function prefill() {
      // later days of the week start with a thicker pile
      bins = new Array(Math.max(1, Math.ceil(env.width / binWidth))).fill(0);
      landed = [];
      const base = 14 + clamp((day - 1) / 5, 0, 1) * 34;
      for (let i = 0; i < bins.length; i++) {
        bins[i] = base * (0.6 + 0.4 * Math.sin(i * 0.31) * Math.sin(i * 0.083 + 1));
      }
      const count = Math.round(base * 3);
      for (let i = 0; i < count; i++) {
        const x = rand(0, env.width);
        landed.push({
          x,
          y: env.floorY - groundHeight(x) + rand(-2, 8),
          size: rand(6, 12),
          angle: rand(0, 6.28),
          color: LEAF_COLORS[Math.floor(Math.random() * LEAF_COLORS.length)],
        });
      }
    }

    function drawPile(ctx) {
      const maxH = bins.reduce((m, v) => (v > m ? v : m), 0);
      if (maxH <= 0.5) return;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, env.height);
      ctx.lineTo(0, env.floorY - bins[0]);
      for (let i = 0; i < bins.length; i++) ctx.lineTo(i * binWidth, env.floorY - bins[i]);
      ctx.lineTo(env.width, env.height);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, env.floorY - maxH, 0, env.floorY);
      g.addColorStop(0, "rgba(168,86,30,0.95)");
      g.addColorStop(1, "rgba(70,34,14,0.97)");
      ctx.fillStyle = g;
      ctx.fill();
      landed.forEach((l) => {
        ctx.save();
        ctx.translate(l.x, l.y);
        ctx.rotate(l.angle);
        ctx.fillStyle = l.color;
        ctx.globalAlpha = 0.95;
        drawLeafShape(ctx, l.size);
        ctx.restore();
      });
      ctx.restore();
    }

    function drawLeaf(ctx, leaf) {
      const s = leaf.size;
      ctx.save();
      ctx.translate(leaf.x, leaf.y);
      ctx.rotate(leaf.angle);
      ctx.scale(Math.cos(leaf.flip) * 0.85 + (Math.cos(leaf.flip) < 0 ? -0.15 : 0.15), 1);
      ctx.fillStyle = leaf.color;
      ctx.globalAlpha = 0.9;
      drawLeafShape(ctx, s);
      ctx.strokeStyle = "rgba(60,25,10,0.55)";
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.9);
      ctx.lineTo(0, s * 1.1);
      ctx.stroke();
      ctx.restore();
    }

    return {
      resize() {
        binWidth = Math.max(2, Math.floor(4 * env.dpr)) / env.dpr;
        prefill();
        leaves.forEach((l) => spawn(l, true));
      },
      update(dt, t) {
        const wind = Math.sin(t * 0.15) * 14;
        leaves.forEach((l) => {
          l.y += l.vy * dt;
          l.x += (wind + Math.sin(l.phase + t * l.swaySpeed) * l.swayAmp) * dt;
          l.angle += l.spin * dt;
          l.flip += l.flipSpeed * dt;
          if (l.x < -30) l.x = env.width + 30;
          if (l.x > env.width + 30) l.x = -30;
          if (l.y + l.size * 0.5 >= env.floorY - groundHeight(l.x)) {
            addLeaf(l);
            spawn(l, false);
          } else if (l.y > env.height + 30) {
            spawn(l, false);
          }
        });
      },
      draw(ctx) {
        drawPile(ctx);
        leaves.forEach((l) => drawLeaf(ctx, l));
        ctx.globalAlpha = 1;
      },
    };
  }

  // ---------------------------------------------------------------- night sky (week 2)
  // A clear frosty night: deep sky, a moon, twinkling stars, now and then a shooting star, ice dust in the air.
  function nightScene(env) {
    let stars = [];
    let dust = [];
    let shooting = null;
    let nextShot = rand(6, 14);

    function build() {
      const count = clamp(Math.round((env.width * env.height) / 5500), 90, 420);
      stars = [];
      for (let i = 0; i < count; i++) {
        const big = Math.random() < 0.08;
        stars.push({
          x: rand(0, env.width),
          y: rand(0, env.height * 0.95),
          r: big ? rand(1.3, 2) : rand(0.4, 1.2),
          phase: rand(0, 6.28),
          speed: rand(0.6, 2.4),
          big,
          warm: Math.random() < 0.25,
        });
      }
      dust = [];
      for (let i = 0; i < 40; i++) {
        dust.push({ x: rand(0, env.width), y: rand(0, env.height), r: rand(0.5, 1.4), vy: rand(4, 12), phase: rand(0, 6.28), twinkle: rand(1.5, 4) });
      }
    }

    function drawMoon(ctx) {
      const r = clamp(env.width * 0.025, 18, 36);
      const mx = env.width * 0.1;
      const my = env.height * 0.2;
      const halo = ctx.createRadialGradient(mx, my, r * 0.6, mx, my, r * 5);
      halo.addColorStop(0, "rgba(220,235,255,0.22)");
      halo.addColorStop(1, "rgba(220,235,255,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(mx, my, r * 5, 0, 6.2832);
      ctx.fill();
      // crescent: a bright disc with a darker disc cut out of it
      ctx.save();
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, 6.2832);
      ctx.clip();
      ctx.fillStyle = "#f2f6ff";
      ctx.fillRect(mx - r, my - r, r * 2, r * 2);
      ctx.fillStyle = "#0a1220";
      ctx.beginPath();
      ctx.arc(mx + r * 0.45, my - r * 0.2, r * 0.92, 0, 6.2832);
      ctx.fill();
      ctx.restore();
    }

    return {
      resize: build,
      update(dt, t) {
        dust.forEach((d) => {
          d.y += d.vy * dt;
          d.x += Math.sin(d.phase + t * 0.6) * 5 * dt;
          if (d.y > env.height + 5) {
            d.y = -5;
            d.x = rand(0, env.width);
          }
        });
        nextShot -= dt;
        if (!shooting && nextShot <= 0) {
          shooting = { x: rand(env.width * 0.3, env.width), y: rand(0, env.height * 0.3), life: 0, vx: -rand(520, 760), vy: rand(150, 260) };
          nextShot = rand(9, 20);
        }
        if (shooting) {
          shooting.life += dt;
          shooting.x += shooting.vx * dt;
          shooting.y += shooting.vy * dt;
          if (shooting.life > 0.9) shooting = null;
        }
      },
      draw(ctx, t) {
        const sky = ctx.createLinearGradient(0, 0, 0, env.height);
        sky.addColorStop(0, "#03060f");
        sky.addColorStop(0.65, "#0a1424");
        sky.addColorStop(1, "#142234");
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, env.width, env.height);

        stars.forEach((st) => {
          const tw = 0.55 + 0.45 * Math.sin(st.phase + t * st.speed);
          const a = (0.35 + 0.65 * tw).toFixed(2);
          ctx.fillStyle = st.warm ? `rgba(255,236,200,${a})` : `rgba(225,238,255,${a})`;
          ctx.beginPath();
          ctx.arc(st.x, st.y, st.r, 0, 6.2832);
          ctx.fill();
          if (st.big) {
            ctx.strokeStyle = `rgba(225,238,255,${(0.25 * tw).toFixed(2)})`;
            ctx.lineWidth = 0.8;
            const len = st.r * 5 * tw;
            ctx.beginPath();
            ctx.moveTo(st.x - len, st.y);
            ctx.lineTo(st.x + len, st.y);
            ctx.moveTo(st.x, st.y - len);
            ctx.lineTo(st.x, st.y + len);
            ctx.stroke();
          }
        });
        drawMoon(ctx);

        dust.forEach((d) => {
          const a = 0.2 + 0.5 * Math.max(0, Math.sin(d.phase + t * d.twinkle));
          ctx.fillStyle = `rgba(225,243,255,${a.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.r, 0, 6.2832);
          ctx.fill();
        });

        if (shooting) {
          const k = 1 - shooting.life / 0.9;
          const tx = shooting.x - shooting.vx * 0.12;
          const ty = shooting.y - shooting.vy * 0.12;
          const g = ctx.createLinearGradient(shooting.x, shooting.y, tx, ty);
          g.addColorStop(0, `rgba(255,255,255,${(0.9 * k).toFixed(2)})`);
          g.addColorStop(1, "rgba(255,255,255,0)");
          ctx.strokeStyle = g;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(shooting.x, shooting.y);
          ctx.lineTo(tx, ty);
          ctx.stroke();
        }
      },
    };
  }

  // ---------------------------------------------------------------- snow (weeks 3 and 4)
  function snowScene(env, day) {
    const targetFlakes = Math.min(500, 140 + day * 8);
    const flakes = [];
    let bins = [];
    let binWidth = 4;

    function createFlake(x, y) {
      return {
        x,
        y,
        r: 0.8 + Math.random() * 2.4,
        vy: 18 + Math.random() * 26,
        swayAmp: 10 + Math.random() * 26,
        swaySpeed: 0.2 + Math.random() * 0.4,
        phase: Math.random() * Math.PI * 2,
        angle: Math.random() * Math.PI * 2,
        spin: -0.35 + Math.random() * 0.7,
      };
    }

    function resetFlake(flake) {
      flake.x = Math.random() * env.width;
      flake.y = -20 - Math.random() * 40;
      flake.r = 0.8 + Math.random() * 2.4;
      flake.vy = 18 + Math.random() * 28;
      flake.swayAmp = 10 + Math.random() * 28;
      flake.swaySpeed = 0.2 + Math.random() * 0.45;
      flake.phase = Math.random() * Math.PI * 2;
      flake.angle = Math.random() * Math.PI * 2;
      flake.spin = -0.35 + Math.random() * 0.7;
    }

    function groundHeight(px) {
      if (!bins.length) return 0;
      const idx = Math.max(0, Math.min(bins.length - 1, Math.floor(px / binWidth)));
      return bins[idx];
    }

    function addSnow(px, amount) {
      if (!bins.length) return;
      const idx = Math.floor(px / binWidth);
      for (let k = -2; k <= 2; k++) {
        const j = idx + k;
        if (j < 0 || j >= bins.length) continue;
        const weight = k === 0 ? 1 : Math.abs(k) === 1 ? 0.65 : 0.35;
        bins[j] = Math.min(env.height * 0.35, bins[j] + amount * weight);
      }
      const center = Math.max(1, Math.min(bins.length - 2, idx));
      bins[center] = (bins[center - 1] + bins[center] + bins[center + 1]) / 3;
    }

    function drawGround(ctx) {
      if (!bins.length) return;
      const maxSnow = bins.reduce((m, v) => (v > m ? v : m), 0);
      if (maxSnow <= 0.5) return;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, env.height);
      ctx.lineTo(0, env.floorY - bins[0]);
      for (let i = 0; i < bins.length; i++) {
        ctx.lineTo(i * binWidth, env.floorY - bins[i]);
      }
      ctx.lineTo(env.width, env.height);
      ctx.closePath();
      const fadeTop = Math.max(env.floorY - maxSnow - 20, env.floorY - 220);
      const gradient = ctx.createLinearGradient(0, env.floorY, 0, fadeTop);
      gradient.addColorStop(0, "rgba(255,255,255,0.95)");
      gradient.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gradient;
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = "rgba(255,255,255,0.7)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    function drawArmSegments(context, length) {
      const branch1 = -length * 0.58;
      const branch2 = -length * 0.82;
      context.moveTo(0, 0);
      context.lineTo(0, -length);
      context.moveTo(0, branch1);
      context.lineTo(length * 0.28, branch1 + length * 0.22);
      context.moveTo(0, branch1);
      context.lineTo(-length * 0.28, branch1 + length * 0.22);
      context.moveTo(0, branch2);
      context.lineTo(length * 0.22, branch2 + length * 0.18);
      context.moveTo(0, branch2);
      context.lineTo(-length * 0.22, branch2 + length * 0.18);
    }

    function drawHexPath(context, radius) {
      for (let i = 0; i <= 6; i++) {
        const ang = Math.PI / 6 + (i * Math.PI) / 3;
        const x = Math.cos(ang) * radius;
        const y = Math.sin(ang) * radius;
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
    }

    function drawStylizedFlake(ctx, flake) {
      const size = 6 + flake.r * 4.5;
      const alpha = Math.min(0.95, 0.35 + flake.r * 0.2);
      ctx.save();
      ctx.translate(flake.x, flake.y);
      ctx.rotate(flake.angle);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
      ctx.lineWidth = Math.max(0.6, size * 0.12);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((Math.PI * 2 * i) / 6);
        drawArmSegments(ctx, size);
        ctx.restore();
      }
      ctx.stroke();
      const inner = size * 0.55;
      ctx.lineWidth = Math.max(0.5, size * 0.08);
      ctx.beginPath();
      drawHexPath(ctx, inner);
      ctx.stroke();
      const diagX = Math.cos(Math.PI / 6) * inner;
      const diagY = Math.sin(Math.PI / 6) * inner;
      ctx.beginPath();
      ctx.moveTo(0, -inner);
      ctx.lineTo(0, inner);
      ctx.moveTo(-diagX, -diagY);
      ctx.lineTo(diagX, diagY);
      ctx.moveTo(-diagX, diagY);
      ctx.lineTo(diagX, -diagY);
      ctx.stroke();
      ctx.restore();
    }

    return {
      resize() {
        binWidth = Math.max(2, Math.floor(4 * env.dpr)) / env.dpr;
        bins = new Array(Math.max(1, Math.ceil(env.width / binWidth))).fill(0);
        // a bed of snow to start with, deeper later in the week
        const bed = 10 + ((day - 1) % 6) * 7;
        for (let i = 0; i < bins.length; i++) {
          bins[i] = bed * (0.7 + 0.3 * Math.sin(i * 0.23) * Math.sin(i * 0.071 + 2));
        }
        if (!flakes.length) {
          for (let i = 0; i < targetFlakes; i++) {
            flakes.push(createFlake(Math.random() * env.width, Math.random() * env.height));
          }
        } else {
          flakes.forEach((f) => {
            f.x = Math.random() * env.width;
            f.y = Math.random() * env.height;
          });
        }
      },
      update(dt, t) {
        const wind = Math.sin(t * 0.12) * 6;
        for (let i = 0; i < flakes.length; i++) {
          const flake = flakes[i];
          flake.y += flake.vy * dt;
          flake.x += wind * dt + Math.sin(flake.phase + t * flake.swaySpeed) * flake.swayAmp * dt * 0.6;
          flake.angle += flake.spin * dt;
          if (flake.x < -20) flake.x = env.width + 20;
          if (flake.x > env.width + 20) flake.x = -20;
          const groundY = env.floorY - groundHeight(flake.x);
          if (flake.y + flake.r >= groundY) {
            addSnow(flake.x, flake.r * 8);
            resetFlake(flake);
            continue;
          }
          if (flake.y - flake.r > env.height + 40) resetFlake(flake);
        }
      },
      draw(ctx) {
        ctx.save();
        for (let i = 0; i < flakes.length; i++) drawStylizedFlake(ctx, flakes[i]);
        ctx.restore();
        drawGround(ctx);
      },
    };
  }

  // ---------------------------------------------------------------- comet (week 4)
  // Far away on day 19 (a faint dot with a short tail), closer every day: on day 24 it hangs big in the sky.
  // The tails are drawn in tail coordinates: x runs along the tail away from the head, y across it.
  function cometScene(env, day) {
    const progress = clamp((day - 19) / 5, 0, 1);
    const rays = Array.from({ length: 9 }, () => ({ off: rand(-1, 1), len: rand(0.5, 1), a: rand(0.12, 0.3), phase: rand(0, 6.28), speed: rand(0.8, 2) }));
    const sparks = Array.from({ length: 70 }, () => ({ s: Math.random(), off: rand(-1, 1), speed: rand(0.02, 0.06), size: rand(0.6, 1.6) }));

    return {
      resize() {},
      update(dt) {
        sparks.forEach((sp) => {
          sp.s += sp.speed * dt;
          if (sp.s > 1) {
            sp.s = 0;
            sp.off = rand(-1, 1);
          }
        });
      },
      draw(ctx, t) {
        const p = clamp(progress + (Math.min(t, 600) / 600) * 0.04, 0, 1); // it also creeps a little while the page is open
        const scale = Math.max(Math.min(env.width, env.height * 1.6) / 900, 0.6);
        const hx = env.width * (0.88 - 0.08 * p); // stays beside the grid, the doors would hide it
        const hy = env.height * (0.1 + 0.22 * p);
        const r = (2 + 7 * p) * scale;
        const len = (140 + 460 * p) * scale;
        const ang = -0.42; // the tail points up and to the right, away from the way it flies
        const pulse = 0.92 + 0.08 * Math.sin(t * 1.7);

        ctx.save();
        ctx.translate(hx, hy);
        ctx.rotate(ang);
        ctx.globalCompositeOperation = "lighter";

        // dust tail: wide, curved, warm, soft
        const dustLen = len * 0.85;
        const dust = ctx.createLinearGradient(0, 0, dustLen, 0);
        dust.addColorStop(0, "rgba(255,232,180,0.26)");
        dust.addColorStop(0.5, "rgba(255,214,150,0.07)");
        dust.addColorStop(1, "rgba(255,200,140,0)");
        ctx.fillStyle = dust;
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.bezierCurveTo(dustLen * 0.35, -r * 2.5, dustLen * 0.7, -r * 3 + dustLen * 0.02, dustLen, -r * 3 + dustLen * 0.1);
        ctx.bezierCurveTo(dustLen * 0.75, r * 2 + dustLen * 0.06, dustLen * 0.35, r * 2.6, 0, r);
        ctx.closePath();
        ctx.fill();

        // ion tail: straight, narrow, blue-green, fading to a point
        const ion = ctx.createLinearGradient(0, 0, len, 0);
        ion.addColorStop(0, "rgba(160,235,255,0.6)");
        ion.addColorStop(0.4, "rgba(120,200,255,0.25)");
        ion.addColorStop(1, "rgba(120,190,255,0)");
        ctx.fillStyle = ion;
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.8);
        ctx.quadraticCurveTo(len * 0.5, -r * 1.3, len, 0);
        ctx.quadraticCurveTo(len * 0.5, r * 1.3, 0, r * 0.8);
        ctx.fill();

        // thin shimmering streaks inside the ion tail
        ctx.lineWidth = Math.max(0.6, r * 0.12);
        rays.forEach((ray) => {
          const a = ray.a * (0.6 + 0.4 * Math.sin(t * ray.speed + ray.phase));
          const rl = len * ray.len;
          const g = ctx.createLinearGradient(0, 0, rl, 0);
          g.addColorStop(0, `rgba(210,245,255,${a.toFixed(2)})`);
          g.addColorStop(1, "rgba(210,245,255,0)");
          ctx.strokeStyle = g;
          ctx.beginPath();
          ctx.moveTo(0, ray.off * r * 0.6);
          ctx.lineTo(rl, ray.off * r * 0.08);
          ctx.stroke();
        });

        // sparks drifting out along the tail
        sparks.forEach((sp) => {
          const x = sp.s * dustLen;
          const y = sp.off * r * (0.6 + 3 * sp.s) + sp.s * sp.s * dustLen * 0.12;
          const alpha = Math.pow(1 - sp.s, 1.6) * 0.9;
          ctx.fillStyle = `rgba(255,240,215,${alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(x, y, sp.size * scale, 0, 6.2832);
          ctx.fill();
        });
        ctx.restore();

        // coma: a green-blue halo around a white-hot core, with a four-pointed glint
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const halo = ctx.createRadialGradient(hx, hy, 0, hx, hy, r * 7);
        halo.addColorStop(0, `rgba(200,255,240,${(0.5 * pulse).toFixed(2)})`);
        halo.addColorStop(0.3, "rgba(120,220,220,0.18)");
        halo.addColorStop(1, "rgba(120,200,230,0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(hx, hy, r * 7, 0, 6.2832);
        ctx.fill();
        const core = ctx.createRadialGradient(hx, hy, 0, hx, hy, r * 1.6);
        core.addColorStop(0, `rgba(255,255,255,${pulse.toFixed(2)})`);
        core.addColorStop(0.5, "rgba(235,250,255,0.8)");
        core.addColorStop(1, "rgba(200,240,255,0)");
        ctx.fillStyle = core;
        ctx.beginPath();
        ctx.arc(hx, hy, r * 1.6, 0, 6.2832);
        ctx.fill();
        const glint = r * 4.5 * pulse;
        ctx.strokeStyle = "rgba(235,250,255,0.4)";
        ctx.lineWidth = Math.max(0.7, r * 0.1);
        ctx.beginPath();
        ctx.moveTo(hx - glint, hy);
        ctx.lineTo(hx + glint, hy);
        ctx.moveTo(hx, hy - glint);
        ctx.lineTo(hx, hy + glint);
        ctx.stroke();
        ctx.restore();
      },
    };
  }

  // ---------------------------------------------------------------- frost on the doors (week 2)
  // Every door gets its own threshold; the frost level of the page rises with the date (day 7 barely,
  // day 12 almost everywhere) and keeps creeping while the page is open, so the doors freeze over one by one.
  function frostDoors(doors, day, animated) {
    const base = clamp((day - 6) / 6, 0, 1) * 0.7;
    const startedAt = performance.now();
    const thresholds = doors.map(() => rand(0, 0.8));
    function apply() {
      const grown = animated ? Math.min((performance.now() - startedAt) / 120000, 1) * 0.22 : 0;
      const level = base + grown;
      doors.forEach((door, i) => {
        const f = clamp((level - thresholds[i]) / 0.25, 0, 1) * 0.9;
        door.style.setProperty("--frost", f.toFixed(3));
      });
    }
    apply();
    const timer = animated ? setInterval(apply, 1500) : null;
    return () => {
      if (timer) clearInterval(timer);
      doors.forEach((door) => door.style.removeProperty("--frost"));
    };
  }

  // ---------------------------------------------------------------- mount
  const SCENES = {
    "theme-1": (env, day) => [fogScene(env), leavesScene(env, day)],
    "theme-2": (env) => [nightScene(env)],
    "theme-3": (env, day) => [snowScene(env, day)],
    "theme-4": (env, day) => [cometScene(env, day), snowScene(env, day)],
  };

  function mount(holder, options) {
    const { themeId, day = 1, doors = [] } = options || {};
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    holder.innerHTML = "";
    const cleanups = [];

    if (themeId === "theme-2") {
      cleanups.push(frostDoors(doors, day, !reduced));
    }

    const build = SCENES[themeId];
    if (!build) {
      return () => cleanups.forEach((fn) => fn());
    }

    const canvas = document.createElement("canvas");
    canvas.className = "snow-canvas";
    canvas.setAttribute("aria-hidden", "true");
    holder.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return () => cleanups.forEach((fn) => fn());
    }

    const env = { width: 0, height: 0, floorY: 0, dpr: 1 };
    const scenes = build(env, day);
    let running = true;
    let raf = null;
    let last = performance.now();
    let elapsed = 0;

    function resize() {
      env.dpr = Math.min(window.devicePixelRatio || 1, 2);
      env.width = window.innerWidth;
      env.height = window.innerHeight;
      // the piles of leaves and snow lie on the path of the footer (calendar.css), not below it
      const track = document.getElementById("footerTrack");
      const pathShown = track && getComputedStyle(track, "::before").display !== "none";
      env.floorY = env.height - (pathShown ? 34 : 0);
      canvas.width = Math.floor(env.width * env.dpr);
      canvas.height = Math.floor(env.height * env.dpr);
      canvas.style.width = env.width + "px";
      canvas.style.height = env.height + "px";
      ctx.setTransform(env.dpr, 0, 0, env.dpr, 0, 0);
      scenes.forEach((s) => s.resize());
    }

    function loop(now) {
      if (!running) return;
      const dt = Math.min(0.05, (now - last) / 1000) * (reduced ? 0.4 : 1); // calmer, not off
      last = now;
      elapsed += dt;
      ctx.clearRect(0, 0, env.width, env.height);
      scenes.forEach((s) => {
        s.update(dt, elapsed);
        s.draw(ctx, elapsed);
      });
      raf = requestAnimationFrame(loop);
    }

    window.addEventListener("resize", resize);
    resize();
    loop(performance.now());

    cleanups.push(() => {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      canvas.remove();
    });
    return () => cleanups.forEach((fn) => fn());
  }

  return { mount };
})();
