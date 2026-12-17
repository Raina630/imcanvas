// Keep persisted workflow types stable while accepting the names used in task lists.
export function normalizeProductionType(value) {
  const type = String(value ?? '').trim();
  if (type === '数字人讲车') return '数字人口播';
  if (type === '视频混剪') return '产品混剪';
  return type;
}

export function productionTypeLabel(value) {
  const type = normalizeProductionType(value);
  if (type === '产品混剪') return '视频混剪';
  return type;
}
