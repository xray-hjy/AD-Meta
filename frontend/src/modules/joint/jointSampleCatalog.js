import { catalogEntries, formatAbundance } from './jointAssociationModel';

const DETECTION_OPTIONS = [{ value: 'detected', label: '已检出' }, { value: 'undetected', label: '未检出' }];
const CATALOG_SORTS = [
  { value: 'cohort', label: '全队列检出优先', compare: (a, b) => a.cohortRank - b.cohortRank },
  { value: 'id', label: '按编号', compare: (a, b) => a.value.localeCompare(b.value, 'zh-CN', { numeric: true }) },
];
const NAME_SORT = { value: 'name', label: '按名称', compare: (a, b) => a.label.localeCompare(b.label, 'en') };
const detectedFirst = (a, b) => Number(b.detected) - Number(a.detected);
const ABUNDANCE_SORTS = [
  { value: 'abundance-desc', label: '丰度从高到低', compare: (a, b) => detectedFirst(a, b) || b.abundance - a.abundance },
  { value: 'abundance-asc', label: '丰度从低到高', compare: (a, b) => detectedFirst(a, b) || a.abundance - b.abundance },
];

export const CATALOG_SORT_OPTIONS = { species: [...CATALOG_SORTS, NAME_SORT], ko: CATALOG_SORTS };
export const SAMPLE_SORT_OPTIONS = {
  species: [...ABUNDANCE_SORTS, ...CATALOG_SORT_OPTIONS.species],
  ko: [...ABUNDANCE_SORTS, ...CATALOG_SORT_OPTIONS.ko],
};

export function sampleDetectionFilter(onlyDetected) {
  return {
    id: 'sample-detection', label: '检出状态', options: DETECTION_OPTIONS,
    defaultValue: onlyDetected ? 'detected' : '',
    matches: (entry, status) => entry.detected === (status === 'detected'),
  };
}

export function sampleCatalog(features, detectedFeatures, kind, unit) {
  // The joint API orders each catalog by full-cohort detections, then by mean abundance.
  const entries = catalogEntries(features, kind).map((entry, cohortRank) => ({ ...entry, cohortRank }));
  if (!detectedFeatures) return { all: entries, detected: [] };
  const abundances = new Map(detectedFeatures.map(feature => [feature.id, feature.abundance]));
  const all = entries.map(entry => {
    const abundance = abundances.get(entry.value);
    if (abundance == null) return { ...entry, detected: false, abundance: 0 };
    return { ...entry, detected: true, abundance,
      detail: [entry.detail, `${unit} ${formatAbundance(abundance)}`].filter(Boolean).join(' · ') };
  });
  return { all, detected: all.filter(entry => entry.detected) };
}
