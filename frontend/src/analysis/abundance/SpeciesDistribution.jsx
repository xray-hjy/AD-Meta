import { lazy, Suspense, useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { EvidenceContext } from '../evidence-links/EvidenceLink';
import { analysisProjectionQueryOptions } from '../session/projections/useAnalysisProjection';
import { AD_NC_PALETTE_FIELD } from '../../shared/charts/palettes/adNcPalettes';

const DistributionDialog = lazy(() => import('../../modules/species/boxplot/BoxplotFacetDialog'));

// Reuse the boxplot projection and the single-species viewer. A peek must
// never replace a saved boxplot selection, ranking, or pending pool edit.
export default function SpeciesDistribution({ featureId, scope, palette }) {
  const { runKey, artifactKey } = useContext(EvidenceContext) || {};
  const [trigger, setTrigger] = useState(null);
  const open = Boolean(trigger);
  const query = useQuery({
    ...analysisProjectionQueryOptions(runKey, artifactKey, 'boxplot', {
      scope, topN: 1, parameters: {},
      selection: { mode: 'explicit', ranking: 'mean_abundance', limit: 1, featureIds: [String(featureId)] },
    }),
    enabled: Boolean(open && runKey && artifactKey),
  });
  if (!runKey || !artifactKey) return null;
  const payload = query.data?.payload;
  const item = payload?.items?.find(entry => String(entry.featureId) === String(featureId));
  const transforms = payload?.valueTransforms;
  const usable = item && transforms?.length && payload.series?.length;
  const failed = open && !query.isFetching && (query.isError || !usable);
  const groupCounts = query.data?.projection?.groupCounts;
  const sampleCount = query.data?.projection?.sampleCount;
  return <>
    <button className="abundance-focus__distribution" type="button"
      aria-haspopup="dialog" onClick={event => {
        if (failed) void query.refetch();
        else setTrigger(open ? null : event.currentTarget);
      }}>
      {failed ? '重试分布' : open && query.isPending ? '取消加载' : '查看分布'}
    </button>
    {failed && <span role="alert">当前范围无法获取该物种的分布。</span>}
    {open && usable && !query.isError && <Suspense fallback={<span role="status">正在打开分布图…</span>}>
      {createPortal(<DistributionDialog onClose={() => setTrigger(null)} standalone snapshot={{
        trigger, item, transforms, style: {},
        subtitle: `当前范围 · ${sampleCount} 个样本 · 物种 ID ${featureId}`,
        paletteControl: palette && { field: AD_NC_PALETTE_FIELD, value: palette.value },
        model: {
          available: [item], groupCounts, axisMode: 'independent', focus: false,
          activeTransform: transforms.find(transform => transform.key === 'raw') ?? transforms[0],
          series: payload.series.map(series => ({ ...series, label: series.group || series.label })),
        },
      }} />, document.body)}
    </Suspense>}
  </>;
}
