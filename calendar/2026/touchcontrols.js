// Touch controls for the games: on-screen keys that send the same keyboard events as the real keys.
// The games read ← → (or A D), Space, Tab, R and Esc; a phone has none of them, so we draw them.
// Shown only on touch devices ((hover: none) and (pointer: coarse)); ?touch=1 forces them for a demo on a desktop.
// Events go straight to the game's canvas inside the iframe (same origin), because Godot listens there.
(function (global) {
  "use strict";

  const KEYS = [
    { id: "left", label: "←", name: "Šipka vlevo", key: "ArrowLeft", code: "ArrowLeft", keyCode: 37, group: "move" },
    { id: "right", label: "→", name: "Šipka vpravo", key: "ArrowRight", code: "ArrowRight", keyCode: 39, group: "move" },
    { id: "space", label: "Mezerník", name: "Mezerník", key: " ", code: "Space", keyCode: 32, group: "jump" },
    { id: "tab", label: "Tab", name: "Tabulátor", key: "Tab", code: "Tab", keyCode: 9, group: "small" },
    { id: "r", label: "R", name: "R", key: "r", code: "KeyR", keyCode: 82, group: "small" },
    { id: "q", label: "Q", name: "Q (automatické přepínání)", key: "q", code: "KeyQ", keyCode: 81, group: "small" },
    { id: "esc", label: "Esc", name: "Escape", key: "Escape", code: "Escape", keyCode: 27, group: "small" },
    // Second copies for the stage: both thumbs get Mezerník and Tab (css shows them only there).
    { id: "space", label: "Mezerník", name: "Mezerník", key: " ", code: "Space", keyCode: 32, group: "jump", copy: true },
    { id: "tab", label: "Tab", name: "Tabulátor", key: "Tab", code: "Tab", keyCode: 9, group: "small", copy: true },
  ];

  let pad = null;
  let frame = null;
  let anchor = null;
  let stage = false; // true: the game fills the whole screen, sideways (rotated when the phone is upright)
  let stageButton = null;
  const held = new Map(); // pointerId -> key definition

  function wanted() {
    try {
      if (new URLSearchParams(global.location.search).get("touch") === "1") {
        return true;
      }
      return global.matchMedia("(hover: none) and (pointer: coarse)").matches;
    } catch (error) {
      return false;
    }
  }

  function canvas() {
    try {
      return frame && frame.contentDocument && frame.contentDocument.getElementById("canvas");
    } catch (error) {
      return null;
    }
  }

  function send(type, def) {
    const target = canvas();
    if (!target) {
      return;
    }
    const win = frame.contentWindow;
    const event = new win.KeyboardEvent(type, {
      key: def.key,
      code: def.code,
      keyCode: def.keyCode,
      which: def.keyCode,
      bubbles: true,
      cancelable: true,
    });
    target.dispatchEvent(event);
  }

  function press(pointerId, def, button) {
    if (held.has(pointerId)) {
      return;
    }
    held.set(pointerId, { def, button });
    button.classList.add("is-down");
    send("keydown", def);
  }

  function release(pointerId) {
    const entry = held.get(pointerId);
    if (!entry) {
      return;
    }
    held.delete(pointerId);
    entry.button.classList.remove("is-down");
    send("keyup", entry.def);
  }

  function releaseAll() {
    Array.from(held.keys()).forEach(release);
  }

  function buildPad() {
    const root = document.createElement("div");
    root.className = "touch-pad";
    root.setAttribute("role", "group");
    root.setAttribute("aria-label", "Ovládání na dotykové obrazovce");
    const groups = {};
    ["move", "jump", "small"].forEach((name) => {
      const box = document.createElement("div");
      box.className = `touch-pad__${name}`;
      groups[name] = box;
      root.appendChild(box);
    });
    KEYS.forEach((def) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `touch-key touch-key--${def.id}${def.copy ? " touch-key--b" : ""}`;
      button.textContent = def.label;
      button.setAttribute("aria-label", def.name);
      button.tabIndex = -1; // never steal keyboard focus from the game
      button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        if (def.id === "esc") {
          // On the stage Esc leaves the sideways view, back to the dialog (the game's own Esc only skips cutscenes).
          setStage(false);
          return;
        }
        try {
          button.setPointerCapture(event.pointerId);
        } catch (error) {
          /* capture is best effort */
        }
        press(event.pointerId, def, button);
      });
      ["pointerup", "pointercancel", "lostpointercapture"].forEach((name) => {
        button.addEventListener(name, (event) => release(event.pointerId));
      });
      button.addEventListener("contextmenu", (event) => event.preventDefault());
      groups[def.group].appendChild(button);
    });
    stageButton = document.createElement("button");
    stageButton.type = "button";
    stageButton.className = "touch-stage-btn";
    stageButton.tabIndex = -1;
    stageButton.textContent = "Zadat heslo";
    stageButton.addEventListener("click", () => setStage(false));
    root.appendChild(stageButton);
    return root;
  }

  function setStage(on) {
    if (!pad) {
      return;
    }
    const was = stage;
    stage = on;
    releaseAll();
    place();
    if (was !== on) {
      global.dispatchEvent(new CustomEvent("touchstage", { detail: { on } }));
    }
  }

  // In full screen only the game shell is visible, so the pad moves into it and floats over the game.
  function place() {
    if (!pad) {
      return;
    }
    const full = document.fullscreenElement;
    const fullShell = full && full.classList.contains("game-shell") ? full : null;
    const gameShell = anchor.querySelector(".game-shell");
    if (gameShell) {
      gameShell.classList.toggle("game-shell--stage", stage);
    }
    // The keys exist only on the stage (or in full screen); the normal dialog shows the game alone.
    const host = fullShell || (stage ? gameShell : null);
    if (host) {
      pad.classList.add("touch-pad--over");
      host.appendChild(pad);
    } else {
      releaseAll();
      pad.remove();
    }
    global.dispatchEvent(new Event("resize")); // the game is sized around what else is in the dialog
  }

  function mount(gameFrame, afterElement) {
    unmount();
    if (!wanted()) {
      return;
    }
    frame = gameFrame;
    anchor = afterElement;
    stage = false;
    pad = buildPad();
    document.documentElement.classList.add("touch-controls"); // the dialog goes edge to edge (calendar.css)
    place();
  }

  function unmount() {
    releaseAll();
    if (pad) {
      pad.remove();
    }
    pad = null;
    frame = null;
    anchor = null;
    document.documentElement.classList.remove("touch-controls");
  }

  document.addEventListener("fullscreenchange", place);
  global.addEventListener("blur", releaseAll);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      releaseAll();
    }
  });

  global.TouchControls = { mount, unmount, setStage, wanted, active: () => Boolean(pad), staged: () => Boolean(pad) && stage };
})(window);
