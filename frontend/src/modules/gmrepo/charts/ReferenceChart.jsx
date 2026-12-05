import { useMemo } from 'react';
import { COLORBLIND_GROUP_COLORS, GROUP_COLORS } from '../../../shared/charts/palettes/groupPalette';
import { useColorVision } from '../../../shared/accessibility/ColorVisionContext';
import { DECISION_CHART_HEIGHT, referenceChartOption } from './referenceChartOptions';
import GmrepoCartesianChart from './GmrepoCartesianChart';

export default function ReferenceChart({ kind, data, title }) {
  const { colorBlindFriendly } = useColorVision();
  const colors = colorBlindFriendly ? COLORBLIND_GROUP_COLORS : GROUP_COLORS;
  const option = useMemo(() => referenceChartOption(kind, data, colors), [kind, data, colors]);
  const empty = kind === 'cohorts' ? !data.counts.plotReadyRuns : kind === 'resolution' && !data.resolution.length;
  if (empty) return <p className="gmrepo-chart-empty">{kind === 'cohorts' ? '当前范围内有 0 个 Run 可用于 AD/NC 属级图表。' : '当前范围暂无可计算待解析比例的完整 profile。'}</p>;
  const height = kind === 'decisions' ? DECISION_CHART_HEIGHT
    : kind === 'cohorts' ? Math.max(178, data.cohorts.filter(c => c.plotReadyRuns).length * 25 + 76)
      : Math.max(148, data.resolution.length * 24 + 53);
  return <GmrepoCartesianChart option={option} title={title} height={height} />;
}
