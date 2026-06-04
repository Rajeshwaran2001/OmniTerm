import type { ITheme } from '@xterm/xterm';

/**
 * Parse iTerm2 `.itermcolors` and base16 JSON theme files into an xterm.js
 * `ITheme`. The terminal theme is global to all OmniTerm sessions; callers
 * apply the result to a live `Terminal` via `terminal.options.theme`.
 */

const HEX_MAX = 255;

function componentToHex(component: number): string {
  const clamped = Math.max(0, Math.min(1, component));
  const value = Math.round(clamped * HEX_MAX);
  return value.toString(16).padStart(2, '0');
}

function rgbToHex(red: number, green: number, blue: number): string {
  return `#${componentToHex(red)}${componentToHex(green)}${componentToHex(blue)}`;
}

/** Read a `<real>` child by display name from an iTerm color `<dict>`. */
function readComponent(dict: Element, name: string): number {
  const keys = dict.querySelectorAll(':scope > key');
  for (const key of Array.from(keys)) {
    if (key.textContent?.trim() === name) {
      const valueNode = key.nextElementSibling;
      const parsed = Number(valueNode?.textContent ?? '');
      return Number.isFinite(parsed) ? parsed : 0;
    }
  }
  return 0;
}

/** Build a map of iTerm color-name → hex from the top-level plist `<dict>`. */
function readItermColorMap(root: Element): Record<string, string> {
  const map: Record<string, string> = {};
  const keys = root.querySelectorAll(':scope > key');
  for (const key of Array.from(keys)) {
    const name = key.textContent?.trim();
    const colorDict = key.nextElementSibling;
    if (!name || !colorDict || colorDict.tagName !== 'dict') continue;
    map[name] = rgbToHex(
      readComponent(colorDict, 'Red Component'),
      readComponent(colorDict, 'Green Component'),
      readComponent(colorDict, 'Blue Component'),
    );
  }
  return map;
}

export function parseITermColors(xml: string): ITheme {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('Invalid .itermcolors XML.');
  }
  const root = doc.querySelector('plist > dict');
  if (!root) {
    throw new Error('Missing <plist><dict> root in .itermcolors file.');
  }

  const colors = readItermColorMap(root);
  if (colors['Background Color'] === undefined || colors['Foreground Color'] === undefined) {
    throw new Error('Theme missing Background/Foreground colors.');
  }

  const foreground = colors['Foreground Color'];
  return {
    background: colors['Background Color'],
    foreground,
    cursor: colors['Cursor Color'] ?? foreground,
    black: colors['Ansi 0 Color'],
    red: colors['Ansi 1 Color'],
    green: colors['Ansi 2 Color'],
    yellow: colors['Ansi 3 Color'],
    blue: colors['Ansi 4 Color'],
    magenta: colors['Ansi 5 Color'],
    cyan: colors['Ansi 6 Color'],
    white: colors['Ansi 7 Color'],
    brightBlack: colors['Ansi 8 Color'],
    brightRed: colors['Ansi 9 Color'],
    brightGreen: colors['Ansi 10 Color'],
    brightYellow: colors['Ansi 11 Color'],
    brightBlue: colors['Ansi 12 Color'],
    brightMagenta: colors['Ansi 13 Color'],
    brightCyan: colors['Ansi 14 Color'],
    brightWhite: colors['Ansi 15 Color'],
  };
}

type Base16Scheme = Record<string, unknown> & { scheme?: string };

function readBase16(scheme: Base16Scheme, slot: string): string {
  const raw = scheme[slot];
  if (typeof raw !== 'string' || !/^[0-9a-fA-F]{6}$/.test(raw)) {
    throw new Error(`base16 theme missing or malformed slot "${slot}".`);
  }
  return `#${raw.toLowerCase()}`;
}

export function parseBase16(json: string): ITheme {
  let scheme: Base16Scheme;
  try {
    scheme = JSON.parse(json) as Base16Scheme;
  } catch {
    throw new Error('Invalid base16 JSON.');
  }
  if (typeof scheme !== 'object' || scheme === null) {
    throw new Error('base16 theme must be a JSON object.');
  }

  return {
    background: readBase16(scheme, 'base00'),
    foreground: readBase16(scheme, 'base05'),
    cursor: readBase16(scheme, 'base0C'),
    black: readBase16(scheme, 'base01'),
    red: readBase16(scheme, 'base08'),
    green: readBase16(scheme, 'base0B'),
    yellow: readBase16(scheme, 'base0A'),
    blue: readBase16(scheme, 'base0D'),
    magenta: readBase16(scheme, 'base0E'),
    cyan: readBase16(scheme, 'base0C'),
    white: readBase16(scheme, 'base05'),
    brightBlack: readBase16(scheme, 'base02'),
    brightRed: readBase16(scheme, 'base08'),
    brightGreen: readBase16(scheme, 'base0B'),
    brightYellow: readBase16(scheme, 'base0A'),
    brightBlue: readBase16(scheme, 'base0D'),
    brightMagenta: readBase16(scheme, 'base0E'),
    brightCyan: readBase16(scheme, 'base0C'),
    brightWhite: readBase16(scheme, 'base07'),
  };
}

export function loadThemeFromFile(file: File): Promise<ITheme> {
  return new Promise<ITheme>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = (): void => reject(new Error('Could not read theme file.'));
    reader.onload = (): void => {
      try {
        const text = String(reader.result ?? '');
        const isJson = file.name.toLowerCase().endsWith('.json');
        resolve(isJson ? parseBase16(text) : parseITermColors(text));
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Could not parse theme file.'));
      }
    };
    reader.readAsText(file);
  });
}
