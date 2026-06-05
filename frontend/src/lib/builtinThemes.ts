import type { ITheme } from '@xterm/xterm';

/**
 * Built-in terminal themes and font choices for the appearance panel. Themes are
 * applied live to every session via `terminal.options.theme`; fonts via
 * `terminal.options.fontFamily`. Imported (.itermcolors / base16) themes layer
 * on top of these as a "Custom" selection.
 */

export interface NamedTheme {
  /** Stable identifier used for selection + persistence. */
  id: string;
  name: string;
  theme: ITheme;
}

/** Name shown when a theme is imported from a file rather than chosen here. */
export const CUSTOM_THEME_ID = 'custom';

export const BUILTIN_THEMES: NamedTheme[] = [
  {
    id: 'omniterm-dark',
    name: 'OmniTerm Dark',
    theme: {
      background: '#0a0d11', foreground: '#e6edf3', cursor: '#2dd4bf',
      black: '#0a0d11', red: '#f87171', green: '#34d399', yellow: '#fbbf24',
      blue: '#60a5fa', magenta: '#c084fc', cyan: '#22d3ee', white: '#e6edf3',
      brightBlack: '#475569', brightRed: '#fca5a5', brightGreen: '#6ee7b7', brightYellow: '#fcd34d',
      brightBlue: '#93c5fd', brightMagenta: '#d8b4fe', brightCyan: '#67e8f9', brightWhite: '#f8fafc',
    },
  },
  {
    id: 'dracula',
    name: 'Dracula',
    theme: {
      background: '#282a36', foreground: '#f8f8f2', cursor: '#f8f8f2',
      black: '#21222c', red: '#ff5555', green: '#50fa7b', yellow: '#f1fa8c',
      blue: '#bd93f9', magenta: '#ff79c6', cyan: '#8be9fd', white: '#f8f8f2',
      brightBlack: '#6272a4', brightRed: '#ff6e6e', brightGreen: '#69ff94', brightYellow: '#ffffa5',
      brightBlue: '#d6acff', brightMagenta: '#ff92df', brightCyan: '#a4ffff', brightWhite: '#ffffff',
    },
  },
  {
    id: 'nord',
    name: 'Nord',
    theme: {
      background: '#2e3440', foreground: '#d8dee9', cursor: '#d8dee9',
      black: '#3b4252', red: '#bf616a', green: '#a3be8c', yellow: '#ebcb8b',
      blue: '#81a1c1', magenta: '#b48ead', cyan: '#88c0d0', white: '#e5e9f0',
      brightBlack: '#4c566a', brightRed: '#bf616a', brightGreen: '#a3be8c', brightYellow: '#ebcb8b',
      brightBlue: '#81a1c1', brightMagenta: '#b48ead', brightCyan: '#8fbcbb', brightWhite: '#eceff4',
    },
  },
  {
    id: 'solarized-dark',
    name: 'Solarized Dark',
    theme: {
      background: '#002b36', foreground: '#839496', cursor: '#93a1a1',
      black: '#073642', red: '#dc322f', green: '#859900', yellow: '#b58900',
      blue: '#268bd2', magenta: '#d33682', cyan: '#2aa198', white: '#eee8d5',
      brightBlack: '#586e75', brightRed: '#cb4b16', brightGreen: '#586e75', brightYellow: '#657b83',
      brightBlue: '#839496', brightMagenta: '#6c71c4', brightCyan: '#93a1a1', brightWhite: '#fdf6e3',
    },
  },
  {
    id: 'solarized-light',
    name: 'Solarized Light',
    theme: {
      background: '#fdf6e3', foreground: '#657b83', cursor: '#586e75',
      black: '#073642', red: '#dc322f', green: '#859900', yellow: '#b58900',
      blue: '#268bd2', magenta: '#d33682', cyan: '#2aa198', white: '#eee8d5',
      brightBlack: '#002b36', brightRed: '#cb4b16', brightGreen: '#586e75', brightYellow: '#657b83',
      brightBlue: '#839496', brightMagenta: '#6c71c4', brightCyan: '#93a1a1', brightWhite: '#fdf6e3',
    },
  },
  {
    id: 'gruvbox-dark',
    name: 'Gruvbox Dark',
    theme: {
      background: '#282828', foreground: '#ebdbb2', cursor: '#ebdbb2',
      black: '#282828', red: '#cc241d', green: '#98971a', yellow: '#d79921',
      blue: '#458588', magenta: '#b16286', cyan: '#689d6a', white: '#a89984',
      brightBlack: '#928374', brightRed: '#fb4934', brightGreen: '#b8bb26', brightYellow: '#fabd2f',
      brightBlue: '#83a598', brightMagenta: '#d3869b', brightCyan: '#8ec07c', brightWhite: '#ebdbb2',
    },
  },
  {
    id: 'one-dark',
    name: 'One Dark',
    theme: {
      background: '#282c34', foreground: '#abb2bf', cursor: '#528bff',
      black: '#282c34', red: '#e06c75', green: '#98c379', yellow: '#e5c07b',
      blue: '#61afef', magenta: '#c678dd', cyan: '#56b6c2', white: '#abb2bf',
      brightBlack: '#5c6370', brightRed: '#e06c75', brightGreen: '#98c379', brightYellow: '#e5c07b',
      brightBlue: '#61afef', brightMagenta: '#c678dd', brightCyan: '#56b6c2', brightWhite: '#ffffff',
    },
  },
  {
    id: 'tomorrow-night',
    name: 'Tomorrow Night',
    theme: {
      background: '#1d1f21', foreground: '#c5c8c6', cursor: '#c5c8c6',
      black: '#1d1f21', red: '#cc6666', green: '#b5bd68', yellow: '#f0c674',
      blue: '#81a2be', magenta: '#b294bb', cyan: '#8abeb7', white: '#c5c8c6',
      brightBlack: '#969896', brightRed: '#cc6666', brightGreen: '#b5bd68', brightYellow: '#f0c674',
      brightBlue: '#81a2be', brightMagenta: '#b294bb', brightCyan: '#8abeb7', brightWhite: '#ffffff',
    },
  },
];

export const DEFAULT_THEME_ID = 'omniterm-dark';

export function getThemeById(id: string): ITheme | undefined {
  return BUILTIN_THEMES.find((t) => t.id === id)?.theme;
}

export interface TermFont {
  id: string;
  name: string;
  /** CSS font-family stack; the first available family wins. */
  stack: string;
}

export const TERM_FONTS: TermFont[] = [
  { id: 'jetbrains-mono', name: 'JetBrains Mono', stack: "'JetBrains Mono', monospace" },
  { id: 'fira-code', name: 'Fira Code', stack: "'Fira Code', monospace" },
  { id: 'source-code-pro', name: 'Source Code Pro', stack: "'Source Code Pro', monospace" },
  { id: 'cascadia-code', name: 'Cascadia Code', stack: "'Cascadia Code', monospace" },
  { id: 'menlo', name: 'Menlo', stack: "Menlo, monospace" },
  { id: 'consolas', name: 'Consolas', stack: "Consolas, monospace" },
  { id: 'system-mono', name: 'System Monospace', stack: 'monospace' },
];

export const DEFAULT_FONT_STACK = TERM_FONTS[0].stack;
