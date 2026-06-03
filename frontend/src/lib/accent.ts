/*
 * Accent runtime helper.
 *
 * Given a user-chosen base accent hex and the active theme, derive a coherent
 * set of accent tokens (--accent, --accent-hover, --accent-muted, --on-accent)
 * and apply them to document.documentElement. Derived shades are clamped so the
 * accent stays legible and the on-accent text/icon color meets WCAG AA against
 * the accent fill, regardless of what the user picks.
 *
 * Persisting the user's choice through the Go vault is out of scope here (UI-1);
 * App passes DEFAULT_ACCENT for now.
 */

export const DEFAULT_ACCENT = '#19b6b9';

const AA_NORMAL_CONTRAST = 4.5;

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface HSL {
  h: number;
  s: number;
  l: number;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function normalizeHex(hex: string): string {
  let value = hex.trim().replace(/^#/, '');
  if (value.length === 3) {
    value = value
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(value)) {
    return DEFAULT_ACCENT.replace(/^#/, '');
  }
  return value.toLowerCase();
}

function hexToRgb(hex: string): RGB {
  const value = normalizeHex(hex);
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16),
  };
}

function rgbToHex({ r, g, b }: RGB): string {
  const toHex = (n: number): string =>
    Math.round(Math.min(255, Math.max(0, n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsl({ r, g, b }: RGB): HSL {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  let h = 0;
  if (delta !== 0) {
    if (max === rn) {
      h = ((gn - bn) / delta) % 6;
    } else if (max === gn) {
      h = (bn - rn) / delta + 2;
    } else {
      h = (rn - gn) / delta + 4;
    }
    h *= 60;
    if (h < 0) h += 360;
  }
  const l = (max + min) / 2;
  const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));
  return { h, s, l };
}

function hslToRgb({ h, s, l }: HSL): RGB {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (h < 60) {
    rp = c;
    gp = x;
  } else if (h < 120) {
    rp = x;
    gp = c;
  } else if (h < 180) {
    gp = c;
    bp = x;
  } else if (h < 240) {
    gp = x;
    bp = c;
  } else if (h < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }
  return {
    r: (rp + m) * 255,
    g: (gp + m) * 255,
    b: (bp + m) * 255,
  };
}

function relativeLuminance({ r, g, b }: RGB): number {
  const channel = (v: number): number => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(a: RGB, b: RGB): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

const BLACK: RGB = { r: 0, g: 0, b: 0 };
const WHITE: RGB = { r: 255, g: 255, b: 255 };

/** Pick black or white for text/icons on the accent fill, by best contrast. */
function pickOnAccent(accent: RGB): string {
  return contrastRatio(accent, BLACK) >= contrastRatio(accent, WHITE)
    ? rgbToHex(BLACK)
    : rgbToHex(WHITE);
}

/**
 * Clamp the accent's lightness so it can reach AA (>= 4.5) against at least one
 * of black/white, keeping a usable, legible fill in either theme.
 */
function clampAccentLightness(hsl: HSL): HSL {
  let { l } = hsl;
  const minLumOk = (): boolean => {
    const rgb = hslToRgb({ ...hsl, l });
    return Math.max(contrastRatio(rgb, BLACK), contrastRatio(rgb, WHITE)) >= AA_NORMAL_CONTRAST;
  };
  // Nudge mid-range lightness toward the nearest AA-passing band.
  let guard = 0;
  while (!minLumOk() && guard < 40) {
    l = l > 0.5 ? clamp01(l + 0.02) : clamp01(l - 0.02);
    guard += 1;
  }
  return { ...hsl, l };
}

interface AccentSet {
  accent: string;
  hover: string;
  muted: string;
  onAccent: string;
}

function deriveAccentSet(baseHex: string, theme: 'light' | 'dark'): AccentSet {
  const baseHsl = clampAccentLightness(rgbToHsl(hexToRgb(baseHex)));
  const accentRgb = hslToRgb(baseHsl);

  // Hover: lighten in dark theme, darken in light theme for a clear delta.
  const hoverHsl: HSL = {
    ...baseHsl,
    l: theme === 'dark' ? clamp01(baseHsl.l + 0.08) : clamp01(baseHsl.l - 0.08),
  };

  const mutedRgb = accentRgb;
  const mutedAlpha = theme === 'dark' ? 0.16 : 0.14;

  return {
    accent: rgbToHex(accentRgb),
    hover: rgbToHex(hslToRgb(hoverHsl)),
    muted: `rgba(${Math.round(mutedRgb.r)}, ${Math.round(mutedRgb.g)}, ${Math.round(
      mutedRgb.b,
    )}, ${mutedAlpha})`,
    onAccent: pickOnAccent(accentRgb),
  };
}

/**
 * Derive coherent accent tokens from a base hex and apply them to the document
 * root for the given theme. Sets --accent, --accent-hover, --accent-muted and
 * --on-accent (chosen for AA contrast against the accent fill).
 */
export function applyAccent(baseHex: string, theme: 'light' | 'dark'): void {
  const { accent, hover, muted, onAccent } = deriveAccentSet(baseHex, theme);
  const root = document.documentElement.style;
  root.setProperty('--accent', accent);
  root.setProperty('--accent-hover', hover);
  root.setProperty('--accent-muted', muted);
  root.setProperty('--on-accent', onAccent);
}
