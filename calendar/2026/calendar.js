// Handles rendering and interactivity for the advent calendar experience.

const ORDER = [7, 22, 1, 14, 9, 18, 3, 24, 6, 13, 2, 17, 10, 5, 20, 11, 4, 16, 8, 21, 12, 19, 15, 23];
const TOTAL_DAYS = ORDER.length;
const ENFORCE_SERVER_DATE_LIMIT = true; // Flip to false for testing to keep every day clickable.
const ENABLE_WEATHER = true; // Weekly weather (weather.js): fog and leaves, frost, snow, snow and comet.
const ENCRYPTED_DIR = "images";
const FINAL_MESSAGE_URL = "messages/finale.json";
// Storage keys carry the year because every year's calendar lives on the same origin (grafit.games)
// and would otherwise read the previous year's passwords and finale message.
// DO NOT rename these after launch: players would lose their progress. (tools/check.py requires a year.)
const STORAGE_KEY = "calendarUnlocked-2026";
const FINAL_MESSAGE_STORAGE_KEY = "calendarFinalMessage-2026";
// After all 24 days are unlocked their images open as a jigsaw (puzzle.js). With the gate on, the
// final-code field appears only once the puzzle is solved; turn it off to show both at once.
const PUZZLE_GATES_FINALE = true;
const TIME_API_ENDPOINT = "https://worldtimeapi.org/api/timezone/Europe/Prague";

// Cached DOM lookups
const grid = document.getElementById("grid");
const modal = document.getElementById("dayModal");
const modalTitle = document.getElementById("modalTitle");
const dayImage = document.getElementById("dayImage");
const dayInput = document.getElementById("dayInput");
const submitNote = document.getElementById("submitNote");
const closeModal = document.getElementById("closeModal");
const unlockHint = document.getElementById("unlockHint");
const gamePanel = document.getElementById("gamePanel");
const replayGameLink = document.getElementById("replayGame");
const gameToolbar = document.getElementById("gameToolbar");
const fullscreenButton = document.getElementById("fullscreenGame");
const modalHead = modal.querySelector(".modal-head");
const modalBody = modal.querySelector(".modal-body");
const finalePanel = document.getElementById("finalePanel");
const puzzlePanel = document.getElementById("puzzlePanel");
const puzzleMount = document.getElementById("puzzleMount");
const finaleInput = document.getElementById("finaleInput");
const finaleSubmit = document.getElementById("finaleSubmit");
const finaleHint = document.getElementById("finaleHint");
const finaleMessage = document.getElementById("finaleMessage");

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const payloadCache = new Map();
const doorPreviewRefs = new Map();
const doorPreviewCache = new Map();
let activeObjectUrl = null;
let currentDay = null;
let storedPasswords = loadStoredPasswords();
let dateGateReady = !ENFORCE_SERVER_DATE_LIMIT;
let maxActiveDay = ENFORCE_SERVER_DATE_LIMIT ? 0 : 24;
let calendarComplete = false;
let puzzleInstance = null;
let puzzleSolved = false;
let finalMessagePayloadPromise = null;
let storedFinalMessage = loadStoredFinalMessage();
let attemptedFinalAutoReveal = false;
let teardownWeather = null;

function renderDoors() {
  grid.innerHTML = "";
  ORDER.forEach((day) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "door";
    btn.dataset.theme = themeForDay(day).id;
    btn.setAttribute("aria-label", `Den ${day}`);
    btn.innerHTML = `<img class="door__preview" alt="" aria-hidden="true"><span>${day}</span>`;
    const previewImg = btn.querySelector(".door__preview");
    hydrateDoorPreview(day, previewImg, btn);
    btn.addEventListener("click", () => openDay(day));
    updateDoorInteractivity(day, btn);
    grid.appendChild(btn);
  });
  updateCompletionState();
}

function openDay(day) {
  currentDay = day;
  modalTitle.textContent = `Den ${day}`;
  resetModalState();
  setGameSource(day);
  modal.showModal();
  updateGameSize();
  if (!storedPasswords[day]) {
    trackEvent("hra_spustena", { den: day });
  }
  autoUnlockIfStored(day);
}

function resetModalState() {
  if (!modal.open) {
    teardownGame();
  }
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = null;
  }
  dayImage.removeAttribute("src");
  dayImage.alt = "";
  dayImage.hidden = true;
  dayImage.setAttribute("aria-hidden", "true");
  dayInput.value = "";
  unlockHint.style.display = "none";
  setGamePanelHidden(false);
  replayGameLink.hidden = true;
  replayingSolved = false;
}

function base64ToArrayBuffer(str) {
  const binary = atob(str);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function loadEncryptedPayload(day) {
  if (!payloadCache.has(day)) {
    const url = `${ENCRYPTED_DIR}/${day}.json`;
    const request = fetch(url).then((response) => {
      if (!response.ok) {
        throw new Error(`Nepodarilo se nacist sifrovany soubor: ${url}`);
      }
      return response.json();
    });
    payloadCache.set(day, request);
  }
  return payloadCache.get(day);
}

// Passwords are always a single word typed by hand, so input is forgiving about case, diacritics
// and whitespace: "  Příšerně Žluťoučký " -> "prisernezlutoucky" (all whitespace is removed, not just
// collapsed, which also tolerates a stray space inside the word).
// encrypt-image.ps1 and encrypt-message.ps1 MUST apply the same steps (see README, "Hesla").
function normalizePassword(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, "");
}

async function decryptImage(password, day) {
  if (!window.crypto?.subtle) {
    throw new Error("Prohlížeč nepodporuje Web Crypto API.");
  }
  if (!password) {
    throw new Error("Chybí heslo.");
  }

  const payload = await loadEncryptedPayload(day);
  const keyMaterial = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: base64ToArrayBuffer(payload.salt),
      iterations: payload.iterations,
      hash: "SHA-1",
    },
    keyMaterial,
    { name: "AES-CBC", length: 256 },
    false,
    ["decrypt"],
  );

  const decrypted = await crypto.subtle.decrypt(
    {
      name: "AES-CBC",
      iv: base64ToArrayBuffer(payload.iv),
    },
    key,
    base64ToArrayBuffer(payload.data),
  );

  const contentType = payload.contentType || "image/png";
  return new Blob([decrypted], { type: contentType });
}

async function showImageForPassword(password, day) {
  const blob = await decryptImage(password, day);
  const url = URL.createObjectURL(blob);
  unlockHint.style.display = "none";
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl);
  }
  activeObjectUrl = url;
  dayImage.src = url;
  dayImage.alt = `Obrazek pro den ${day}`;
  dayImage.hidden = false;
  dayImage.removeAttribute("aria-hidden");
  // Hiding the panel is not enough: the game would keep running (and playing sound) behind the picture.
  teardownGame();
  setGamePanelHidden(true);
  replayGameLink.hidden = false;
  updateGameSize();
  setDoorPreview(day, blob);
}

async function handleUnlock(event) {
  event.preventDefault();
  if (currentDay == null) {
    return;
  }

  submitNote.disabled = true;
  const password = normalizePassword(dayInput.value);

  try {
    await showImageForPassword(password, currentDay);
    rememberPassword(currentDay, password);
    trackEvent("den_odemcen", { den: currentDay });
  } catch (error) {
    console.error("Decrypt failed", error);
    unlockHint.style.display = "inline";
    dayInput.focus();
  } finally {
    submitNote.disabled = false;
  }
}

function registerEvents() {
  submitNote.addEventListener("click", handleUnlock);
  ["keydown", "keypress", "keyup"].forEach((type) => {
    dayInput.addEventListener(
      type,
      (event) => {
        if (type === "keydown" && event.key === "Enter") {
          handleUnlock(event);
        }
        // Stop the game's global listeners from stealing keyboard events while typing.
        event.stopPropagation();
      },
      true,
    );
  });
  closeModal.addEventListener("click", () => modal.close());
  setupGameSizing();
  modal.addEventListener("close", () => {
    resetModalState();
    teardownGame();
  });
  if (finaleSubmit && finaleInput) {
    const submitFinale = (event) => {
      if (event) {
        event.preventDefault();
      }
      handleFinaleUnlock();
    };
    finaleSubmit.addEventListener("click", submitFinale);
    finaleInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        submitFinale(event);
      }
    });
  }
}

function initWeather() {
  const holder = document.getElementById("snow");
  if (!holder || !ENABLE_WEATHER || typeof Weather === "undefined") {
    return;
  }
  if (typeof teardownWeather === "function") {
    teardownWeather();
    teardownWeather = null;
  }
  const day = resolvePageDay();
  teardownWeather = Weather.mount(holder, {
    themeId: themeForDay(day).id,
    day,
    doors: Array.from(grid.querySelectorAll(".door")),
  });
}

applyPageTheme(resolvePageTheme());
renderDoors();
updateCompletionState();
registerEvents();
initWeather();
bootstrapUnlockedPreviews();
initDateGate();

function loadStoredPasswords() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function persistPasswords() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(storedPasswords));
  } catch {
    // Ignore storage failures (e.g., disabled cookies)
  }
}

function rememberPassword(day, password) {
  if (!password) {
    return;
  }
  storedPasswords[day] = password;
  persistPasswords();
  updateCompletionState();
}

function forgetPassword(day) {
  if (storedPasswords[day]) {
    delete storedPasswords[day];
    persistPasswords();
    clearDoorPreview(day);
    updateCompletionState();
  }
}

async function autoUnlockIfStored(day) {
  const cached = storedPasswords[day];
  if (!cached) {
    return;
  }
  submitNote.disabled = true;
  try {
    dayInput.value = cached;
    await showImageForPassword(cached, day);
  } catch (error) {
    console.warn("Cached password invalid, clearing entry.", error);
    forgetPassword(day);
  } finally {
    submitNote.disabled = false;
  }
}

function setGameSource(day) {
  const url = `games/${day}/index.html`;
  replayGameLink.href = url;
  mountGameFrame(day, url);
}

// Every game is a self-contained page (games/N/index.html) shown in an iframe.
// Removing the iframe on close stops the game, its audio and its listeners.
function mountGameFrame(day, url) {
  teardownGame();
  gamePanel.innerHTML = `
    <div class="game-shell">
      <iframe title="Hra dne ${day}" allow="autoplay; fullscreen" allowfullscreen></iframe>
      <div class="game-loading" role="status">Načítám hru…</div>
    </div>
  `;
  const frame = gamePanel.querySelector("iframe");
  const loading = gamePanel.querySelector(".game-loading");
  frame.addEventListener("load", () => {
    loading.hidden = true;
    focusGameFrame();
  });
  frame.src = url;
  // Touch devices get on-screen keys (touchcontrols.js); they sit right under the game.
  if (window.TouchControls) {
    window.TouchControls.mount(frame, gamePanel);
  }
  updateGameSize();
}

// Hand keyboard focus to the game so it reacts without an extra click.
function focusGameFrame() {
  const frame = gamePanel.querySelector("iframe");
  if (!frame) {
    return;
  }
  try {
    frame.focus();
    frame.contentWindow?.focus();
  } catch (error) {
    /* focus is best effort */
  }
}

// ---- Game size and full screen ----
// The game has a base size of 640x360 and is shown at a whole multiple of it (see gamesize.js).
const DIALOG_MARGIN = 16; // space the dialog keeps from the viewport edge
// With the on-screen keys (touch devices) the dialog goes edge to edge, so the game gets every pixel it can.
// Phones: fill the width even when that is not a whole multiple of 640x360 (1 = take sharp sizes only when exact).
// Otherwise a phone with devicePixelRatio 2-3 would be held at 1x, about half of the screen width.
function gameMinFill() {
  return dialogMargin() === 0 ? 1 : undefined;
}

function dialogMargin() {
  return document.documentElement.classList.contains("touch-controls") ? 0 : DIALOG_MARGIN;
}

function gameShell() {
  return gamePanel.querySelector(".game-shell");
}

function isGameFullscreen() {
  const shell = gameShell();
  return Boolean(shell) && document.fullscreenElement === shell;
}

// Touch devices: the button that would go full screen starts the sideways stage instead (touchcontrols.js).
function touchGame() {
  return Boolean(window.TouchControls && window.TouchControls.wanted());
}

function setGamePanelHidden(hidden) {
  gamePanel.hidden = hidden;
  gameToolbar.hidden = hidden || !(document.fullscreenEnabled || touchGame());
}

function setGameVars(element, size) {
  element.style.setProperty("--game-w", `${size.cssW.toFixed(3)}px`);
  element.style.setProperty("--game-h", `${size.cssH.toFixed(3)}px`);
}

// Height of everything in the dialog except the game (or the unlocked image).
function dialogChromeHeight(main) {
  const bodyStyle = getComputedStyle(modalBody);
  const gap = parseFloat(bodyStyle.rowGap) || 0;
  let total = modalHead.offsetHeight + parseFloat(bodyStyle.paddingTop) + parseFloat(bodyStyle.paddingBottom);
  let visible = 0;
  for (const child of modalBody.children) {
    if (child === main) {
      visible += 1;
    } else if (child.getClientRects().length > 0 && getComputedStyle(child).position !== "absolute") {
      const style = getComputedStyle(child);
      total += child.offsetHeight + parseFloat(style.marginTop) + parseFloat(style.marginBottom);
      visible += 1;
    }
  }
  return total + gap * Math.max(visible - 1, 0);
}

function updateGameSize() {
  const dpr = window.devicePixelRatio || 1;
  if (window.TouchControls && window.TouchControls.staged() && gameShell()) {
    // Stage mode (phones): the game fills the whole screen, sideways. Held upright, the stage is turned 90 degrees (calendar.css).
    const upright = window.innerHeight > window.innerWidth;
    // The keys sit in the side margins (16 px edge + 84 px key + 10 px air), so the game never touches them.
    const sides = 2 * 110;
    const w = (upright ? window.innerHeight : window.innerWidth) - sides;
    const h = upright ? window.innerWidth : window.innerHeight;
    setGameVars(gameShell(), GameSize.pickGameScale(w, h, dpr, 1));
    return;
  }
  if (isGameFullscreen()) {
    setGameVars(gameShell(), GameSize.pickGameScale(window.innerWidth, window.innerHeight, dpr, gameMinFill()));
    return;
  }
  gameShell()?.style.removeProperty("--game-w");
  gameShell()?.style.removeProperty("--game-h");
  if (!modal.open) {
    return;
  }
  const bodyStyle = getComputedStyle(modalBody);
  const padX = parseFloat(bodyStyle.paddingLeft) + parseFloat(bodyStyle.paddingRight);
  const main = gamePanel.hidden ? dayImage : gamePanel;
  const availW = window.innerWidth - dialogMargin() - padX;
  let availH = window.innerHeight - dialogMargin() - dialogChromeHeight(main);
  if (dialogMargin() === 0 && window.innerHeight > window.innerWidth) {
    // Phone held upright: the game always takes the full width; there is plenty of height below it.
    availH = Infinity;
  }
  const size = GameSize.pickGameScale(availW, availH, dpr, gameMinFill());
  setGameVars(modal, size);
  modal.style.setProperty("--dialog-w", `${(size.cssW + padX).toFixed(3)}px`);
}

async function toggleGameFullscreen() {
  const shell = gameShell();
  if (!shell || !document.fullscreenEnabled) {
    return;
  }
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await shell.requestFullscreen({ navigationUI: "hide" });
    }
  } catch (error) {
    console.warn("Full screen request failed.", error);
  }
}

function syncFullscreenButton() {
  if (touchGame()) {
    return;
  }
  const on = isGameFullscreen();
  fullscreenButton.setAttribute("aria-pressed", String(on));
  fullscreenButton.textContent = on ? "Zavřít celou obrazovku" : "Celá obrazovka";
}

let replayingSolved = false; // the game on the stage was started from a solved day

function setupGameSizing() {
  gameToolbar.hidden = true;
  if (touchGame()) {
    fullscreenButton.textContent = "Hrát na šířku";
    fullscreenButton.removeAttribute("aria-pressed");
    fullscreenButton.addEventListener("click", () => window.TouchControls.setStage(true));
    // After the day is solved, "play again in a new window" starts the game again on the stage instead.
    replayGameLink.textContent = "Hrát znovu na šířku";
    replayGameLink.removeAttribute("target");
    replayGameLink.addEventListener("click", (event) => {
      event.preventDefault();
      if (currentDay == null) {
        return;
      }
      dayImage.hidden = true;
      dayImage.setAttribute("aria-hidden", "true");
      replayGameLink.hidden = true;
      setGamePanelHidden(false);
      setGameSource(currentDay);
      updateGameSize();
      replayingSolved = true;
      window.TouchControls.setStage(true);
    });
    // Leaving the stage after replaying a solved day brings the unlocked picture back.
    window.addEventListener("touchstage", (event) => {
      if (event.detail.on || !replayingSolved) {
        return;
      }
      replayingSolved = false;
      const day = currentDay;
      if (day != null && storedPasswords[day]) {
        showImageForPassword(storedPasswords[day], day).catch((error) => console.warn("Showing the picture failed.", error));
      }
    });
  } else {
    if (!document.fullscreenEnabled) {
      fullscreenButton.hidden = true; // e.g. iPhone Safari: no Fullscreen API for elements
    }
    fullscreenButton.addEventListener("click", toggleGameFullscreen);
  }
  document.addEventListener("fullscreenchange", () => {
    syncFullscreenButton();
    updateGameSize();
    focusGameFrame(); // after either direction the keyboard must reach the game again
  });
  window.addEventListener("resize", updateGameSize);
  window.visualViewport?.addEventListener("resize", updateGameSize);
  // Browser zoom or moving the window to another screen changes devicePixelRatio.
  const watchDpr = () => {
    const query = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    query.addEventListener(
      "change",
      () => {
        updateGameSize();
        watchDpr();
      },
      { once: true },
    );
  };
  watchDpr();
}

function teardownGame() {
  if (isGameFullscreen()) {
    document.exitFullscreen().catch(() => {});
  }
  if (window.TouchControls) {
    window.TouchControls.unmount();
  }
  const frame = gamePanel.querySelector("iframe");
  if (frame) {
    // Navigate away first so the game page unloads even if removal is delayed.
    frame.src = "about:blank";
  }
  gamePanel.innerHTML = "";
}

function updateDoorInteractivity(day, button) {
  const isUnlocked = isDayUnlocked(day);
  button.disabled = !isUnlocked;
  button.classList.toggle("door--locked", !isUnlocked);
}

function applyDoorLockState() {
  doorPreviewRefs.forEach(({ button }, day) => {
    if (button) {
      updateDoorInteractivity(day, button);
    }
  });
}

function isDayUnlocked(day) {
  if (!ENFORCE_SERVER_DATE_LIMIT) {
    return true;
  }
  if (!dateGateReady) {
    return false;
  }
  return day <= maxActiveDay;
}

// Page theme and weather follow the calendar date (client clock until the server date arrives).
// Testing: ?day=N previews day N, ?theme=theme-N the first day of that theme (see themes.js).
function resolvePageDay() {
  const isLocal = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  const override = readThemeOverride(!ENFORCE_SERVER_DATE_LIMIT || isLocal);
  if (override) {
    const dayParam = Number(new URLSearchParams(window.location.search).get("day"));
    return Number.isInteger(dayParam) && dayParam >= 1 && themeForDay(dayParam).id === override.id
      ? Math.min(dayParam, 24)
      : override.startDay;
  }
  return Math.min(
    Math.max(
      ENFORCE_SERVER_DATE_LIMIT && dateGateReady
        ? maxActiveDay
        : deriveMaxActiveDay(createCalendarInfoFromDate(new Date())),
      1
    ),
    24
  );
}

function resolvePageTheme() {
  return themeForDay(resolvePageDay());
}

async function initDateGate() {
  if (!ENFORCE_SERVER_DATE_LIMIT) {
    return;
  }
  try {
    const serverCalendarInfo = await fetchServerCalendarInfo();
    maxActiveDay = deriveMaxActiveDay(serverCalendarInfo);
  } catch (error) {
    console.warn("Server date lookup failed, falling back to client clock.", error);
    maxActiveDay = deriveMaxActiveDay(createCalendarInfoFromDate(new Date()));
  } finally {
    dateGateReady = true;
    applyPageTheme(resolvePageTheme());
    initWeather();
    applyDoorLockState();
  }
}

async function fetchServerCalendarInfo() {
  const response = await fetch(TIME_API_ENDPOINT, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Time endpoint responded with ${response.status}`);
  }
  const payload = await response.json();
  if (typeof payload.datetime !== "string" || payload.datetime.length < 10) {
    throw new Error("Time endpoint response missing datetime.");
  }

  const isoDate = payload.datetime;
  const month = Number(isoDate.slice(5, 7));
  const day = Number(isoDate.slice(8, 10));
  if (Number.isNaN(month) || Number.isNaN(day)) {
    throw new Error("Unable to parse datetime from server.");
  }
  return { month, day };
}

function deriveMaxActiveDay(calendarInfo) {
  if (!calendarInfo) {
    return 24;
  }
  const monthIndex = Number(calendarInfo.month) - 1;
  const day = Number(calendarInfo.day);
  if (Number.isNaN(monthIndex) || Number.isNaN(day)) {
    return 24;
  }
  if (monthIndex < 11) {
    return 0;
  }
  if (monthIndex > 11) {
    return 24;
  }
  return Math.max(0, Math.min(day, 24));
}

function createCalendarInfoFromDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return { month: 1, day: 0 };
  }
  return {
    month: date.getMonth() + 1,
    day: date.getDate(),
  };
}

function hydrateDoorPreview(day, imgEl, button) {
  doorPreviewRefs.set(day, { imgEl, button });
  const cachedUrl = doorPreviewCache.get(day.toString());
  if (cachedUrl) {
    imgEl.src = cachedUrl;
    button.classList.add("has-preview");
  }
}

function setDoorPreview(day, blob) {
  const key = day.toString();
  const existing = doorPreviewCache.get(key);
  if (existing) {
    URL.revokeObjectURL(existing);
  }
  const previewUrl = URL.createObjectURL(blob);
  doorPreviewCache.set(key, previewUrl);
  const refs = doorPreviewRefs.get(day);
  if (refs) {
    refs.imgEl.src = previewUrl;
    refs.button.classList.add("has-preview");
  }
  updateCompletionState();
}

function clearDoorPreview(day) {
  const key = day.toString();
  const cached = doorPreviewCache.get(key);
  if (cached) {
    URL.revokeObjectURL(cached);
    doorPreviewCache.delete(key);
  }
  const refs = doorPreviewRefs.get(day);
  if (refs) {
    refs.imgEl.removeAttribute("src");
    refs.button.classList.remove("has-preview");
  }
  updateCompletionState();
}

function hasDoorPreview(day) {
  return doorPreviewCache.has(day.toString());
}

function hasAllStoredPasswords() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return false;
    }
    const snapshot = JSON.parse(raw);
    return ORDER.every((day) => Boolean(snapshot?.[day]));
  } catch {
    return false;
  }
}

// Opens the jigsaw from the unlocked day images (day N is piece N) once every day is unlocked.
function syncPuzzle(complete) {
  if (!puzzlePanel || !puzzleMount || typeof mountPuzzle !== "function") {
    puzzleSolved = true; // no puzzle on this page: never hold the finale back
    return;
  }
  if (!complete) {
    if (puzzleInstance) {
      puzzleInstance.destroy();
      puzzleInstance = null;
      puzzleMount.textContent = "";
    }
    puzzleSolved = false;
    puzzlePanel.hidden = true;
    return;
  }
  puzzlePanel.hidden = false;
  if (puzzleInstance) {
    return;
  }
  const pieces = ORDER.slice().sort((a, b) => a - b).map((day) => ({ day, src: doorPreviewCache.get(day.toString()) }));
  puzzleInstance = mountPuzzle(puzzleMount, {
    pieces,
    boards: 4,
    cols: 3,
    rows: 2,
    year: 2026,
    onSolved: ({ restored }) => {
      puzzleSolved = true;
      toggleFinalePanel(calendarComplete);
      if (!restored && finalePanel) {
        const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        finalePanel.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
      }
    },
  });
}

function updateCompletionState() {
  if (!grid) {
    toggleFinalePanel(false);
    return;
  }
  const previewsComplete = doorPreviewCache.size >= TOTAL_DAYS && ORDER.every(hasDoorPreview);
  const passwordsComplete = hasAllStoredPasswords();
  const complete = previewsComplete && passwordsComplete;
  grid.classList.toggle("grid--complete", complete);
  calendarComplete = complete;
  syncPuzzle(complete);
  toggleFinalePanel(complete && (!PUZZLE_GATES_FINALE || puzzleSolved));
}

async function bootstrapUnlockedPreviews() {
  const entries = Object.entries(storedPasswords);
  for (const [dayStr, password] of entries) {
    const dayNum = Number(dayStr);
    if (!password || Number.isNaN(dayNum)) {
      continue;
    }
    try {
      const blob = await decryptImage(password, dayNum);
      setDoorPreview(dayNum, blob);
    } catch (error) {
      console.warn(`Failed to restore preview for day ${dayNum}`, error);
      forgetPassword(dayNum);
    }
  }
}

function loadFinalMessagePayload() {
  if (!finalMessagePayloadPromise) {
    finalMessagePayloadPromise = fetch(FINAL_MESSAGE_URL, { cache: "no-store" }).then((response) => {
      if (!response.ok) {
        throw new Error(`Nepodarilo se nacist tajnou zpravu: ${response.status}`);
      }
      return response.json();
    });
  }
  return finalMessagePayloadPromise;
}

async function decryptFinalMessage(password) {
  if (!window.crypto?.subtle) {
    throw new Error("Prohlížeč nepodporuje Web Crypto API.");
  }
  if (!password) {
    throw new Error("Chybí heslo.");
  }
  const payload = await loadFinalMessagePayload();
  const keyMaterial = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: base64ToArrayBuffer(payload.salt),
      iterations: payload.iterations,
      hash: "SHA-1",
    },
    keyMaterial,
    { name: "AES-CBC", length: 256 },
    false,
    ["decrypt"],
  );
  const decrypted = await crypto.subtle.decrypt(
    {
      name: "AES-CBC",
      iv: base64ToArrayBuffer(payload.iv),
    },
    key,
    base64ToArrayBuffer(payload.data),
  );
  return decoder.decode(new Uint8Array(decrypted));
}

async function handleFinaleUnlock() {
  if (!calendarComplete || !finaleInput || !finaleSubmit) {
    return;
  }
  const password = normalizePassword(finaleInput.value);
  if (!password) {
    finaleInput.focus();
    return;
  }
  setFinaleHintMessage("");
  setFinaleLoading(true);
  try {
    const message = await decryptFinalMessage(password);
    showFinalMessage(message);
    rememberFinalMessage(password, message);
    trackEvent("finale_odemceno");
  } catch (error) {
    console.error("Final message decrypt failed", error);
    setFinaleHintMessage("Tenhle kód to není. Zkus to ještě jednou, na velikosti písmen ani na diakritice nezáleží.");
    finaleInput.focus();
  } finally {
    setFinaleLoading(false);
  }
}

function showFinalMessage(text) {
  if (!finaleMessage || !finalePanel) {
    return;
  }
  finaleMessage.innerHTML = text;
  finaleMessage.hidden = false;
  finalePanel.classList.add("finale-panel--unlocked");
  setFinaleHintMessage("");
}

function setFinaleLoading(isLoading) {
  if (finaleSubmit) {
    finaleSubmit.disabled = isLoading;
  }
  if (finaleInput) {
    finaleInput.disabled = isLoading;
  }
}

function setFinaleHintMessage(text) {
  if (!finaleHint) {
    return;
  }
  if (!text) {
    finaleHint.textContent = "";
    finaleHint.hidden = true;
    return;
  }
  finaleHint.textContent = text;
  finaleHint.hidden = false;
}

function toggleFinalePanel(show) {
  if (!finalePanel) {
    return;
  }
  finalePanel.hidden = !show;
  finalePanel.style.display = show ? "flex" : "none";
  if (show && !attemptedFinalAutoReveal) {
    attemptedFinalAutoReveal = true;
    autoRevealFinalMessage();
  } else if (!show) {
    attemptedFinalAutoReveal = false;
    setFinaleHintMessage("");
    if (finaleInput) {
      finaleInput.value = "";
      finaleInput.disabled = false;
    }
    if (finaleMessage) {
      finaleMessage.hidden = true;
      finaleMessage.textContent = "";
    }
    finalePanel.classList.remove("finale-panel--unlocked");
  }
}

async function autoRevealFinalMessage() {
  if (!storedFinalMessage) {
    return;
  }
  if (storedFinalMessage.text) {
    showFinalMessage(storedFinalMessage.text);
  }
  if (!storedFinalMessage.password) {
    return;
  }
  try {
    setFinaleLoading(true);
    const message = await decryptFinalMessage(storedFinalMessage.password);
    showFinalMessage(message);
    rememberFinalMessage(storedFinalMessage.password, message);
    if (finaleInput) {
      finaleInput.value = storedFinalMessage.password;
    }
  } catch (error) {
    console.warn("Stored finale password invalid, clearing entry.", error);
    forgetFinalMessage();
    if (finaleInput) {
      finaleInput.value = "";
    }
  } finally {
    setFinaleLoading(false);
  }
}

function rememberFinalMessage(password, message) {
  storedFinalMessage = { password, text: message };
  persistFinalMessage();
}

function persistFinalMessage() {
  try {
    if (storedFinalMessage) {
      localStorage.setItem(FINAL_MESSAGE_STORAGE_KEY, JSON.stringify(storedFinalMessage));
    } else {
      localStorage.removeItem(FINAL_MESSAGE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function loadStoredFinalMessage() {
  try {
    const raw = localStorage.getItem(FINAL_MESSAGE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function forgetFinalMessage() {
  storedFinalMessage = null;
  persistFinalMessage();
  if (finaleMessage) {
    finaleMessage.hidden = true;
    finaleMessage.textContent = "";
  }
  if (finalePanel) {
    finalePanel.classList.remove("finale-panel--unlocked");
  }
}
