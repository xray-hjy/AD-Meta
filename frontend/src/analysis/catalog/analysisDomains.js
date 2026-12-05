import { SPECIES_ANALYSIS_DOMAIN } from '../../modules/species/definition';
import { FUNCTION_ANALYSIS_DOMAIN } from '../../modules/function/definition';
import { JOINT_ANALYSIS_DOMAIN } from '../../modules/joint/definition';
import { MAG_ANALYSIS_DOMAIN } from '../../modules/mag/definition';

export const ANALYSIS_DOMAINS = [
  SPECIES_ANALYSIS_DOMAIN,
  FUNCTION_ANALYSIS_DOMAIN,
  JOINT_ANALYSIS_DOMAIN,
  MAG_ANALYSIS_DOMAIN,
];

export function getAnalysisDomainForFeatureKind(featureKind = 'taxonomy') {
  return ANALYSIS_DOMAINS.find(domain => domain.featureKinds.includes(featureKind))
    || ANALYSIS_DOMAINS[0];
}

export function getNavigationSections(featureKind = 'taxonomy') {
  return getAnalysisDomainForFeatureKind(featureKind).navigationSections;
}

export function getAnalysisDataForFeatureKind(featureKind = 'taxonomy') {
  return getAnalysisDomainForFeatureKind(featureKind).analysisData || {
    label: '分析数据',
    shape: '',
  };
}

export function getDatasetForDomain(datasets, domain) {
  if (!domain || domain.status !== 'available') return null;
  return datasets.find(dataset => domain.featureKinds.includes(dataset.featureKind)) || null;
}
