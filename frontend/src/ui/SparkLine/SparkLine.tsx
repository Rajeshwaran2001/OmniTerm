import styles from './SparkLine.module.css';

export interface SparkLineProps {
  /** Values 0–100, newest last. */
  data: number[];
  /** CSS color string for the stroke. */
  color?: string;
  /** SVG width in px. */
  width?: number;
  /** SVG height in px. */
  height?: number;
}

const DEFAULT_WIDTH = 120;
const DEFAULT_HEIGHT = 32;
const VALUE_MIN = 0;
const VALUE_MAX = 100;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function SparkLine({
  data,
  color = 'var(--accent)',
  width = DEFAULT_WIDTH,
  height = DEFAULT_HEIGHT,
}: SparkLineProps): JSX.Element {
  const hasPath = data.length >= 2;

  const path = hasPath
    ? data
        .map((rawValue, index) => {
          const value = clamp(rawValue, VALUE_MIN, VALUE_MAX);
          const x = (index / (data.length - 1)) * width;
          // Invert: VALUE_MAX maps to top (y = 0), VALUE_MIN to bottom (y = height).
          const y = height - (value / VALUE_MAX) * height;
          const command = index === 0 ? 'M' : 'L';
          return `${command} ${x.toFixed(2)} ${y.toFixed(2)}`;
        })
        .join(' ')
    : '';

  return (
    <svg
      className={styles.sparkline}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-hidden="true"
    >
      {hasPath && (
        <path className={styles.path} d={path} stroke={color} fill="none" />
      )}
    </svg>
  );
}
