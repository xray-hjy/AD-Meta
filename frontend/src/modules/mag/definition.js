export const MAG_ANALYSIS_DOMAIN = {
  key: 'mag',
  label: 'MAG 解析',
  eyebrow: 'GENOME-RESOLVED METAGENOMICS',
  description: '在同一来源队列中，根据原文件导入的分析记录查看 MAG 丰度、分类、质量、去冗余、ARG、BGC 与系统发育结果。',
  featureKinds: ['mag'],
  analysisData: {
    label: 'MAG 相对丰度矩阵',
    shape: 'Sample × MAG',
  },
  route: '/analysis/mag',
  status: 'available',
  modules: [
    { label: '丰度分析', status: 'available' },
    { label: 'MAG 分类', status: 'available' },
    { label: 'ARG / BGC', status: 'available' },
    { label: 'MAG 质量', status: 'available' },
    { label: '来源与去冗余', status: 'available' },
    { label: '系统发育树', status: 'available' },
    { label: '独立外部队列验证', status: 'planned' },
    { label: '技术质控', status: 'available' },
  ],
  navigationSections: [
    { key: 'abundance', label: '丰度分析', charts: ['features', 'distribution', 'heatmap'] },
    { key: 'annotation', label: '注释解析', charts: ['taxonomy', 'function'] },
    { key: 'quality', label: '质量与来源', charts: ['quality', 'lineage', 'phylogeny'] },
    { key: 'qc', label: '技术质控', charts: ['mapping'] },
  ],
};
