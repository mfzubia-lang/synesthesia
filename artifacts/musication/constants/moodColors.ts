// Maps Cyanite audio-analysis mood scores -> our own color palette (style map).
// This is OUR derived data (not Musixmatch content), so it can be cached/shipped.

export type MoodScores = Partial<Record<
  | "aggressive" | "calm" | "chilled" | "dark" | "energetic" | "epic" | "happy"
  | "romantic" | "sad" | "scary" | "sexy" | "ethereal" | "uplifting",
  number
>>;

// One hue per mood (the synesthesia map).
const MOOD_COLORS: Record<string, [number, number, number]> = {
  happy: [250, 204, 21], // yellow
  uplifting: [251, 146, 60], // orange
  energetic: [244, 63, 94], // red-pink
  epic: [245, 158, 11], // amber
  romantic: [236, 72, 153], // pink
  sexy: [217, 70, 239], // fuchsia
  chilled: [34, 211, 238], // cyan
  calm: [52, 211, 153], // green
  ethereal: [167, 139, 250], // lavender
  sad: [59, 130, 246], // blue
  dark: [109, 40, 217], // deep purple
  aggressive: [239, 68, 68], // red
  scary: [55, 65, 81], // slate
};

type RGB = [number, number, number];

function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const toHex = ([r, g, b]: RGB) =>
  "#" + [r, g, b].map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0")).join("");

// --- RGB <-> HSL (operate on saturation/lightness for intensity control) ---
function rgbToHsl([r, g, b]: RGB): RGB {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  const d = max - min;
  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0));
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}

function hslToRgb([h, s, l]: RGB): RGB {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    hue2rgb(p, q, h + 1 / 3) * 255,
    hue2rgb(p, q, h) * 255,
    hue2rgb(p, q, h - 1 / 3) * 255,
  ];
}

export type Palette = { accent: string; bg: string; accentRgb: RGB; bgRgb: RGB };
export type Dynamics = { valence?: number; arousal?: number };

/**
 * Blend mood colors weighted by their scores to get the song's signature hue,
 * then use Cyanite's valence/arousal to shape *how* it feels:
 *   - arousal  -> energy: more saturated + brighter accent, slightly lifted bg
 *   - valence  -> positivity: nudges the accent lighter (positive) / darker (negative)
 * Always returns a dark, readable background.
 */
export function moodToColors(mood: MoodScores, dynamics: Dynamics = {}): Palette {
  const entries = Object.entries(mood).filter(([k, v]) => MOOD_COLORS[k] && (v ?? 0) > 0);
  let acc: RGB = [0, 0, 0];
  let total = 0;
  for (const [k, v] of entries) {
    const w = v ?? 0;
    const c = MOOD_COLORS[k];
    acc = [acc[0] + c[0] * w, acc[1] + c[1] * w, acc[2] + c[2] * w];
    total += w;
  }
  const baseAccent: RGB = total > 0 ? [acc[0] / total, acc[1] / total, acc[2] / total] : [167, 139, 250];

  // Cyanite valence/arousal are ~[-1,1]; for our catalog they sit near [-0.2, 0.2],
  // so amplify into a usable 0..1 spread before clamping.
  const energy = clamp(0.5 + (dynamics.arousal ?? 0) * 1.6, 0, 1); // 0 calm .. 1 intense
  const pos = clamp(0.5 + (dynamics.valence ?? 0) * 0.9, 0, 1);    // 0 negative .. 1 positive

  // Shape the accent in HSL.
  const [h, s0, l0] = rgbToHsl(baseAccent);
  const s = clamp(s0 * (0.8 + 0.5 * energy), 0, 1);
  const l = clamp(l0 * (0.85 + 0.3 * energy) + 0.06 * (pos - 0.5), 0.28, 0.82);
  const accent = hslToRgb([h, s, l]);

  // Background: accent pulled toward near-black. Calmer songs go darker, energetic
  // songs stay a touch lifted — but always dark enough to keep lyrics readable.
  const bgMix = 0.9 - 0.08 * energy; // 0.90 (calm) .. 0.82 (intense)
  const bg = mix(accent, [11, 11, 18], bgMix);

  return { accent: toHex(accent), bg: toHex(bg), accentRgb: accent, bgRgb: bg };
}

/**
 * Three gradient stops derived from a palette, for the immersive background.
 * Top is the mood accent pulled toward dark (the song's "color" reads clearly),
 * the middle stays dark enough to keep lyrics legible, and the bottom is near
 * black. Because the palette is recomputed per segment via `paletteAt`, the
 * gradient literally "breathes" with the song.
 */
export function moodGradient(p: Palette): [string, string, string] {
  const top = mix(p.accentRgb, [11, 11, 18], 0.62); // accent-tinted, but dark
  const mid = mix(p.bgRgb, [11, 11, 18], 0.4); // readable center
  const bottom: RGB = [7, 7, 11]; // near-black floor
  return [toHex(top), toHex(mid), toHex(bottom)];
}

/** Linear blend between two palettes (for evolving color across song segments). */
export function lerpPalette(a: Palette, b: Palette, t: number): Palette {
  const accentRgb = mix(a.accentRgb, b.accentRgb, t);
  const bgRgb = mix(a.bgRgb, b.bgRgb, t);
  return { accent: toHex(accentRgb), bg: toHex(bgRgb), accentRgb, bgRgb };
}

/**
 * Palette at playback time `sec`, interpolated between segment stops. Each stop
 * carries its precomputed palette and midpoint time `t` (seconds).
 */
export function paletteAt(stops: { t: number; palette: Palette }[], sec: number): Palette {
  if (stops.length === 0) throw new Error("paletteAt: no stops");
  if (sec <= stops[0].t) return stops[0].palette;
  const last = stops[stops.length - 1];
  if (sec >= last.t) return last.palette;
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i], b = stops[i + 1];
    if (sec >= a.t && sec <= b.t) {
      const f = (sec - a.t) / (b.t - a.t || 1);
      return lerpPalette(a.palette, b.palette, f);
    }
  }
  return last.palette;
}
