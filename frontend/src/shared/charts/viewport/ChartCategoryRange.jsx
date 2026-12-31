import { useEffect, useRef, useState } from 'react';
import * as Slider from '@radix-ui/react-slider';

// A data interval, not a second data selection. Dragging the filled window
// translates the same camera used by the joystick, wheel and overview.
export default function ChartCategoryRange({ count, start, end, onChange, vertical = false, style }) {
  const [brush, setBrush] = useState(null);
  const root = useRef(null), drag = useRef(null), frame = useRef(null), pending = useRef(null);
  const callback = useRef(onChange);
  useEffect(() => { callback.current = onChange; }, [onChange]);
  useEffect(() => () => { if (frame.current != null) cancelAnimationFrame(frame.current); }, []);
  const change = interval => {
    pending.current = interval;
    if (frame.current == null) frame.current = requestAnimationFrame(() => {
      frame.current = null;
      callback.current(...pending.current); pending.current = null;
    });
  };
  const from = Math.max(0, Math.min(count - 1, start)), to = Math.max(from + 1, Math.min(count, end));
  const full = from < 1e-6 && to > count - 1e-6;
  const coord = event => vertical ? event.clientY : event.clientX;
  const length = () => vertical ? root.current.clientHeight : root.current.clientWidth;
  const position = event => {
    const rect = root.current.getBoundingClientRect();
    return Math.min(1, Math.max(0, (coord(event) - (vertical ? rect.top : rect.left)) / length()));
  };
  const center = (ratio, span) => {
    const next = Math.max(0, Math.min(count - span, Math.floor(ratio * count) - Math.floor(span / 2)));
    change([next, next + span]);
  };
  const cancel = () => { drag.current = null; setBrush(null); };
  const finish = event => {
    if (drag.current?.id !== event.pointerId) return;
    event.stopPropagation();
    const { origin, width, zoom } = drag.current;
    if (zoom) {
      const target = position(event);
      if (Math.abs(target - origin) * width < 5) center(origin, Math.min(10, Math.ceil(count / 3)));
      else change([Math.floor(Math.min(origin, target) * count), Math.ceil(Math.max(origin, target) * count)]);
    }
    cancel();
  };
  const hint = full ? '点击定位放大或拖动框选' : '拖动整个区间，或拖动两端调整范围';
  return <div className="chart-category-range" style={style} data-vertical={vertical} data-native-zoom-control role="group" aria-label="浏览区间">
    <div className="chart-category-range__track" ref={root}>
      <Slider.Root orientation={vertical ? 'vertical' : 'horizontal'} inverted={vertical} className="chart-category-range__slider" min={0} max={count} step={1} minStepsBetweenThumbs={1}
        value={[from, to]} onValueChange={change} disabled={count < 2}>
        <Slider.Track className="chart-category-range__rail" onPointerDown={event => {
          if (event.target !== event.currentTarget || event.button !== 0 || count < 2) return;
          event.preventDefault(); event.stopPropagation();
          center(position(event), to - from);
        }}><Slider.Range className="chart-category-range__window" data-full={full}
          onPointerDown={event => {
            if (event.button !== 0 || count < 2 || drag.current) return;
            event.preventDefault(); event.stopPropagation();
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { id: event.pointerId, x: coord(event), from, to, width: length(),
              origin: position(event), zoom: full };
          }} onPointerMove={event => {
            if (drag.current?.id !== event.pointerId) return;
            event.preventDefault(); event.stopPropagation();
            const { x, from: initial, to: last, width, zoom, origin } = drag.current;
            if (zoom) {
              const target = position(event);
              setBrush({ [vertical ? 'top' : 'left']: Math.min(origin, target) * width,
                [vertical ? 'height' : 'width']: Math.abs(target - origin) * width });
              return;
            }
            const delta = (coord(event) - x) / width * count;
            const next = Math.max(0, Math.min(count - (last - initial), initial + Math.round(delta)));
            change([next, next + last - initial]);
          }} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}
          tabIndex={count < 2 ? -1 : 0} role="button" aria-label="拖动浏览区间" title={hint}
          onKeyDown={event => {
            if (full && count > 1 && ['Enter', ' '].includes(event.key)) {
              event.preventDefault(); center(.5, Math.min(10, Math.ceil(count / 3))); return;
            }
            const direction = (vertical ? { ArrowUp: -1, ArrowDown: 1 } : { ArrowLeft: -1, ArrowRight: 1 })[event.key];
            if (direction) { event.preventDefault(); const next = Math.max(0, Math.min(count - (to - from), from + direction)); change([next, next + to - from]); }
          }} /></Slider.Track>
        <Slider.Thumb className="chart-category-range__thumb" aria-label="浏览起点" aria-valuetext={String(Math.floor(from + 1e-6) + 1)} />
        <Slider.Thumb className="chart-category-range__thumb" aria-label="浏览终点" aria-valuetext={String(Math.ceil(to - 1e-6))} />
      </Slider.Root>
      {brush && <span className="chart-category-range__brush" style={brush} />}
    </div>
  </div>;
}
