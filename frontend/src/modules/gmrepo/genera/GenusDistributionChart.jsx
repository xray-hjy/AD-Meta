import { useMemo } from 'react';
import { COLORBLIND_GROUP_COLORS, GROUP_COLORS } from '../../../shared/charts/palettes/groupPalette';
import { useColorVision } from '../../../shared/accessibility/ColorVisionContext';
import GmrepoCartesianChart from '../charts/GmrepoCartesianChart';
import { distributionChartOption } from './distributionChartOption';

export default function GenusDistributionChart({ data, transform }) {
  const { colorBlindFriendly } = useColorVision();
  const colors = colorBlindFriendly ? COLORBLIND_GROUP_COLORS : GROUP_COLORS;
  const option = useMemo(() => distributionChartOption(data, transform, colors), [data, transform, colors]);
  return <GmrepoCartesianChart option={option} title={`${data.cohort} ${data.genus.name} AD/NC 菌属丰度分布`} height={380} />;
}
