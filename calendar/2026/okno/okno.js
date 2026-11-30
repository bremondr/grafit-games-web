// Window animation: a room with an advent wreath, and a small wordless story behind the window
// for each of the four weeks. Procedural SVG, no libraries, no images, no sound.
//
// Palette: ../calendar.css (the week's variables) and ../themes.js (themeForDay, the same rule as
// the calendar); the scene colours are --o-* in okno.css.
//
// Every story is a set of Web Animations (one per element, all D seconds long), so the whole story can
// be paused (hidden tab), skipped or replayed by setting currentTime. Ambient motion (flames, leaves,
// snow, twinkling) is CSS and loops by itself.
//
// Testing: ?week=1..4 or ?day=N pick the week; ?t=SECONDS freezes the story at that moment;
// ?motion=1 plays the animation even when the system asks for reduced motion.
(() => {
  "use strict";

  // Where "Otevřít kalendář" leads. On grafit.games it is /calendar/ (from 1 Dec 2026 it redirects to the
  // current year, before that it shows the "starts 1 December" page). Anywhere else (staging, localhost)
  // the page is calendar/2026/okno/, so the calendar is the parent folder "../" (the href in index.html).
  // This is the only place to change when the address moves.
  const LIVE_HOSTS = ["grafit.games", "www.grafit.games"];
  const LIVE_CALENDAR_URL = "/calendar/";
  const CALENDAR_URL = LIVE_HOSTS.includes(location.hostname) ? LIVE_CALENDAR_URL : "../";
  const D = 17; // length of every story in seconds; the end card appears then
  const NS = "http://www.w3.org/2000/svg";

  // ---------- which week -------------------------------------------------------------
  function pragueDay() {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Prague", month: "numeric", day: "numeric",
    }).formatToParts(new Date());
    const get = (type) => Number(parts.find((p) => p.type === type).value);
    return get("month") === 12 ? get("day") : get("month") < 12 ? 1 : 24;
  }

  function pickWeek() {
    const params = new URLSearchParams(location.search);
    const week = Number(params.get("week"));
    if (Number.isInteger(week) && week >= 1 && week <= 4) {
      return CALENDAR_THEMES[week - 1];
    }
    // ?day=N and ?theme=... work always here (this page is a promo), like the calendar's overrides.
    return readThemeOverride(true) || themeForDay(pragueDay());
  }

  // ---------- small helpers -----------------------------------------------------------
  const f1 = (n) => Number(n).toFixed(1);
  const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tr = (x = 0, y = 0, s = 1, r = 0) => `translate(${x}px, ${y}px) rotate(${r}deg) scale(${s})`;
    const fbStyle = (o) => `style="transform-box:fill-box;transform-origin:${o}"`;

  function ridge(base, amp, k, ph, fill, bottom = 330) {
    let d = `M0,${bottom}`;
    for (let x = 0; x <= 280; x += 10) {
      d += `L${x},${f1(base + amp * (Math.sin(x * k + ph) + 0.5 * Math.sin(x * k * 2.3 + ph * 1.7)))}`;
    }
    return `<path d="${d}L280,${bottom}Z" fill="${fill}"/>`;
  }

  function roundTrees(base, r, step, fill, seed) {
    const rand = rng(seed);
    let out = "";
    for (let x = -10; x < 300; x += step) {
      const rr = r * (0.8 + 0.5 * rand());
      out += `<circle cx="${f1(x)}" cy="${f1(base - rr * 0.7)}" r="${f1(rr)}"/>`;
    }
    return `<g fill="${fill}">${out}</g>`;
  }

  function fir(x, y, h, fill, snow) {
    const w = h * 0.34;
    const body = `M${x},${y - h} L${x + w * 0.45},${y - h * 0.62} L${x + w * 0.25},${y - h * 0.62} L${x + w * 0.7},${y - h * 0.3} L${x + w * 0.4},${y - h * 0.3} L${x + w},${y} L${x - w},${y} L${x - w * 0.4},${y - h * 0.3} L${x - w * 0.7},${y - h * 0.3} L${x - w * 0.25},${y - h * 0.62} L${x - w * 0.45},${y - h * 0.62}Z`;
    const cap = snow
      ? `<path d="M${x},${y - h} L${f1(x + w * 0.45)},${f1(y - h * 0.62)} L${f1(x - w * 0.45)},${f1(y - h * 0.62)}Z M${f1(x - w * 0.55)},${f1(y - h * 0.3)} L${f1(x - w * 0.3)},${f1(y - h * 0.62)} L${f1(x + w * 0.3)},${f1(y - h * 0.62)} L${f1(x + w * 0.55)},${f1(y - h * 0.3)}Z" fill="${snow}" opacity=".85"/>`
      : "";
    return `<path d="${body}" fill="${fill}"/>${cap}`;
  }

  function bareTree(x, y, len, ang, depth, out) {
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    out.push(`M${f1(x)},${f1(y)}L${f1(x2)},${f1(y2)}`);
    if (depth > 0) {
      bareTree(x2, y2, len * 0.72, ang - 0.5, depth - 1, out);
      bareTree(x2, y2, len * 0.7, ang + 0.45, depth - 1, out);
      if (depth > 1) bareTree(x + (x2 - x) * 0.55, y + (y2 - y) * 0.55, len * 0.5, ang + (depth % 2 ? 0.9 : -0.9), depth - 2, out);
    }
  }

  function bare(x, y, len, seedAng = 0) {
    const out = [];
    bareTree(x, y, len, -Math.PI / 2 + seedAng, 4, out);
    return `<path d="${out.join("")}" fill="none" stroke="var(--o-near)" stroke-width="1.6" stroke-linecap="round"/>`;
  }

  function fern(x, y, ang, len, depth, out) {
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    out.push(`M${f1(x)},${f1(y)}L${f1(x2)},${f1(y2)}`);
    if (depth > 0) {
      for (let i = 1; i <= 3; i++) {
        const k = i / 4;
        const bx = x + (x2 - x) * k;
        const by = y + (y2 - y) * k;
        fern(bx, by, ang + 0.85, len * 0.36, depth - 1, out);
        fern(bx, by, ang - 0.85, len * 0.36, depth - 1, out);
      }
    }
  }

  function ravens() {
    const birds = [[0, 0, 1.4], [26, 12, 1.1], [-24, 16, 1.2], [52, -8, 0.9], [-50, 6, 1], [78, 14, 0.8], [-78, -4, 0.9]];
    return birds.map(([x, y, sc], i) =>
      `<g transform="translate(${x * 1.5},${y * 1.5}) scale(${f1(sc * 1.5)})"><g class="flap" style="--d:${f1(-i * 0.13)}s"><path d="M-10,1 Q-5,-7 0,-1 Q5,-7 10,1 Q5,-2.4 0,2 Q-5,-2.4 -10,1Z" fill="#0b0f0d"/></g></g>`).join("");
  }

  function leaves(count, seed) {
    const rand = rng(seed);
    const colours = ["var(--accent)", "var(--accent-light)", "#c4651f", "#a8461a", "#d9a441"];
    let out = "";
    for (let i = 0; i < count; i++) {
      const x = 10 + rand() * 260;
      const y0 = rand() * 280;
      const size = 0.8 + rand() * 0.6;
      out += `<g transform="translate(${f1(x)},${f1(y0)})"><g class="leaf" style="--y0:${f1(y0)}px;--t:${f1(7 + rand() * 4)}s;--d:${f1(-rand() * 10)}s">` +
        `<path d="M0,0 Q${f1(6 * size)},${f1(-8 * size)} ${f1(12 * size)},0 Q${f1(6 * size)},${f1(8 * size)} 0,0Z" fill="${colours[i % 5]}"/></g></g>`;
    }
    return out;
  }

  function flakes(count, seed, big = 1) {
    const rand = rng(seed);
    let out = "";
    for (let i = 0; i < count; i++) {
      const x = 5 + rand() * 270;
      const y0 = rand() * 300;
      out += `<g transform="translate(${f1(x)},${f1(y0)})"><g class="flake" style="--y0:${f1(y0)}px;--t:${f1(8 + rand() * 5)}s;--d:${f1(-rand() * 12)}s">` +
        `<circle r="${f1((1 + rand() * 1.4) * big)}" fill="var(--o-snow)"/></g></g>`;
    }
    return out;
  }

  function twinkles(count, seed, fill, ymin, yspan) {
    const rand = rng(seed);
    let out = "";
    for (let i = 0; i < count; i++) {
      const sc = 0.5 + rand() * 0.7;
      out += `<use href="#sp" transform="translate(${f1(8 + rand() * 264)},${f1(ymin + rand() * yspan)}) scale(${f1(sc)})" opacity="${f1(0.55 + rand() * 0.45)}" fill="${fill}"/>`;
    }
    return out;
  }

  // ---------- characters and props ------------------------------------------------------
  function hedgehog() {
    let spikes = "";
    const n = 15;
    for (let i = 0; i <= n; i++) {
      const a = Math.PI + (i * Math.PI) / n;
      const k = i % 2 ? 0.8 : 1.06;
      spikes += `${i ? "L" : "M"}${f1(Math.cos(a) * 29 * k + 1)},${f1(-13 + Math.sin(a) * 27 * k)}`;
    }
    return `<g data-n="hedge-fade" ${fbStyle("50% 100%")}><g data-n="hedge-walk"><g data-n="hedge-bob"><g data-n="hedge-tilt" ${fbStyle("50% 100%")}>
      <ellipse cx="2" cy="-12" rx="25" ry="12" fill="#6e4d36"/>
      <path d="${spikes}Z" fill="#4a3424"/>
      <path d="M-18,-26 L-4,-34 M2,-37 L12,-30 M-10,-18 L8,-27" stroke="#8a6445" stroke-width="1.6" stroke-linecap="round" fill="none"/>
      <ellipse cx="25" cy="-9" rx="8.5" ry="6" fill="#dcb892"/>
      <circle cx="32.5" cy="-9.6" r="2.3" fill="#1c1410"/>
      <circle cx="22" cy="-14" r="1.7" fill="#1c1410"/>
      <ellipse cx="-9" cy="-1" rx="6" ry="2.6" fill="#3b2a1d"/><ellipse cx="13" cy="-1" rx="6" ry="2.6" fill="#3b2a1d"/>
      <g data-n="apple-carried"><circle cx="4" cy="-39" r="6.5" fill="#c8402a"/><circle cx="2" cy="-41" r="1.8" fill="#ec8a62" opacity=".8"/><path d="M4,-45 q1,-4 4,-5" stroke="#3b2a1d" stroke-width="1.4" fill="none"/></g>
      <g data-n="leaf-carried"><path d="M-14,-33 Q-8,-41 -2,-33 Q-8,-27 -14,-33Z" fill="var(--accent)"/></g>
    </g></g></g></g>`;
  }

  function kid(coat, hat, scarf) {
    return `<g data-n="@-bob"><g>
      <rect x="-4.5" y="-10" width="3.4" height="10" fill="#26303a"/><rect x="1.1" y="-10" width="3.4" height="10" fill="#26303a"/>
      <path d="M-8,-10 L-6,-29 L6,-29 L8,-10Z" fill="${coat}"/>
      <path d="M5,-26 L15,-19" stroke="${coat}" stroke-width="3.6" stroke-linecap="round"/>
      <circle cx="0" cy="-35" r="6.6" fill="#f0c9a6"/>
      <path d="M-7.4,-36 A7.4,7.4 0 0 1 7.4,-36Z" fill="${hat}"/><circle cx="0" cy="-44" r="2.6" fill="#fff"/>
      <rect x="-6.6" y="-30.6" width="13.2" height="3.6" rx="1.6" fill="${scarf}"/>
      <circle cx="3.2" cy="-35" r=".9" fill="#2a1d16"/>
    </g></g>`;
  }

  function cat() {
    return `<g data-n="cat" ${fbStyle("50% 100%")}><g data-n="cat-walk"><g data-n="cat-hop"><g data-n="cat-sit">
      <g data-n="cat-tail" ${fbStyle("100% 100%")}><path d="M-9,-2 C-27,-2 -29,-19 -20,-24" stroke="#0a0e14" stroke-width="4.2" stroke-linecap="round" fill="none"/></g>
      <path d="M-12,0 C-17,-15 -10,-29 0,-31 C10,-29 14,-15 12,0Z" fill="#0a0e14"/>
      <g data-n="cat-head" ${fbStyle("40% 100%")}>
        <circle cx="4" cy="-37" r="8.6" fill="#0a0e14"/>
        <path d="M-2,-42 L-0.5,-52.5 L6,-44Z M5,-44 L10.5,-52.5 L12,-40Z" fill="#0a0e14"/>
        <ellipse class="blink" cx="9" cy="-38" rx="1.5" ry="1.9" fill="var(--accent-light)"/>
      </g>
    </g>
    <g data-n="cat-stand">
      <path d="M-14,-15 C-25,-17 -27,-30 -20,-35" stroke="#0a0e14" stroke-width="3.6" stroke-linecap="round" fill="none"/>
      <g data-n="leg-b1" ${fbStyle("50% 0%")}><path d="M-11,-10 V0" stroke="#0a0e14" stroke-width="3.4" stroke-linecap="round"/></g>
      <g data-n="leg-a1" ${fbStyle("50% 0%")}><path d="M-7,-10 V0" stroke="#0a0e14" stroke-width="3.4" stroke-linecap="round"/></g>
      <ellipse cx="0" cy="-15" rx="16" ry="7.5" fill="#0a0e14"/>
      <g data-n="leg-a2" ${fbStyle("50% 0%")}><path d="M9,-10 V0" stroke="#0a0e14" stroke-width="3.4" stroke-linecap="round"/></g>
      <g data-n="leg-b2" ${fbStyle("50% 0%")}><path d="M13,-10 V0" stroke="#0a0e14" stroke-width="3.4" stroke-linecap="round"/></g>
      <circle cx="17" cy="-21" r="6.6" fill="#0a0e14"/>
      <path d="M13,-25 L14.5,-33 L19,-26Z M18,-26 L23,-32 L23.5,-22Z" fill="#0a0e14"/>
      <ellipse class="blink" cx="21" cy="-22" rx="1.3" ry="1.7" fill="var(--accent-light)"/>
    </g></g></g></g>`;
  }

  const SP = "M0,-4.5 L1.2,-1.2 L4.5,0 L1.2,1.2 L0,4.5 L-1.2,1.2 L-4.5,0 L-1.2,-1.2Z";

  // A cottage seen from the front. Origin: centre of its base. Door at x 8..32.
  function house(snowRoof) {
    return `<g>
      <path d="M-60,-62 L0,-106 L60,-62Z" fill="var(--o-near)"/>
      ${snowRoof ? '<path d="M-60,-62 L0,-106 L60,-62 L51,-62 L0,-97 L-51,-62Z" fill="var(--o-snow)"/>' : ""}
      <rect x="26" y="-100" width="10" height="26" fill="var(--o-near)"/>
      ${snowRoof ? '<rect x="25" y="-103" width="12" height="4" rx="2" fill="var(--o-snow)"/>' : ""}
      <rect x="-48" y="-64" width="96" height="64" fill="var(--o-hwall)"/>
      <rect x="-48" y="-8" width="96" height="8" fill="#000" opacity=".18"/>
      <rect x="-35" y="-49" width="24" height="22" rx="2" fill="var(--o-near)"/>
      <rect data-n="h-win" x="-35" y="-49" width="24" height="22" rx="2" fill="var(--o-warm)"/>
      <path d="M-23,-49 V-27 M-35,-38 H-11" stroke="var(--o-near)" stroke-width="1.6"/>
      <rect x="8" y="-44" width="24" height="44" fill="url(#doorG)"/>
      <path data-n="h-peek" d="M-26,-27 Q-26,-38 -23,-39 Q-20,-38 -20,-27Z" fill="var(--o-near)"/>
      <rect data-n="h-door" x="8" y="-44" width="24" height="44" fill="var(--o-bark)" ${fbStyle("0% 50%")}/>
      <rect x="3" y="-2" width="34" height="4" rx="1" fill="var(--o-ground2)"/>
      <circle cx="42" cy="-44" r="2.6" fill="var(--o-warm)"/>
      <path data-n="h-spill" d="M8,0 H32 L56,38 H-16Z" fill="url(#spillG)"/>
    </g>`;
  }

  // ---------- the four scenes -------------------------------------------------------------
  const SCENES = {
    "theme-1": {
      desc: "Za oknem podzimní mlha a padá listí. Ježek najde spadlé jablko, naloží si ho na záda a odnese do své nory pod starým stromem.",
      svg() {
        return `
        <rect width="280" height="330" fill="url(#skyG)"/>
        <g data-n="sun"><circle cx="86" cy="78" r="86" fill="url(#sunG)"/><circle cx="86" cy="78" r="15" fill="#f6e6b8" opacity=".75"/></g>
        <g class="drift" style="--d:-6s"><g fill="var(--o-fog)"><ellipse cx="60" cy="70" rx="70" ry="9"/><ellipse cx="120" cy="88" rx="80" ry="8"/></g><ellipse cx="86" cy="80" rx="50" ry="6" fill="#59615a" opacity=".5"/></g>
        <g class="drift" style="--d:-1s"><ellipse cx="150" cy="52" rx="90" ry="10" fill="var(--o-fog)"/><ellipse cx="40" cy="104" rx="64" ry="7" fill="#59615a" opacity=".45"/></g>
        <g data-n="flock">${ravens()}</g>
        ${roundTrees(214, 36, 22, "var(--o-far)", 11)}
        <g data-n="fog-fade"><g class="drift" style="--d:-3s"><rect x="-40" y="176" width="420" height="58" rx="29" fill="var(--o-fog)"/></g></g>
        ${roundTrees(240, 40, 30, "var(--o-mid)", 5)}
        ${ridge(262, 6, 0.03, 1, "var(--o-ground)")}
        <g data-n="fog-fade2"><g class="drift" style="--d:-9s"><rect x="-60" y="238" width="440" height="40" rx="20" fill="var(--o-fog)"/></g></g>
        <g transform="translate(235,288)">
          <path d="M-26,0 C-19,-30 -17,-70 -14,-140 L14,-140 C17,-70 19,-30 28,0Z" fill="var(--o-bark)"/>
          <path d="M-14,-102 Q-48,-114 -70,-150" stroke="var(--o-bark)" stroke-width="5" fill="none" stroke-linecap="round"/>
          <g fill="var(--o-canopy)"><circle cx="0" cy="-150" r="42"/><circle cx="-34" cy="-134" r="26"/><circle cx="34" cy="-136" r="28"/><circle cx="-8" cy="-182" r="26"/></g>
          <g fill="var(--o-canopy2)" opacity=".85"><circle cx="8" cy="-158" r="26"/><circle cx="-26" cy="-148" r="16"/><circle cx="32" cy="-146" r="14"/></g>
          <g data-n="burrow"><path d="M-11,0 L-11,-14 Q-11,-27 0,-27 Q11,-27 11,-14 L11,0Z" fill="#100d09"/>
          <path data-n="burrow-light" d="M-9,0 L-9,-13 Q-9,-24 0,-24 Q9,-24 9,-13 L9,0Z" fill="var(--o-warm)"/></g>
        </g>
        <g transform="translate(165,150)"><g data-n="apple-fall"><circle r="6.8" fill="#c8402a"/><circle cx="-2" cy="-2" r="2" fill="#ec8a62" opacity=".8"/><path d="M0,-6 q1,-4 4,-5" stroke="#3b2a1d" stroke-width="1.5" fill="none"/></g></g>
        ${ridge(298, 4, 0.05, 2, "var(--o-ground2)")}
        <g transform="translate(0,291)">${hedgehog()}</g>
        <g transform="translate(150,290)"><g data-n="leaf-story"><path d="M-8,0 Q0,-9 8,0 Q0,9 -8,0Z" fill="var(--accent-light)"/></g></g>
        ${leaves(9, 3)}`;
      },
      play(T) {
        const walk = (x) => ({ transform: tr(x, 0) });
        const bob = (t0, t1, p, a) => {
          const out = [];
          for (let t = t0; t + p <= t1; t += p) out.push([t, { transform: tr(0, 0) }], [t + p / 2, { transform: tr(0, -a) }]);
          return out;
        };
        T("hedge-walk", [[0, walk(-60), "linear"], [2, walk(-60), "ease-out"], [6.4, walk(124), "linear"], [10.2, walk(124), "ease-in-out"], [13.6, walk(224), "linear"], [14.6, walk(230)]]);
        T("hedge-bob", [[0, { transform: tr(0, 0) }], ...bob(2.2, 6.2, 0.45, 2.4), [6.4, { transform: tr(0, 0) }], ...bob(10.4, 13.6, 0.45, 2.4), [13.8, { transform: tr(0, 0) }]]);
        T("hedge-tilt", [[0, { transform: tr(0, 0, 1, 0) }], [6.4, { transform: tr(0, 0, 1, 0) }], [6.9, { transform: tr(0, 0, 1, 5) }], [7.2, { transform: tr(0, 0, 1, -1) }], [7.5, { transform: tr(0, 0, 1, 5) }], [7.9, { transform: tr(0, 0, 1, 0) }]]);
        T("hedge-fade", [[0, { opacity: 1, transform: tr(0, 0, 1) }], [13.7, { opacity: 1, transform: tr(0, 0, 1) }], [14.6, { opacity: 0, transform: tr(0, 0, 0.6) }]]);
        const ay = (y) => ({ transform: tr(0, y) });
        T("apple-fall", [[0, ay(0), "linear"], [4.4, ay(0), "ease-in"], [5.1, ay(134), "ease-out"], [5.4, ay(120), "ease-in"], [5.7, ay(134), "ease-out"], [5.9, ay(128), "ease-in"], [6.1, ay(134)], [7.8, { transform: tr(0, 134), opacity: 1 }], [7.81, { transform: tr(0, 134), opacity: 0 }]]);
        T("apple-carried", [[0, { opacity: 0, transform: tr(36, 34, 0.6) }], [7.8, { opacity: 0, transform: tr(36, 34, 0.6) }, "ease-out"], [8.2, { opacity: 1, transform: tr(0, -8, 1.15) }], [8.6, { opacity: 1, transform: tr(0, 0, 1) }]]);
        T("leaf-story", [[0, { opacity: 0, transform: tr(0, -100, 1, 0) }], [8.6, { opacity: 0, transform: tr(0, -100, 1, 0) }], [8.8, { opacity: 1, transform: tr(0, -100, 1, 0) }, "ease-in-out"], [9.5, { opacity: 1, transform: tr(-16, -40, 1, 120) }], [10.2, { opacity: 1, transform: tr(-8, -14, 1, 200) }, "linear"], [10.21, { opacity: 0, transform: tr(-8, -14, 1, 200) }]]);
        T("burrow-light", [[0, { opacity: 0.35 }], [10, { opacity: 0.35 }], [13.8, { opacity: 0.9 }], [14.8, { opacity: 1 }]]);
        T("fog-fade", [[0, { opacity: 1 }], [13.5, { opacity: 1 }], [16.5, { opacity: 0.4 }]]);
        T("sun", [[0, { opacity: 0.45 }], [3, { opacity: 0.55 }], [16, { opacity: 1 }]]);
        T("flock", [[0, { transform: tr(340, 52) }, "linear"], [3, { transform: tr(340, 52) }, "linear"], [14, { transform: tr(-110, 96) }]]);
        T("fog-fade2", [[0, { opacity: 1 }], [13.5, { opacity: 1 }], [16.5, { opacity: 0.4 }]]);
      },
    },

    "theme-2": {
      desc: "Za oknem se šeří a mráz maluje na sklo ledové květy. Kočka čeká na prahu domku, až se otevřou dveře, a vkluzne do tepla. Na obloze se objeví první sněhová vločka.",
      svg() {
        return `
        <rect width="280" height="330" fill="url(#skyG)"/>
        <circle cx="205" cy="78" r="30" fill="var(--o-snow)" opacity=".12"/><circle cx="205" cy="78" r="16" fill="var(--o-snow)" opacity=".9"/>
        ${ridge(222, 10, 0.025, 4, "var(--o-far)")}
        ${bare(40, 262, 44, 0.1)}${bare(112, 258, 36, -0.15)}${bare(268, 256, 40, -0.1)}
        <g fill="var(--o-near)">${fir(18, 262, 60, "var(--o-near)", "var(--o-snow)")}</g>
        ${ridge(252, 6, 0.04, 2, "var(--o-mid)")}
        <g data-n="fog-fade"><g class="drift" style="--d:-5s"><rect x="-40" y="246" width="420" height="34" rx="17" fill="var(--o-fog)"/></g></g>
        ${ridge(276, 5, 0.035, 0.5, "var(--o-ground)")}
        <g transform="translate(205,288)">${house(false)}</g>
        ${ridge(300, 4, 0.05, 3, "var(--o-ground2)")}
        <g transform="translate(176,296)">${cat()}</g>
        <g transform="translate(196,262)"><circle data-n="puff" r="5" fill="var(--o-spark)"/></g>
        <g transform="translate(224,296)"><g data-n="flake"><path d="M0,-4 V4 M-3.5,-2 L3.5,2 M-3.5,2 L3.5,-2" stroke="var(--o-spark)" stroke-width="1.2" stroke-linecap="round"/></g></g>
        ${twinkles(9, 8, "var(--o-spark)", 8, 150)}
        `;
      },
      play(T) {
        const cx = (x) => ({ transform: tr(x, 0) });
        T("puff", [[0, { opacity: 0, transform: tr(0, 0, 0.5) }], ...[3.5, 6.2, 8.0].flatMap((t) => [[t, { opacity: 0, transform: tr(0, 0, 0.5) }], [t + 0.5, { opacity: 0.55, transform: tr(4, -6, 1) }, "ease-out"], [t + 1.6, { opacity: 0, transform: tr(14, -16, 1.9) }]]), [10, { opacity: 0, transform: tr(0, 0, 0.5) }]]);
        T("cat-tail", [[0, { transform: tr(0, 0, 1, 0) }], [4.6, { transform: tr(0, 0, 1, 0) }], [5, { transform: tr(0, 0, 1, 14) }], [5.4, { transform: tr(0, 0, 1, -6) }], [5.9, { transform: tr(0, 0, 1, 0) }], [8.7, { transform: tr(0, 0, 1, 0) }], [9.2, { transform: tr(0, 0, 1, 16) }], [9.7, { transform: tr(0, 0, 1, -8) }], [10.3, { transform: tr(0, 0, 1, 6) }], [11, { transform: tr(0, 0, 1, 0) }]]);
        T("cat-head", [[0, { transform: tr(0, 0, 1, 0) }], [6.2, { transform: tr(0, 0, 1, 0) }], [7.0, { transform: tr(0, 0, 1, -16) }], [8.2, { transform: tr(0, 0, 1, -16) }], [9, { transform: tr(0, 0, 1, 0) }]]);
        T("cat", [[0, { opacity: 1, transform: tr(0, 0, 1) }], [9.6, { opacity: 1, transform: tr(0, 0, 1) }], [9.9, { opacity: 1, transform: tr(0, 0, 1.05) }], [10.2, { opacity: 1, transform: tr(0, 0, 1) }], [12.2, { opacity: 1, transform: tr(0, 0, 1) }], [12.9, { opacity: 0, transform: tr(0, 0, 0.75) }]]);
        const hops = [];
        for (let t = 10.3; t < 12.1; t += 0.36) hops.push([t, { transform: tr(0, 0) }], [t + 0.18, { transform: tr(0, -4) }]);
        T("cat-hop", [[0, { transform: tr(0, 0) }], ...hops, [12.3, { transform: tr(0, 0) }]]);
        T("cat-sit", [[0, { opacity: 1 }], [9.95, { opacity: 1 }], [10.05, { opacity: 0 }]]);
        T("cat-stand", [[0, { opacity: 0 }], [9.95, { opacity: 0 }], [10.05, { opacity: 1 }]]);
        const swing = (a, ph) => {
          const out = [[0, { transform: tr(0, 0, 1, 0) }]];
          for (let t = 10.2, i = 0; t < 12.4; t += 0.25, i++) out.push([t, { transform: tr(0, 0, 1, (i % 2 ? -1 : 1) * a * ph) }]);
          out.push([12.6, { transform: tr(0, 0, 1, 0) }]);
          return out;
        };
        T("leg-a1", swing(26, 1)); T("leg-a2", swing(26, 1)); T("leg-b1", swing(26, -1)); T("leg-b2", swing(26, -1));
        T("cat-walk", [[0, cx(0), "linear"], [10.2, cx(0), "linear"], [12.2, cx(33), "linear"], [13, cx(40)]]);
        T("h-door", [[0, { transform: "scaleX(1)" }], [8.6, { transform: "scaleX(1)" }, "ease-in-out"], [9.6, { transform: "scaleX(0.14)" }], [12.9, { transform: "scaleX(0.14)" }, "ease-in-out"], [13.9, { transform: "scaleX(1)" }]]);
        T("h-spill", [[0, { opacity: 0 }], [8.6, { opacity: 0 }], [9.8, { opacity: 0.95 }], [12.9, { opacity: 0.95 }], [14, { opacity: 0.3 }]]);
        T("h-win", [[0, { opacity: 0.3 }], [8.4, { opacity: 0.3 }], [9.6, { opacity: 0.9 }], [14, { opacity: 0.9 }]]);
        T("h-peek", [[0, { opacity: 0 }], [14, { opacity: 0 }]]);
        T("flake", [[0, { opacity: 0, transform: tr(-60, -252, 1, 0) }], [13.4, { opacity: 0, transform: tr(-60, -252, 1, 0) }], [14.2, { opacity: 1, transform: tr(-60, -252, 1, 0) }, "ease-out"], [17, { opacity: 1, transform: tr(-70, -214, 1, 110) }]]);
        T("fog-fade", [[0, { opacity: 1 }]]);
      },
      frost: "grow",
    },

    "theme-3": {
      desc: "Napadl první sníh. Dvě děti válejí sněhové koule a staví sněhuláka. Tenký led na rybníčku zapraská a na obloze se rozsvítí první hvězda.",
      svg() {
        const trees = [[22, 262, 70], [52, 268, 52], [248, 262, 76], [270, 270, 56]]
          .map(([x, y, h]) => fir(x, y, h, "var(--o-near)", "var(--o-snow)")).join("");
        return `
        <rect width="280" height="330" fill="url(#skyG)"/>
        <g transform="translate(205,40)"><use href="#sp" data-n="star" fill="#ffe2a0" transform="scale(2.4)"/></g>
        ${ridge(214, 10, 0.022, 1, "var(--o-far)")}
        ${ridge(240, 8, 0.03, 4, "var(--o-mid)")}
        ${trees}
        ${ridge(272, 5, 0.04, 2, "var(--o-ground)")}
        <ellipse cx="62" cy="318" rx="58" ry="12" fill="var(--o-snow)"/>
        <ellipse cx="62" cy="318" rx="52" ry="9.5" fill="var(--o-ice)"/>
        <ellipse cx="50" cy="316" rx="20" ry="3" fill="#fff" opacity=".45"/>
        <path data-n="crack" d="M18,319 L34,312 L42,321 L62,310 L72,319 L92,314 L104,318" pathLength="1" stroke-dasharray="1" fill="none" stroke="#2f7f95" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>
        <ellipse data-n="flash" cx="62" cy="316" rx="56" ry="11" fill="#fff"/>
        <g transform="translate(0,296)">
          <g data-n="ballC" ${fbStyle("50% 100%")}><circle cx="0" cy="-15" r="15" fill="url(#ballG)"/><circle cx="0" cy="-15" r="10" fill="none" stroke="#9fd0dc" stroke-width="1.4" stroke-dasharray="9 60" opacity=".7"/></g>
          <g data-n="ballA" ${fbStyle("50% 100%")}><circle cx="0" cy="-30" r="30" fill="url(#ballG)"/><g data-n="ballA-r" ${fbStyle("50% 50%")}><circle cx="0" cy="-30" r="20" fill="none" stroke="#9fd0dc" stroke-width="2.2" stroke-dasharray="26 100" opacity=".7"/></g></g>
          <g data-n="ballB" ${fbStyle("50% 100%")}><circle cx="0" cy="-22" r="22" fill="url(#ballG)"/><g data-n="ballB-r" ${fbStyle("50% 50%")}><circle cx="0" cy="-22" r="14" fill="none" stroke="#9fd0dc" stroke-width="2" stroke-dasharray="20 80" opacity=".7"/></g></g>
          <g transform="translate(150,0)">
            <path data-n="scarf" d="M-14,-93 Q0,-86 14,-93 L14,-89 Q0,-82 -14,-89Z" fill="var(--warn)" ${fbStyle("50% 50%")}/>
            <g data-n="arms" ${fbStyle("50% 50%")}><path d="M-22,-70 L-40,-84 M-34,-80 L-38,-90 M22,-70 L40,-82 M34,-79 L40,-88" stroke="#4a3424" stroke-width="2.2" stroke-linecap="round" fill="none"/></g>
            <g data-n="eyes" ${fbStyle("50% 50%")}><circle cx="-5" cy="-112" r="1.9" fill="#1b2a30"/><circle cx="6" cy="-112" r="1.9" fill="#1b2a30"/></g>
            <path data-n="nose" d="M0,-108 L14,-105.5 L0,-103Z" fill="#ec8a2e" ${fbStyle("0% 50%")}/>
          </g>
          <g data-n="kidA-walk"><g data-n="kidA-hop">${kid("var(--warn)", "var(--accent)", "#fff").replace("@-bob", "kidA-bob")}</g></g>
          <g data-n="kidB-walk"><g data-n="kidB-hop"><g transform="scale(-1,1)">${kid("var(--accent)", "#e8943a", "var(--warn)").replace("@-bob", "kidB-bob")}</g></g></g>
        </g>
        ${flakes(18, 21)}`;
      },
      play(T) {
        const p = (x, y = 0, s = 1) => ({ transform: tr(x, y, s) });
        const bob = (t0, t1, per, a) => {
          const out = [];
          for (let t = t0; t + per <= t1; t += per) out.push([t, p(0, 0)], [t + per / 2, p(0, -a)]);
          return out;
        };
        // Big ball (A) and its kid.
        T("ballA", [[0, p(-5, 0, 0.45), "linear"], [2, p(-5, 0, 0.45), "linear"], [6.4, p(150, 0, 1)]]);
        T("ballA-r", [[0, { transform: tr(0, 0, 1, 0) }, "linear"], [2, { transform: tr(0, 0, 1, 0) }, "linear"], [6.4, { transform: tr(0, 0, 1, 700) }]]);
        T("kidA-walk", [[0, p(-35), "linear"], [2, p(-35), "linear"], [6.4, p(104), "ease-in-out"], [7.0, p(104), "ease-in-out"], [7.8, p(76), "ease-in-out"], [9.4, p(76), "ease-in-out"], [10.6, p(118)]]);
        T("kidA-bob", [[0, p(0, 0)], ...bob(2.2, 6.4, 0.42, 2.2), [6.5, p(0, 0)], ...bob(7.1, 7.8, 0.4, 2), [7.9, p(0, 0)], ...bob(9.5, 10.5, 0.4, 2), [10.7, p(0, 0)]]);
        // Medium ball (B) and its kid, from the right.
        T("ballB", [[0, p(345, 0, 0.5), "linear"], [3, p(345, 0, 0.5), "linear"], [7, p(215, 0, 1), "linear"], [7.6, p(215, 0, 1), "ease-out"], [8.2, p(182, -78, 1), "ease-in"], [8.9, p(150, -54, 1), "ease-out"], [9.1, p(150, -58, 1)], [9.3, p(150, -54, 1)]]);
        T("ballB-r", [[0, { transform: tr(0, 0, 1, 0) }, "linear"], [3, { transform: tr(0, 0, 1, 0) }, "linear"], [7, { transform: tr(0, 0, 1, -620) }]]);
        T("kidB-walk", [[0, p(372), "linear"], [3, p(372), "linear"], [7, p(253), "ease-in-out"], [7.6, p(253), "ease-in-out"], [8.9, p(196)]]);
        T("kidB-bob", [[0, p(0, 0)], ...bob(3.2, 7, 0.42, 2.2), [7.1, p(0, 0)], ...bob(7.7, 8.8, 0.4, 2), [8.9, p(0, 0)]]);
        // Head ball (C).
        T("ballC", [[0, p(60, 0, 0), "linear"], [6.8, p(60, 0, 0), "ease-out"], [7.5, p(60, 0, 1), "ease-in-out"], [9.5, p(60, 0, 1), "ease-out"], [10.1, p(105, -134, 1), "ease-in"], [10.7, p(150, -94, 1), "ease-out"], [10.9, p(150, -100, 1)], [11.1, p(150, -94, 1)]]);
        // Decorations pop up on the snowman.
        const pop = (n, t) => T(n, [[0, { opacity: 0, transform: tr(0, 0, 0) }], [t, { opacity: 0, transform: tr(0, 0, 0) }], [t + 0.25, { opacity: 1, transform: tr(0, 0, 1.25) }], [t + 0.5, { opacity: 1, transform: tr(0, 0, 1) }]]);
        pop("scarf", 11.4); pop("arms", 11.8); pop("eyes", 12.2); pop("nose", 12.5);
        // Ice cracks.
        T("crack", [[0, { strokeDashoffset: 1 }], [13.3, { strokeDashoffset: 1 }, "ease-out"], [13.9, { strokeDashoffset: 0 }]]);
        T("flash", [[0, { opacity: 0 }], [13.3, { opacity: 0 }], [13.45, { opacity: 0.8 }], [14.2, { opacity: 0 }]]);
        // The kids jump with surprise, then with joy.
        const jump = (t) => [[t, p(0, 0)], [t + 0.2, p(0, -11), "ease-in"], [t + 0.45, p(0, 0)]];
        T("kidA-hop", [[0, p(0, 0)], ...jump(13.7), ...jump(15.0), [15.6, p(0, 0)]]);
        T("kidB-hop", [[0, p(0, 0)], ...jump(13.75), ...jump(15.1), [15.7, p(0, 0)]]);
        T("star", [[0, { opacity: 0, transform: "scale(0)" }], [15.4, { opacity: 0, transform: "scale(0)" }], [16.0, { opacity: 1, transform: "scale(3.2)" }], [16.6, { opacity: 1, transform: "scale(2.4)" }]]);
      },
      frost: "static",
    },

    "theme-4": {
      desc: "Hluboká zimní noc plná hvězd. Padající hvězda nechá před dveřmi domku dárek, v okně se rozsvítí a někdo si dárek odnese dovnitř. Nad střechou zazáří jedna velká hvězda.",
      svg() {
        const trees = [[24, 270, 74], [54, 276, 54], [250, 268, 70], [272, 276, 52]]
          .map(([x, y, h]) => fir(x, y, h, "var(--o-near)", "var(--o-snow)")).join("");
        return `
        <rect width="280" height="330" fill="url(#skyG)"/>
        ${twinkles(14, 17, "var(--o-spark)", 8, 150)}
        <g data-n="comet"><g transform="rotate(-22)"><path d="M0,0 C50,-5 110,-8 200,-4 C110,3 50,6 0,0Z" fill="url(#cometG)"/><path d="M0,-2 C40,-14 100,-24 170,-34 C100,-14 40,-4 0,2Z" fill="url(#cometG)" opacity=".6"/><path d="M0,2 C40,12 100,22 160,32 C100,12 40,6 0,0Z" fill="url(#cometG)" opacity=".5"/><circle r="11" fill="#ffe2a0" opacity=".3"/><circle r="6" fill="#fff7e0"/></g></g>
        <g transform="translate(60,60)"><circle r="16" fill="#fff7e0" opacity=".08"/><path d="M0,-11 A11,11 0 1 0 8,8 A8.5,8.5 0 1 1 0,-11Z" fill="#fff0c0"/></g>
        <g transform="translate(205,84)"><use href="#sp" data-n="topstar" fill="#ffe2a0"/></g>
        ${ridge(226, 10, 0.022, 2, "var(--o-far)")}
        ${ridge(248, 8, 0.03, 5, "var(--o-mid)")}
        ${trees}
        ${ridge(272, 5, 0.04, 1, "var(--o-ground)")}
        <g transform="translate(205,288)">${house(true)}
          <g transform="translate(20,0)"><g data-n="figure"><g data-n="figure-m"><g data-n="figure-b">
            <circle cx="0" cy="-30" r="5.4" fill="#05070f"/><path d="M-6,-25 Q0,-28 6,-25 L8,0 H-8Z" fill="#05070f"/>
            <g data-n="gift-held"><rect x="4" y="-17" width="13" height="10" fill="var(--warn)"/><rect x="9.2" y="-17" width="2.6" height="10" fill="var(--accent)"/></g>
          </g></g></g></g>
        </g>
        ${ridge(300, 4, 0.05, 3, "var(--o-ground2)")}
        <g transform="translate(176,298)"><g data-n="gift" ${fbStyle("50% 100%")}>
          <rect x="-12" y="-17" width="24" height="17" rx="1.5" fill="var(--warn)"/>
          <rect x="-12" y="-17" width="24" height="5" fill="#fff" opacity=".25"/>
          <rect x="-2.6" y="-17" width="5.2" height="17" fill="var(--accent)"/>
          <path d="M0,-17 C-9,-28 -14,-17 0,-17 C14,-17 9,-28 0,-17Z" fill="var(--accent-light)"/>
        </g></g>
        <g transform="translate(176,288)"><circle data-n="burst" r="10" fill="none" stroke="var(--accent-light)" stroke-width="2"/></g>
        <g transform="translate(0,0)"><g data-n="shoot"><g transform="rotate(61)"><path d="M-46,0 L0,0" stroke="url(#tailG)" stroke-width="3.4" stroke-linecap="round"/><circle r="3.6" fill="#fff7e0"/></g></g></g>
        ${flakes(18, 33)}`;
      },
      play(T) {
        const p = (x, y = 0, s = 1) => ({ transform: tr(x, y, s) });
        // Falling star from the upper left to the doorstep (176, 288 in scene units).
        T("shoot", [[0, { opacity: 0, transform: tr(26, 20) }], [2.8, { opacity: 0, transform: tr(26, 20) }], [3.1, { opacity: 1, transform: tr(26, 20) }, "ease-in"], [5.9, { opacity: 1, transform: tr(176, 286) }], [6.1, { opacity: 0, transform: tr(176, 286) }]]);
        T("burst", [[0, { opacity: 0, transform: tr(0, 0, 0.2) }], [5.9, { opacity: 0, transform: tr(0, 0, 0.2) }], [6.0, { opacity: 1, transform: tr(0, 0, 0.4) }, "ease-out"], [7.0, { opacity: 0, transform: tr(0, 0, 3) }]]);
        T("gift", [[0, { opacity: 0, transform: tr(0, 0, 0) }], [6.0, { opacity: 0, transform: tr(0, 0, 0) }], [6.5, { opacity: 1, transform: tr(0, 0, 1.2) }], [6.9, { opacity: 1, transform: tr(0, 0, 1) }], [12.5, { opacity: 1, transform: tr(0, 0, 1) }], [12.51, { opacity: 0, transform: tr(0, 0, 1) }]]);
        // The window warms up, someone peeks out.
        T("h-win", [[0, { opacity: 0.45 }], [7.0, { opacity: 0.45 }], [8.0, { opacity: 1 }], [17, { opacity: 1 }]]);
        T("h-peek", [[0, { opacity: 0, transform: tr(-3, 0) }], [7.6, { opacity: 0, transform: tr(-3, 0) }], [8.0, { opacity: 1, transform: tr(-3, 0) }], [8.6, { opacity: 1, transform: tr(4, 0) }], [9.0, { opacity: 0, transform: tr(4, 0) }]]);
        // The door opens, a child steps out for the present and carries it in.
        T("h-door", [[0, { transform: "scaleX(1)" }], [9.0, { transform: "scaleX(1)" }, "ease-in-out"], [9.9, { transform: "scaleX(0.14)" }], [14.2, { transform: "scaleX(0.14)" }, "ease-in-out"], [15.1, { transform: "scaleX(1)" }]]);
        T("h-spill", [[0, { opacity: 0 }], [9.0, { opacity: 0 }], [10.0, { opacity: 0.95 }], [14.2, { opacity: 0.95 }], [15.4, { opacity: 0.35 }]]);
        T("figure", [[0, { opacity: 0 }], [10.0, { opacity: 0 }], [10.4, { opacity: 1 }], [14.0, { opacity: 1 }], [14.6, { opacity: 0 }]]);
        const walkBob = (t0, t1) => {
          const out = [];
          for (let t = t0; t + 0.4 <= t1; t += 0.4) out.push([t, p(0, 0)], [t + 0.2, p(0, -2)]);
          return out;
        };
        T("figure-m", [[0, p(0, 0), "linear"], [10.5, p(0, 0), "ease-in-out"], [12.2, p(-44, 0), "ease-in-out"], [12.8, p(-44, 0), "ease-in-out"], [14.0, p(0, 0)]]);
        T("figure-b", [[0, p(0, 0)], ...walkBob(10.6, 12.1), [12.2, p(0, 0)], ...walkBob(12.9, 14), [14.1, p(0, 0)]]);
        T("gift-held", [[0, { opacity: 0 }], [12.5, { opacity: 0 }], [12.51, { opacity: 1 }]]);
        T("comet", [[0, { opacity: 0, transform: tr(350, 4) }, "linear"], [2, { opacity: 0, transform: tr(335, 12) }, "linear"], [4, { opacity: 1, transform: tr(285, 38) }, "ease-out"], [15, { opacity: 1, transform: tr(96, 114) }]]);
        T("topstar", [[0, { opacity: 0, transform: tr(0, 0, 0) }], [14.8, { opacity: 0, transform: tr(0, 0, 0) }], [15.6, { opacity: 1, transform: tr(0, 0, 3.2) }, "ease-out"], [16.6, { opacity: 1, transform: tr(0, 0, 2.4) }]]);
      },
      frost: "static",
    },
  };

  // ---------- the room ---------------------------------------------------------------------
  const CANDLES = [[84, 478, 0.9], [138, 525, 1], [222, 525, 1], [276, 478, 0.9]];

  function wreath(lit) {
    // A plump torus: ~46 puffs of fir along the centre line of an ellipse, drawn back to front,
    // so the front puffs overlap the back ones; the back candles are drawn between the two halves.
    const rand = rng(41);
    const N = 46, CX = 180, CY = 492, RX = 104, RY = 36, TUBE = 21;
    const greens = ["#14341f", "#1f4a2c", "#2c6a3d", "#438a52", "#6bb16e"];
    const puff = (i, t) => {
      const x = CX + Math.cos(t) * RX, y = CY + Math.sin(t) * RY;
      let g = `<g transform="translate(${f1(x)},${f1(y)})"><circle r="${TUBE + 1}" fill="url(#firG)"/>`;
      for (let k = 0; k < 10; k++) {
        const a = rand() * Math.PI * 2, r = TUBE * (0.35 + rand() * 0.8);
        const px = Math.cos(a) * r, py = Math.sin(a) * r * 0.85 - 2;
        const ang = a + (rand() - 0.5) * 1.4, len = 8 + rand() * 8;
        const light = Math.min((py < -4 ? 3 : py < 4 ? 2 : 1) + (rand() > 0.6 ? 1 : 0), 4);
        g += `<path d="M${f1(px)},${f1(py)} l${f1(Math.cos(ang) * len)},${f1(Math.sin(ang) * len * 0.8)}" stroke="${greens[light]}" stroke-width="${f1(2.2 + rand() * 1.6)}" stroke-linecap="round"/>`;
      }
      let dec = "";
      g += `<ellipse cy="${TUBE * 0.62}" rx="${TUBE * 0.95}" ry="${TUBE * 0.45}" fill="#07180e" opacity=".42"/>`;
      const dx = (rand() - 0.5) * 8, dy = -TUBE * 0.45;
      if (i % 4 === 0) {
        dec += `<g fill="#c0282f"><circle cx="${f1(dx)}" cy="${f1(dy)}" r="3.8"/><circle cx="${f1(dx + 5)}" cy="${f1(dy - 3)}" r="3.3"/><circle cx="${f1(dx - 4.5)}" cy="${f1(dy - 3.6)}" r="3"/></g><circle cx="${f1(dx - 1)}" cy="${f1(dy - 1.4)}" r="1.1" fill="#ff9a8c"/>`;
      } else if (i % 8 === 2) {
        dec += `<g transform="translate(${f1(dx)},${f1(dy)}) rotate(${f1(rand() * 80 - 40)})"><ellipse rx="5.6" ry="8.4" fill="#6a4328"/><path d="M-4.4,-3.4 H4.4 M-4.8,0 H4.8 M-4,3.4 H4" stroke="#3e2615" stroke-width="1.1"/><ellipse cx="-1.8" cy="-2.8" rx="1.4" ry="2.4" fill="#a2704a" opacity=".7"/></g>`;
      } else if (i % 8 === 6) {
        dec += `<circle cx="${f1(dx)}" cy="${f1(dy)}" r="5.4" fill="#d6a845"/><circle cx="${f1(dx - 1.6)}" cy="${f1(dy - 1.8)}" r="1.8" fill="#fff0b8"/>`;
      }
      return [y, g + "</g>", `<g transform="translate(${f1(x)},${f1(y)})">${dec}</g>`];
    };
    const all = Array.from({ length: N }, (_, i) => puff(i, (i / N) * Math.PI * 2));
    const half = (keep) => {
      const part = all.filter(([y]) => keep(y)).sort((p, q) => p[0] - q[0]);
      return part.map((o) => o[1]).join("") + part.map((o) => o[2]).join("");
    };
    const blobsBack = half((y) => y < CY);
    const blobsFront = half((y) => y >= CY);
    let candlesB = "", candlesF = "";
    let candles = "", glows = "", flames = "";
    CANDLES.forEach(([x, y, s], i) => {
      const k = i + 1;
      const isLit = k <= lit;
      const h = isLit ? 45 - (lit - k) * 5 : 46;
      const cdl = `<g transform="translate(${x},${y}) scale(${s})">
        <ellipse cx="0" cy="3" rx="13.5" ry="4.6" fill="#7e5d2c"/><ellipse cx="0" cy="1.6" rx="12" ry="3.8" fill="#c79a4e"/><ellipse cx="0" cy="1" rx="9.5" ry="2.8" fill="#e6c27a"/>
        <rect x="-7.5" y="${-h}" width="15" height="${h}" fill="url(#candleG)"/>
        <rect x="-4.6" y="${-h + 2}" width="2" height="${h - 5}" rx="1" fill="#fff" opacity=".28"/>
        <ellipse cx="0" cy="${-h}" rx="7.5" ry="2.5" fill="#e65a52"/>
        ${isLit ? `<ellipse cx="0" cy="${-h}" rx="3.6" ry="1.1" fill="#ffd9a0" opacity=".85"/><path d="M-7.5,${-h} v9 q0,3 2,0 v-8Z M3.5,${-h + 1} v14 q0,3 2.2,0 v-14Z" fill="#f08478" opacity=".9"/>` : ""}
        <path d="M0,${-h} L0.5,${-h - 5}" stroke="${isLit ? "#1d1410" : "#f3eee2"}" stroke-width="${isLit ? 1.2 : 1.6}" stroke-linecap="round"/></g>`;
      if (i === 0 || i === 3) candlesB += cdl; else candlesF += cdl;
      if (isLit) {
        const top = y - (h + 5) * s;
        const ign = k === lit ? ' data-n="ignG"' : "";
        const ignF = k === lit ? ' data-n="ignF"' : "";
        glows += `<g${ign}><circle class="glow" cx="${x}" cy="${f1(top - 8)}" r="105" fill="url(#glowG)" style="--d:${-i * 0.7}s"/></g>`;
        flames += `<g transform="translate(${x},${f1(top)}) scale(${s})"><g${ignF} ${fbStyle("50% 100%")}><g class="flame" style="--d:${-i * 0.6}s">
          <path d="M0,-21 C6.5,-11 7.5,-3 0,2 C-7.5,-3 -6.5,-11 0,-21Z" fill="url(#flameG)"/>
          <ellipse cx="0" cy="-3" rx="2.6" ry="5" fill="#fff6c8"/></g></g></g>`;
      }
    });
    return `
      <ellipse cx="180" cy="${CY + 22}" rx="${RX + 4}" ry="${RY + 3}" fill="none" stroke="#000" stroke-opacity=".28" stroke-width="44"/>
      <ellipse cx="180" cy="${CY + 17}" rx="${RX + 2}" ry="${RY + 1}" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="30"/>
      ${blobsBack}${candlesB}${blobsFront}${candlesF}
      <g transform="translate(180,527) scale(1.2)"><path d="M0,0 L-11,17 L-5,15 L0,20 M0,0 L11,17 L5,15 L0,20" fill="#8f1d24" stroke="#8f1d24" stroke-width="1.5" stroke-linejoin="round"/><path d="M0,0 C-20,-16 -30,5 -12,7 C-6,7 -2,3 0,0 C2,3 6,7 12,7 C30,5 20,-16 0,0Z" fill="#c0282f"/><path d="M-14,-3 C-12,-7 -8,-6 -5,-3 M14,-3 C12,-7 8,-6 5,-3" stroke="#ff8f84" stroke-width="1.2" fill="none" opacity=".7"/><circle r="3.8" fill="#d6454a"/><circle cx="-1" cy="-1" r="1.2" fill="#ff9a8c"/></g>
      <ellipse cx="180" cy="470" rx="190" ry="120" fill="url(#roomG)" opacity="${0.18 + lit * 0.12}"/>
      ${glows}${flames}`;
  }

  function frostLayer(mode) {
    const corners = [
      [0, 330, -0.95, 120], [280, 330, -2.2, 120], [0, 0, 0.85, 90], [280, 0, 2.3, 90], [140, 330, -1.57, 70],
    ];
    return corners.map(([x, y, a, len], i) => {
      const out = [];
      fern(0, 0, a, len, 2, out);
      return `<g transform="translate(${x},${y})${mode === "static" ? " scale(.7)" : ""}"><path data-n="frost${i}" d="${out.join("")}" fill="none" stroke="var(--accent-light)" stroke-width="1" stroke-linecap="round" opacity="${mode === "static" ? 0.5 : 0}"/></g>`;
    }).join("") + `<rect data-n="frostband" x="0" y="240" width="280" height="90" fill="url(#frostG)" opacity="${mode === "static" ? 0.7 : 0}"/>`;
  }

  // Wooden table seen from above at an angle, a linen runner, cookies and a steaming mug.
  function tableDecor() {
    const rand = rng(9);
    let planks = "", grain = "";
    for (let i = -4; i <= 8; i++) {
      planks += `M${180 + i * 44},396 L${180 + i * 74},640 `;
    }
    for (let i = 0; i < 46; i++) {
      const x = rand() * 360, y = 402 + rand() * 236, w = 20 + rand() * 60;
      grain += `M${f1(x)},${f1(y)} q${f1(w / 2)},${f1((rand() - 0.5) * 3)} ${f1(w)},${f1((rand() - 0.5) * 2)} `;
    }
    return `
    <path d="${planks}" stroke="#000" stroke-opacity=".3" stroke-width="1.2" fill="none"/>
    <path d="${grain}" stroke="#d9a878" stroke-opacity=".12" stroke-width="1" fill="none"/>
    <rect x="0" y="397" width="360" height="26" fill="url(#sillShade)"/>
    <path d="M60,426 L300,426 L358,612 L2,612Z" fill="#ece1c8" opacity=".3"/>
    <path d="M60,426 L300,426 L358,612 L2,612Z" fill="url(#linen)" opacity=".5"/>
    <path d="M68,436 L292,436 L348,602 L12,602Z" fill="none" stroke="#b02a30" stroke-opacity=".6" stroke-width="2"/>
    <path d="M75,444 L285,444 L340,596 L20,596Z" fill="none" stroke="#b02a30" stroke-opacity=".35" stroke-width="1"/>
    <path d="${Array.from({ length: 36 }, (_, i) => `M${f1(2 + i * 9.9)},612 v6`).join("")}" stroke="#ece1c8" stroke-opacity=".5" stroke-width="1.4"/>
    <g transform="translate(178,598)" opacity=".9"><path d="M-30,0 q15,-8 30,0 q15,8 30,0" fill="none" stroke="#2f6a40" stroke-width="3" stroke-linecap="round"/><g fill="#c0282f"><circle cx="-12" cy="-2" r="2.6"/><circle cx="-8" cy="1" r="2.4"/><circle cx="14" cy="1" r="2.6"/></g></g>
    ${plate(180, 556)}
    ${mug(52, 574, "#b02a30", false)}
    ${mug(308, 574, "#2f6a40", true)}`;
  }

  const COOKIES = [
    '<circle r="6" fill="#e2b46e"/><circle r="2.4" fill="#b2252c"/><circle cx="-3" cy="-2.6" r=".7" fill="#fff"/><circle cx="3" cy="-2.6" r=".7" fill="#fff"/>',
    '<circle r="6" fill="#6a3e24"/><circle cx="-2" cy="-1.5" r="1" fill="#c8915a"/><circle cx="2.4" cy="1.4" r="1" fill="#c8915a"/><circle cx="1" cy="-3" r=".9" fill="#c8915a"/>',
    '<path d="M-7,3 C-8,-6 5,-8 8,0 C3,-3 -3,-1 -7,3Z" fill="#f3e6c6"/><path d="M-5,0 C-2,-4 3,-4 5,-1" stroke="#fff" stroke-width=".9" fill="none" opacity=".8"/>',
    '<circle r="5.8" fill="#e8a2b2"/><circle cx="-2" cy="-1.5" r=".8" fill="#fff"/><circle cx="2" cy="1" r=".8" fill="#fff"/><circle cx="1.5" cy="-2.6" r=".8" fill="#fff"/>',
    '<path d="M0,-6.5 L1.8,-2 L6.8,-1.7 L2.9,1.5 L4.2,6.4 L0,3.6 L-4.2,6.4 L-2.9,1.5 L-6.8,-1.7 L-1.8,-2Z" fill="#d79a4a"/><circle r="1.1" fill="#f4d18a"/>',
    '<circle cx="0" cy="-5" r="2.2" fill="#9a5a2c"/><path d="M-1.6,-3 H1.6 L2.4,3 H-2.4Z" fill="#9a5a2c"/><path d="M-6,-1.4 H6" stroke="#9a5a2c" stroke-width="2" stroke-linecap="round"/><path d="M-2,3 L-3.4,7 M2,3 L3.4,7" stroke="#9a5a2c" stroke-width="2" stroke-linecap="round"/>',
    '<path d="M-6,-3 H6 V3 H-6Z" fill="#e8d2a0"/><path d="M-6,-1 H6" stroke="#8a4a24" stroke-width="2"/>',
    '<circle r="5.6" fill="#f0d9a8"/><path d="M-3.8,-1 Q0,-5 3.8,-1 Q0,3 -3.8,-1Z" fill="#7a4a2a"/>',
  ];

  // A big plate of cookies, origin at the middle of the plate.
  function plate(x, y) {
    const spots = [];
    for (let i = 0; i < 13; i++) {
      const t = (i / 13) * Math.PI * 2;
      spots.push([Math.cos(t) * 48, Math.sin(t) * 9, i]);
    }
    for (let i = 0; i < 8; i++) {
      const t = (i / 8) * Math.PI * 2 + 0.4;
      spots.push([Math.cos(t) * 30, Math.sin(t) * 6 - 3, i + 3]);
    }
    for (let i = 0; i < 4; i++) {
      const t = (i / 4) * Math.PI * 2 + 0.9;
      spots.push([Math.cos(t) * 13, Math.sin(t) * 3.2 - 8, i + 1]);
    }
    spots.push([0, -12, 5]);
    spots.sort((a, b) => a[1] - b[1]);
    const items = spots.map(([cx, cy, k]) => `<g transform="translate(${f1(cx)},${f1(cy)})">${COOKIES[k % COOKIES.length]}</g>`).join("");
    return `<g transform="translate(${x},${y})">
      <ellipse cx="0" cy="7" rx="66" ry="16" fill="#000" opacity=".5"/>
      <ellipse cx="0" cy="3" rx="64" ry="16" fill="#d9d2c4"/><ellipse cx="0" cy="2" rx="54" ry="12.5" fill="#f1ebdf"/>
      ${items}</g>`;
  }

  // A cup of hot chocolate on a saucer, origin at the middle of the saucer.
  function mug(x, y, stripe, cream) {
    return `<g transform="translate(${x},${y})">
      <ellipse cx="0" cy="5" rx="26" ry="8" fill="#000" opacity=".5"/><ellipse cx="0" cy="3" rx="22" ry="6" fill="#e6e0d3"/><ellipse cx="0" cy="2" rx="17" ry="4.2" fill="#f4efe4"/>
      <path d="M-13,-26 H13 V-2 Q13,4 0,4 Q-13,4 -13,-2Z" fill="#cfd8dc"/>
      <path d="M13,-21 q11,0 11,9 q0,8 -11,8" fill="none" stroke="#cfd8dc" stroke-width="3.4"/>
      <ellipse cx="0" cy="-26" rx="13" ry="3.6" fill="#5a3320"/><ellipse cx="0" cy="-26.4" rx="10" ry="2.4" fill="#7c4a2e"/>
      ${cream ? '<path d="M-7,-27 Q-6,-34 0,-33 Q6,-34 7,-27 Q0,-24 -7,-27Z" fill="#fff6ea"/><circle cx="-3" cy="-31" r="1" fill="#fff"/>' : ""}
      <path d="M-13,-12 H13" stroke="${stripe}" stroke-width="3"/>
      <g fill="none" stroke="#fff" stroke-linecap="round" stroke-width="2.2">
        <path class="steam" style="--d:${cream ? -2 : 0}s" d="M-4,-30 q-5,-8 0,-15 q5,-7 0,-14"/>
        <path class="steam" style="--d:${cream ? -3.4 : -1.4}s" d="M3,-30 q5,-8 0,-15 q-5,-7 0,-14"/>
      </g>
    </g>`;
  }

  function buildSvg(theme, lit) {
    const sc = SCENES[theme.id];
    const frost = sc.frost ? frostLayer(sc.frost) : "";
    return `
    <defs>
      <linearGradient id="skyG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--o-sky1)"/><stop offset="1" style="stop-color:var(--o-sky2)"/></linearGradient>
      <linearGradient id="wallG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--o-wall)"/><stop offset="1" style="stop-color:color-mix(in srgb, var(--o-wall), #000 35%)"/></linearGradient>
      <linearGradient id="woodG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4b3626"/><stop offset="1" stop-color="#241812"/></linearGradient>
      <linearGradient id="curtG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style="stop-color:var(--door-to)"/><stop offset=".45" style="stop-color:var(--door-from)"/><stop offset=".7" style="stop-color:var(--door-to)"/><stop offset="1" style="stop-color:var(--door-from)"/></linearGradient>
      <linearGradient id="candleG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8c1c23"/><stop offset=".4" stop-color="#e0433e"/><stop offset="1" stop-color="#9c2027"/></linearGradient>
      <radialGradient id="flameG" cx=".5" cy=".7" r=".6"><stop offset="0" stop-color="#ffe98a"/><stop offset=".6" stop-color="#ffab3a"/><stop offset="1" stop-color="#ff6a1f"/></radialGradient>
      <radialGradient id="glowG"><stop offset="0" stop-color="#ffb45a" stop-opacity=".5"/><stop offset=".45" stop-color="#ff9a40" stop-opacity=".16"/><stop offset="1" stop-color="#ff8a30" stop-opacity="0"/></radialGradient>
      <radialGradient id="roomG"><stop offset="0" stop-color="#ffb45a" stop-opacity=".55"/><stop offset="1" stop-color="#ffb45a" stop-opacity="0"/></radialGradient>
      <radialGradient id="vigG" cx=".5" cy=".5" r=".72"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient>
      <radialGradient id="ballG" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".6" style="stop-color:var(--o-snow)"/><stop offset="1" stop-color="#a9d3e0"/></radialGradient>
      <linearGradient id="doorG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffcf80"/><stop offset="1" stop-color="#ff9a40"/></linearGradient>
      <linearGradient id="spillG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb45a" stop-opacity=".7"/><stop offset="1" stop-color="#ffb45a" stop-opacity="0"/></linearGradient>
      <linearGradient id="frostG" x1="0" y1="1" x2="0" y2="0"><stop offset="0" style="stop-color:var(--accent-light)" stop-opacity=".5"/><stop offset="1" style="stop-color:var(--accent-light)" stop-opacity="0"/></linearGradient>
      <linearGradient id="tailG" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff7e0" stop-opacity="0"/><stop offset="1" stop-color="#fff7e0"/></linearGradient>
      <linearGradient id="cometG" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#fff7e0" stop-opacity="1"/><stop offset=".45" stop-color="#ffd98a" stop-opacity=".6"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></linearGradient>
      <radialGradient id="sunG"><stop offset="0" stop-color="#fbeab8" stop-opacity=".7"/><stop offset=".4" stop-color="#e8d49a" stop-opacity=".28"/><stop offset="1" stop-color="#e8d49a" stop-opacity="0"/></radialGradient>
      <linearGradient id="sillShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
      <pattern id="linen" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0,0 H5 M0,2.5 H5 M0,0 V5 M2.5,0 V5" stroke="#8a7a58" stroke-width=".6" opacity=".6"/></pattern>
      <radialGradient id="firG" cx=".5" cy=".32" r=".7"><stop offset="0" stop-color="#4c9a5b"/><stop offset=".55" stop-color="#2a6439"/><stop offset="1" stop-color="#143522"/></radialGradient>
      <path id="sp" d="${SP}"/>
      <clipPath id="win"><rect x="40" y="50" width="280" height="330"/></clipPath>
    </defs>
    <rect width="360" height="640" fill="url(#wallG)"/>
    <g clip-path="url(#win)"><g transform="translate(40,50)">
      ${sc.svg()}
      ${frost}
      <rect width="280" height="330" fill="url(#vigG)"/>
      <rect data-n="dim" width="280" height="330" fill="#05070c"/>
    </g></g>
    <path d="M28,38 H332 V392 H28Z M40,50 V380 H320 V50Z" fill-rule="evenodd" fill="url(#woodG)"/>
    <rect x="177" y="50" width="6" height="330" fill="#3d2c20"/><rect x="40" y="211" width="280" height="6" fill="#3d2c20"/>
    <rect x="14" y="380" width="332" height="17" rx="3" fill="#6a4c34"/><rect x="14" y="380" width="332" height="3" rx="1.5" fill="#8c6a4a"/>
    <rect x="0" y="396" width="360" height="244" fill="url(#woodG)"/>
    ${tableDecor()}
    <g><rect x="-6" y="20" width="372" height="6" rx="3" fill="#b28b4c"/>
      <g class="sway" style="--d:0s">
      <path d="M-4,26 L52,26 Q66,130 44,240 Q34,310 58,394 L-4,394Z" fill="url(#curtG)"/>
      <g transform="translate(360,0) scale(-1,1)"><path d="M-4,26 L52,26 Q66,130 44,240 Q34,310 58,394 L-4,394Z" fill="url(#curtG)"/></g>
      <path d="M8,26 Q22,200 6,394 M26,26 Q40,200 24,394" stroke="#000" stroke-opacity=".16" stroke-width="3" fill="none"/>
      <path d="M352,26 Q338,200 354,394 M334,26 Q320,200 336,394" stroke="#000" stroke-opacity=".16" stroke-width="3" fill="none"/></g></g>
    <g transform="translate(180,462) scale(.92) translate(-180,-492)">${wreath(lit)}</g>`;
  }

  // ---------- timeline and page logic --------------------------------------------------------------
  const svg = document.getElementById("scene");
  const stage = document.getElementById("stage");
  const skipBtn = document.getElementById("skip");
  const replayBtn = document.getElementById("replay");
  const endBox = document.getElementById("end");
  const cta = document.getElementById("cta");
  const status = document.getElementById("status");
  const root = document.documentElement;
  const anims = [];
  let frozen = false;
  let ended = false;

  function T(name, frames) {
    const el = svg.querySelector(`[data-n="${name}"]`);
    if (!el) { console.warn("okno: missing element", name); return; }
    const kf = frames.map(([t, props, easing]) => ({ offset: Math.min(t / D, 1), ...props, easing: easing || "ease-in-out" }));
    if (kf[0].offset > 0) kf.unshift({ ...kf[0], offset: 0 });
    if (kf[kf.length - 1].offset < 1) kf.push({ ...kf[kf.length - 1], offset: 1, easing: "linear" });
    const a = el.animate(kf, { duration: D * 1000, fill: "both" });
    a.pause();
    anims.push(a);
  }

  function grainTile() {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    if (!g) return;
    const img = g.createImageData(128, 128);
    const rand = rng(7);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = rand() > 0.5 ? 255 : 0;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = Math.floor(rand() * 14);
    }
    g.putImageData(img, 0, 0);
    document.getElementById("grain").style.backgroundImage = `url(${c.toDataURL()})`;
  }

  function setTime(t) {
    anims.forEach((a) => { a.currentTime = t * 1000; });
  }

  function showEnd(focusIt) {
    if (ended) return;
    ended = true;
    skipBtn.hidden = true;
    endBox.removeAttribute("inert");
    endBox.classList.add("is-on");
    status.textContent = "Příběh skončil. Můžeš otevřít kalendář.";
    if (focusIt) cta.focus();
  }

  function restart() {
    ended = false;
    status.textContent = "";
    endBox.classList.remove("is-on");
    endBox.setAttribute("inert", "");
    skipBtn.hidden = false;
    setTime(0);
    anims.forEach((a) => a.play());
    skipBtn.focus();
  }

  function init() {
    const theme = pickWeek();
    applyPageTheme(theme);
    const lit = CALENDAR_THEMES.indexOf(theme) + 1;
    svg.innerHTML = buildSvg(theme, lit);
    const candles = ["jedna červená svíčka", "dvě červené svíčky", "tři červené svíčky", "čtyři červené svíčky"][lit - 1];
    document.getElementById("desc").textContent =
      `${SCENES[theme.id].desc} Na adventním věnci na stole u okna hoří ${candles}.`;
    cta.href = CALENDAR_URL;
    cta.addEventListener("click", () => {
      if (typeof window.trackEvent === "function") window.trackEvent("okno_kliknuti");
    });
    grainTile();

    // Candle of the week lights up while the window brightens.
    T("dim", [[0, { opacity: 1 }], [0.4, { opacity: 1 }], [2.4, { opacity: 0 }]]);
    T("ignF", [[0, { opacity: 0, transform: tr(0, 0, 0) }], [0.7, { opacity: 0, transform: tr(0, 0, 0) }], [1.0, { opacity: 1, transform: tr(0, 0, 1.25) }], [1.7, { opacity: 1, transform: tr(0, 0, 1) }]]);
    T("ignG", [[0, { opacity: 0 }], [0.7, { opacity: 0 }], [2.4, { opacity: 1 }]]);
    SCENES[theme.id].play(T);
    const mode = SCENES[theme.id].frost;
    if (mode === "grow") {
      [[0, 2.6, 6], [1, 4.4, 8], [2, 6.4, 9], [3, 8.2, 11], [4, 9.5, 12]].forEach(([i, t0, t1]) =>
        T(`frost${i}`, [[0, { opacity: 0, transform: tr(0, 0, 0.2) }], [t0, { opacity: 0, transform: tr(0, 0, 0.2) }], [t1, { opacity: 0.7, transform: tr(0, 0, 1) }]]));
      T("frostband", [[0, { opacity: 0 }], [3, { opacity: 0 }], [12, { opacity: 0.8 }]]);
    }

    const forceMotion = new URLSearchParams(location.search).get("motion") === "1";
    root.classList.toggle("force-motion", forceMotion);
    const reduced = !forceMotion && matchMedia("(prefers-reduced-motion: reduce)").matches;
    anims[0].onfinish = () => showEnd(false);
    const testT = new URLSearchParams(location.search).get("t");

    if (testT !== null && testT !== "") {
      frozen = true;
      setTime(Math.min(Number(testT) || 0, D));
      if (Number(testT) >= D) showEnd(false);
    } else if (reduced) {
      frozen = true;
      setTime(D);
      replayBtn.hidden = true;
      showEnd(false);
    } else {
      anims.forEach((a) => a.play());
    }

    skipBtn.addEventListener("click", () => { setTime(D); showEnd(true); });
    replayBtn.addEventListener("click", () => { frozen = false; restart(); });
    document.addEventListener("visibilitychange", () => {
      const hidden = document.hidden;
      root.classList.toggle("is-paused", hidden);
      if (frozen || ended) return;
      anims.forEach((a) => (hidden ? a.pause() : a.play()));
    });
  }

  init();
})();
