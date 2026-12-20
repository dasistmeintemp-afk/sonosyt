import { $, state } from './00-core.js';
import { darkMode } from './02-settings.js';

// ---- colour from the cover of what is playing --------------------------------------------
// (var, not let: applySettings() may colour the page before this module has run)
// eslint-disable-next-line no-var -- read by paint(), which may run before this module
export var tintFor = undefined, tintHsl = null;

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > .5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h, s, l) {
  const f = (n) => {
    const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l);
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [f(0), f(8), f(4)];
}

// The characteristic colour of an image: an average that favours vivid pixels.
function dominantColor(img) {
  const canvas = document.createElement('canvas');
  canvas.width = 32; canvas.height = 18;
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  ctx.drawImage(img, 0, 0, 32, 18);
  const data = ctx.getImageData(0, 0, 32, 18).data;
  let r = 0, g = 0, b = 0, total = 0;
  for (let i = 0; i < data.length; i += 4) {
    const R = data[i], G = data[i + 1], B = data[i + 2];
    const max = Math.max(R, G, B), min = Math.min(R, G, B);
    const sat = max ? (max - min) / max : 0, light = (max + min) / 510;
    const weight = .03 + sat * sat * (light > .1 && light < .9 ? 1 : .15);
    r += R * weight; g += G * weight; b += B * weight; total += weight;
  }
  return rgbToHsl(r / total, g / total, b / total);
}

export function applyTint() {
  const style = document.documentElement.style;
  if (!tintHsl) { style.removeProperty('--tint'); style.removeProperty('--cover-accent'); return; }
  const [h, sat] = tintHsl;
  const rgb = hslToRgb(h, Math.max(.3, Math.min(.8, sat)), darkMode ? .36 : .64);
  style.setProperty('--tint', rgb.map(Math.round).join(' '));
  // a bright (dark mode) or deep (light mode) shade of the cover for sliders and highlights
  const accent = hslToRgb(h, Math.max(.45, Math.min(.85, sat + .15)), darkMode ? .72 : .38);
  style.setProperty('--cover-accent', `rgb(${accent.map(Math.round).join(' ')})`);
}

// A song upload's picture is the square album cover with plain bars left and right:
// then the player shows it square, as a music app would.
state.coverIsSquare = false;
function letterboxed(img) {
  const c = document.createElement('canvas');
  const w = c.width = 64, h = c.height = 36;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  const strip = (x0, x1) => {
    const d = ctx.getImageData(x0, 2, x1 - x0, h - 4).data;
    let sum = 0, sq = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; sum += v; sq += v * v; n++; }
    const mean = sum / n;
    return {mean, sd: Math.sqrt(Math.max(0, sq / n - mean * mean))};
  };
  const left = strip(0, 8), right = strip(w - 8, w), middle = strip(24, 40);
  return left.sd < 10 && right.sd < 10 && Math.abs(left.mean - right.mean) < 12 && middle.sd > 14;
}

export function tintFrom(videoId) {
  if (tintFor === videoId) return;
  tintFor = videoId;
  if (!videoId) { tintHsl = null; return applyTint(); }
  const img = new Image();
  img.onload = () => {
    if (tintFor !== videoId) return;
    try { tintHsl = dominantColor(img); } catch (e) { tintHsl = null; }
    try { state.coverIsSquare = letterboxed(img); } catch (e) { state.coverIsSquare = false; }
    applyTint();
    $('art').classList.toggle('square', state.coverIsSquare || !(state.status && state.status.video_id));
  };
  img.onerror = () => { if (tintFor === videoId) { tintHsl = null; applyTint(); } };
  img.src = `/thumb/${videoId}.jpg`;   // same origin, so the pixels may be read
}
