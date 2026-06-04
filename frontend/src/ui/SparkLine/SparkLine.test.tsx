import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { SparkLine } from './SparkLine';

describe('SparkLine', () => {
  it('renders an empty SVG (no path) when data is empty', () => {
    const { container } = render(<SparkLine data={[]} />);
    expect(container.querySelector('svg')).toBeTruthy();
    expect(container.querySelector('path')).toBeNull();
  });

  it('renders an empty SVG (no path) when data has a single point', () => {
    const { container } = render(<SparkLine data={[42]} />);
    expect(container.querySelector('svg')).toBeTruthy();
    expect(container.querySelector('path')).toBeNull();
  });

  it('renders a <path> when data has at least two points', () => {
    const { container } = render(<SparkLine data={[10, 20, 30]} />);
    expect(container.querySelector('path')).toBeTruthy();
  });

  it('produces one coordinate command per data point', () => {
    const data = [0, 25, 50, 75, 100];
    const { container } = render(<SparkLine data={data} />);
    const d = container.querySelector('path')?.getAttribute('d') ?? '';
    // One M + (n-1) L commands.
    const commands = d.match(/[ML]/g) ?? [];
    expect(commands).toHaveLength(data.length);
    expect(d.startsWith('M')).toBe(true);
  });

  it('applies the color prop to the path stroke', () => {
    const { container } = render(<SparkLine data={[1, 2]} color="rgb(1, 2, 3)" />);
    expect(container.querySelector('path')?.getAttribute('stroke')).toBe('rgb(1, 2, 3)');
  });
});
