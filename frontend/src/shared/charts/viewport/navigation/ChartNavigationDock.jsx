import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import ChartMinimap from './ChartMinimap';
import ChartPanJoystick from './ChartPanJoystick';
import useNavigationHover from './useNavigationHover';
import useNavigationPosition from './useNavigationPosition';
import './chart-navigation.css';
import '../chart-zoom.css';

function Icon({ children }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{children}</svg>;
}

export default function ChartNavigationDock({ world, visible, preview, stretch, onNavigate, onLocate, onZoomAt,
  onPan, onStep, canPan, panMode, onTogglePan, viewport, style, ariaLabel, previewLabel, previewShade,
  hint, footer, actions, showPreview = true, axis = 'both', onFit, unit, zoom, onPreviewWheel,
  open: controlledOpen, onOpenChange }) {
  const [localOpen, setLocalOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = showPreview && (controlledOpen ?? localOpen);
  const contentId = useId();
  const dockRef = useRef(null), contentRef = useRef(null);
  const orbRef = useRef(null), closeRef = useRef(null), focusRequestedRef = useRef(false);
  const vertical = axis === 'y';
  const count = unit > 1 && axis !== 'both' ? Math.round((vertical ? world.height : world.width) / unit) : 0;
  const move = useNavigationPosition(dockRef, contentRef, open, count ? axis : null);
  const start = vertical ? visible.y : visible.x;
  const span = vertical ? visible.height : visible.width;
  const full = visible.width >= world.width - .001 && visible.height >= world.height - .001;
  const changeOpen = useCallback((next, focus = true) => {
    focusRequestedRef.current = focus;
    if (!next) setPinned(false);
    if (onOpenChange) onOpenChange(next);
    else setLocalOpen(next);
  }, [onOpenChange]);

  const hover = useNavigationHover({ orbRef, contentRef, open, pinned, showPreview, changeOpen });
  const pinOpen = () => {
    hover.cancel();
    setPinned(true);
    if (open) closeRef.current?.focus({ preventScroll: true });
    else changeOpen(true);
  };

  useLayoutEffect(() => {
    if (!focusRequestedRef.current) return;
    (open ? closeRef.current : orbRef.current)?.focus({ preventScroll: true });
    focusRequestedRef.current = false;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = event => {
      if (!pinned && !dockRef.current?.contains(event.target)) changeOpen(false, false);
    };
    const escape = event => {
      if (event.key === 'Escape' && !event.defaultPrevented && !pinned) changeOpen(false, false);
    };
    const blur = () => { if (!pinned) changeOpen(false, false); };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    window.addEventListener('blur', blur);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('blur', blur);
    };
  }, [open, pinned, changeOpen]);

  return <div ref={dockRef} className="chart-navigation-dock" style={style} data-open={open}
    data-axis={axis} data-pinned={pinned} data-native-zoom-control
    onPointerEnter={hover.cancel} onPointerLeave={hover.leave}
    onKeyDown={event => {
      event.stopPropagation();
      if (event.key === 'Escape' && open) { event.preventDefault(); changeOpen(false); }
    }}>
    <aside className="chart-navigation-shell" aria-label={ariaLabel || '全局预览'} hidden={!showPreview}>
      <div ref={contentRef} id={contentId} className="chart-navigation-content" inert={!open} aria-hidden={!open}>
        <header className="chart-navigation-header">
          <div className="chart-navigation-grip" tabIndex={0} role="group" {...move}
            title="拖动或用方向键移动窗口，双击归位" aria-label="移动预览窗口，方向键调整位置">
            <Icon><path strokeWidth="3" d="M8 5h.1M15 5h.1M8 12h.1M15 12h.1M8 19h.1M15 19h.1" /></Icon>
            <span>全局预览</span>
            {count > 0 && <small>{Math.floor(start / unit + 1e-6) + 1}–{Math.min(count, Math.ceil((start + span) / unit - 1e-6))} / {count}</small>}
          </div>
          {onFit && <button type="button" title="显示全部区间" aria-label="显示全部区间" disabled={full} onClick={onFit}>
            <Icon><path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5" /></Icon>
          </button>}
          <button type="button" aria-label="固定全局预览" aria-pressed={pinned} onClick={() => setPinned(value => !value)}
            title={pinned ? '取消固定，移开鼠标后收起' : '固定窗口，操作主图时保持展开'}>
            <Icon><path d="m14 3 7 7-2 2-2-1-4 5v3l-8-8h3l5-4-1-2zM9 15l-6 6" /></Icon>
          </button>
          <button ref={closeRef} type="button" className="chart-navigation-close" aria-label="收起全局预览"
            title="收起全局预览 (Esc)" aria-expanded={open} aria-controls={contentId} onClick={() => changeOpen(false)}>
            <Icon><path d="M5 12h14" /></Icon>
          </button>
        </header>
        <div className="chart-navigation-grid">
          <ChartMinimap active={open} world={world} visible={visible} preview={preview} zoom={zoom} onPreviewWheel={onPreviewWheel}
            stretch={stretch} ariaLabel={ariaLabel} previewLabel={previewLabel} shadeOutside={previewShade}
            onNavigate={onNavigate} onLocate={onLocate} onZoomAt={onZoomAt} />
          <ChartPanJoystick embedded enabled={open} onPan={onPan} onStep={onStep} canPan={canPan} panMode={panMode}
            world={world} visible={visible} viewport={viewport} onTogglePan={onTogglePan} axis={axis} />
        </div>
        {hint && <div className="chart-navigation-hint">{hint}</div>}
        {footer}
      </div>
      <button ref={orbRef} type="button" className="chart-navigation-orb" disabled={open && pinned} aria-hidden={open && pinned}
        aria-label="展开全局预览" aria-expanded={open} aria-controls={contentId}
        aria-description="悬停预览，点击固定" onPointerEnter={hover.enter} onClick={pinOpen}>
        <Icon><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15" /></Icon>
        <span>{open ? '点击固定' : '全局预览'}</span>
      </button>
    </aside>
    {actions ? <div className="chart-zoom-toolbar chart-navigation-actions" role="group" aria-label="图表快捷操作">
      {actions}
    </div> : null}
  </div>;
}
