import { lazy } from 'react';
import { ALL_SCOPES, COMPARISON_SCOPES, analysisPolicy, rangeControl, rankedControl, selectControl } from '../../analysis/catalog/chartPolicy';
import { RANKED_DISPLAY_MAX } from '../../analysis/session/selection/rankedDisplay';

const PhylumChart = lazy(() => import('./abundance/phylum/PhylumChart'));
const BoxPlot = lazy(() => import('./boxplot/BoxPlot'));
const Heatmap = lazy(() => import('./differential-heatmap/Heatmap'));
const TaxonomyChart = lazy(() => import('./taxonomy/TaxonomyChart'));
const PCAPlot = lazy(() => import('./ordination/PCAPlot'));
const PCoAPlot = lazy(() => import('./ordination/PCoAPlot'));

const TAXONOMY_GROUP = {
  key: 'taxonomyHierarchy',
  label: '分类层级图',
  subtitle: '旭日图、矩形树图、桑基图、放射树图',
};

const DISTRIBUTION_SCOPES = ['cohort', 'group', 'subset'];

function topNPresetControl(label, defaultValue, options, purpose = 'display') {
  return { ...rangeControl(label, defaultValue, Math.max(...options), purpose),
    min: purpose === 'feature_selection' ? 2 : 1, presets: options };
}

function ordinationControls(defaultPreset) {
  return [topNPresetControl('高丰度子集物种数', 50, [50, 100, 200, 500], 'feature_selection'),
    selectControl('filterPreset', '物种范围', defaultPreset, ['top_n', 'unfiltered', 'standard', 'inclusive', 'robust', 'custom'], 'ordination_filter'),
    { key: 'minimumRelativeAbundance', input: 'number', defaultValue: 0.0001, min: 0, max: 1 },
    { key: 'minimumPrevalence', input: 'number', defaultValue: 0.1, min: 0, max: 1 }];
}

function selectedValue(context, key, fallback) {
  if (key === 'topN') return context.topN ?? fallback;
  return context.parameters?.[key] ?? fallback;
}

function resolvedFeatureLabel(context) {
  return context.featureLabel || (context.featureKind === 'ko' ? 'KO' : '物种');
}

function resolvedFeatureCount(context) {
  return context.chartData?.featureCount
    || context.chartData?.speciesCount
    || context.summary?.totalFeatures
    || context.summary?.totalSpecies
    || 0;
}

export function createSpeciesChartDefinitions(resolvedAnalysisDataLabel) {
  return {
    phylum: {
      navLabel: '门级组成',
      navSubtitle: '各门相对丰度占比',
      title: '门级组成概览',
      subtitle: '种级输入按门汇总 · 完整展示 · 组均值与逐样本组成',
      availableFor: ['taxonomy'],
      component: PhylumChart,
      layout: 'fit',
      projection: 'composition',
      analysisPolicy: analysisPolicy({
        scopes: ALL_SCOPES,
        controls: [selectControl('mergeBelow', '合并低丰度项', 0, [
          { value: 0, label: '不合并（显示全部门）' },
          { value: 0.0001, label: '主动合并：样本平均相对丰度 <0.01%' },
          { value: 0.001, label: '主动合并：样本平均相对丰度 <0.1%' },
          { value: 0.01, label: '主动合并：样本平均相对丰度 <1%' },
        ])],
      }),
    },
    boxplot: {
      navLabel: '丰度箱线图',
      navSubtitle: ({ featureLabel }) => `${featureLabel}分布与离散程度`,
      title: '丰度箱线图',
      subtitle: ({ featureLabel }) => `比较目标${featureLabel}在 AD / NC 组内的分布、四分位数和离群点`,
      availableFor: ['taxonomy'],
      component: BoxPlot,
      layout: 'fit',
      projection: 'boxplot',
      analysisPolicy: analysisPolicy({
        scopes: DISTRIBUTION_SCOPES,
        minSamples: 2,
        controls: [{ ...rangeControl('Top N 物种', 30, RANKED_DISPLAY_MAX), rankedDisplay: true }],
        featureSelection: {
          defaultMode: 'ranked',
          ranking: 'mean_abundance',
          defaultLimit: 30,
          rankedLimits: [10, 20, 30, 50, 100, 200, 500],
          warningThreshold: 30,
          strongWarningThreshold: 100,
        },
        requirement: '至少 2 个样本；单组范围仅描述该组分布',
      }),
    },
    heatmap: {
      navLabel: '差异热图',
      navSubtitle: ({ featureLabel }) => `差异${featureLabel}聚类分析`,
      title: context => selectedValue(context, 'viewMode', 'differential') === 'exploratory' ? '探索性丰度热图' : '差异丰度热图',
      subtitle: context => {
        const q = selectedValue(context, 'qValueMax', 0.05);
        const log2fc = selectedValue(context, 'log2FcMinAbs', 1);
        if (selectedValue(context, 'viewMode', 'differential') === 'exploratory') return '探索性丰度查看：按明确排序规则选择物种，不代表通过显著性筛选；统计检验与显示变换分开记录';
        return `Mann-Whitney U、BH-FDR q<${q} 且 |log2FC|>${log2fc} 的差异${resolvedFeatureLabel(context)}；包含 AD、NC、合并聚类与差异视图`;
      },
      availableFor: ['taxonomy'],
      component: Heatmap,
      layout: 'document',
      projection: 'heatmap',
      analysisPolicy: analysisPolicy({
        scopes: COMPARISON_SCOPES,
        minSamples: 6,
        minPerGroup: 3,
        controls: [
          rankedControl(({ featureLabel }) => `${featureLabel}展示上限`, 50),
          selectControl('viewMode', '查看方式', 'differential', [{ value: 'differential', label: '差异分析结果' }, { value: 'exploratory', label: '探索性丰度热图（非显著性筛选）' }], 'display'),
          selectControl('qValueMax', 'FDR q 值上限', 0.05, [0.01, 0.05, 0.1]),
          selectControl('log2FcMinAbs', '|log2FC| 下限', 1, [0, 0.5, 1, 1.5, 2]),
          selectControl('prefilter', '检验前预筛', 'none', [{ value: 'none', label: '不预筛（保留当前默认）' }, { value: 'prevalence', label: '按合并样本中丰度 > 0 的比例' }, { value: 'abundance_prevalence', label: '按超过相对丰度阈值的样本比例' }]),
          selectControl('minimumPrevalence', '预筛最低样本比例', 0.1, [{ value: 0.05, label: '5%' }, { value: 0.1, label: '10%' }, { value: 0.2, label: '20%' }]),
          selectControl('detectionThreshold', '预筛相对丰度阈值', 0.0001, [{ value: 0, label: '严格 > 0' }, { value: 0.0001, label: '严格 > 0.01%' }, { value: 0.001, label: '严格 > 0.1%' }]),
          selectControl('explorationRanking', '探索排序', 'abundance', [{ value: 'abundance', label: '合并样本平均丰度' }, { value: 'variance', label: '合并样本丰度方差' }, { value: 'q_value', label: 'q 值从小到大（使用疾病标签）' }], 'display'),
          selectControl('visualTransform', '热图颜色值', 'log1p', [{ value: 'log1p', label: 'log10(存储丰度 + 1)（当前默认）' }, { value: 'relative', label: '原始丰度（相对丰度显示 %）' }, { value: 'log', label: 'log10(存储丰度 + 明确伪计数)' }, { value: 'zscore', label: '物种内对数 Z-score' }], 'display'),
          selectControl('visualPseudocount', '显示对数伪计数（存储单位）', 0.00001, [1e-8, 1e-6, 1e-5], 'display'),
          selectControl('clustering', '样本与物种排序', 'hierarchical', [{ value: 'hierarchical', label: '层次聚类（合并图可跨组混排）' }, { value: 'grouped', label: '按 AD / NC 分组，物种按选择排名' }], 'display'),
        ],
        requirement: '至少 3 个 AD 与 3 个 NC 样本',
        inference: { method: 'mann_whitney_bh_fdr', requiresComparison: true },
      }),
    },
    sunburst: {
      group: TAXONOMY_GROUP,
      navLabel: '旭日图',
      navSubtitle: '环形层级占比',
      title: '分类层级旭日图',
      subtitle: context => `${resolvedAnalysisDataLabel(context)}；门、纲、属、物种层级占比`,
      availableFor: ['taxonomy'],
      component: TaxonomyChart,
      dataKey: 'taxonomy',
      mode: 'sunburst',
      layout: 'special',
      projection: 'taxonomy',
      analysisPolicy: analysisPolicy({ scopes: ALL_SCOPES }),
    },
    treemap: {
      group: TAXONOMY_GROUP,
      navLabel: '矩形树图',
      navSubtitle: '矩形面积层级占比',
      title: '分类层级矩形树图',
      subtitle: context => `${resolvedAnalysisDataLabel(context)}；用面积呈现门、纲、属、物种层级占比`,
      availableFor: ['taxonomy'],
      component: TaxonomyChart,
      dataKey: 'taxonomy',
      mode: 'treemap',
      layout: 'special',
      projection: 'taxonomy',
      analysisPolicy: analysisPolicy({ scopes: ALL_SCOPES }),
    },
    sankey: {
      group: TAXONOMY_GROUP,
      navLabel: '桑基图',
      navSubtitle: '层级流向与占比',
      title: '分类层级桑基图',
      subtitle: context => `${resolvedAnalysisDataLabel(context)}；门、纲、属、物种层级流向与丰度权重；低丰度分类已合并为 Other`,
      availableFor: ['taxonomy'],
      component: TaxonomyChart,
      dataKey: 'taxonomy_sankey',
      mode: 'sankey',
      layout: 'special',
      projection: 'taxonomy_sankey',
      analysisPolicy: analysisPolicy({ scopes: ALL_SCOPES }),
    },
    radialtree: {
      group: TAXONOMY_GROUP,
      navLabel: '放射树图',
      navSubtitle: '层级关系与分支结构',
      title: '分类层级放射树图',
      subtitle: context => `${resolvedAnalysisDataLabel(context)}；展示门、纲、属、物种的放射状父子层级结构`,
      availableFor: ['taxonomy'],
      component: TaxonomyChart,
      dataKey: 'taxonomy',
      mode: 'radialtree',
      layout: 'special',
      projection: 'taxonomy',
      analysisPolicy: analysisPolicy({ scopes: ALL_SCOPES }),
    },
    pca: {
      navLabel: 'PCA',
      navSubtitle: '样本聚类趋势',
      title: '样本丰度结构 PCA',
      subtitle: context => {
        const featureLabel = resolvedFeatureLabel(context);
        return `当前筛选 ${resolvedFeatureCount(context)} 个${featureLabel}；子组成闭合、乘法零值替换与 CLR 转换后进行 PCA`;
      },
      availableFor: ['taxonomy'],
      component: PCAPlot,
      layout: 'special',
      projection: 'pca',
      prefetchPolicy: 'on_navigation',
      analysisPolicy: analysisPolicy({
        scopes: DISTRIBUTION_SCOPES,
        minSamples: 3,
        controls: ordinationControls('top_n'),
        requirement: '至少 3 个样本；按样本闭合后的平均相对丰度选取物种，零值替换并 CLR 变换',
        inference: { method: 'exploratory_ordination', ellipse: 'group_data_distribution_95' },
      }),
    },
    pcoa: {
      navLabel: 'PCoA',
      navSubtitle: 'Bray-Curtis 距离主坐标分析',
      title: 'β多样性 PCoA',
      subtitle: context => {
        const selection = context.chartData?.featureSelection;
        const selectedCount = selection?.selectedCount || resolvedFeatureCount(context);
        const sourceCount = selection?.sourceFeatureCount || context.summary?.totalFeatures || context.summary?.totalSpecies;
        const base = `样本内相对丰度 · Bray-Curtis · ${selectedCount || 0}/${sourceCount || 0} 个${resolvedFeatureLabel(context)}参与距离计算`;
        return `${base} · 组间检验与离散度结果见下方计算说明`;
      },
      availableFor: ['taxonomy'],
      component: PCoAPlot,
      layout: 'special',
      projection: 'pcoa',
      prefetchPolicy: 'on_navigation',
      analysisPolicy: analysisPolicy({
        scopes: DISTRIBUTION_SCOPES,
        minSamples: 3,
        controls: ordinationControls('standard'),
        requirement: '至少 3 个样本；过滤不使用 AD/NC 标签；两组均不少于 3 个样本时进行探索性 PERMANOVA 与正/负轴校正的 PERMDISP',
        inference: {
          method: 'permanova_with_permdisp',
          minPerGroup: 3,
          ellipse: 'group_data_distribution_95',
        },
      }),
    },
  };
}
