import { useId, useMemo, useState } from 'react';
import JointCatalogPicker from './JointCatalogPicker';
import JointLinkedSample from './JointLinkedSample';
import JointSampleDetectionStatus from './JointSampleDetectionStatus';
import { koSearchPlaceholder } from './jointAssociationModel';
import { CATALOG_SORT_OPTIONS, SAMPLE_SORT_OPTIONS, sampleCatalog, sampleDetectionFilter } from './jointSampleCatalog';
import useJointSampleFeatures from './useJointSampleFeatures';
import './joint-selection.css';

export default function JointPairPicker({ context, speciesId, koId, onPairChange, onJump, embedded = false, compact = false, fixedAxis,
  showRecommended = true, sortDirectories = false, linkedSample, onClearSampleLink }) {
  const fields = useId();
  const [onlyDetected, setOnlyDetected] = useState(false);
  const lookup = useJointSampleFeatures(context.runKey, linkedSample?.sampleCode);
  const features = lookup.data;
  const species = useMemo(() => sampleCatalog(context.species, features?.species, '物种', '相对丰度'),
    [context.species, features?.species]);
  const kos = useMemo(() => sampleCatalog(context.kos, features?.kos, 'KO', '标准化丰度'),
    [context.kos, features?.kos]);
  const filterActive = onlyDetected && Boolean(features);
  const validSpecies = species.all.some(item => item.value === speciesId) ? speciesId : '';
  const validKo = kos.all.some(item => item.value === koId) ? koId : '';
  const recommended = { speciesId: context.suggestedSpeciesIds?.[0], koId: context.suggestedKoIds?.[0] };
  const directorySorts = features ? SAMPLE_SORT_OPTIONS : CATALOG_SORT_OPTIONS;
  const catalogProps = {
    note: filterActive ? '仅显示该样本已检出对象' : undefined,
    filters: features ? [sampleDetectionFilter(onlyDetected)] : undefined,
    catalogStatus: features && <span>{linkedSample.sampleCode} · 该样本检出状态</span>,
    renderStatus: features ? entry => <JointSampleDetectionStatus detected={entry.detected} /> : undefined,
  };
  const selectEntry = (id, catalog, field) => {
    if (filterActive && !catalog.detected.some(entry => entry.value === id)) setOnlyDetected(false);
    onPairChange({ [field]: id });
  };

  return <section className={`joint-pair-picker${embedded ? ' joint-pair-picker--embedded' : ''}${compact ? ' joint-pair-picker--compact' : ''}`} aria-label="快捷选择配对">
    {linkedSample && <div className="joint-pair-picker__sample">
      <JointLinkedSample sample={linkedSample} />
      <label><input type="checkbox" checked={filterActive} disabled={!features}
        onChange={event => setOnlyDetected(event.target.checked)} />仅看该样本已检出</label>
      {!features && <span role="status">{lookup.isFetching ? '正在读取样本检出状态…' : '样本检出状态暂不可用'}</span>}
      {lookup.isError && <button type="button" className="analysis-button" onClick={() => lookup.refetch()}>重试检出状态</button>}
      <button type="button" className="analysis-button joint-pair-picker__unlink" onClick={onClearSampleLink}>解除样本联动</button>
    </div>}
    <div className="joint-pair-picker__input" data-anchor={fixedAxis === 'species' || undefined}>
      <label htmlFor={`${fields}-species`}>{fixedAxis === 'species' ? '起点物种' : compact ? '物种' : '快捷选择物种'}</label>
      <JointCatalogPicker {...catalogProps} id={`${fields}-species`} label="快捷选择物种" noun="物种" placeholder="输入物种名称或编号" displaySelectedLabel
        recommendedIds={context.suggestedSpeciesIds} entries={species.all} candidates={filterActive ? species.detected : species.all}
        directoryEntries={species.all} sortOptions={sortDirectories ? directorySorts.species : undefined} value={validSpecies}
        onChange={id => selectEntry(id, species, 'speciesId')} />
    </div>
    <div className="joint-pair-picker__input" data-anchor={fixedAxis === 'ko' || undefined}>
      <label htmlFor={`${fields}-ko`}>{fixedAxis === 'ko' ? '起点 KO' : compact ? 'KO' : '快捷选择 KO'}</label>
      <JointCatalogPicker {...catalogProps} id={`${fields}-ko`} label="快捷选择 KO" noun="KO" lookupLabel="筛选 KO" placeholder={koSearchPlaceholder(kos.all)}
        recommendedIds={context.suggestedKoIds} entries={kos.all} candidates={filterActive ? kos.detected : kos.all}
        directoryEntries={kos.all} sortOptions={sortDirectories ? directorySorts.ko : undefined} value={validKo}
        onChange={id => selectEntry(id, kos, 'koId')} />
    </div>
    {(showRecommended || onJump) && <div className="joint-pair-picker__actions">
      {showRecommended && recommended.speciesId && recommended.koId && <button type="button" className="analysis-button" onClick={() => onPairChange({
        speciesId: validSpecies || recommended.speciesId, koId: validKo || recommended.koId,
      })} disabled={Boolean(validSpecies && validKo)}>补齐推荐对象</button>}
      {onJump && <button type="button" className="analysis-button analysis-button--primary" disabled={!validSpecies || !validKo}
        onClick={onJump}>查看配对明细<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M8 3v9m-3.5-3.5L8 12l3.5-3.5" /></svg></button>}
    </div>}
  </section>;
}
