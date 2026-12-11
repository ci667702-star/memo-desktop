import { useMemo } from 'react';
import moods from '../../shared/moods.json';
import { ICONS, toRuns } from '../assets/sprites';

const DEFAULT_PALETTE = { K: 'var(--px-ink)', W: 'var(--px-white)', B: 'var(--px-blue)' };

export function PixelArt({ grid, size = 64, title, palette = DEFAULT_PALETTE, className }) {
  const runs = useMemo(() => toRuns(grid), [grid]);
  const w = grid[0].length;
  const h = grid.length;
  return (
    <svg
      className={className}
      viewBox={`0 0 ${w} ${h}`}
      width={size}
      height={(size * h) / w}
      shapeRendering="crispEdges"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {runs.map(([x, y, len, ch]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={len} height={1} fill={palette[ch]} />
      ))}
    </svg>
  );
}

const ICON_PALETTE = { K: 'currentColor' };

export function Icon({ name, size = 14, className }) {
  const grid = ICONS[name];
  if (!grid) return null;
  return <PixelArt grid={grid} size={size} palette={ICON_PALETTE} className={`icon ${className || ''}`} />;
}

export const MOODS = moods.order;
export const MOOD_LABELS = moods.labels;

export function MoodIcon({ mood, size = 20, withTitle = true }) {
  const grid = moods.sprites[mood] || moods.sprites.NORMAL;
  return <PixelArt grid={grid} size={size} title={withTitle ? `${mood} ${moods.labels[mood] || ''}` : undefined} className="mood-icon" />;
}
