import { useId, useRef, useState } from 'react';
import { Popover } from '@base-ui/react/popover';
import TopNSettingsPanel from './TopNSettingsPanel';
import '../../../shared/ui/selection/selection-controls.css';

// Shared by the scope toolbar and the chart header; calculations still use the same policy.
export default function AnalysisTopNControl({ control, value, featureLabel, onChange, availableCount = null, loading = false, disabled = false, active = true, rankedMode, label: labelOverride, labels = {} }) {
  const id = useId();
  const trigger = useRef(null);
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState({});
  if (!control) return null;
  const label = labelOverride || control.label || `Top N ${featureLabel}`;
  return <div className="projection-controls__top-n">
    <label htmlFor={id}>{label}<small aria-hidden="true">{control.purpose === 'feature_selection' ? '计算参数' : '展示设置'}</small></label>
    <Popover.Root open={open} modal={false} onOpenChange={next => {
      if (next) {
        const computed = getComputedStyle(trigger.current);
        setTheme({ '--control-accent': computed.getPropertyValue('--workspace-accent'),
          '--control-soft': computed.getPropertyValue('--workspace-accent-soft'),
          '--workspace-primary': computed.getPropertyValue('--workspace-primary') || undefined,
          '--workspace-primary-ink': computed.getPropertyValue('--workspace-primary-ink') || undefined,
          '--workspace-context-background': computed.getPropertyValue('--workspace-context-background') || undefined });
      }
      setOpen(next);
    }}>
      <Popover.Trigger id={id} ref={trigger} type="button" className="styled-select-trigger" aria-label={label} disabled={disabled}>
        {active && rankedMode === 'all' ? '全部匹配' : active && value > 0 ? `Top ${value}` : labels.inactiveTrigger || 'Top N'}<span className="styled-select-chevron" aria-hidden="true">⌄</span>
      </Popover.Trigger>
      <Popover.Portal><Popover.Positioner className="selection-positioner" align="start" sideOffset={8} positionMethod="fixed" collisionPadding={{ top: 66, bottom: 16, left: 16, right: 16 }} style={theme}>
        <Popover.Popup className="selection-count-popup selection-popup-transition" finalFocus={trigger}>
          <div className="selection-count-heading"><Popover.Title>{labels.title || `${featureLabel}显示数量${control.purpose === 'feature_selection' ? ' / 参与计算' : ''}`}</Popover.Title>
            <Popover.Close type="button" aria-label="关闭数量设置">×</Popover.Close></div>
          {!active && <p>{labels.inactive || '应用后按排名选取，已入池对象会保留。'}</p>}
          <TopNSettingsPanel control={control} value={value} featureLabel={featureLabel} availableCount={availableCount} loading={loading} rankedMode={rankedMode}
            labels={labels} onChange={onChange} close={() => setOpen(false)} />
        </Popover.Popup>
      </Popover.Positioner></Popover.Portal>
    </Popover.Root>
  </div>;
}
