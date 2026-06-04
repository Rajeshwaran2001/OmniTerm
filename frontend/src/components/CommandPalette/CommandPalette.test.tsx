import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CommandPalette, type PaletteAction } from './CommandPalette';

const onClose = vi.fn();

function makeActions(): PaletteAction[] {
  return [
    { id: 'action-theme', type: 'action', label: 'Toggle theme', onSelect: vi.fn() },
    { id: 'host-web', type: 'host', label: 'web-prod', sublabel: '10.0.0.1', onSelect: vi.fn() },
    { id: 'snippet-1', type: 'snippet', label: 'restart nginx', sublabel: 'web-prod', onSelect: vi.fn() },
  ];
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('CommandPalette', () => {
  it('is aria-hidden when isOpen is false', () => {
    const { container } = render(
      <CommandPalette isOpen={false} onClose={onClose} actions={makeActions()} />,
    );
    const overlay = container.firstChild as HTMLElement;
    expect(overlay.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows the search input when isOpen is true', () => {
    render(<CommandPalette isOpen onClose={onClose} actions={makeActions()} />);
    expect(screen.getByRole('combobox')).toBeTruthy();
  });

  it('filters out non-matching items by query', () => {
    render(<CommandPalette isOpen onClose={onClose} actions={makeActions()} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'web' } });
    // host "web-prod" + snippet with sublabel "web-prod" match; "Toggle theme" does not
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(2);
    const labels = options.map((o) => o.textContent);
    expect(labels.some((l) => l?.includes('Toggle theme'))).toBe(false);
  });

  it('moves the highlight with ArrowDown and ArrowUp', () => {
    render(<CommandPalette isOpen onClose={onClose} actions={makeActions()} />);
    const dialog = screen.getByRole('dialog');
    const options = () => screen.getAllByRole('option');
    // After ranking: host first, snippet second, action third.
    expect(options()[0].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(dialog, { key: 'ArrowDown' });
    expect(options()[1].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(dialog, { key: 'ArrowUp' });
    expect(options()[0].getAttribute('aria-selected')).toBe('true');
  });

  it('calls the highlighted onSelect then onClose on Enter', () => {
    const actions = makeActions();
    render(<CommandPalette isOpen onClose={onClose} actions={actions} />);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' });
    // First ranked item is the host.
    const host = actions.find((a) => a.id === 'host-web');
    expect(host?.onSelect).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose on Escape', () => {
    render(<CommandPalette isOpen onClose={onClose} actions={makeActions()} />);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ranks results hosts -> snippets -> actions', () => {
    render(<CommandPalette isOpen onClose={onClose} actions={makeActions()} />);
    const options = screen.getAllByRole('option');
    // Each option's textContent includes label + sublabel + badge — check containment
    expect(options[0].textContent).toContain('web-prod');
    expect(options[1].textContent).toContain('restart nginx');
    expect(options[2].textContent).toContain('Toggle theme');
  });

  it('shows the empty state when no query matches', () => {
    render(<CommandPalette isOpen onClose={onClose} actions={makeActions()} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'zzz' } });
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByText(/No matches for/)).toBeTruthy();
  });
});
