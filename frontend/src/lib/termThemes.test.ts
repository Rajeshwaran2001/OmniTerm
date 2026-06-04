import { describe, it, expect } from 'vitest';
import { parseITermColors, parseBase16 } from './termThemes';

const ITERM_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>Background Color</key>
  <dict>
    <key>Red Component</key><real>0</real>
    <key>Green Component</key><real>0</real>
    <key>Blue Component</key><real>0</real>
  </dict>
  <key>Foreground Color</key>
  <dict>
    <key>Red Component</key><real>1</real>
    <key>Green Component</key><real>1</real>
    <key>Blue Component</key><real>1</real>
  </dict>
  <key>Ansi 1 Color</key>
  <dict>
    <key>Red Component</key><real>1</real>
    <key>Green Component</key><real>0</real>
    <key>Blue Component</key><real>0</real>
  </dict>
</dict>
</plist>`;

const BASE16_SAMPLE = JSON.stringify({
  scheme: 'Sample',
  base00: '181818',
  base01: '282828',
  base02: '383838',
  base05: 'd8d8d8',
  base07: 'f8f8f8',
  base08: 'ab4642',
  base0A: 'f7ca88',
  base0B: 'a1b56c',
  base0C: '86c1b9',
  base0D: '7cafc2',
  base0E: 'ba8baf',
});

describe('parseITermColors', () => {
  it('maps colors to xterm hex values', () => {
    const theme = parseITermColors(ITERM_SAMPLE);
    expect(theme.background).toBe('#000000');
    expect(theme.foreground).toBe('#ffffff');
    expect(theme.red).toBe('#ff0000');
  });

  it('falls back to foreground when cursor is absent', () => {
    const theme = parseITermColors(ITERM_SAMPLE);
    expect(theme.cursor).toBe('#ffffff');
  });

  it('zero-pads single-digit hex components (e.g. 0.0392 → "0a")', () => {
    // 0.0392 * 255 ≈ 10 → 0x0a — must be "0a" not "a"
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>Background Color</key><dict>
    <key>Red Component</key><real>0.0392156862745098</real>
    <key>Green Component</key><real>0</real>
    <key>Blue Component</key><real>0</real>
  </dict>
  <key>Foreground Color</key><dict>
    <key>Red Component</key><real>1</real>
    <key>Green Component</key><real>1</real>
    <key>Blue Component</key><real>1</real>
  </dict>
</dict></plist>`;
    const theme = parseITermColors(xml);
    expect(theme.background).toMatch(/^#[0-9a-f]{6}$/);
    expect(theme.background?.[1]).toBe('0'); // leading zero preserved
    expect(theme.background).toBe('#0a0000');
  });

  it('throws on invalid XML', () => {
    expect(() => parseITermColors('not xml <<<')).toThrow();
  });

  it('throws when required colors are missing', () => {
    expect(() => parseITermColors('<plist><dict></dict></plist>')).toThrow();
  });
});

describe('parseBase16', () => {
  it('maps base16 slots to xterm hex values', () => {
    const theme = parseBase16(BASE16_SAMPLE);
    expect(theme.background).toBe('#181818');
    expect(theme.foreground).toBe('#d8d8d8');
    expect(theme.cursor).toBe('#86c1b9');
    expect(theme.red).toBe('#ab4642');
    expect(theme.brightWhite).toBe('#f8f8f8');
  });

  it('throws on invalid JSON', () => {
    expect(() => parseBase16('{not json')).toThrow();
  });

  it('throws when a required slot is malformed', () => {
    expect(() => parseBase16(JSON.stringify({ base00: 'xyz' }))).toThrow();
  });
});
