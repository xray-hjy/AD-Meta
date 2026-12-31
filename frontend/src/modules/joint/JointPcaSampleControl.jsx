import { useRef, useState } from 'react';
import { Popover } from '@base-ui/react/popover';
import { ChartStyleControl } from '../../shared/charts/appearance/ChartStyleToolbar';
import JointSamplePicker from './JointSamplePicker';

const SELECTION_FIELD = { key: 'selectionEnabled', type: 'switch', label: '启用样本选中', description: '启用点选和单样本定位' };
const LABEL_FIELD = { key: 'showSampleLabel', type: 'switch', label: '显示编号框', description: '在选中的样本点旁显示编号' };

export default function JointPcaSampleControl({ points, value, selectionEnabled, showSampleLabel, onChange, onSelect }) {
  const [open, setOpen] = useState(false);
  const host = useRef(null);
  const changeOpen = (next, details) => {
    // The sample catalog is a native dialog nested inside the floating panel.
    if (details.reason === 'escape-key' && host.current?.querySelector('dialog[open]')) {
      details.cancel();
      return;
    }
    setOpen(next);
  };
  const selectSample = code => {
    onSelect?.(code);
    setOpen(false);
  };
  return <div ref={host} className="joint-pca-popup-control chart-style-toolbar__field">
    <Popover.Root open={open} onOpenChange={changeOpen}>
      <Popover.Trigger className="joint-pca-popup-trigger chart-style-toolbar__trigger">
        <span>选中样本</span>
        <span className="joint-pca-sample-trigger__value chart-style-toolbar__value">{selectionEnabled ? value || '未选择' : '已关闭'}</span>
        <span aria-hidden="true">⌄</span>
      </Popover.Trigger>
      <Popover.Portal container={host}>
        <Popover.Positioner positionMethod="fixed" align="end" sideOffset={6}
          collisionPadding={{ top: 66, right: 12, bottom: 12, left: 12 }} className="joint-pca-positioner">
          <Popover.Popup className="joint-pca-panel" aria-label="选中样本">
            <JointSamplePicker points={points} value={value} onChange={selectSample} disabled={!selectionEnabled} />
            <div className="joint-pca-sample-panel__options">
              <ChartStyleControl field={SELECTION_FIELD} value={selectionEnabled} onChange={onChange} />
              <ChartStyleControl field={{ ...LABEL_FIELD, disabled: !selectionEnabled }} value={showSampleLabel} onChange={onChange} />
            </div>
            {value && <button type="button" className="chart-style-toolbar__action joint-pca-sample-panel__clear"
              onClick={() => selectSample(null)}>取消选中</button>}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  </div>;
}
