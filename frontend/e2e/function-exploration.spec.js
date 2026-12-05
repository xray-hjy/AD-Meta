import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { downloadImage } from './chartExports';

test('real DiTing zero results remain searchable and pathway KO links share sample evidence', async ({ page }) => {
  test.skip(!process.env.AD_META_E2E_DITING_ROOT, 'Needs isolated real DiTing source fixture');
  test.setTimeout(120000);
  const errors=[]; page.on('pageerror', e=>errors.push(e.message)); page.on('console',m=>{ if(['error','warning'].includes(m.type())) errors.push(m.text()); });
  await page.setViewportSize({width:1600,height:1100});
  await page.goto('/analysis/abundance?dataset=ad-nc-ko-abundance&chart=differential_ko');
  const disclosure = page.locator('details[aria-label="KO 与通路研究对象联动"]');
  await expect(disclosure).not.toHaveAttribute('open');
  let releaseStatistics;
  const statisticsGate = new Promise(resolve => { releaseStatistics = resolve; });
  await page.route('**/diting/exploration', async route => {
    await statisticsGate;
    await route.continue();
  }, { times: 1 });
  await disclosure.locator('summary').click();
  const panel=page.getByRole('region',{name:'KO 与通路研究对象联动'});
  try {
    await expect(panel.getByRole('group', { name: '功能对象筛选' })).toBeVisible();
    await expect(panel.getByRole('status')).toContainText('正在读取同一修订的 KO / 通路完整统计');
    await expect(panel.getByRole('button', { name: '下载功能证据' })).toHaveCount(0);
  } finally {
    releaseStatistics();
  }
  await expect(panel).toContainText('源对象 9537 项 · 检验 5948 项', { timeout: 60000 });
  await expect(panel).toContainText('通过 0 项');
  await panel.getByLabel('搜索功能对象').fill('K15864');
  await panel.getByRole('button',{name:'K15864',exact:true}).click();
  const evidence=panel.getByRole('region',{name:'功能对象样本证据'});
  const mapping = evidence.locator('details[aria-label="通路与 KO 映射"]');
  await expect(evidence).toContainText('未通过阈值或未纳入检验');
  await expect(evidence.getByRole('row',{name:/AD 122 1\/122/})).toBeVisible();
  await expect(evidence.getByRole('row',{name:/NC 63 1\/63/})).toBeVisible();
  await mapping.locator('summary').click();
  await evidence.getByRole('button',{name:'返回已核验关联通路'}).click();
  await expect(evidence.getByRole('row',{name:/AD 122 58\/122/})).toBeVisible();
  if (await mapping.getAttribute('open') === null) await mapping.locator('summary').click();
  await expect(evidence).toContainText('K00368 + K15864');
  await expect(evidence).toContainText('最大绝对差 0.0000');
  await panel.getByLabel('搜索功能对象').fill('');
  await evidence.scrollIntoViewIfNeeded(); await evidence.screenshot({path:test.info().outputPath('opt008-functional-desktop.png')});
  const svgFile=await downloadImage(page,'导出功能对象分布图','SVG',evidence);
  const svg=await readFile(await svgFile.path(),'utf8'); expect(svg).toContain('<svg');
  await panel.getByRole('button',{name:'下载功能证据',exact:true}).click();
  const download=page.waitForEvent('download');
  const downloads=page.getByRole('dialog',{name:'下载功能证据'});
  await downloads.getByRole('button',{name:'下载所选对象样本原值 CSV'}).click();
  const csv=await readFile(await(await download).path(),'utf8');expect(csv.trim().split('\r\n')).toHaveLength(186);
  await panel.getByRole('button',{name:'下载功能证据',exact:true}).click();
  const statsDownload=page.waitForEvent('download');await downloads.getByRole('button',{name:'下载本类全部统计 CSV'}).click();
  expect((await readFile(await(await statsDownload).path(),'utf8')).trim().split('\r\n')).toHaveLength(96);
  await evidence.getByRole('button',{name:'查看 K00368'}).click();
  await expect(evidence.getByRole('row',{name:/NC 63 41\/63/})).toBeVisible();
  const logTransform=evidence.getByRole('button',{name:'log10(x + 1)',exact:true});
  await logTransform.click();
  await expect(logTransform).toHaveAttribute('aria-pressed','true');
  await page.setViewportSize({width:390,height:844});await evidence.scrollIntoViewIfNeeded();
  await expect.poll(() => evidence.locator('canvas').first().evaluate(c => c.clientWidth)).toBeLessThan(350);
  await page.screenshot({path:test.info().outputPath('opt008-functional-mobile.png')});
  await expect(page.locator('vite-error-overlay')).toHaveCount(0);expect(errors).toEqual([]);
  await page.setViewportSize({width:1600,height:1100});
  await page.goto('/analysis/abundance?dataset=ad-nc-ko-abundance&chart=ditingOverview');
  await page.locator('details[aria-label="KO 与通路证据联动"] > summary').click();
  await expect(page.getByRole('region',{name:'KO 与通路研究对象联动'})).toContainText('源对象 95 项');
});
