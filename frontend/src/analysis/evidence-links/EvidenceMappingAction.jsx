import { useRef, useState } from 'react';
import { Popover } from '@base-ui/react/popover';
import EvidenceLink from './EvidenceLink';
import '../../shared/ui/selection/selection-controls.css';
import '../../shared/ui/selection/selection-motion.css';
import '../../shared/ui/feedback/status-lamp.css';
import './evidence-mapping.css';

const action = 'analysis-button evidence-mapping__action status-lamp';

function ReviewReasonPopover({ className, reason }) {
  const trigger = useRef(null);
  const [portalHost, setPortalHost] = useState(null);

  return <span className={className} data-mapping-status="needs_review">
    <Popover.Root modal={false} onOpenChange={open => {
      if (open) setPortalHost(trigger.current.closest('dialog[open]') ?? document.fullscreenElement);
    }}>
      <Popover.Trigger ref={trigger} type="button" className={action} aria-label="分类待核查，查看原因">
        分类待核查
      </Popover.Trigger>
      <Popover.Portal container={portalHost ?? undefined}>
        <Popover.Positioner className="selection-positioner evidence-mapping__positioner" align="end" sideOffset={8}
          positionMethod="fixed" collisionBoundary={portalHost ?? undefined} collisionPadding={12}>
          <Popover.Popup className="evidence-mapping__popup selection-popup-transition">
            <div className="evidence-mapping__popup-heading">
              <Popover.Title className="evidence-mapping__popup-title status-lamp">分类待核查</Popover.Title>
              <Popover.Close type="button" className="analysis-button" aria-label="关闭分类说明">×</Popover.Close>
            </div>
            <Popover.Description className="evidence-mapping__reason">
              {reason || '分类信息不足，当前无法确认参考菌属。'}
            </Popover.Description>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  </span>;
}

export default function EvidenceMappingAction({ status, genusName, reason, className = '', ...link }) {
  const root = `evidence-mapping${className ? ` ${className}` : ''}`;
  if (status === 'mapped') {
    return <span className={root} data-mapping-status="mapped">
      <EvidenceLink {...link} className={action} title={genusName ? `GMrepo 属级参考 · ${genusName}` : undefined}>查看属级参考</EvidenceLink>
    </span>;
  }
  if (status === 'no_reference_match') {
    return <span className={root} data-mapping-status="no_reference_match">
      <button type="button" className={action} disabled title={reason}>暂无对应</button>
    </span>;
  }
  if (['needs_review', 'unresolved', 'ambiguous', 'crosswalk_unavailable'].includes(status)) {
    return <ReviewReasonPopover className={root} reason={reason} />;
  }
  const label = status === 'loading' ? '核查中…' : status === 'pending' ? '等待核查' : '暂不可核查';
  return <span className={`${root} evidence-mapping__neutral`} title={reason}>{label}</span>;
}
