import { useRef } from 'react';
import { Popover } from '@base-ui/react/popover';
import { PCA_POINT_OPACITY } from './jointOrdinationPlot';

export default function JointPcaOpacityControl({ value, onChange }) {
  const host = useRef(null);
  return <div ref={host} className="joint-pca-popup-control chart-style-toolbar__field">
    <Popover.Root>
      <Popover.Trigger className="joint-pca-popup-trigger chart-style-toolbar__trigger">
        <span>散点透明度</span><span className="joint-pca-opacity-value chart-style-toolbar__value">{value}%</span><span aria-hidden="true">⌄</span>
      </Popover.Trigger>
      <Popover.Portal container={host}>
        <Popover.Positioner positionMethod="fixed" align="end" sideOffset={6}
          collisionPadding={{ top: 66, right: 12, bottom: 12, left: 12 }} className="joint-pca-positioner">
          <Popover.Popup className="joint-pca-panel joint-pca-opacity-panel" aria-label="散点透明度">
            <label className="joint-pca-opacity-control">
              <span>不透明度</span><span className="joint-pca-opacity-value" aria-hidden="true">{value}%</span>
              <input type="range" min={PCA_POINT_OPACITY.min} max={PCA_POINT_OPACITY.max} value={value}
                aria-valuetext={`${value}%`} onChange={event => onChange('pointOpacity', event.target.valueAsNumber)} />
            </label>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  </div>;
}
