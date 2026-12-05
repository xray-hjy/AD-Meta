import useDatasets from '../datasets/useDatasets';

export default function useGmrepoComparisonRestriction(datasetSlug, sourceRevision) {
  const checkVersion = datasetSlug === 'ad-nc-species' && Boolean(sourceRevision);
  const { data, loading, error } = useDatasets(checkVersion);
  if (!checkVersion) return '';

  const currentRevision = data.find(dataset => dataset.slug === datasetSlug)?.currentRevision;
  if (currentRevision) {
    return currentRevision === sourceRevision ? '' : '历史版本暂不支持多候选定量对照，仍可查看单个物种的属级参考。';
  }
  return loading && !error ? '正在核对物种数据版本…' : '暂时无法确认当前物种数据版本。';
}
