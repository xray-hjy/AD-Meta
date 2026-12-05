export function jointImageExportMenu(label, summary) {
  return { label, dialogTitle: `导出${label.replace(/^导出/, '')}`, storageKey: 'admeta:joint:export-defaults:v1', summary };
}
