import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'no-preference', hasTouch: true });

test('overview previews use the space on desktop and switch to a compact list on phones', async ({ page }) => {
  await page.goto('/analysis/abundance?dataset=ad-nc-species&chart=phylum');
  const gallery = page.getByRole('region', { name: '可视化总览' });
  const cards = gallery.getByRole('button');
  await expect(cards).toHaveCount(6);
  await expect(gallery.locator('.chart-view-gallery__preview > svg')).toHaveCount(6);
  for (const [width, height, columns] of [[2560, 1304, 3], [820, 1180, 2], [390, 844, 1], [320, 568, 1]]) {
    await page.setViewportSize({ width, height });
    const layout = await gallery.evaluate(el => {
      const boxes = [...el.children].map(child => child.getBoundingClientRect());
      const r = el.getBoundingClientRect();
      const rows = [...new Set(boxes.map(b => b.top))].map(y => boxes.filter(b => b.top === y));
      return {
        widths: rows.map(row => row.length),
        offset: Math.max(...rows.map(row => Math.abs(row[0].left + row.at(-1).right - r.left - r.right))),
        preview: el.querySelector('.chart-view-gallery__preview').clientHeight,
        overflow: el.scrollWidth - el.clientWidth,
        height: r.height,
      };
    });
    expect(layout.widths).toEqual(Array(6 / columns).fill(columns));
    expect(layout.offset).toBeLessThan(1);
    expect(layout.overflow).toBe(0);
    if (columns === 1) expect(layout.height).toBeLessThan(720);
    if (width === 2560) {
      expect(layout.preview).toBeGreaterThan(200);
      expect(layout.preview).toBeLessThanOrEqual(270);
      await expect(gallery).toBeInViewport({ ratio: 0.99 });
    }
  }
  await gallery.getByRole('button', { name: '分组条形图' }).press('Enter');
  await expect(gallery).toBeHidden();
  const tabs = page.locator('.chart-view-switch');
  await expect(tabs.getByRole('button', { name: '分组条形图' })).toBeFocused();
  for (const width of [390, 1440, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => tabs.evaluate(el => {
      const active = el.querySelector('[aria-pressed="true"]').getBoundingClientRect();
      const highlight = el.querySelector('.sliding-highlight').getBoundingClientRect();
      return Math.max(...['top', 'left', 'width', 'height'].map(key => Math.abs(active[key] - highlight[key])));
    })).toBeLessThan(1);
  }
  await tabs.getByRole('button', { name: '总览' }).click();
  await expect(gallery).toBeVisible();
  await gallery.getByRole('button', { name: '分布箱线图' }).click();
  await expect(page.locator('.boxplot-chart')).toBeVisible();
  await expect(page.getByRole('combobox', { name: '评估图中物种' })).toHaveCount(0);
  await expect(page.locator('.boxplot-settings')).not.toContainText('单物种');
});

test('the heatmap lookup shares a phone row with the advanced toggle even after expansion', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/analysis/abundance?dataset=ad-nc-species&chart=heatmap');
  const head = page.locator('.abundance-head');
  const toggle = head.getByRole('button', { name: /高级参数/ });
  // The lazy chart replaces its loading header. Measure the interactive one.
  await expect(page.locator('.heatmap-analysis')).toBeVisible();
  const lookup = head.getByRole('button', { name: '查找物种' });
  for (const expanded of [false, true]) {
    if (expanded) await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', String(expanded));
    await expect(lookup).toBeVisible();
    const search = await lookup.boundingBox();
    const advanced = await toggle.boundingBox();
    expect(Math.abs(search.y - advanced.y)).toBeLessThan(1);
    expect(search.x + search.width).toBeLessThanOrEqual(320);
    expect(await head.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  }
});
