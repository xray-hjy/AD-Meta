import ChartContextBar from '../../shared/charts/frame/ChartContextBar';

export default function JointPairScope({ data, children, extra }) {
  return <ChartContextBar inline summary={<>
    <strong>{data.sampleCount} 个配对样本</strong>
    <span>AD {data.groupCounts.AD} · NC {data.groupCounts.NC}</span>
    {extra}
  </>}>{children}</ChartContextBar>;
}
