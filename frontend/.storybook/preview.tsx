import { useEffect } from 'react';
import type { Decorator, Preview } from '@storybook/react';
import '../src/styles/tokens.css';
import { applyAccent, DEFAULT_ACCENT } from '../src/lib/accent';

type Theme = 'dark' | 'light';

const withTheme: Decorator = (Story, context) => {
  const theme = (context.globals.theme as Theme) ?? 'dark';
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    applyAccent(DEFAULT_ACCENT, theme);
  }, [theme]);
  return (
    <div
      style={{
        background: 'var(--surface-base)',
        color: 'var(--text-primary)',
        fontFamily: 'var(--font-ui)',
        padding: 'var(--space-24)',
        minHeight: '100vh',
      }}
    >
      <Story />
    </div>
  );
};

const preview: Preview = {
  parameters: {
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
  },
  globalTypes: {
    theme: {
      description: 'Color theme',
      defaultValue: 'dark',
      toolbar: {
        title: 'Theme',
        icon: 'contrast',
        items: [
          { value: 'dark', title: 'Dark' },
          { value: 'light', title: 'Light' },
        ],
        dynamicTitle: true,
      },
    },
  },
  decorators: [withTheme],
};

export default preview;
