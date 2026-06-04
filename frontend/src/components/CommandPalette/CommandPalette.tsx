import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styles from './CommandPalette.module.css';

export interface PaletteAction {
  id: string;
  type: 'host' | 'snippet' | 'action';
  label: string;
  sublabel?: string;
  icon?: React.ReactNode;
  onSelect: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  actions: PaletteAction[];
}

const MAX_RESULTS = 8;

const TYPE_RANK: Record<PaletteAction['type'], number> = {
  host: 0,
  snippet: 1,
  action: 2,
};

const TYPE_BADGE: Record<PaletteAction['type'], string> = {
  host: 'Host',
  snippet: 'Snippet',
  action: 'Action',
};

/** Wrap the first case-insensitive occurrence of `query` in `text` with <mark>. */
function highlightMatch(text: string, query: string): React.ReactNode {
  if (!query) return text;
  const index = text.toLowerCase().indexOf(query.toLowerCase());
  if (index === -1) return text;
  const before = text.slice(0, index);
  const match = text.slice(index, index + query.length);
  const after = text.slice(index + query.length);
  return (
    <>
      {before}
      <mark className={styles.mark}>{match}</mark>
      {after}
    </>
  );
}

export function CommandPalette({ isOpen, onClose, actions }: CommandPaletteProps): JSX.Element {
  const [query, setQuery] = useState<string>('');
  const [highlightedIndex, setHighlightedIndex] = useState<number>(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const results = useMemo<PaletteAction[]>(() => {
    const normalized = query.trim().toLowerCase();
    const filtered = normalized
      ? actions.filter(
          (action) =>
            action.label.toLowerCase().includes(normalized) ||
            (action.sublabel?.toLowerCase().includes(normalized) ?? false),
        )
      : actions;
    const ranked = [...filtered].sort((a, b) => TYPE_RANK[a.type] - TYPE_RANK[b.type]);
    return ranked.slice(0, MAX_RESULTS);
  }, [actions, query]);

  // Reset transient state each time the palette opens.
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setHighlightedIndex(0);
      // Focus after the overlay becomes visible.
      const id = window.requestAnimationFrame(() => inputRef.current?.focus());
      return () => window.cancelAnimationFrame(id);
    }
    return undefined;
  }, [isOpen]);

  // Keep the highlight within bounds when results change.
  useEffect(() => {
    setHighlightedIndex((index) => {
      if (results.length === 0) return 0;
      return Math.min(index, results.length - 1);
    });
  }, [results.length]);

  const handleSelect = useCallback(
    (action: PaletteAction | undefined): void => {
      if (!action) return;
      action.onSelect();
      onClose();
    },
    [onClose],
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>): void => {
      switch (event.key) {
        case 'ArrowDown': {
          event.preventDefault();
          setHighlightedIndex((index) =>
            results.length === 0 ? 0 : (index + 1) % results.length,
          );
          break;
        }
        case 'ArrowUp': {
          event.preventDefault();
          setHighlightedIndex((index) =>
            results.length === 0 ? 0 : (index - 1 + results.length) % results.length,
          );
          break;
        }
        case 'Enter': {
          event.preventDefault();
          handleSelect(results[highlightedIndex]);
          break;
        }
        case 'Escape': {
          event.preventDefault();
          onClose();
          break;
        }
        case 'Tab': {
          // Focus trap: keep focus on the search input (the only tabbable control).
          event.preventDefault();
          inputRef.current?.focus();
          break;
        }
        default:
          break;
      }
    },
    [results, highlightedIndex, handleSelect, onClose],
  );

  const optionId = (index: number): string => `command-palette-option-${index}`;
  const activeDescendant =
    results.length > 0 ? optionId(highlightedIndex) : undefined;

  return (
    <div
      className={styles.overlay}
      data-open={isOpen}
      aria-hidden={!isOpen}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={cardRef}
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onKeyDown={handleKeyDown}
      >
        <div className={styles.searchRow}>
          <input
            ref={inputRef}
            className={styles.search}
            type="search"
            placeholder="Search commands, hosts, snippets…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            role="combobox"
            aria-expanded={isOpen}
            aria-controls="command-palette-list"
            aria-activedescendant={activeDescendant}
            aria-label="Search commands, hosts, snippets"
            autoComplete="off"
            spellCheck={false}
          />
        </div>

        {results.length > 0 ? (
          <ul id="command-palette-list" className={styles.list} role="listbox">
            {results.map((action, index) => {
              const isSelected = index === highlightedIndex;
              return (
                <li
                  key={action.id}
                  id={optionId(index)}
                  className={styles.item}
                  role="option"
                  aria-selected={isSelected}
                  data-selected={isSelected}
                  onMouseEnter={() => setHighlightedIndex(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => handleSelect(action)}
                >
                  {action.icon ? (
                    <span className={styles.icon} aria-hidden="true">
                      {action.icon}
                    </span>
                  ) : (
                    <span className={styles.icon} aria-hidden="true" />
                  )}
                  <span className={styles.text}>
                    <span className={styles.label}>
                      {highlightMatch(action.label, query.trim())}
                    </span>
                    {action.sublabel ? (
                      <span className={styles.sublabel}>{action.sublabel}</span>
                    ) : null}
                  </span>
                  <span className={styles.badge}>{TYPE_BADGE[action.type]}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className={styles.empty} role="status">
            No matches for &quot;{query.trim()}&quot;
          </div>
        )}
      </div>
    </div>
  );
}
