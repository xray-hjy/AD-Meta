import { useEffect, useMemo, useRef } from 'react';

export default function ChartMinimap({ world, visible, preview, onNavigate, onLocate, onZoomAt, zoom, stretch = false, ariaLabel = '图形全局预览',
  previewLabel = '完整图形；主题色框表示当前视野', shadeOutside = .48, active = true, onPreviewWheel }) {
  const svgRef = useRef(null);
  const dragRef = useRef(null);
  // Keep the bitmap through the fade-out and reuse it on repeated hovers.
  // A changed chart invalidates the cache without painting a hidden preview.
  const readImage = useMemo(() => {
    if (typeof preview !== 'function') return () => preview;
    let bitmap;
    return requested => {
      if (requested && bitmap === undefined) bitmap = preview();
      return bitmap;
    };
  }, [preview]);
  const imageUrl = readImage(active);
  useEffect(() => {
    if (!active || (!zoom && !onPreviewWheel)) return;
    const svg = svgRef.current;
    const wheel = event => {
      if (!event.deltaY || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      event.stopPropagation();
      if (onPreviewWheel) return onPreviewWheel(event.deltaY);
      const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 300 : 1);
      const factor = Math.exp(-Math.max(-180, Math.min(180, pixels)) * .002);
      const next = Math.min(zoom.maxScale, Math.max(zoom.minScale, zoom.scale * factor));
      if (next !== zoom.scale) zoom.onSlide(next);
    };
    svg.addEventListener('wheel', wheel, { passive: false });
    return () => svg.removeEventListener('wheel', wheel);
  }, [active, zoom, onPreviewWheel]);
  useEffect(() => {
    if (active) return;
    const pointer = dragRef.current?.pointerId;
    if (pointer != null && svgRef.current?.hasPointerCapture?.(pointer)) svgRef.current.releasePointerCapture(pointer);
    dragRef.current = null;
  }, [active]);
  const width = 174, height = 116;
  const full = visible.width >= world.width - .001 && visible.height >= world.height - .001;
  const focus = onLocate || (full ? onZoomAt : undefined);
  const scale = Math.min(width / world.width, height / world.height);
  const image = stretch ? { width, height } : { width: world.width * scale, height: world.height * scale };
  const scaleX = image.width / world.width, scaleY = image.height / world.height;
  const left = (width - image.width) / 2, top = (height - image.height) / 2;
  const locate = event => {
    const transform = svgRef.current.getScreenCTM?.();
    if (transform && typeof DOMPoint !== 'undefined') {
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
      return { x: (point.x - left) / scaleX, y: (point.y - top) / scaleY };
    }
    const bounds = svgRef.current.getBoundingClientRect();
    return { x: ((event.clientX - bounds.left) * width / bounds.width - left) / scaleX,
      y: ((event.clientY - bounds.top) * height / bounds.height - top) / scaleY };
  };
  const move = event => {
    if (!active || !dragRef.current || dragRef.current.pointerId !== event.pointerId) return;
    const point = locate(event);
    onNavigate(point.x - dragRef.current.x, point.y - dragRef.current.y);
  };
  return <div className="chart-minimap" aria-label={ariaLabel}>
    <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={previewLabel}
      style={{ cursor: focus ? 'zoom-in' : full ? 'default' : 'grab' }}
      onPointerDown={event => {
        if (!active || event.button !== 0) return;
        const point = locate(event);
        if (point.x < 0 || point.y < 0 || point.x > world.width || point.y > world.height) return;
        if (focus) {
          focus(point.x, point.y);
          return;
        }
        if (!onNavigate || full) return;
        // Keep the precise viewport outline, with a larger grab area for very thin frames.
        const inside = point.x >= visible.x - 4 / scaleX && point.x <= visible.x + visible.width + 4 / scaleX
          && point.y >= visible.y - 4 / scaleY && point.y <= visible.y + visible.height + 4 / scaleY;
        dragRef.current = { pointerId: event.pointerId, ...(inside ? { x: point.x - visible.x, y: point.y - visible.y } : { x: visible.width / 2, y: visible.height / 2 }) };
        event.currentTarget.setPointerCapture?.(event.pointerId);
        move(event);
      }} onPointerMove={move} onPointerUp={event => { dragRef.current = null; event.currentTarget.releasePointerCapture?.(event.pointerId); }}
      onPointerCancel={() => { dragRef.current = null; }} onLostPointerCapture={() => { dragRef.current = null; }}>
      <rect width={width} height={height} fill="var(--color-bg-panel)" />
      {imageUrl && <image href={imageUrl} x={left} y={top} width={image.width} height={image.height} preserveAspectRatio="none" />}
      <path d={`M${left},${top}h${image.width}v${image.height}h${-image.width}Z M${left + visible.x * scaleX},${top + visible.y * scaleY}v${visible.height * scaleY}h${visible.width * scaleX}v${-visible.height * scaleY}Z`}
        fill="var(--color-bg-panel)" opacity={shadeOutside} fillRule="evenodd" pointerEvents="none" />
      <rect data-testid="minimap-view" x={left + visible.x * scaleX} y={top + visible.y * scaleY} width={visible.width * scaleX} height={visible.height * scaleY}
        fill="var(--workspace-accent)" fillOpacity=".12" stroke="var(--workspace-accent)" strokeWidth="1.5" pointerEvents="none" />
    </svg><span className="chart-minimap__hint">{focus ? '点击放大' : full ? '当前显示全图' : '拖动定位'}{(zoom || onPreviewWheel) && ' · 滚轮缩放'}</span>
  </div>;
}
