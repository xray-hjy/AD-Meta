import { useId } from 'react';
import { getAnalysisDataForFeatureKind } from '../catalog/analysisDomains';
import { useColorVision } from '../../shared/accessibility/ColorVisionContext';
import { Link } from 'react-router-dom';
import { ReferenceLink } from '../evidence-links/EvidenceLink';
import AnalysisRunSelect from '../session/runs/AnalysisRunSelect';
import BrandMark from '../../shared/brand/BrandMark';
import SidebarToggle from '../../shared/layout/SidebarToggle';
import { useSidebar } from '../../shared/layout/SidebarContext';
import LoadingState from '../../shared/ui/feedback/LoadingState';
import WorkspaceJump from './WorkspaceJump';

export default function TopBar({
  featureKind,
  navigation,
  summary,
  workspaceSubtitle = '群落物种与功能分析',
  cohortName = 'AD/NC 队列',
  runs = [],
  runsLoading = false,
  runsError = null,
  resultsLoading = false,
  resultError = null,
  resultUnavailable = false,
  activeRun,
  activeArtifact,
  displayedSampleCount,
  onRunChange,
}) {
  const mobile = useSidebar()?.mobile;
  const actionsId = useId();
  const { colorBlindFriendly, setColorBlindFriendly } = useColorVision();
  const currentAnalysisData = getAnalysisDataForFeatureKind(featureKind);
  const failed = Boolean(runsError || resultError);
  const loading = !failed && (runsLoading || resultsLoading || (activeRun && !summary && !resultUnavailable));
  let sampleScope = '样本范围加载中';
  let resultStatus = '正在加载';
  if (runsError) {
    sampleScope = '样本范围加载失败';
    resultStatus = '加载失败';
  } else if (!runsLoading && !activeRun) {
    sampleScope = '尚未登记分析运行';
    resultStatus = '配置未完成';
  } else if (activeRun && !summary) {
    sampleScope = '数据摘要加载中';
  } else if (activeRun && summary) {
    sampleScope = displayedSampleCount != null
      ? `版本 ${activeRun.sampleCount} 样本 · 本图 ${displayedSampleCount}`
      : `运行 ${activeRun.sampleCount} 样本 · 当前结果覆盖 ${activeArtifact?.sampleCount ?? summary.totalSamples}`;
    if (!resultsLoading) resultStatus = '结果已就绪';
  }

  if (resultError) {
    resultStatus = '结果加载失败';
    if (!summary) sampleScope = '样本范围暂不可用';
  } else if (!runsError && resultUnavailable && !loading) {
    resultStatus = '暂无可用结果';
    sampleScope = '样本范围暂不可用';
  }
  const ready = resultStatus === '结果已就绪';

  return (
    <header className="app-topbar">
      <div className="workspace-branding">
        <SidebarToggle />
        <Link className="workspace-brand-link brand-link" to="/" aria-label="AD-Meta 首页">
          <BrandMark />
          <span className="app-title brand-link__label">AD-Meta</span>
        </Link>
        <span className="workspace-branding__divider" aria-hidden="true" />
        <div className="workspace-branding__context">
          <span className="workspace-kicker">分析工作区</span>
          <span className="app-subtitle">{workspaceSubtitle}</span>
        </div>
        {navigation && <WorkspaceJump navigation={navigation} />}
      </div>
      <div className="topbar-context">
        <div className="topbar-product">
          <span className="topbar-product__cohort" title={cohortName}>{cohortName}</span>
          <span className="topbar-product__label">分析版本</span>
          <AnalysisRunSelect
            runs={runs}
            value={activeRun?.key || ''}
            onChange={onRunChange}
            disabled={runs.length === 0}
            placeholder={runsLoading ? '正在读取版本…' : runsError ? '版本读取失败' : '暂无版本'}
          />
        </div>
        <span className="topbar-status" role="status" data-state={failed ? 'error' : ready ? 'ready' : 'waiting'}>
          {loading ? <LoadingState variant="inline" message={resultStatus} /> : <><i aria-hidden="true" />{resultStatus}</>}
        </span>
        {mobile && <button type="button" className="topbar-home-link topbar-more" popoverTarget={actionsId}
          aria-label="更多工作区操作">更多 <span aria-hidden="true">⌄</span></button>}
        <div id={actionsId} className="topbar-actions" popover={mobile ? 'auto' : undefined}>
          <span
            className="topbar-context__scope"
            title={`${currentAnalysisData.label}，${currentAnalysisData.shape}`}
          >
            {mobile && <span className="topbar-cohort">{cohortName}</span>}
            {sampleScope}
          </span>
          <label
            className={`colorblind-toggle ${colorBlindFriendly ? 'colorblind-toggle--active' : ''}`}
            title="为所有图表开启斜纹、点阵等辅助纹理"
          >
            <input
              type="checkbox"
              checked={colorBlindFriendly}
              onChange={event => setColorBlindFriendly(event.target.checked)}
            />
            <span className="colorblind-toggle__track" aria-hidden="true">
              <span className="colorblind-toggle__thumb" />
            </span>
            <span className="colorblind-toggle__label">色盲友好</span>
          </label>
          <Link className="topbar-home-link" to="/">首页</Link>
          <ReferenceLink className="topbar-home-link">外部队列参考</ReferenceLink>
        </div>
      </div>
    </header>
  );
}
