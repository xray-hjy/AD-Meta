import { Link, useParams, useSearchParams } from 'react-router-dom';
import { safeAnalysisReturn } from '../../analysis/evidence-links/EvidenceLink';
import useGmrepoComparisonRestriction from '../../analysis/evidence-links/useGmrepoComparisonRestriction';
import { referenceHref, referenceParams, subjectHref } from './referenceNavigation';
import BrandMark from '../../shared/brand/BrandMark';
import { useColorVision } from '../../shared/accessibility/ColorVisionContext';
import './catalog/gmrepo.css';
import './evaluation/evaluation.css';

export default function EvidenceHeader({ detail = false, comparison = false, returnTo, comparisonSubject }) {
  const [params] = useSearchParams();
  const { genusId } = useParams();
  const context = genusId && !params.has('subjectId') ? referenceParams(params, { subjectType: 'genus', subjectId: genusId }) : params;
  const archivedEvaluation = detail && context.get('evaluationId');
  const hasSubject = !!(archivedEvaluation || context.get('subjectId') || context.get('analysisGenus'));
  const subjectType = comparisonSubject?.subjectType || context.get('subjectType');
  const datasetSlug = comparisonSubject?.datasetSlug || context.get('datasetSlug') || 'ad-nc-species';
  const sourceRevision = comparisonSubject?.sourceRevision || context.get('sourceRevision');
  const restriction = useGmrepoComparisonRestriction(!subjectType || subjectType === 'species' ? datasetSlug : '', sourceRevision);
  const comparisonParams = new URLSearchParams([...context].filter(([key]) => ['revision', 'returnTo'].includes(key)));
  if (sourceRevision && (!subjectType || subjectType === 'species')) {
    comparisonParams.set('sourceRevision', sourceRevision);
    comparisonParams.set('datasetSlug', datasetSlug);
  }
  const { colorBlindFriendly, setColorBlindFriendly } = useColorVision();
  return <>
    <a className="gmrepo-skip" href="#gmrepo-content">跳转到参考资源</a>
    <header className="gmrepo-header evaluation-header app-topbar">
    <Link className="gmrepo-brand brand-link workspace-brand-link" to="/" aria-label="微脑智库首页"><BrandMark /><strong className="app-title">AD-Meta</strong></Link>
    <span className="evaluation-header-context">外部证据评估</span>
    <nav aria-label="外部证据导航">
      <Link className="topbar-home-link" to={referenceHref(context)} aria-current={!detail && !comparison ? 'page' : undefined}>参考资源</Link>
      <Link className="topbar-home-link" to={archivedEvaluation ? `/reference/gmrepo/evidence?${context}` : subjectHref(context)} aria-current={detail ? 'page' : undefined}>{hasSubject ? '对象评估' : '菌属检索'}</Link>
      {restriction ? <button type="button" className="topbar-home-link" disabled title={restriction} aria-description={restriction}>多候选对照</button>
        : <Link className="topbar-home-link" aria-current={comparison ? 'page' : undefined} to={`/reference/gmrepo/comparison${comparisonParams.size ? `?${comparisonParams}` : ''}`}>多候选对照</Link>}
      <Link className="topbar-home-link" to={safeAnalysisReturn(returnTo || params.get('returnTo'))}>返回主分析</Link>
    </nav>
    <label className={`colorblind-toggle gmrepo-color-control${colorBlindFriendly ? ' colorblind-toggle--active' : ''}`}><input type="checkbox" checked={colorBlindFriendly} onChange={e => setColorBlindFriendly(e.target.checked)} />
      <span className="colorblind-toggle__track" aria-hidden="true"><span className="colorblind-toggle__thumb" /></span><span>色盲友好</span></label>
  </header></>;
}
