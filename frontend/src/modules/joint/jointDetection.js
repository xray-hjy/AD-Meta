export const DETECTION_STATES = [
  { key: 'both', label: '共同检出' }, { key: 'speciesOnly', label: '仅物种' },
  { key: 'koOnly', label: '仅 KO' }, { key: 'neither', label: '均未检出' },
];

export const DETECTION_GROUPINGS = [
  { value: 'group', label: '按 AD / NC' }, { value: 'batch', label: '按批次' },
  { value: 'batchGroup', label: '批次 × 分组' },
];

export const detectionBatchLabel = batch => batch == null ? '批次未登记' : `批次 ${batch}`;
export const detectionPercent = (count, total) => total ? 100 * count / total : null;
export const formatDetectionPercent = (count, total) => total ? `${detectionPercent(count, total).toFixed(1)}%` : '—';

export function detectionStatus(point) {
  const { speciesValue, koValue } = point;
  return speciesValue > 0 ? (koValue > 0 ? 'both' : 'speciesOnly') : koValue > 0 ? 'koOnly' : 'neither';
}

export function detectionRows(points, grouping) {
  const strata = new Map();
  for (const point of points) {
    const batch = grouping === 'group' ? null : point.batch ?? null;
    const group = grouping === 'batch' ? null : point.group;
    const id = JSON.stringify([batch, group]);
    if (!strata.has(id)) {
      const label = grouping === 'group' ? group : [detectionBatchLabel(batch), group].filter(Boolean).join(' · ');
      strata.set(id, { id, label, batch, group, points: [], counts: { both: 0, speciesOnly: 0, koOnly: 0, neither: 0 } });
    }
    const row = strata.get(id);
    row.points.push(point);
    row.counts[detectionStatus(point)] += 1;
  }
  return [...strata.values()].sort((a, b) => a.label.localeCompare(b.label, 'zh', { numeric: true }));
}
