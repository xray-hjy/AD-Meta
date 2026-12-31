import BarComparisonView from '../../shared/charts/bars/BarComparisonView';
import SpeciesDistribution from './SpeciesDistribution';

import speciesName from './speciesName';
const lineage = {
  title: '完整分类',
  render: item => <details><summary>分类路径</summary>
    <div className="abundance-view__lineage">{item.fullName.split('|').join(' › ')}</div>
  </details>,
};

export default function AbundanceView({ model, relative, projection, scope, poolActions, taxonomy }) {
  const displayName = item => taxonomy ? speciesName(item.label) : item.label;
  const config = {
    key: taxonomy ? 'species-abundance' : 'function-abundance',
    defaultTransposed: true, preserveNonzero: true,
    ...(taxonomy ? { defaultPalette: 'okabe-ito' } : {}),
    ...(relative ? { suffix: '%' } : {}),
  };
  return <BarComparisonView model={model} groupCounts={projection?.groupCounts}
    displayName={displayName} extraColumn={taxonomy ? lineage : null}
    barStyleConfig={config} exportConfig={{ title: '导出图像', fileName: model.featureLabel + '-abundance-comparison', format: 'svg' }}
    renderDetails={(item, palette) => <>
      {taxonomy && scope && projection?.sampleCount >= 2 && <SpeciesDistribution
        key={JSON.stringify([item.id, scope])} featureId={item.id} scope={scope} palette={palette} />}
      {poolActions && !poolActions.pool.some(entry => String(entry.featureId) === String(item.id)) &&
        <button type="button" className="abundance-focus__distribution" disabled={poolActions.disabled}
          onClick={() => poolActions.add({ featureId: item.id, shortName: displayName(item), fullName: item.fullName })}>
          加入对象池
        </button>}
    </>} />;
}
