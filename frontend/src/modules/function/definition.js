export const FUNCTION_ANALYSIS_DOMAIN = {
  key: 'function',
  label: '群落功能',
  eyebrow: 'COMMUNITY FUNCTION',
  description: '结合 KO 功能基因与 DiTing 通路指标，比较群落功能丰度、检出情况与组间效应。',
  featureKinds: ['ko'],
  analysisData: {
    label: 'KO 功能丰度矩阵',
    shape: 'Sample × KO',
  },
  status: 'available',
  modules: [
    { label: '功能概览', status: 'available' },
    { label: '检出与差异', status: 'available' },
    { label: '样本结构', status: 'planned' },
    { label: 'DiTing 通路', status: 'available' },
  ],
  navigationSections: [
    { key: 'ko', label: 'KO 功能', charts: ['species', 'koContribution', 'detection', 'differential_ko'] },
    { key: 'pathways', label: 'DiTing 通路', charts: ['ditingOverview', 'ditingEffects', 'ditingDistribution'] },
  ],
};
