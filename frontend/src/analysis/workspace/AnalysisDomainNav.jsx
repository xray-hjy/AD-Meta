import {
  ANALYSIS_DOMAINS,
  getAnalysisDomainForFeatureKind,
  getDatasetForDomain,
} from '../catalog/analysisDomains';

export default function AnalysisDomainNav({
  datasets = [],
  featureKind = 'taxonomy',
  activeDomainKey,
  onDatasetChange,
  onDomainChange,
}) {
  const activeDomain = getAnalysisDomainForFeatureKind(featureKind);

  return (
    <div className="analysis-domain-list" role="group" aria-label="分析模块">
      {ANALYSIS_DOMAINS.map(domain => {
        const dataset = getDatasetForDomain(datasets, domain);
        const planned = domain.status === 'planned';
        const switchesWorkspace = Boolean(domain.route && onDomainChange);
        const disabled = planned || (!switchesWorkspace && !dataset);
        const active = (activeDomainKey || activeDomain.key) === domain.key;

        return (
          <button
            key={domain.key}
            type="button"
            data-domain={domain.key}
            className={`analysis-domain ${active ? 'analysis-domain--active' : ''}`}
            disabled={disabled}
            aria-disabled={disabled}
            aria-current={active ? 'page' : undefined}
            title={planned ? `${domain.label}：规划中` : active ? '跳到当前分析结果' : domain.description}
            onClick={() => {
              if (active) {
                const results = document.getElementById('analysis-results');
                results?.focus({ preventScroll: true });
                results?.scrollIntoView?.({ block: 'start' });
                return;
              }
              if (switchesWorkspace) onDomainChange(domain.key);
              else if (dataset) onDatasetChange(dataset.slug);
            }}
          >
            <span className="analysis-domain__mark" aria-hidden="true" />
            <span className="analysis-domain__body">
              <span className="analysis-domain__label">{domain.label}</span>
              <span className="analysis-domain__hint">
                {planned ? '规划中' : disabled ? '暂无数据' : active ? '当前分析域' : switchesWorkspace ? '切换分析域' : '切换数据域'}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
