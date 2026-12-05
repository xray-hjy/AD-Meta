export async function openImageExport(page, label, scope = page) {
  await scope.getByRole('button', { name: label, exact: true }).click();
  return page.getByRole('dialog', { name: '图像导出设置', exact: true });
}

export async function downloadImage(page, label, format = 'SVG', scope = page) {
  const panel = await openImageExport(page, label, scope);
  await panel.getByRole('group', { name: '图像格式' }).getByRole('button', { name: new RegExp(`^${format} `) }).click();
  const event = page.waitForEvent('download');
  await panel.getByRole('button', { name: `下载 ${format} 图像`, exact: true }).click();
  return event;
}
