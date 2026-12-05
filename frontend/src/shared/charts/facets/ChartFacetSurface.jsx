import { useCallback, useEffect, useRef, useState } from 'react';
import './chart-facet-surface.css';

export default function ChartFacetSurface({ children, facets, width, style, cardClassName = '', onExpand }) {
  const layerRef = useRef(null);
  const pointerRef = useRef(null);
  const [hoveredId, setHoveredId] = useState(null);
  const updateHover = useCallback((clientX, clientY) => {
    const layer = layerRef.current;
    const rect = layer?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return;
    const x = (clientX - rect.left) * width / rect.width;
    const y = (clientY - rect.top) * layer.clientHeight / rect.height;
    const facet = facets.find(({ bounds }) => x >= bounds.left && x < bounds.left + bounds.width
      && y >= bounds.top && y < bounds.top + bounds.height);
    setHoveredId(facet?.id ?? null);
  }, [facets, width]);

  function trackPointer(event) {
    if (event.pointerType === 'touch') return;
    pointerRef.current = [event.clientX, event.clientY];
    updateHover(event.clientX, event.clientY);
  }

  function clearHover() {
    pointerRef.current = null;
    setHoveredId(null);
  }

  useEffect(() => {
    if (!facets.length) return undefined;
    function refreshHover() {
      const pointer = pointerRef.current;
      if (!pointer) return;
      if (layerRef.current?.parentElement.contains(document.elementFromPoint(...pointer))) updateHover(...pointer);
      else setHoveredId(null);
    }
    refreshHover();
    window.addEventListener('scroll', refreshHover, true);
    return () => window.removeEventListener('scroll', refreshHover, true);
  }, [facets.length, updateHover]);

  return <div className="chart-facet-surface" style={style} onPointerMove={facets.length ? trackPointer : undefined}
    onPointerLeave={clearHover}>
    {children}
    {facets.length > 0 && <div className="chart-facet-layer" ref={layerRef} aria-hidden={onExpand ? undefined : true}>
      {facets.map(facet => {
        const { id, bounds } = facet;
        return <div className={`chart-facet-card ${cardClassName}`.trim()} key={id} data-chart-facet-id={id}
          data-hovered={hoveredId === id || undefined}
          style={{ left: `${bounds.left / width * 100}%`, width: `${bounds.width / width * 100}%`, top: bounds.top, height: bounds.height }}>
          {onExpand && <button type="button" className="chart-facet-expand" aria-haspopup="dialog"
            aria-label={`放大查看 ${facet.label}`} title="放大查看"
            onClick={event => {
              clearHover();
              onExpand(facet, event.currentTarget);
            }}>
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="10" cy="10" r="6" /><path d="m14.5 14.5 5 5M7.5 10h5M10 7.5v5" />
            </svg>
          </button>}
        </div>;
      })}
    </div>}
  </div>;
}
