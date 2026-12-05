const ASSOCIATION_GROUP = { key: 'association', label: '物种–KO 关联', subtitle: '关联图形、排序与样本详情' };

export const JOINT_MATRIX_VIEWS = [
  { key: 'heatmap', routeKey: 'association-heatmap', label: '矩阵热图', subtitle: '对象池中的两两关联' },
  { key: 'dots', routeKey: 'association-dots', label: '关联点图', subtitle: '按关联强度排名' },
  { key: 'slope', routeKey: 'association-slope', label: 'AD / NC 相关性对照', subtitle: '相关系数分布与差值排名' },
];

const JOINT_MODULES = [
  { key: 'summary', label: '配对概览', subtitle: '物种与 KO 的样本排序' },
  ASSOCIATION_GROUP,
  { key: 'detection', label: '共同检出分布', subtitle: '按分组和批次查看检出组合' },
  { key: 'batch', label: '批次关联对照', subtitle: '比较批次内相关与逐批排除结果' },
  { key: 'evidence', label: '功能证据', subtitle: '查看 KO 的 MAG 携带与基因注释' },
  { key: 'cohorts', label: '队列覆盖', subtitle: '可用于联合分析的数据版本' },
];

export const JOINT_VIEWS = JOINT_MODULES.flatMap(view => view === ASSOCIATION_GROUP
  ? [...JOINT_MATRIX_VIEWS.map(({ key, routeKey, label, subtitle }) => ({
    key: routeKey, label, subtitle, group: ASSOCIATION_GROUP, matrixView: key,
  })), { key: 'association-tests', label: '配对显著性', subtitle: '分层置换与 FDR 校正', group: ASSOCIATION_GROUP }]
  : [view]);

export const JOINT_ANALYSIS_DOMAIN = {
  key: 'joint',
  label: '物种-功能联合',
  eyebrow: 'CROSS-DOMAIN ANALYSIS',
  description: '按样本配对查看物种与 KO 的丰度关联及功能证据。',
  featureKinds: ['joint'],
  route: '/analysis/abundance?domain=joint',
  status: 'available',
  analysisData: { label: '物种与 KO 配对矩阵', shape: '样本 × 物种 / KO' },
  modules: JOINT_MODULES.map(({ label }) => ({ label, status: 'available' })),
  navigationSections: [
    { key: 'joint-analysis', label: '联合分析', charts: ['summary', 'association', 'detection', 'batch'] },
    { key: 'joint-evidence', label: '证据与来源', charts: ['evidence', 'cohorts'] },
  ],
};
