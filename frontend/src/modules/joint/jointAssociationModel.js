import { csvFormatRows } from 'd3';
import { downloadBlob } from '../../shared/lib/download';

export const associationPairKey = row => JSON.stringify([row.speciesId, row.koId]);
export const passesAssociationTest = (value, threshold) => value != null && value <= threshold;
export const formatAssociationProbability = value => value == null ? '—' : Number(value.toPrecision(3)).toString();

export const JOINT_METRICS = [
  { id: 'overall', label: '当前样本', title: 'Spearman ρ', description: '将「分析范围」内的样本合在一起计算 Spearman ρ。' },
  { id: 'ad', label: 'AD 组内', title: 'AD 组 Spearman ρ', description: '仅用「分析范围」内的 AD 样本计算 Spearman ρ。' },
  { id: 'nc', label: 'NC 组内', title: 'NC 组 Spearman ρ', description: '仅用「分析范围」内的 NC 样本计算 Spearman ρ。' },
  { id: 'adjusted', label: '协变量调整', title: '调整后秩相关',
    description: '用协变量信息完整的样本，调整分组、年龄、性别和批次后计算秩相关。' },
  { id: 'groupDifference', label: '组间差值 Δρ', title: '组间相关差值 Δρ', extent: 2,
    description: 'AD 组 ρ 减去 NC 组 ρ。当前分析范围内两组都须能计算相关系数。' },
];

export function metricValue(record, key) {
  const value = record?.[key];
  return Number.isFinite(value) ? value : null;
}

export function metricCount(record, key) {
  if (metricValue(record, key) == null) return null;
  if (key === 'overall') return record.sampleCount;
  if (key === 'adjusted') return record.adjustedSampleCount;
  return record.groupCounts?.[key.toUpperCase()] ?? null;
}

export function formatCorrelation(value) {
  return value == null ? '—' : value.toFixed(3);
}

export function formatAbundance(value) {
  return Number.isFinite(value) ? Number(value.toPrecision(5)).toString() : '—';
}

export function catalogEntries(features, kind) {
  return features.map(feature => ({ key: feature.id, value: feature.id, label: feature.name || feature.id,
    detail: feature.name && feature.name !== feature.id ? feature.id : '', kind,
    ...(kind === '物种' && feature.name && { aliases: [feature.name.replaceAll(' ', '_')] }) }));
}

export function matchJointCatalog(entries, query) {
  const normalize = value => value.normalize('NFKC').toLocaleLowerCase().trim();
  const term = normalize(query);
  return term ? entries.filter(entry => [entry.value, entry.label, ...(entry.aliases || [])]
    .some(value => normalize(value).includes(term))) : entries;
}

export function koSearchPlaceholder(entries) {
  return entries.some(entry => entry.label !== entry.value || entry.aliases?.length) ? '输入 KO 编号或名称' : '输入 KO 编号（如 K03701）';
}

export function sourceLabel(context, axis) {
  const scale = context.sources?.[axis]?.abundanceScale;
  const label = axis === 'species' ? '物种' : 'KO';
  const units = { relative_abundance: '相对丰度（比例）', normalized_abundance: '标准化丰度', percent: '丰度（%）', counts: '计数' };
  return `${label}${units[scale] || '丰度'}`;
}

function spreadsheetValue(value) {
  return typeof value === 'string' && /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? `'${value}` : value;
}

export function downloadJointCsv(name, header, rows, context, sampleCodes) {
  const species = context.sources?.species;
  const ko = context.sources?.ko;
  const scope = {
    analysis_run: context.runKey, cohort: context.cohortKey,
    species_dataset: species?.datasetSlug, ko_dataset: ko?.datasetSlug,
    species_artifact: species?.artifactKey, ko_artifact: ko?.artifactKey,
    species_revision: species?.revision, ko_revision: ko?.revision,
    species_scale: species?.abundanceScale, ko_scale: ko?.abundanceScale,
    species_normalization: species?.normalization, ko_normalization: ko?.normalization,
    scope: sampleCodes.length ? sampleCodes.join('|') : 'all_paired_samples',
  };
  const table = [[...header, ...Object.keys(scope)], ...rows.map(row => [...row, ...Object.values(scope)])];
  const csv = csvFormatRows(table.map(row => row.map(spreadsheetValue)));
  downloadBlob(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }), `${name}.csv`);
}

export const JOINT_EFFECT_COLUMNS = JOINT_METRICS.map(({ id }) => id === 'groupDifference' ? 'ad_minus_nc_rho' : `${id}_rho`);

export function associationEffectValues(row) {
  return JOINT_METRICS.map(({ id }) => metricValue(row, id));
}
