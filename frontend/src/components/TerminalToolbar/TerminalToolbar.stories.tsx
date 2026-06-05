import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import type { ITheme } from '@xterm/xterm';
import { TerminalToolbar } from './TerminalToolbar';

const meta: Meta<typeof TerminalToolbar> = {
  title: 'Components/TerminalToolbar',
  component: TerminalToolbar,
  parameters: { layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof TerminalToolbar>;

const FONT_MIN = 8;
const FONT_MAX = 28;

function Interactive({ startBroadcasting }: { startBroadcasting: boolean }): JSX.Element {
  const [fontSize, setFontSize] = useState<number>(14);
  const [isBroadcasting, setIsBroadcasting] = useState<boolean>(startBroadcasting);

  const handleFontSizeChange = (delta: -1 | 1): void => {
    setFontSize((prev) => Math.max(FONT_MIN, Math.min(FONT_MAX, prev + delta)));
  };

  return (
    <TerminalToolbar
      fontSize={fontSize}
      onFontSizeChange={handleFontSizeChange}
      fontStack="'JetBrains Mono', monospace"
      onFontChange={(stack: string) => console.log('font changed', stack)}
      themeId="omniterm-dark"
      onThemeSelect={(id: string) => console.log('theme selected', id)}
      isBroadcasting={isBroadcasting}
      onBroadcastToggle={() => setIsBroadcasting((prev) => !prev)}
      onThemeImport={(theme: ITheme) => console.log('theme imported', theme)}
      onThemeError={(msg: string) => console.warn('theme error', msg)}
    />
  );
}

export const Default: Story = {
  render: () => <Interactive startBroadcasting={false} />,
};

export const Broadcasting: Story = {
  render: () => <Interactive startBroadcasting={true} />,
};

export const LightTheme: Story = {
  render: () => <Interactive startBroadcasting={false} />,
  globals: { theme: 'light' },
  parameters: { backgrounds: { default: 'light' } },
  decorators: [
    (StoryFn) => (
      <div data-theme="light">
        <StoryFn />
      </div>
    ),
  ],
};

export const BroadcastingLight: Story = {
  render: () => <Interactive startBroadcasting={true} />,
  globals: { theme: 'light' },
  parameters: { backgrounds: { default: 'light' } },
  decorators: [
    (StoryFn) => (
      <div data-theme="light">
        <StoryFn />
      </div>
    ),
  ],
};
