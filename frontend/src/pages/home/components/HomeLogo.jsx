import top from '../../../shared/brand/assets/logo-parts/top.svg';
import bottom from '../../../shared/brand/assets/logo-parts/bottom.svg';
import core from '../../../shared/brand/assets/logo-parts/core.svg?raw';
import { HOME_COPY } from '../homeContent';

// All parts share one viewBox. The core uses presentation attributes so its
// lines can animate independently without leaking Illustrator's CSS classes.
export default function HomeLogo({ onReplay }) {
  const Tag = onReplay ? 'button' : 'span';
  return <Tag className="logo-replay" type={onReplay ? 'button' : undefined} onClick={onReplay} aria-label={onReplay ? HOME_COPY.brand.replayLogo : undefined}>
    <span className="logo-machine" aria-hidden="true">
      <span className="logo-part logo-part--bottom"><img src={bottom} width="505" height="685" alt="" /></span>
      <span className="logo-part logo-part--top"><img src={top} width="505" height="685" alt="" /></span>
      <span className="logo-part logo-part--core" dangerouslySetInnerHTML={{ __html: core }} />
    </span>
  </Tag>;
}
