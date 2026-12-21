import { useLayoutEffect, useRef, useState } from 'react';

function cssLength(value, fallback) {
  if (value == null) return fallback;
  return typeof value === 'number' ? `${value}px` : value;
}

export default function ChartViewport({
  children,
  variant = 'fit',
  minHeight = 480,
  preferredHeight,
  maxHeight = 760,
  maxWidth,
  minWidth,
  ariaLabel,
  className = '',
}) {
  const viewport = useRef(null);
  const [scrollable, setScrollable] = useState(false);
  useLayoutEffect(() => {
    const host = viewport.current;
    if (!minWidth || variant !== 'natural' || !host) return undefined;
    const measure = () => setScrollable(host.scrollWidth > host.clientWidth + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, [minWidth, variant]);
  const showHint = minWidth && variant === 'natural' && scrollable;
  const focusable = minWidth && (variant !== 'natural' || scrollable);
  const classes = [
    'chart-viewport',
    `chart-viewport--${variant}`,
    minWidth ? 'chart-viewport--scroll' : '',
    className,
  ].filter(Boolean).join(' ');
  const style = {
    '--chart-viewport-min-height': cssLength(minHeight, '480px'),
    '--chart-viewport-preferred-height': cssLength(preferredHeight ?? minHeight, '480px'),
    '--chart-viewport-max-height': cssLength(maxHeight, '760px'),
    '--chart-viewport-max-width': cssLength(maxWidth, '100%'),
    '--chart-viewport-min-width': cssLength(minWidth, '0px'),
  };

  return (
    <div ref={viewport} className={classes} style={style} role={minWidth ? 'region' : undefined} tabIndex={focusable ? 0 : undefined} aria-label={ariaLabel}>
      {showHint ? <div className="chart-viewport__scroll-hint">左右滑动或使用方向键查看完整图表</div> : null}
      <div className="chart-viewport__canvas">
        {children}
      </div>
    </div>
  );
}
