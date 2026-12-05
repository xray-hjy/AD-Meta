import { lazy } from 'react';
import { ALL_SCOPES, COMPARISON_SCOPES, analysisPolicy, rankedControl, selectControl } from '../../analysis/catalog/chartPolicy';

const KoContributionChart = lazy(() => import('./ko/contribution/KoContributionChart'));
const DetectionHeatmap = lazy(() => import('./ko/detection/DetectionHeatmap'));
const KoLdaBarChart = lazy(() => import('./ko/differential/KoLdaBarChart'));
const DitingPathwayChart = lazy(() => import('./diting/DitingPathwayChart'));

export const FUNCTION_CHART_DEFINITIONS = {
  koContribution: {
    navLabel: '高丰度 KO',
    navSubtitle: 'Top KO 相对贡献',
    title: '高丰度 KO 相对贡献',
    subtitle: '各样本先转换为矩阵内相对贡献，再计算组均值并按共享排名展示 Top N；未展示 KO 不合并为 Other',
    availableFor: ['ko'],
    component: KoContributionChart,
    layout: 'fit',
    projection: 'ko_contribution',
    availability: 'analysis_projection',
    analysisPolicy: analysisPolicy({
      scopes: ALL_SCOPES,
      controls: [rankedControl('展示 KO 数量', 20, 100)],
    }),
  },
  detection: {
    navLabel: 'KO 检出率探索',
    navSubtitle: 'AD/NC 检出率与检出样本数',
    title: 'KO 检出率探索',
    subtitle: '组内检出人数 / 参与样本数；固定检出率色阶，多视图与对象池用于描述性比较',
    availableFor: ['ko'],
    component: DetectionHeatmap,
    layout: 'document',
    projection: 'detection',
    analysisPolicy: analysisPolicy({
      scopes: COMPARISON_SCOPES,
      minSamples: 6,
      minPerGroup: 3,
      controls: [rankedControl('KO 展示上限', 50)],
      requirement: '至少 3 个 AD 与 3 个 NC 样本',
    }),
  },
  differential_ko: {
    navLabel: 'KO 差异特征',
    navSubtitle: 'FDR 校正后的 KO 组间效应',
    title: 'KO 差异特征效应图',
    subtitle: '探索性 Mann-Whitney U + BH-FDR；rank-biserial 效应量，NC 富集向左，AD 富集向右',
    availableFor: ['ko'],
    component: KoLdaBarChart,
    dataKey: 'differential_ko',
    layout: 'fit',
    projection: 'differential_ko',
    analysisPolicy: analysisPolicy({
      scopes: COMPARISON_SCOPES,
      minSamples: 6,
      minPerGroup: 3,
      controls: [
        rankedControl('差异 KO 展示上限', 30, 100),
        selectControl('qValueMax', 'FDR q 值上限', 0.05, [0.01, 0.05, 0.1]),
        selectControl('prevalenceMin', '最低检出比例', 0.1, [0, 0.05, 0.1, 0.2, 0.3]),
      ],
      requirement: '至少 3 个 AD 与 3 个 NC 样本',
      inference: { method: 'mann_whitney_bh_fdr_rank_biserial', requiresComparison: true },
    }),
  },
  ditingOverview: {
    navLabel: '通路概览', navSubtitle: '检出比例散点 · 哑铃 · 聚类热图',
    title: 'DiTing 通路概览', subtitle: 'AD / NC 功能指标概况 · 点击通路查看统计摘要',
    availableFor: ['ko'], availability: 'analysis_projection', attachedSource: true,
    component: DitingPathwayChart, mode: 'overview', layout: 'special', prefetchPolicy: 'on_navigation',
  },
  ditingEffects: {
    navLabel: '组间效应', navSubtitle: '森林图 · 效应与显著性',
    title: 'DiTing 通路组间效应', subtitle: 'Cliff’s δ · 95% 置信区间 · AD / NC 未调整组间比较',
    availableFor: ['ko'], availability: 'analysis_projection', attachedSource: true,
    component: DitingPathwayChart, mode: 'effects', layout: 'special', prefetchPolicy: 'on_navigation',
  },
  ditingDistribution: {
    navLabel: '样本分布', navSubtitle: '雨云 · 小提琴 · 蜂群 · ECDF',
    title: 'DiTing 通路样本分布', subtitle: '选择通路，查看两组分布形状与每个样本的丰度',
    availableFor: ['ko'], availability: 'analysis_projection', attachedSource: true,
    component: DitingPathwayChart, mode: 'distribution', layout: 'special', prefetchPolicy: 'on_navigation',
  },
};
