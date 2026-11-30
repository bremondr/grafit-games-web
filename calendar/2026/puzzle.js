// Jigsaw-style puzzle on a single <canvas>, independent of calendar.js (no libraries).
//
//   const puzzle = mountPuzzle(container, {
//     pieces: [{ day: 1, src: "pieces/1.png" }, ...],   // any URL, also blob:/object URLs
//     boards: 4, cols: 3, rows: 2,                       // piece `day` belongs to board
//     year: 2026,                                        //   floor((day-1)/(cols*rows)), cell (day-1)%(cols*rows)
//     onSolved: ({ restored }) => {},
//   });
//   puzzle.reset();    // shuffle again, forget progress
//   puzzle.refresh();  // re-read the colours (after a theme change)
//   puzzle.destroy();
//
// Pieces go wherever the player drops them: any cell of any board, no snapping and no feedback per
// piece. A piece dropped on a taken cell swaps with it; a piece dropped outside the boards goes back to
// the tray. Placed pieces can be picked up again. Each picture is judged as a whole and separately: a
// board counts as done when its own six pieces sit in their right cells, and the puzzle is solved when
// all boards are done.
//
// Colours come from CSS custom properties on the container (see puzzle.css).
// Progress is kept in localStorage under "puzzle-<year>".
// Mouse, touch and pen use pointer events. Keyboard: focus the canvas, arrows choose a piece, Enter
// picks it up, arrows choose a cell, Enter puts it down, Escape cancels; B walks over the placed
// pieces (Enter picks one up), T returns to the loose ones.
(function (global) {
  "use strict";

  const GAP = 14;        // px between boards and around the tray
  const LABEL_H = 20;    // px for the "Obrázek N" label above a board
  const MAX_CELL = 120;  // px, largest piece on screen
  const PAD = 4;         // px of room around everything, so the outlines drawn just outside a board are not clipped
  const NEAR = 0.6;      // a drop this many cells from the middle of a cell, outside every cell, still counts

  function mountPuzzle(container, options) {
    const opts = Object.assign({ boards: 4, cols: 3, rows: 2, year: new Date().getFullYear() }, options);
    const perBoard = opts.cols * opts.rows;
    const total = opts.boards * perBoard;
    const storageKey = "puzzle-" + opts.year;
    const motion = global.matchMedia("(prefers-reduced-motion: reduce)");

    const canvas = document.createElement("canvas");
    canvas.className = "puzzle-canvas";
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "application");
    canvas.setAttribute("aria-label", "Puzzle: slož čtyři obrázky z dílků");
    canvas.setAttribute("aria-describedby", "puzzle-help-" + opts.year);
    const help = document.createElement("p");
    help.id = "puzzle-help-" + opts.year;
    help.className = "puzzle-help";
    help.textContent = "Dílky přetahuj myší nebo prstem na libovolné políčko, položený dílek jde zase přesunout. " +
      "Z klávesnice: šipky vyberou dílek, Enter ho zvedne, šipkami (PageUp/PageDown přeskočí desku) vybereš " +
      "políčko, Enter dílek položí, Escape zruší výběr. Klávesa B prochází položené dílky, T se vrací k ostatním.";
    const status = document.createElement("div");
    status.className = "puzzle-status";
    status.setAttribute("aria-live", "polite");
    container.classList.add("puzzle");
    container.append(canvas, status, help);
    const ctx = canvas.getContext("2d");

    // ---- model --------------------------------------------------------------------------
    // items: day -> {day, img, board, idx (its home), cell (-1 in the tray, -2 while held), x, y, tx, ty}
    const items = new Map();
    const slots = new Array(total).fill(0); // cell number (board * perBoard + idx) -> day or 0
    let trayOrder = [];      // days of the pieces that are not on a board, in tray order
    let solved = false;
    let layout = null;
    let drag = null;         // {item, from (cell or -1), trayIdx, dx, dy, pointerId}
    let kb = { mode: "tray", trayIdx: 0, cell: 0, holding: null, from: -1, trayIdx0: 0 };
    let colors = {};
    let raf = 0;
    let alive = true;
    let doneBoards = new Set();

    const cellOf = (day) => ({ board: Math.floor((day - 1) / perBoard), idx: (day - 1) % perBoard });

    function say(text) { status.textContent = text; }

    // A board is done when its own pieces sit in their own cells, in order.
    function boardDone(b) {
      for (let i = 0; i < perBoard; i++) if (slots[b * perBoard + i] !== b * perBoard + i + 1) return false;
      return true;
    }
    function computeDone() {
      const s = new Set();
      for (let b = 0; b < opts.boards; b++) if (boardDone(b)) s.add(b);
      return s;
    }

    // ---- storage ------------------------------------------------------------------------
    function load() {
      try {
        const data = JSON.parse(localStorage.getItem(storageKey) || "null");
        if (!data || data.v !== 2 || !Array.isArray(data.slots) || !Array.isArray(data.tray)) return null;
        if (data.slots.length !== total) return null;
        const all = new Set(items.keys());
        const ids = data.slots.filter((d) => d).concat(data.tray);
        if (ids.length !== total || !ids.every((d) => all.delete(d))) return null;
        return data;
      } catch (e) { return null; }
    }
    function save() {
      try {
        localStorage.setItem(storageKey, JSON.stringify({ v: 2, slots, tray: trayOrder, solved }));
      } catch (e) { /* private mode, quota: the puzzle still works, just not saved */ }
    }
    function forget() { try { localStorage.removeItem(storageKey); } catch (e) { /* ignore */ } }

    function shuffle() {
      const days = [...items.keys()];
      for (let i = days.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [days[i], days[j]] = [days[j], days[i]];
      }
      return days;
    }

    // ---- layout (CSS pixels) -------------------------------------------------------------
    function computeLayout() {
      const width = Math.max(240, Math.floor(container.clientWidth));
      const inner = width - 2 * PAD;
      const perRow = inner >= 880 ? opts.boards : Math.min(2, opts.boards);
      const cell = Math.max(24, Math.min(MAX_CELL, Math.floor((inner - GAP * (perRow - 1)) / (perRow * opts.cols))));
      const boardW = cell * opts.cols, boardH = cell * opts.rows;
      const rowsOfBoards = Math.ceil(opts.boards / perRow);
      const used = perRow * boardW + (perRow - 1) * GAP;
      const left = PAD + Math.floor((inner - used) / 2);
      const boards = [];
      for (let b = 0; b < opts.boards; b++) {
        const r = Math.floor(b / perRow), c = b % perRow;
        boards.push({ x: left + c * (boardW + GAP), y: r * (LABEL_H + boardH + GAP) + LABEL_H, w: boardW, h: boardH });
      }
      let y = rowsOfBoards * (LABEL_H + boardH + GAP);
      const slot = cell + 6;
      const trayCols = Math.max(1, Math.floor((inner + 6) / slot));
      const trayLeft = PAD + Math.floor((inner - (trayCols * slot - 6)) / 2);
      const trayRows = Math.ceil(total / trayCols);
      const tray = { x: trayLeft, y: y + 8, cols: trayCols, slot, h: trayRows * slot };
      layout = { width, cell, boards, tray, solved: false };
      layout.height = y + 8 + tray.h + 4;
      if (solved) {
        // All four pictures big, in a column grid, no tray.
        const per = inner >= 880 ? 2 : 1;
        const bw = Math.min(inner, Math.floor((inner - GAP * (per - 1)) / per));
        const bh = Math.round(bw * (opts.rows / opts.cols));
        layout.boards = boards.map((_, b) => ({
          x: PAD + Math.floor((inner - (per * bw + (per - 1) * GAP)) / 2) + (b % per) * (bw + GAP),
          y: Math.floor(b / per) * (bh + GAP + LABEL_H) + LABEL_H, w: bw, h: bh,
        }));
        layout.cell = bw / opts.cols;
        layout.height = Math.ceil(opts.boards / per) * (bh + GAP + LABEL_H);
        layout.solved = true;
      }
      return layout;
    }

    const trayPos = (i) => ({
      x: layout.tray.x + (i % layout.tray.cols) * layout.tray.slot,
      y: layout.tray.y + Math.floor(i / layout.tray.cols) * layout.tray.slot,
    });
    function cellRect(b, idx) {
      const bd = layout.boards[b];
      const cw = bd.w / opts.cols, ch = bd.h / opts.rows;
      return { x: bd.x + (idx % opts.cols) * cw, y: bd.y + Math.floor(idx / opts.cols) * ch, w: cw, h: ch };
    }
    const rectOfCell = (c) => cellRect(Math.floor(c / perBoard), c % perBoard);

    function applyTargets(snap) {
      trayOrder.forEach((day, i) => {
        const it = items.get(day), p = trayPos(i);
        it.tx = p.x; it.ty = p.y;
      });
      items.forEach((it) => {
        if (it.cell >= 0) {
          const r = rectOfCell(it.cell);
          it.tx = r.x; it.ty = r.y; it.x = r.x; it.y = r.y; // pieces on a board never animate
        } else if (snap || motion.matches || it.x === undefined) { it.x = it.tx; it.y = it.ty; }
      });
    }

    function resize() {
      if (!alive) return;
      computeLayout();
      const dpr = global.devicePixelRatio || 1;
      canvas.style.height = layout.height + "px";
      canvas.width = Math.round(layout.width * dpr);
      canvas.height = Math.round(layout.height * dpr);
      canvas.style.width = layout.width + "px";
      readColors();
      applyTargets(true);
      draw();
    }

    function readColors() {
      const cs = getComputedStyle(container);
      const get = (n, f) => cs.getPropertyValue(n).trim() || f;
      colors = {
        surface: get("--pz-surface", "#1a0c2a"),
        line: get("--pz-line", "rgba(255,255,255,.35)"),
        accent: get("--pz-accent", "#ffda70"),
        text: get("--pz-text", "#fff6ae"),
        muted: get("--pz-muted", "#c3b0f0"),
        ok: get("--pz-ok", "#8cffde"),
      };
    }

    // ---- drawing -------------------------------------------------------------------------
    function drawPiece(it, x, y, size, lifted) {
      ctx.save();
      if (lifted) { ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = 14; ctx.shadowOffsetY = 5; }
      roundRect(x, y, size, size, size * 0.06);
      ctx.clip();
      ctx.drawImage(it.img, x, y, size, size);
      ctx.restore();
      ctx.save();
      roundRect(x + 0.5, y + 0.5, size - 1, size - 1, size * 0.06);
      ctx.strokeStyle = colors.line;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    function roundRect(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }

    // Jigsaw knob along an edge from (x1,y1) to (x2,y2); `dir` is +1/-1 (which side it bulges).
    function knobEdge(x1, y1, x2, y2, dir) {
      const dx = x2 - x1, dy = y2 - y1, nx = -dy * dir, ny = dx * dir;
      const at = (t, o) => [x1 + dx * t + nx * o, y1 + dy * t + ny * o];
      ctx.lineTo(...at(0.34, 0));
      ctx.bezierCurveTo(...at(0.4, 0), ...at(0.28, 0.2), ...at(0.4, 0.22));
      ctx.bezierCurveTo(...at(0.5, 0.24), ...at(0.5, 0.3), ...at(0.5, 0.3));
      ctx.bezierCurveTo(...at(0.5, 0.3), ...at(0.5, 0.24), ...at(0.6, 0.22));
      ctx.bezierCurveTo(...at(0.72, 0.2), ...at(0.6, 0), ...at(0.66, 0));
      ctx.lineTo(x2, y2);
    }

    // Seams between occupied neighbouring cells, drawn as jigsaw outlines on top of the pieces.
    function drawSeams(b) {
      const bd = layout.boards[b];
      const cw = bd.w / opts.cols, ch = bd.h / opts.rows;
      const taken = (c, r) => slots[b * perBoard + r * opts.cols + c] > 0;
      ctx.save();
      ctx.strokeStyle = "rgba(0,0,0,.35)";
      ctx.lineWidth = Math.max(1, cw / 60);
      ctx.beginPath();
      for (let r = 0; r < opts.rows; r++) {
        for (let c = 0; c < opts.cols; c++) {
          if (c + 1 < opts.cols && taken(c, r) && taken(c + 1, r)) {
            const x = bd.x + (c + 1) * cw, y = bd.y + r * ch;
            ctx.moveTo(x, y);
            knobEdge(x, y, x, y + ch, (b + r + c) % 2 ? 1 : -1);
          }
          if (r + 1 < opts.rows && taken(c, r) && taken(c, r + 1)) {
            const x = bd.x + c * cw, y = bd.y + (r + 1) * ch;
            ctx.moveTo(x, y);
            knobEdge(x, y, x + cw, y, (b + r + c) % 2 ? -1 : 1);
          }
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    function draw() {
      if (!alive || !layout) return;
      const dpr = global.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, layout.width, layout.height);
      ctx.font = "600 13px system-ui, sans-serif";
      ctx.textBaseline = "alphabetic";
      const cell = layout.cell;

      for (let b = 0; b < opts.boards; b++) {
        const bd = layout.boards[b];
        const done = doneBoards.has(b);
        ctx.fillStyle = done && !layout.solved ? colors.accent : colors.muted;
        ctx.fillText("Obrázek " + (b + 1) + (done && !layout.solved ? " – složený" : ""), bd.x, bd.y - 6);
        if (!layout.solved) {
          ctx.fillStyle = colors.surface;
          roundRect(bd.x, bd.y, bd.w, bd.h, 6);
          ctx.fill();
          for (let i = 0; i < perBoard; i++) {
            const r = cellRect(b, i);
            ctx.strokeStyle = colors.line;
            ctx.setLineDash([4, 4]);
            ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
            ctx.setLineDash([]);
          }
        }
        // Pieces on a board are plain, seamless rectangles; seams are added on top.
        for (let i = 0; i < perBoard; i++) {
          const day = slots[b * perBoard + i];
          if (!day) continue;
          const r = cellRect(b, i);
          ctx.drawImage(items.get(day).img, r.x, r.y, r.w + 0.5, r.h + 0.5);
        }
        if (!layout.solved) drawSeams(b);
        if (layout.solved || done) {
          ctx.strokeStyle = colors.accent; ctx.lineWidth = 2;
          roundRect(bd.x - 1, bd.y - 1, bd.w + 2, bd.h + 2, 4); ctx.stroke(); ctx.lineWidth = 1;
        }
      }

      if (!layout.solved) {
        // Tray background.
        const t = layout.tray;
        ctx.fillStyle = colors.surface;
        ctx.globalAlpha = 0.5;
        roundRect(t.x - 4, t.y - 4, t.cols * t.slot - 2, t.h, 8);
        ctx.fill();
        ctx.globalAlpha = 1;
        // Loose pieces (the dragged / held one last).
        for (const day of trayOrder) {
          const it = items.get(day);
          if (drag && drag.item === it) continue;
          if (kb.holding === day) continue;
          drawPiece(it, it.x, it.y, cell, false);
        }
        if (drag) drawPiece(drag.item, drag.item.x, drag.item.y, cell, true);
        drawKeyboardFocus();
      }
    }

    function drawKeyboardFocus() {
      if (document.activeElement !== canvas || !canvas.matches(":focus-visible")) return;
      ctx.save();
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 3;
      if (kb.mode === "tray" && trayOrder.length) {
        const p = trayPos(Math.min(kb.trayIdx, trayOrder.length - 1));
        ctx.strokeRect(p.x - 2, p.y - 2, layout.cell + 4, layout.cell + 4);
      } else if (kb.mode === "board") {
        const r = rectOfCell(kb.cell);
        ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
        const it = kb.holding ? items.get(kb.holding) : null;
        if (it) { ctx.globalAlpha = 0.85; drawPiece(it, r.x + r.w * 0.1, r.y + r.h * 0.1, r.w * 0.8, true); }
      }
      ctx.restore();
    }

    // ---- animation -----------------------------------------------------------------------
    function tick() {
      raf = 0;
      let moving = false;
      items.forEach((it) => {
        if (drag && drag.item === it) return;
        const dx = it.tx - it.x, dy = it.ty - it.y;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) { it.x = it.tx; it.y = it.ty; return; }
        it.x += dx * 0.28; it.y += dy * 0.28;
        moving = true;
      });
      draw();
      if (moving) raf = requestAnimationFrame(tick);
    }
    function redraw() {
      if (motion.matches) { items.forEach((it) => { if (!(drag && drag.item === it)) { it.x = it.tx; it.y = it.ty; } }); draw(); return; }
      if (!raf) raf = requestAnimationFrame(tick);
    }

    // ---- game logic ----------------------------------------------------------------------
    // Put piece `it` on cell `t` (or, with t === null, back among the loose pieces). `from` is where it
    // came from: a cell number, or -1 for the tray (then `trayIdx` is its place there). A piece already
    // on `t` swaps into the spot the dropped piece came from.
    function settle(it, t, from, trayIdx) {
      if (t === null) {
        if (from >= 0) { trayOrder.push(it.day); it.cell = -1; }
        // from the tray: it simply stays where it was
      } else {
        const occ = slots[t];
        slots[t] = it.day;
        it.cell = t;
        if (from < 0) {
          if (occ) { trayOrder[trayIdx] = occ; items.get(occ).cell = -1; } else trayOrder.splice(trayIdx, 1);
        } else if (occ) {
          slots[from] = occ; // the held piece's own cell was emptied on pick-up, so this is a real swap
          items.get(occ).cell = from;
        }
      }
      afterChange();
    }

    function afterChange() {
      const now = computeDone();
      const fresh = [...now].filter((b) => !doneBoards.has(b));
      doneBoards = now;
      if (now.size === opts.boards) {
        solved = true;
        computeLayout();
        resizeCanvasOnly();
        say("Hotovo, všechny čtyři obrázky jsou složené.");
        if (typeof global.trackEvent === "function") global.trackEvent("puzzle_slozeno");
        save();
        applyTargets(true);
        draw();
        finish(false);
        return;
      }
      if (fresh.length) say("Obrázek " + (fresh[0] + 1) + " je složený.");
      else if (trayOrder.length === 0 && slots.every((d) => d)) say("Všechna políčka jsou obsazená, ale ještě to není ono. Zkus dílky přesunout.");
      save();
      applyTargets(false);
      redraw();
    }

    function finish(restored) {
      if (typeof opts.onSolved === "function") {
        try { opts.onSolved({ restored }); } catch (e) { console.error(e); }
      }
    }

    function resizeCanvasOnly() {
      const dpr = global.devicePixelRatio || 1;
      canvas.style.height = layout.height + "px";
      canvas.width = Math.round(layout.width * dpr);
      canvas.height = Math.round(layout.height * dpr);
    }

    // The cell a dropped piece lands on: the one under its middle, else the nearest one within NEAR cells.
    function cellAt(cx, cy) {
      let best = null, bestD = Infinity;
      for (let c = 0; c < total; c++) {
        const r = rectOfCell(c);
        if (cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h) return c;
        const d = Math.hypot(cx - (r.x + r.w / 2), cy - (r.y + r.h / 2));
        if (d < bestD) { bestD = d; best = c; }
      }
      return best !== null && bestD <= rectOfCell(best).w * NEAR ? best : null;
    }

    // ---- pointer input -------------------------------------------------------------------
    function pos(e) {
      const rect = canvas.getBoundingClientRect();
      return { x: (e.clientX - rect.left) * (layout.width / rect.width), y: (e.clientY - rect.top) * (layout.height / rect.height) };
    }
    function hitTray(p) {
      for (let i = trayOrder.length - 1; i >= 0; i--) {
        const it = items.get(trayOrder[i]);
        if (p.x >= it.x && p.x <= it.x + layout.cell && p.y >= it.y && p.y <= it.y + layout.cell) return it;
      }
      return null;
    }
    function hitCell(p) {
      for (let c = 0; c < total; c++) {
        if (!slots[c]) continue;
        const r = rectOfCell(c);
        if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) return c;
      }
      return -1;
    }
    function onDown(e) {
      if (solved || drag || (e.pointerType === "mouse" && e.button !== 0)) return;
      const p = pos(e);
      let it = hitTray(p), from = -1;
      if (!it) {
        const c = hitCell(p);
        if (c < 0) return;
        it = items.get(slots[c]);
        from = c;
      }
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      const trayIdx = from < 0 ? trayOrder.indexOf(it.day) : -1;
      if (from >= 0) { slots[from] = 0; it.cell = -2; }
      drag = { item: it, from, trayIdx, dx: p.x - it.x, dy: p.y - it.y, pointerId: e.pointerId };
      kb.holding = null; kb.mode = "tray";
      canvas.setPointerCapture(e.pointerId);
      draw();
    }
    function onMove(e) {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const p = pos(e);
      drag.item.x = p.x - drag.dx; drag.item.y = p.y - drag.dy;
      draw();
    }
    function onUp(e) {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const { item: it, from, trayIdx } = drag;
      drag = null;
      const cancelled = e.type === "pointercancel";
      const t = cancelled ? null : cellAt(it.x + layout.cell / 2, it.y + layout.cell / 2);
      if (cancelled && from >= 0) { slots[from] = it.day; it.cell = from; applyTargets(false); redraw(); return; }
      settle(it, t, from, trayIdx);
    }

    // ---- keyboard input ------------------------------------------------------------------
    function describeCell(c) { return "Deska " + (Math.floor(c / perBoard) + 1) + ", políčko " + (c % perBoard + 1); }

    function onKey(e) {
      if (solved) return;
      const k = e.key;
      const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (kb.mode === "tray") {
        if (k === "b" || k === "B") {
          e.preventDefault();
          kb.mode = "board"; kb.holding = null; kb.from = -1;
          say(describeCell(kb.cell) + (slots[kb.cell] ? ", položený dílek." : ", prázdné."));
          redraw();
          return;
        }
        if (!trayOrder.length) return;
        let i = Math.min(kb.trayIdx, trayOrder.length - 1);
        if (arrows[k]) {
          const [dx, dy] = arrows[k];
          i = Math.max(0, Math.min(trayOrder.length - 1, i + dx + dy * layout.tray.cols));
        } else if (k === "Home") i = 0;
        else if (k === "End") i = trayOrder.length - 1;
        else if (k === "Enter" || k === " ") {
          kb.holding = trayOrder[i]; kb.from = -1; kb.trayIdx0 = i; kb.mode = "board";
          e.preventDefault();
          say("Dílek " + kb.holding + " zvednut. Vyber políčko šipkami a potvrď Enterem.");
          redraw();
          return;
        } else return;
        e.preventDefault();
        kb.trayIdx = i;
        say("Dílek " + trayOrder[i] + ", " + (i + 1) + " z " + trayOrder.length + ".");
        redraw();
        return;
      }
      // board mode
      const cells = total;
      if (arrows[k]) {
        const [dx, dy] = arrows[k];
        kb.cell = Math.max(0, Math.min(cells - 1, kb.cell + dx + dy * opts.cols));
      } else if (k === "PageUp") kb.cell = Math.max(0, kb.cell - perBoard);
      else if (k === "PageDown") kb.cell = Math.min(cells - 1, kb.cell + perBoard);
      else if (k === "t" || k === "T") {
        if (kb.holding) return;
        e.preventDefault(); kb.mode = "tray"; say("Zpět k nepoloženým dílkům."); redraw(); return;
      } else if (k === "Escape") {
        e.preventDefault();
        if (kb.holding) {
          const it = items.get(kb.holding);
          if (kb.from >= 0) { slots[kb.from] = it.day; it.cell = kb.from; applyTargets(false); }
          kb.holding = null; kb.mode = kb.from >= 0 ? "board" : "tray";
          say("Zrušeno.");
        } else { kb.mode = "tray"; say("Zpět k nepoloženým dílkům."); }
        redraw();
        return;
      } else if (k === "Enter" || k === " ") {
        e.preventDefault();
        if (kb.holding) {
          const it = items.get(kb.holding);
          const from = kb.from, idx = kb.trayIdx0;
          kb.holding = null; kb.mode = from >= 0 ? "board" : "tray";
          settle(it, kb.cell, from, idx);
          if (!solved) say("Dílek " + it.day + " položen: " + describeCell(kb.cell).toLowerCase() + ".");
        } else if (slots[kb.cell]) {
          const it = items.get(slots[kb.cell]);
          kb.holding = it.day; kb.from = kb.cell; slots[kb.cell] = 0; it.cell = -2;
          say("Dílek " + it.day + " zvednut. Vyber políčko a potvrď Enterem.");
          redraw();
        } else say(describeCell(kb.cell) + " je prázdné.");
        return;
      } else return;
      e.preventDefault();
      say(describeCell(kb.cell) + (slots[kb.cell] && slots[kb.cell] !== kb.holding ? ", položený dílek." : ", prázdné."));
      redraw();
    }

    // ---- setup / teardown ----------------------------------------------------------------
    function reset() {
      forget();
      solved = false;
      slots.fill(0);
      items.forEach((it) => { it.cell = -1; });
      trayOrder = shuffle();
      doneBoards = new Set();
      kb = { mode: "tray", trayIdx: 0, cell: 0, holding: null, from: -1, trayIdx0: 0 };
      save();
      resize();
    }

    function refresh() { readColors(); draw(); }

    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => resize()) : null;
    const onScheme = () => refresh();
    const dark = global.matchMedia("(prefers-color-scheme: dark)");

    function start() {
      const saved = load();
      if (saved) {
        saved.slots.forEach((d, c) => { slots[c] = d; if (d) items.get(d).cell = c; });
        trayOrder = saved.tray.slice();
        doneBoards = computeDone();
        solved = doneBoards.size === opts.boards;
      } else {
        trayOrder = shuffle();
      }
      canvas.addEventListener("pointerdown", onDown);
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerup", onUp);
      canvas.addEventListener("pointercancel", onUp);
      canvas.addEventListener("keydown", onKey);
      canvas.addEventListener("focus", draw);
      canvas.addEventListener("blur", draw);
      if (ro) ro.observe(container); else global.addEventListener("resize", resize);
      dark.addEventListener && dark.addEventListener("change", onScheme);
      resize();
      if (solved) finish(true);
    }

    // Load all images first; a failed one aborts with a message instead of a broken board.
    const byDay = new Map();
    (opts.pieces || []).forEach((p) => byDay.set(Number(p.day), p.src));
    status.textContent = "Načítám dílky…";
    Promise.all([...Array(total).keys()].map((n) => {
      const day = n + 1, src = byDay.get(day);
      return new Promise((resolve, reject) => {
        if (!src) { reject(new Error("missing piece for day " + day)); return; }
        const img = new Image();
        img.onload = () => resolve({ day, img });
        img.onerror = () => reject(new Error("cannot load piece " + day));
        img.src = src;
      });
    })).then((loaded) => {
      if (!alive) return;
      loaded.forEach(({ day, img }) => {
        const c = cellOf(day);
        items.set(day, { day, img, board: c.board, idx: c.idx, cell: -1 });
      });
      status.textContent = "";
      start();
    }).catch((err) => {
      console.error(err);
      status.textContent = "Puzzle se nepodařilo načíst.";
    });

    return {
      reset,
      refresh,
      destroy() {
        alive = false;
        if (raf) cancelAnimationFrame(raf);
        if (ro) ro.disconnect(); else global.removeEventListener("resize", resize);
        dark.removeEventListener && dark.removeEventListener("change", onScheme);
        canvas.remove(); status.remove(); help.remove();
        container.classList.remove("puzzle");
      },
    };
  }

  global.mountPuzzle = mountPuzzle;
})(window);
