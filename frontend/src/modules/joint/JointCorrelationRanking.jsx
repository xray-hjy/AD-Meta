import { useMemo } from 'react';
import CartesianEChart from '../../shared/charts/echarts/CartesianEChart';
import useEChartContainerResize from '../../shared/charts/echarts/useEChartContainerResize';
import EmptyState from '../../shared/ui/feedback/EmptyState';
import { associationPairKey } from './jointAssociationModel';
import { CORRELATION_RANK_HEADER_HEIGHT, CORRELATION_RANK_ROW_HEIGHT, correlationRankingHeaderOption,
  correlationRankingHeight, correlationRankingOption } from './jointCorrelationRanking';
import { jointImageExportMenu } from './jointImageExport';
import JointSlopeRowsViewport from './JointSlopeRowsViewport';
import './joint-correlation-ranking.css';

const SVG_RENDERER = { renderer: 'svg' };

export default function JointCorrelationRanking({ data, busy, locateTarget, onViewportChange,
  selectedSpecies, selectedKo, onPairChange, colors, background }) {
  const resize = useEChartContainerResize();
  const resizeHeader = useEChartContainerResize();
  const rows = useMemo(() => {
    const names = new Map(data.species.map(item => [item.id, item.name || item.id]));
    return data.cells.map((row, index) => {
      const speciesName = names.get(row.speciesId) || row.speciesId;
      return { ...row, speciesName, rank: data.offset + index + 1, key: associationPairKey(row), label: `${speciesName} × ${row.koId}` };
    });
  }, [data]);
  const selectedKey = associationPairKey({ speciesId: selectedSpecies, koId: selectedKo });
  const header = useMemo(() => correlationRankingHeaderOption(background), [background]);
  const option = useMemo(() => correlationRankingOption(rows, data.groupCounts, { background, colors, selectedKey, showHeader: false }),
    [rows, data.groupCounts, background, colors, selectedKey]);
  if (!rows.length) return <EmptyState message="当前名次区间暂无可绘制的配对。" />;

  const height = correlationRankingHeight(rows.length);
  return <JointSlopeRowsViewport data={data} busy={busy} locateTarget={locateTarget} onViewportChange={onViewportChange}
    headerHeight={CORRELATION_RANK_HEADER_HEIGHT} rowHeight={CORRELATION_RANK_ROW_HEIGHT}>
    <div className="joint-correlation-ranking__header" aria-hidden="true" inert>
      <CartesianEChart {...resizeHeader} option={header} opts={SVG_RENDERER} style={{ height: CORRELATION_RANK_HEADER_HEIGHT }} showDataTable={false} />
    </div>
    <CartesianEChart {...resize} option={option} opts={SVG_RENDERER} notMerge style={{ height: height - CORRELATION_RANK_HEADER_HEIGHT }}
      ariaLabel="按名次排列的 AD 与 NC 相关差值图"
      frameActions showDataTable={false} onEvents={{ click: ({ dataIndex, seriesIndex }) => {
        const row = rows[dataIndex];
        if (!busy && seriesIndex === 0 && row) onPairChange(row);
      } }} exportConfig={{ fileName: 'joint-association-difference-ranking', backgroundColor: background,
        buildOption: () => correlationRankingOption(rows, data.groupCounts, { background, colors, selectedKey }), minHeight: height, menu: {
          ...jointImageExportMenu('导出组间相关差值图', '导出当前名次区间的配对差值及两组 Spearman 相关系数。'),
          text: '导出图像', minimumSize: { height }, disabled: busy,
        } }} />
  </JointSlopeRowsViewport>;
}
