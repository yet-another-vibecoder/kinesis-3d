import type { LoadLevel } from './types.ts';

export const LOAD_COLOR_LOW = '#22c55e';
export const LOAD_COLOR_MODERATE = '#eab308';
export const LOAD_COLOR_HIGH = '#ef4444';

export const LOAD_SYMBOL_LOW = '●';
export const LOAD_SYMBOL_MODERATE = '▲';
export const LOAD_SYMBOL_HIGH = '✖';

const RGB_LOW: readonly [number, number, number] = [34, 197, 94];
const RGB_MODERATE: readonly [number, number, number] = [234, 179, 8];
const RGB_HIGH: readonly [number, number, number] = [239, 68, 68];

export function clampLoadPct(pct: number): number {
  if (!Number.isFinite(pct)) return 0;
  return Math.max(0, Math.min(100, pct));
}

export function getLoadLevel(pct: number): LoadLevel {
  const clamped = clampLoadPct(pct);
  if (clamped < 45) return 'low';
  if (clamped < 75) return 'moderate';
  return 'high';
}

export function getLoadSymbol(level: LoadLevel): string {
  switch (level) {
    case 'low':
      return LOAD_SYMBOL_LOW;
    case 'moderate':
      return LOAD_SYMBOL_MODERATE;
    case 'high':
      return LOAD_SYMBOL_HIGH;
  }
}

export function getLoadColorHex(level: LoadLevel): string {
  switch (level) {
    case 'low':
      return LOAD_COLOR_LOW;
    case 'moderate':
      return LOAD_COLOR_MODERATE;
    case 'high':
      return LOAD_COLOR_HIGH;
  }
}

/**
 * Smooth gradient interpolation across green (0..40%) -> yellow (55%) -> red (85..100%).
 * Returns normalized 0..1 RGB tuple for WebGL and canvas rendering.
 */
export function loadPctToRgb(pct: number): [number, number, number] {
  const v = clampLoadPct(pct);
  let r: number;
  let g: number;
  let b: number;

  if (v <= 30) {
    r = RGB_LOW[0];
    g = RGB_LOW[1];
    b = RGB_LOW[2];
  } else if (v <= 58) {
    const t = (v - 30) / 28;
    r = RGB_LOW[0] + (RGB_MODERATE[0] - RGB_LOW[0]) * t;
    g = RGB_LOW[1] + (RGB_MODERATE[1] - RGB_LOW[1]) * t;
    b = RGB_LOW[2] + (RGB_MODERATE[2] - RGB_LOW[2]) * t;
  } else if (v <= 85) {
    const t = (v - 58) / 27;
    r = RGB_MODERATE[0] + (RGB_HIGH[0] - RGB_MODERATE[0]) * t;
    g = RGB_MODERATE[1] + (RGB_HIGH[1] - RGB_MODERATE[1]) * t;
    b = RGB_MODERATE[2] + (RGB_HIGH[2] - RGB_MODERATE[2]) * t;
  } else {
    r = RGB_HIGH[0];
    g = RGB_HIGH[1];
    b = RGB_HIGH[2];
  }

  return [r / 255, g / 255, b / 255];
}

export function loadPctToSmoothHex(pct: number): string {
  const [r, g, b] = loadPctToRgb(pct);
  const toHex = (n: number) =>
    Math.round(Math.max(0, Math.min(255, n * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}
