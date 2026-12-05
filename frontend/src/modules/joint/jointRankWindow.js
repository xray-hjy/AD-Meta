export function jointRankWindow(viewport, total) {
  const span = Math.min(total, viewport.span || total);
  return { span, offset: Math.min(Math.max(0, viewport.offset), total - span) };
}

export function resizeJointRankWindow(current, count, total) {
  const start = current.span === total ? 0 : current.offset + (current.span - count) / 2;
  return jointRankWindow({ offset: Math.round(start), span: count }, total);
}
