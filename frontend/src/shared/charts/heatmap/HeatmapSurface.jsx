import { useId } from 'react';
import './heatmap-surface.css';

function HeatmapSurface({ kind, grid = false, palette, className, children }) {
  return <div className={['heatmap-surface', className].filter(Boolean).join(' ')}
    data-heatmap-kind={kind} data-heatmap-grid={grid ? 'on' : 'off'} data-heatmap-palette={palette}>
    {children}
  </div>;
}

export function NumericHeatmapSurface(props) {
  return <HeatmapSurface {...props} kind="numeric" />;
}

export function StateHeatmapSurface(props) {
  return <HeatmapSurface {...props} kind="state" />;
}

export function HeatmapTooltip({ className, children, ...attributes }) {
  return <div {...attributes} role="tooltip" className={['heatmap-tooltip', className].filter(Boolean).join(' ')}>{children}</div>;
}

export function HeatmapScale({
  x = 0, y = 0, width = 140, height = 12, colors, min, max, center,
  label = '', minLabel, maxLabel, format = String, tickPlacement = 'below',
}) {
  const id = useId();
  const labelY = y + height + 14;
  return <g data-heatmap-color-legend="" fill="#475569" fontSize="10">
    <defs><linearGradient id={id} x1="0%" x2="100%" y1="0%" y2="0%">
      {colors.map((color, index) => (
        <stop key={index} offset={index / Math.max(1, colors.length - 1)} stopColor={color} />
      ))}
    </linearGradient></defs>
    <rect x={x} y={y} width={width} height={height} fill={`url(#${id})`} />
    <text x={x} y={labelY}>{minLabel ?? format(min)}</text>
    {center != null && <text x={x + width / 2} y={labelY} textAnchor="middle">{format(center)}</text>}
    {tickPlacement === 'side'
      ? <text x={x + width + 6} y={y + height / 2} dominantBaseline="middle">{maxLabel ?? format(max)}{label && ` · ${label}`}</text>
      : <><text x={x + width} y={labelY} textAnchor="end">{maxLabel ?? format(max)}</text>
        {label && <text x={x + width + 6} y={y + height / 2} dominantBaseline="middle">{label}</text>}
      </>}
  </g>;
}
