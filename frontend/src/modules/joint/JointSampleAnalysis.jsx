import { memo, useId, useMemo, useState } from 'react';
import StyledSelect from '../../shared/ui/selection/StyledSelect';
import { JOINT_VIEWS } from './definition';
import { koSearchPlaceholder } from './jointAssociationModel';
import JointCatalogPicker from './JointCatalogPicker';
import JointSampleDetectionStatus from './JointSampleDetectionStatus';
import { SAMPLE_SORT_OPTIONS, sampleCatalog, sampleDetectionFilter } from './jointSampleCatalog';
import useJointSampleFeatures from './useJointSampleFeatures';

const ANALYSIS_VIEWS = JOINT_VIEWS.filter(({ key }) => ['detection', 'batch', 'evidence', 'cohorts'].includes(key));
const renderDetectionStatus = entry => <JointSampleDetectionStatus detected={entry.detected} />;

const EMPTY_CATALOG = { all: [], detected: [] };

function JointSampleAnalysis({ context, sampleCode, onOpen }) {
  const fields = useId();
  const [expanded, setExpanded] = useState(false);
  const [view, setView] = useState('detection');
  const [onlyDetected, setOnlyDetected] = useState(true);
  const [speciesId, setSpeciesId] = useState('');
  const [koId, setKoId] = useState('');
  const needsKo = view !== 'cohorts';
  const needsPair = view === 'detection' || view === 'batch';
  const query = useJointSampleFeatures(context.runKey, sampleCode, expanded && needsKo);
  // Opening the chart or selecting a point does not require the full feature catalog.
  const detectedSpecies = query.data?.species;
  const detectedKos = query.data?.kos;
  const species = useMemo(() => detectedSpecies
    ? sampleCatalog(context.species, detectedSpecies, '物种', '相对丰度') : EMPTY_CATALOG,
    [context.species, detectedSpecies]);
  const kos = useMemo(() => detectedKos
    ? sampleCatalog(context.kos, detectedKos, 'KO', '标准化丰度') : EMPTY_CATALOG,
    [context.kos, detectedKos]);
  const filterActive = onlyDetected || !needsPair;
  const speciesCandidates = filterActive ? species.detected : species.all;
  const koCandidates = filterActive ? kos.detected : kos.all;
  const koEntries = needsPair ? kos.all : kos.detected;
  const selectedSpecies = species.all.find(item => item.value === speciesId);
  const selectedKo = koEntries.find(item => item.value === koId);
  const canOpen = !needsKo || (!query.isError && Boolean(selectedKo) && (!needsPair || Boolean(selectedSpecies)));
  const hasCandidates = koCandidates.length > 0 && (!needsPair || speciesCandidates.length > 0);
  const hint = needsPair ? '图表按当前分析范围统计。'
    : view === 'evidence' ? '选择该样本检出的 KO，在参考 MAG 目录中查找注释。'
      : '定位该样本所在批次，查看当前队列的样本构成。';
  const catalogNote = filterActive ? '仅显示该样本已检出对象' : '完整目录 · 按该样本标注检出状态';
  const catalogProps = {
    note: catalogNote, renderStatus: renderDetectionStatus,
    filters: needsPair ? [sampleDetectionFilter(onlyDetected)] : undefined,
    catalogStatus: <span>{sampleCode} · {needsPair ? '该样本检出状态' : '仅显示该样本已检出对象'}</span>,
  };
  const selectEntry = (id, catalog, setId) => {
    setId(id);
    if (!catalog.detected.some(entry => entry.value === id)) setOnlyDetected(false);
  };

  return <div className="joint-sample-analysis">
    <button type="button" className="analysis-button joint-sample-analysis__toggle" aria-expanded={expanded}
      aria-controls={fields} onClick={() => setExpanded(value => !value)}>用此样本继续分析</button>
    <div id={fields} className="joint-sample-analysis__panel" hidden={!expanded}>
      {needsPair && <div className="joint-sample-analysis__options">
        <label>
          <input type="checkbox" checked={onlyDetected} disabled={!query.data || query.isError}
            onChange={event => setOnlyDetected(event.target.checked)} />仅看该样本已检出
        </label>
        <p className="joint-aux-note">{hint}</p>
      </div>}
      <div className="joint-sample-analysis__fields">
        <div className="joint-sample-analysis__destination">
          <label htmlFor={`${fields}-view`}>同步到</label>
          <StyledSelect id={`${fields}-view`} value={view} onChange={event => setView(event.target.value)}>
            {ANALYSIS_VIEWS.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
          </StyledSelect>
        </div>
        {needsKo && query.data && !query.isError && (needsPair || hasCandidates) && <>
          {needsPair && <div className="joint-sample-analysis__object">
            <div className="joint-sample-analysis__object-label">
              <label htmlFor={`${fields}-species`}>物种（{speciesCandidates.length.toLocaleString('zh-CN')}）</label>
              {selectedSpecies && renderDetectionStatus(selectedSpecies)}
            </div>
            <JointCatalogPicker {...catalogProps} id={`${fields}-species`} label="选择物种" noun="物种" displaySelectedLabel
              entries={species.all} candidates={speciesCandidates} directoryEntries={species.all} sortOptions={SAMPLE_SORT_OPTIONS.species}
              value={speciesId} onChange={id => selectEntry(id, species, setSpeciesId)} placeholder="输入物种名称或编号" />
          </div>}
          <div className="joint-sample-analysis__object">
            <div className="joint-sample-analysis__object-label">
              <label htmlFor={`${fields}-ko`}>KO（{koCandidates.length.toLocaleString('zh-CN')}）</label>
              {selectedKo && renderDetectionStatus(selectedKo)}
            </div>
            <JointCatalogPicker {...catalogProps} id={`${fields}-ko`} label="选择 KO" noun="KO"
              entries={koEntries} candidates={koCandidates} directoryEntries={koEntries} sortOptions={SAMPLE_SORT_OPTIONS.ko}
              value={selectedKo?.value || ''} onChange={id => selectEntry(id, kos, setKoId)} placeholder={koSearchPlaceholder(koEntries)} />
          </div>
        </>}
        <button type="button" className="analysis-button analysis-button--primary" disabled={!canOpen}
          onClick={() => onOpen({ view, sampleCode, speciesId, koId })}>同步并打开</button>
      </div>
      {!needsPair && <p className="joint-aux-note">{hint}</p>}
      {expanded && needsKo && query.isPending && <p className="joint-aux-note" role="status">正在读取该样本的检出对象…</p>}
      {needsKo && query.data && !hasCandidates && <p className="joint-aux-note" role="status">
        {koCandidates.length ? '该样本没有检出物种。' : '该样本没有检出 KO。'}
        {needsPair && filterActive && '取消勾选后可从完整目录选择。'}
      </p>}
      {needsKo && query.isError && <div className="joint-aux-toolbar" role="alert">
        <span className="joint-aux-note">检出对象读取失败。</span>
        <button type="button" className="analysis-button" onClick={() => query.refetch()}>重试</button>
      </div>}
    </div>
  </div>;
}

export default memo(JointSampleAnalysis);
