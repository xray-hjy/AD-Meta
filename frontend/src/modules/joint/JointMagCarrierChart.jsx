import { useMemo, useRef } from 'react';
import BarComparisonView from '../../shared/charts/bars/BarComparisonView';
import { CATEGORY_SIZE } from '../../shared/charts/bars/groupedBarNativeOption';
import { escapeTooltipText } from '../../shared/lib/tooltipHtml';
import { jointImageExportMenu } from './jointImageExport';
import { formatMagQuality, shortCarrierLabel } from './jointMagCarriers';

const BAR_STYLE = {
  key: 'joint-evidence-carriers',
  singleColor: '#376b90',
  integerValues: true, foldable: true,
  allowGroupMarkers: false,
  allowLine: false,
  mapPreferences: preferences => ({ ...preferences, values: preferences.values ?? preferences.labels ?? false }),
};
const formatRank = rank => rank.toLocaleString('zh-CN');

function MagRankJump({ total, transposed, visible, onRange, onFocusIndex }) {
  const locate = event => {
    event.preventDefault();
    const rank = Number(new FormData(event.currentTarget).get('rank'));
    if (!Number.isInteger(rank) || rank < 1 || rank > total) return;
    onFocusIndex(rank - 1);
    const worldLength = total * CATEGORY_SIZE;
    const span = transposed ? visible.width : visible.height;
    const start = Math.max(0, Math.min((rank - 1) * CATEGORY_SIZE, worldLength - span));
    onRange(start, Math.min(worldLength, start + span));
  };
  return <form className="joint-rank-jump joint-mag-chart__jump" onSubmit={locate}>
    <label>名次<input className="analysis-field" name="rank" type="number" min="1" max={total} required
      placeholder={`1–${formatRank(total)}`} /></label>
    <button type="submit" className="analysis-button">定位</button>
  </form>;
}

export default function JointMagCarrierChart({ items, koId, revision, carrierId, onSelect }) {
  const chartRegion = useRef(null);
  const model = useMemo(() => ({
    title: '代表 MAG 注释基因数',
    featureLabel: '代表 MAG',
    items: items.map((row, index) => ({ id: row.magId, fullName: row.magId,
      label: `${formatRank(index + 1)}  ${shortCarrierLabel(row.magId)}`, values: { geneCount: row.geneCount } })),
    series: [{ key: 'geneCount', label: '注释基因数' }],
    axisName: '注释基因数',
    axisMax: Math.max(1, items[0].geneCount),
    axisMinInterval: 1,
    cornerRadius: 5,
    barWidth: 16,
    labelWeight: 400,
    onSelect,
    pointOptions: item => item.id === carrierId ? { itemStyle: { borderColor: '#946b26', borderWidth: 1.5 } } : {},
    tooltipFormatter(entry) {
      const point = Array.isArray(entry) ? entry[0] : entry;
      const row = items[point?.dataIndex];
      if (!row) return '';
      const lines = [
        row.magId,
        row.taxonomyName || 'GTDB 分类未登记',
        `第 ${formatRank(point.dataIndex + 1)} 名 · 注释基因数 ${row.geneCount}`,
        `完整度 ${formatMagQuality(row.completenessPercent)} · 污染度 ${formatMagQuality(row.contaminationPercent)}`,
      ];
      return `<div role="tooltip">${lines.map(escapeTooltipText).join('<br>')}</div>`;
    },
  }), [items, carrierId, onSelect]);
  const exportConfig = useMemo(() => ({
    ...jointImageExportMenu('导出 MAG 条形图', '导出当前可见名次。全部结果可下载 CSV。'),
    title: '导出图像', text: '导出图像', fileName: `joint-${koId}-mag-carriers`, format: 'svg',
    heading: `${koId} · 代表 MAG 注释基因数`, subheading: `MAG 发布 ${revision}`,
    visibleOnly: true,
  }), [koId, revision]);

  return <div className="joint-mag-chart" ref={chartRegion}>
    <BarComparisonView model={model} barStyleConfig={BAR_STYLE} exportConfig={exportConfig}
      actionLabel="查看基因注释" initialScale={items.length > 20 ? 1 : undefined} showDataTable={false}
      renderFooter={MagRankJump} footerProps={{ total: items.length }}
      onSelect={id => {
        const row = items.find(item => item.magId === id);
        if (row) onSelect(row, chartRegion.current?.querySelector('.zoomable-chart__viewport'));
      }} />
  </div>;
}
