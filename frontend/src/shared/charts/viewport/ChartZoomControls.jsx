import { useRef, useState } from 'react';
import SegmentedControl from '../../ui/selection/SegmentedControl';
import * as Slider from '@radix-ui/react-slider';

const percent = scale => Number((scale * 100).toFixed(1)).toString();

export function ZoomIcon({ kind }) {
  const path = {
    fit: 'M7 3H3v4m14 0V3h-4M3 13v4h4m6 0h4v-4',
    width: 'M3 5v10m14-10v10M5 10h10m-7-3-3 3 3 3m4-6 3 3-3 3',
    height: 'M5 3h10M5 17h10M10 5v10m-3-7 3-3 3 3m-6 4 3 3 3-3',
    minus: 'M4 10h12', plus: 'M4 10h12M10 4v12',
  }[kind];
  return <svg viewBox="0 0 20 20" aria-hidden="true"><path d={path} /></svg>;
}

// A shared UI adapter: camera constraints, anchoring and frame scheduling stay
// in the viewport, so every renderer can reuse the same controls.
export default function ChartZoomControls({
  scale, minScale, maxScale, fitMode, onFit, onWidth, onZoom, onSlide, showNative = true, zoomStep = 1.15,
  widthPreset = { label: '宽度', ariaLabel: '适应宽度', title: '图形适应可用宽度', icon: 'width' }, formatPercent = percent,
  fitPreset = { label: '全图', ariaLabel: '适应视口', title: '完整图形适应视口', icon: 'fit' },
}) {
  const [draft, setDraft] = useState(null);
  const cancelled = useRef(false);
  const span = Math.log(maxScale / minScale);
  const canZoom = span > 0;
  const position = canZoom ? Math.max(0, Math.min(1000, Math.log(scale / minScale) / span * 1000)) : 0;
  const displayedPercent = formatPercent(scale);
  const commit = () => {
    const value = Number(draft?.trim().replace(/%$/, ''));
    if (!cancelled.current && Number.isFinite(value) && value > 0 && value !== Number(displayedPercent)) onZoom(value / 100);
    cancelled.current = false; setDraft(null);
  };
  return <div className="chart-zoom-toolbar" role="toolbar" aria-label="图形缩放与导航">
    <SegmentedControl className="chart-zoom-toolbar__fit" role="group" aria-label="图形适配方式">
      <button type="button" aria-label={fitPreset.ariaLabel} title={fitPreset.title} aria-pressed={fitMode === 'fit'} onClick={onFit}>
        <ZoomIcon kind={fitPreset.icon} /><span>{fitPreset.label}</span>
      </button>
      {onWidth && <button type="button" aria-label={widthPreset.ariaLabel} title={widthPreset.title} aria-pressed={fitMode === 'width'} onClick={onWidth}>
        <ZoomIcon kind={widthPreset.icon} /><span>{widthPreset.label}</span>
      </button>}
      {showNative && <button type="button" aria-label="原始大小" title="100% · 原始格子尺寸" aria-pressed={fitMode === 'native'} onClick={() => onZoom(1)}>
        <span className="chart-zoom-toolbar__native">1:1</span>
      </button>}
    </SegmentedControl>
    <span className="chart-zoom-toolbar__divider" aria-hidden="true" />
    <div className="chart-zoom-toolbar__scale">
      <button type="button" className="chart-zoom-toolbar__step" aria-label="缩小图形" title="缩小" disabled={scale <= minScale * 1.001} onClick={() => onZoom(scale / zoomStep)}><ZoomIcon kind="minus" /></button>
      <Slider.Root className="chart-zoom-slider" value={[position]} min={0} max={1000} step={1} disabled={!canZoom}
        onValueChange={([value]) => onSlide(minScale * Math.exp(span * value / 1000))}>
        <Slider.Track className="chart-zoom-slider__track"><Slider.Range className="chart-zoom-slider__range" /></Slider.Track>
        <Slider.Thumb className="chart-zoom-slider__thumb" aria-label="缩放滑动条" aria-valuetext={`${displayedPercent}%`} />
      </Slider.Root>
      <button type="button" className="chart-zoom-toolbar__step" aria-label="放大图形" title="放大" disabled={scale >= maxScale * .999} onClick={() => onZoom(scale * zoomStep)}><ZoomIcon kind="plus" /></button>
      <label className="chart-zoom-toolbar__value" title="输入精确缩放倍率，回车应用">
        <input type="text" inputMode="decimal" aria-label="图形缩放比例" value={draft ?? displayedPercent} maxLength={9} disabled={!canZoom}
          onFocus={() => { cancelled.current = false; setDraft(displayedPercent); }} onChange={event => setDraft(event.target.value)}
          onBlur={commit} onKeyDown={event => {
            if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }
            if (event.key === 'Escape') { event.preventDefault(); cancelled.current = true; event.currentTarget.blur(); }
          }} /><span aria-hidden="true">%</span>
      </label>
    </div>
  </div>;
}
