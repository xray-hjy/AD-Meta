import { WorkspaceSlot } from '../charts/frame/WorkspaceSlots';
import { useState } from 'react';
import PoolFlyout from './PoolFlyout';
import './selection-workspace.css';

// Keep controls mounted when folded so searches, subset drafts and pool edits survive.
export default function SelectionWorkspace({ controls, summary, children, initiallyCollapsed = false, editing = false }) {
  const [width, setWidth] = useState(420);
  return <div className="selection-workspace-container">
    <div className="selection-workspace" style={{ '--selection-width': `${width}px` }}>
      <WorkspaceSlot name="pool"><aside style={{ '--selection-width': `${width}px` }} className="selection-workspace__panel" aria-label="研究对象工作区">
        <div className="selection-workspace__heading">
          <h2>研究对象</h2>
          <div className="selection-workspace__summary" aria-live="polite">{summary}</div>
        </div>
        <PoolFlyout triggerClass="analysis-button" editing={editing} initiallyCollapsed={initiallyCollapsed}
          heading={<h3>对象池</h3>} className="selection-workspace__drawer">
          <label className="selection-workspace__width">对象区宽度
            <input aria-label="对象区宽度" type="range" min="320" max="480" step="20" value={width}
              onChange={event => setWidth(Number(event.target.value))} />
            <output>{width}px</output>
          </label>
          {controls}
        </PoolFlyout>
      </aside></WorkspaceSlot>
      <div className="selection-workspace__chart">{children}</div>
    </div>
  </div>;
}
