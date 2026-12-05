export const SPECIES_ANALYSIS_DOMAIN = {
  key: 'species',
  label: '群落物种',
  eyebrow: 'COMMUNITY TAXONOMY',
  description: '基于 Sample × Species 矩阵分析群落组成、物种差异、分类层级与样本结构。',
  featureKinds: ['taxonomy'],
  analysisData: {
    label: '物种丰度矩阵',
    shape: 'Sample × Species',
  },
  status: 'available',
  modules: [
    { label: '组成概览', status: 'available' },
    { label: '分布与差异', status: 'available' },
    { label: '分类层级', status: 'available' },
    { label: '样本结构', status: 'available' },
  ],
  navigationSections: [
    { key: 'composition', label: '组成概览', charts: ['species', 'phylum'] },
    { key: 'difference', label: '分布与差异', charts: ['boxplot', 'heatmap'] },
    { key: 'hierarchy', label: '分类层级', charts: ['taxonomyHierarchy'] },
    { key: 'ordination', label: '样本结构', charts: ['pca', 'pcoa'] },
  ],
};
