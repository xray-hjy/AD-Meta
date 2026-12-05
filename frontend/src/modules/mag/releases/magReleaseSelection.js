export function magReleaseSelection(releaseItems, release, provenance) {
  const currentRelease = releaseItems.find(item => item.isCurrent === true);
  const historicalReleaseCount = releaseItems.filter(item => item.isCurrent === false).length;
  const releaseRuns = releaseItems.map(item => {
    const published = new Date(item.createdAt);
    const needsDate = item.isCurrent === false && historicalReleaseCount > 1 && !Number.isNaN(published.getTime());
    return {
      key: item.key,
      name: item.name || (needsDate ? `MAG 分析 · ${published.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}` : 'MAG 分析'),
      versionStatus: item.isCurrent === true ? 'current' : item.isCurrent === false ? 'historical' : undefined,
    };
  });
  const selectedReleaseKey = release || provenance?.dataFingerprint || currentRelease?.key || '';
  const listedRun = releaseRuns.find(run => run.key === selectedReleaseKey);
  const activeRun = {
    key: selectedReleaseKey,
    name: listedRun?.name || 'MAG 分析',
    versionStatus: listedRun?.versionStatus || (release && currentRelease && release !== currentRelease.key ? 'historical' : undefined),
    sampleCount: provenance?.processing?.sampleCount ?? provenance?.sampleCount ?? 0,
  };
  if (selectedReleaseKey && !listedRun) {
    releaseRuns.push({ ...activeRun, selectorVisible: releaseRuns.length === 0 });
  }
  return { releaseRuns, activeRun: selectedReleaseKey ? activeRun : null };
}
