// How big the game is shown. A pure function, no DOM: tests/gamesize-test.html runs it on a table.
//
// Every game has a base size of 640x360 (16:9) and is pixel art, so it should be shown at a whole
// multiple k (k*640 x k*360 game pixels per screen pixel). We count k in PHYSICAL pixels, because
// that is what decides whether pixels stay sharp:
//
//   x = min(availW * dpr / 640, availH * dpr / 360)     how many times the base size fits
//   x >= 1:  k = floor(x), CSS size = k * 640 / dpr     every game pixel is k whole device pixels
//   x <  1:  the base size does not fit (phone, narrow window): shrink smoothly, keep 16:9
//
// With dpr != 1 the sharp size can be a bit smaller than the room (1280 CSS px at dpr 1.25 holds
// 2.5x, so we show 2x = 1024 CSS px). Guard: a sharp size that fills less than MIN_FILL of the room
// is not taken (we fit smoothly instead). Since floor(x) / x > 0.5 for every x >= 1 the guard never
// fires with the default 0.5; it is a parameter so the owner can raise it (e.g. 0.75 would trade
// sharpness for size when 1x would fill under 75% of the room).

(function (root) {
  const BASE_W = 640;
  const BASE_H = 360;
  const MIN_FILL = 0.5;
  const EPS = 1e-6; // 1919.9999 px of float noise must not lose a whole multiple

  /**
   * @param {number} availW room for the game in CSS px
   * @param {number} availH room for the game in CSS px
   * @param {number} dpr    devicePixelRatio
   * @returns {{cssW:number, cssH:number, k:number, sharp:boolean}}
   *   k = device pixels per game pixel (integer when sharp)
   */
  function pickGameScale(availW, availH, dpr, minFill = MIN_FILL) {
    const ratio = dpr > 0 && isFinite(dpr) ? dpr : 1;
    const w = Math.max(0, availW || 0);
    const h = Math.max(0, availH || 0);
    const exact = Math.min((w * ratio) / BASE_W, (h * ratio) / BASE_H); // in device pixels per game pixel
    const whole = Math.floor(exact + EPS);
    if (whole >= 1 && whole / exact >= minFill - EPS) {
      return { cssW: (whole * BASE_W) / ratio, cssH: (whole * BASE_H) / ratio, k: whole, sharp: true };
    }
    // Does not fit even 1x (or the guard refused): smooth fit, same 16:9.
    const k = Math.max(exact, 0);
    return { cssW: (k * BASE_W) / ratio, cssH: (k * BASE_H) / ratio, k, sharp: false };
  }

  const api = { pickGameScale, BASE_W, BASE_H, MIN_FILL };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.GameSize = api;
})(typeof window !== "undefined" ? window : globalThis);
