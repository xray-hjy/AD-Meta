export const MAG_VIEWS = [
  { key: 'features', label: '丰度与候选列表', subtitle: '候选 MAG 的组均值、效应量与 FDR' },
  { key: 'distribution', label: '单 MAG 分布', subtitle: '单个 MAG 的组间分布与样本明细' },
  { key: 'heatmap', label: '样本丰度热图', subtitle: '筛选 MAG 的样本丰度与变化模式' },
  {
    key: 'taxonomy',
    label: 'MAG 分类',
    subtitle: 'GTDB 分类层级中的 MAG 数量与占比',
    capability: 'taxonomy',
    requirement: '当前数据版本需包含与代表 MAG 一一对应的 GTDB 分类表。',
  },
  {
    key: 'function',
    label: 'MAG 功能注释',
    subtitle: 'MAG 携带的 KO、CAZyme、ARG 与 BGC',
    capability: 'function',
    requirement: 'ARG、BGC 等结果按各自的来源和处理状态接入。',
  },
  {
    key: 'quality',
    label: 'MAG 质量',
    subtitle: 'CheckM2 完整度、污染率与组装质量',
    capability: 'quality',
    requirement: '当前数据版本需包含与代表 MAG 一一对应的 CheckM2 质量表。',
  },
  {
    key: 'lineage',
    label: '来源与去冗余',
    subtitle: 'dRep 代表关系、来源追溯与物种映射',
    capability: 'lineage',
    requirement: '当前数据版本需包含已核验的 dRep 成员及代表关系。',
  },
  { key: 'phylogeny', label: '系统发育树', subtitle: 'IQ-TREE 最终树与 MAG 叶节点', capability: 'phylogeny' },
  { key: 'mapping', label: '映射与丰度阈值', subtitle: '样本映射比例与阈值统计' },
];
export const SAMPLE_SCOPED_VIEWS = new Set(['features', 'distribution', 'heatmap', 'mapping']);
export const RESEARCH_VIEWS = new Set(['features', 'distribution', 'heatmap']);
export const MAG_RESULT_TITLES = {
  features: 'MAG 丰度对比', distribution: 'MAG 分布与证据', heatmap: 'MAG 样本丰度热图',
  taxonomy: '分类层级分布', quality: 'CheckM2 质量分布', mapping: '样本映射与阈值分布',
  lineage: '聚类大小分布', function: 'MAG 功能谱', phylogeny: '系统发育与研究证据',
};

export function viewsForCapabilities(capabilities) {
  return MAG_VIEWS.map(item => item.capability && !(item.capability === 'function' ? capabilities?.metabolism || capabilities?.arg || capabilities?.bgc : capabilities?.[item.capability])
    ? { ...item, status: 'planned' }
    : item);
}
