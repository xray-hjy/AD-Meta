import { lazy } from 'react';
import { FUNCTION_CHART_DEFINITIONS } from '../../modules/function/chartDefinitions';
import { createSpeciesChartDefinitions } from '../../modules/species/chartDefinitions';
import { RANKED_DISPLAY_MAX } from '../session/selection/rankedDisplay';
import { getAnalysisDataForFeatureKind } from './analysisDomains';
import { ALL_SCOPES, analysisPolicy, rangeControl } from './chartPolicy';

const BarChart = lazy(() => import('../abundance/BarChart'));

const speciesCharts = createSpeciesChartDefinitions(context => getAnalysisDataForFeatureKind(context.featureKind).label);

export const CHART_REGISTRY = {
  species: {
    navLabel: '丰度对比',
    navSubtitle: ({ featureLabel }) => `Top N ${featureLabel} AD vs NC`,
    title: ({ featureLabel }) => `Top N ${featureLabel}丰度对比`,
    subtitle: ({ featureLabel }) => `展示 AD / NC 组均值；横轴为${featureLabel}标签，可调整 Top N`,
    availableFor: ['taxonomy', 'ko'],
    component: BarChart,
    layout: 'compact',
    projection: 'abundance',
    analysisPolicy: analysisPolicy({
      scopes: ALL_SCOPES,
      controls: [{ ...rangeControl(({ featureLabel }) => `Top N ${featureLabel}`, 20, RANKED_DISPLAY_MAX), rankedDisplay: true }],
    }),
  },
  phylum: speciesCharts.phylum,
  koContribution: FUNCTION_CHART_DEFINITIONS.koContribution,
  boxplot: speciesCharts.boxplot,
  heatmap: speciesCharts.heatmap,
  detection: FUNCTION_CHART_DEFINITIONS.detection,
  differential_ko: FUNCTION_CHART_DEFINITIONS.differential_ko,
  sunburst: speciesCharts.sunburst,
  treemap: speciesCharts.treemap,
  sankey: speciesCharts.sankey,
  radialtree: speciesCharts.radialtree,
  pca: speciesCharts.pca,
  pcoa: speciesCharts.pcoa,
  ditingOverview: FUNCTION_CHART_DEFINITIONS.ditingOverview,
  ditingEffects: FUNCTION_CHART_DEFINITIONS.ditingEffects,
  ditingDistribution: FUNCTION_CHART_DEFINITIONS.ditingDistribution,
};

function resolveChartText(value, context) {
  return typeof value === 'function' ? value(context) : value;
}

function chartContext({
  featureKind = 'taxonomy',
  featureLabel = '物种',
  summary = null,
  chartData = null,
  topN = null,
  parameters = {},
} = {}) {
  return { featureKind, featureLabel, summary, chartData, topN, parameters };
}

export function resolveChartMeta(chartType, contextInput = {}) {
  if (!Object.hasOwn(CHART_REGISTRY, chartType)) return null;
  const chart = CHART_REGISTRY[chartType];

  const context = chartContext(contextInput);
  const policy = chart.analysisPolicy || analysisPolicy({ scopes: ALL_SCOPES });
  const controls = (policy.controls || []).map(control => ({
    ...control,
    label: resolveChartText(control.label, context),
  }));
  const resolvedPolicy = {
    ...policy,
    scope: { ...policy.scope },
    controls,
  };
  return {
    ...chart,
    key: chartType,
    label: resolveChartText(chart.navLabel, context),
    subtitle: resolveChartText(chart.navSubtitle, context),
    title: resolveChartText(chart.title || chart.navLabel, context),
    frameSubtitle: resolveChartText(chart.subtitle || chart.navSubtitle, context),
    controls,
    supportedScopes: resolvedPolicy.scope.allowed,
    scopeRequirement: resolvedPolicy.scope.requirement,
    analysisPolicy: resolvedPolicy,
  };
}

export function getAvailableCharts(featureKind = 'taxonomy', featureLabel = '物种', availableArtifacts) {
  const actualArtifacts = Array.isArray(availableArtifacts)
    ? new Set(availableArtifacts.map(key => (key === 'lda' ? 'differential_ko' : key)))
    : null;
  return Object.entries(CHART_REGISTRY)
    .filter(([key, chart]) => {
      if (!chart.availableFor.includes(featureKind)) return false;
      if (chart.availability === 'analysis_projection') return true;
      const requiredArtifact = chart.requiredArtifact || chart.dataKey || key;
      return actualArtifacts === null || actualArtifacts.has(requiredArtifact);
    })
    .map(([key]) => resolveChartMeta(key, { featureKind, featureLabel }));
}

export function getChartDefinition(chartType) {
  if (!Object.hasOwn(CHART_REGISTRY, chartType)) return null;
  const chart = CHART_REGISTRY[chartType];
  const policy = chart.analysisPolicy || analysisPolicy({ scopes: ALL_SCOPES });
  return {
    ...chart,
    supportedScopes: policy.scope.allowed,
    controls: policy.controls,
    scopeRequirement: policy.scope.requirement,
  };
}
