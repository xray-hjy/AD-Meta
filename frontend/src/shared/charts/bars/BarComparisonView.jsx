import { useContext, useState } from 'react';
import { ChartFrameFooterContext } from '../frame/ChartFrameActionsContext';
import ZoomableGroupedBarChart from './ZoomableGroupedBarChart';
import ClientDataTable from '../../data-display/ClientDataTable';
import SegmentedControl from '../../ui/selection/SegmentedControl';
import './bar-comparison.css';

const quietLabels = stored => ({ values: false, precision: '2', ...stored });
const itemLabel = item => item.label;

function Readout({ model, index, select, groupCounts, palette, table, onView, displayName, renderDetails, actionLabel, onSelect }) {
  const item = model.items[index];
  const label = model.featureLabel;
  return <div className="abundance-focus" aria-label={"当前" + label} role="group">
    <div className="abundance-focus__item" aria-live="polite" aria-atomic="true">
      <div className="abundance-focus__name">
        <strong title={item.fullName}>{displayName(item)}</strong>
        <small>
          {renderDetails?.(item, palette)}
          {actionLabel && onSelect && <button type="button" className="abundance-focus__distribution"
            onClick={() => onSelect(item.id)}>{actionLabel}</button>}
          {String(item.id) !== displayName(item) && <span className="abundance-focus__id" title={String(item.id)}>ID {item.id}{(table || !actionLabel) && ' · '}</span>}
          {table ? '点击名称返回图表' : actionLabel ? null : '点击图中' + label + '查看读数'}
        </small>
      </div>
      {model.items.length > 1 && <div className="abundance-focus__step">
        <button type="button" aria-label={"上一个" + label} disabled={!index} onClick={() => select(model.items[index - 1].id)}>‹</button>
        <span>{index + 1} / {model.items.length}</span>
        <button type="button" aria-label={"下一个" + label} disabled={index === model.items.length - 1}
          onClick={() => select(model.items[index + 1].id)}>›</button>
      </div>}
      {model.series.map(series => {
        const value = item.values[series.key];
        if (model.overlapSeries && value == null) return null;
        const count = groupCounts?.[series.group || series.key];
        return <div className="abundance-focus__value" key={series.key}>
          <span><i style={{ backgroundColor: series.color }} />{series.label}{count != null && ` · n=${count}`}</span>
          <strong>{value == null ? '—' : model.formatValue?.(value) ?? value}</strong>
        </div>;
      })}
    </div>
    {onView && <SegmentedControl role="group" aria-label={model.axisName?.includes("丰度") ? "丰度展示方式" : "图表展示方式"} className="abundance-view__tabs">
      <button type="button" aria-pressed={!table} onClick={() => onView(false)}>
        <svg aria-hidden="true" viewBox="0 0 16 16"><path d="M2 14V7m5 7V2m5 12V5" /></svg>图表
      </button>
      <button type="button" aria-pressed={table} onClick={() => onView(true)}>
        <svg aria-hidden="true" viewBox="0 0 16 16"><path d="M1 2h14v12H1zM1 6h14M1 10h14M6 6v8" /></svg>数据表
      </button>
    </SegmentedControl>}
  </div>;
}

export default function BarComparisonView({ model, groupCounts, displayName = itemLabel, renderDetails, extraColumn,
  onSelect, actionLabel, barStyleConfig, showDataTable = true, initialScale, ...props }) {
  const { featureLabel, tableFormatValue, nameColumn } = model;
  const { scale = 1, suffix } = barStyleConfig;
  const [narrow] = useState(() => window.matchMedia?.('(max-width: 560px)').matches);
  const [focusId, setFocusId] = useState(null);
  const [table, setTable] = useState(false);
  const footerTarget = useContext(ChartFrameFooterContext);
  const [zoomTarget, setZoomTarget] = useState(null);
  const index = Math.max(0, model.items.findIndex(item => item.id === focusId));
  if (!model.items.length) return null;
  const selectedId = model.items[index].id;
  const rowLabel = item => extraColumn ? displayName(item) : item.fullName || displayName(item);
  const showId = table && model.items.some(item => String(item.id) !== rowLabel(item));
  return <div className="chart-plain abundance-view" data-table={table} data-chart={barStyleConfig.key}>
    <ZoomableGroupedBarChart {...props} model={model} selectedId={selectedId}
      onSelect={id => { setFocusId(id); onSelect?.(id); }}
      barStyleConfig={{ mapPreferences: quietLabels, ...barStyleConfig }}
      footerProps={{ ...props.footerProps, onFocusIndex: i => setFocusId(model.items[i]?.id) }}
      toolbarTarget={table ? zoomTarget : footerTarget || zoomTarget} alignedRange showDataTable={false}
      initialScale={initialScale ?? (narrow && model.items.length > 6 ? 1 : undefined)}
      renderReadout={(styled, palette) => <Readout model={styled} index={index} select={setFocusId} groupCounts={groupCounts}
        displayName={displayName} palette={palette} renderDetails={renderDetails} actionLabel={actionLabel} onSelect={onSelect}
        table={table} onView={showDataTable ? setTable : null} />} />
    <div className="abundance-view__bar" hidden={table}>
      <span>{narrow ? '拖动选区浏览' + featureLabel + '，拖动两端调整范围' : '在全局预览中滚轮缩放、拖动定位'}</span>
      <div className="abundance-view__zoom" ref={setZoomTarget} />
    </div>
    {table && <ClientDataTable ariaLabel={featureLabel + "图表原始数据，只读"} rows={model.items}
      renderRow={item => <tr key={item.id} data-current={item.id === selectedId}>
        {showId && <td>{item.id}</td>}<td><button type="button" className="abundance-view__link"
          onClick={() => { setFocusId(item.id); setTable(false); }}>{rowLabel(item)}</button></td>
        {model.series.map(series => {
          const value = item.values[series.key];
          return <td key={series.key}>{value == null ? '—' : tableFormatValue?.(value * scale) ?? value * scale}</td>;
        })}
        {extraColumn && <td>{extraColumn.render(item)}</td>}
      </tr>}>
      <thead><tr>{showId && <th>{featureLabel} ID</th>}<th>{showId ? nameColumn || featureLabel + '名称' : featureLabel}</th>
        {model.series.map(series => <th key={series.key}>{series.label}{suffix && '（' + suffix + '）'}</th>)}
        {extraColumn && <th>{extraColumn.title}</th>}</tr></thead>
    </ClientDataTable>}
  </div>;
}
