import { useMemo, useState } from 'react';
import { useColorVision } from '../../shared/accessibility/ColorVisionContext';
import ChartStyleToolbar from '../../shared/charts/appearance/ChartStyleToolbar';
import useChartStylePreferences from '../../shared/charts/appearance/useChartStylePreferences';
import EmptyState from '../../shared/ui/feedback/EmptyState';
import SegmentedControl from '../../shared/ui/selection/SegmentedControl';
import JointCorrelationOverview from './JointCorrelationOverview';
import { CORRELATION_OVERVIEW_DEFAULTS, CORRELATION_OVERVIEW_FIELDS } from './jointCorrelationOverviewStyle';
import JointCorrelationRanking from './JointCorrelationRanking.jsx';
import { formatCorrelationBin } from './jointCorrelationBins';
import { JOINT_CHART_BACKGROUND_FIELD, JOINT_DOT_DEFAULTS, jointDotBackground, jointDotPalettes } from './jointDotStyle';
import { jointRankWindow } from './jointRankWindow';

export const CORRELATION_RANK_WINDOW = 100;

export default function JointCorrelationComparison({ scopeData, rankData, overview, view, onViewChange,
  activeBin, onSelectBin, onClearBin, rankingError, onRetryRanking, onViewportChange, onPairChange, onOpenPair, busy }) {
  const [locateTarget, setLocateTarget] = useState(null);
  const [focused, setFocused] = useState(null);
  const { colorBlindFriendly } = useColorVision();
  const preferences = useChartStylePreferences('joint-association-slope');
  const overviewPreferences = useChartStylePreferences('joint-correlation-overview');
  const overviewStyle = useMemo(() => ({ ...CORRELATION_OVERVIEW_DEFAULTS, ...overviewPreferences.values }),
    [overviewPreferences.values]);
  const style = { palette: 'auto', backgroundPaint: JOINT_DOT_DEFAULTS.backgroundPaint, ...preferences.values };
  const palettes = jointDotPalettes(colorBlindFriendly);
  const palette = palettes.find(option => option.value === style.palette) || palettes[0];
  const total = rankData?.estimableCount ?? activeBin?.count ?? scopeData.estimableCount;
  if (!scopeData.estimableCount) return <EmptyState message="当前样本范围内没有同时具备 AD 和 NC 相关系数的配对。请检查两个分组的样本覆盖和丰度变异。" />;

  const locate = rank => {
    if (!Number.isSafeInteger(rank) || rank < 1 || rank > total) return;
    const next = jointRankWindow({ offset: rank - Math.ceil(CORRELATION_RANK_WINDOW / 2), span: CORRELATION_RANK_WINDOW }, total);
    setLocateTarget({ rank });
    setFocused({ rank });
    onViewportChange(next.offset, next.span);
    onViewChange('ranking');
  };
  const locatedRow = !busy && rankData && focused?.rank && !focused.speciesId && rankData.cells[focused.rank - rankData.offset - 1];
  const selected = locatedRow || (focused?.speciesId ? focused : null);
  const selectedSpecies = rankData?.species.find(item => item.id === selected?.speciesId);
  const missingOverviewEndpoint = overview.error?.status === 404 && overview.error.message === 'Not Found';

  return <div className="joint-correlation-comparison" onKeyDown={event => {
    if (event.key === 'Escape' && focused && !event.defaultPrevented) setFocused(null);
  }}>
    <div className={`joint-correlation-comparison__toolbar${view === 'overview' ? ' chart-frame__action-strip--fill' : ''}`}>
      <SegmentedControl compact role="group" aria-label="相关性对照视图">
        <button type="button" aria-pressed={view === 'overview'} onClick={() => onViewChange('overview')}>相关分布</button>
        <button type="button" aria-pressed={view === 'ranking'} onClick={() => onViewChange('ranking')}>差值排名</button>
      </SegmentedControl>
      {view === 'overview' && <ChartStyleToolbar compact fields={CORRELATION_OVERVIEW_FIELDS} values={overviewStyle}
        onChange={overviewPreferences.update} onReset={overviewPreferences.reset} />}
      {view === 'ranking' && <ChartStyleToolbar compact fields={[
        { key: 'palette', label: '配色', type: 'palette', discrete: true, options: palettes }, JOINT_CHART_BACKGROUND_FIELD,
      ]} values={style} onChange={preferences.update} onReset={preferences.reset} />}
      {view === 'ranking' && <form className="joint-rank-jump joint-correlation-comparison__jump" onSubmit={event => {
        event.preventDefault();
        locate(Number(new FormData(event.currentTarget).get('rank')));
      }}>
        <label>{activeBin ? '格内名次' : '配对名次'}<input name="rank" type="number" className="analysis-field" inputMode="numeric" required min={1} max={total}
          placeholder={`1–${total.toLocaleString('zh-CN')}`} /></label>
        <button type="submit" className="analysis-button" disabled={busy || !rankData || !total || Boolean(rankingError)}>定位</button>
      </form>}
    </div>
    {activeBin && <div className="joint-correlation-comparison__bin" role="group" aria-label="当前色格筛选">
      <strong>当前色格 · {activeBin.count.toLocaleString('zh-CN')} 对</strong>
      <span>AD ρ {formatCorrelationBin(activeBin.adBin, activeBin.bins)}</span>
      <span>NC ρ {formatCorrelationBin(activeBin.ncBin, activeBin.bins)}</span>
      <button type="button" className="analysis-button" onClick={onClearBin}>清除色格筛选</button>
    </div>}
    {view === 'overview' ? overview.data ? <JointCorrelationOverview overview={overview.data} groups={scopeData.groupCounts}
      activeBin={activeBin} onSelectBin={onSelectBin} style={overviewStyle} /> : overview.isError ? <div className="joint-correlation-comparison__status" role="alert">
        <span>{missingOverviewEndpoint ? '当前后端版本缺少相关分布接口。后端更新后可重试。' : `相关系数分布加载失败。${overview.error.message}`}</span>
        <button type="button" className="analysis-button" onClick={() => overview.refetch()}>重试</button>
      </div> : <p className="joint-correlation-comparison__status" role="status">正在汇总两组相关系数…</p> : rankingError ?
      <div className="joint-correlation-comparison__status" role="alert">
        <span>当前色格的配对加载失败。{rankingError.message}</span>
        <button type="button" className="analysis-button" onClick={() => onRetryRanking()}>重试</button>
      </div> : !rankData ? <p className="joint-correlation-comparison__status" role="status">正在读取当前色格的配对…</p> : <>
      <div className="joint-correlation-comparison__status">
        <span>{activeBin ? '格内配对' : '配对'}按 |Δρ| 从大到小排列。可滚动浏览当前区间，或输入名次定位。</span>
        {selected && <div className="joint-correlation-comparison__selection" role="group" aria-label="当前高亮配对">
          <span>{selectedSpecies?.name || selected.speciesId} × {selected.koId}</span>
          <button type="button" className="analysis-button" onClick={() => onOpenPair(selected)}>查看样本明细</button>
          <button type="button" className="analysis-button" onClick={() => setFocused(null)}>取消高亮</button>
        </div>}
      </div>
      <JointCorrelationRanking data={rankData} busy={busy} locateTarget={locateTarget} onViewportChange={(offset, span) => {
        if (locatedRow) setFocused(locatedRow);
        onViewportChange(offset, span);
      }}
        selectedSpecies={selected?.speciesId} selectedKo={selected?.koId} onPairChange={row => {
          const alreadySelected = selected?.speciesId === row.speciesId && selected?.koId === row.koId;
          setFocused(alreadySelected ? null : row);
          if (!alreadySelected) onPairChange(row);
        }} colors={palette.colors} background={jointDotBackground(style)} />
    </>}
  </div>;
}
