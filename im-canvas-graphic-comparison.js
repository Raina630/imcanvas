// Keep table cells in the normal page copy so edits use the same save,
// confirmation and image-rendering path as other graphic drafts.
export function isGraphicComparison(row, template = row.template) {
  return template?.id === 'graphic-comparison' || Boolean(template?.comparisonDimensions?.length) || /竞品|对比|比较/u.test([row.theme, row.scriptBody].join(' '));
}

export const GRAPHIC_PRODUCT_MODEL = '智己LS8纯电';
export const COMPARISON_DIMENSIONS = ['车型定位', '车身尺寸', '动力形式', '续航表现', '座舱配置', '智能驾驶'];

export function graphicComparisonModels(row) {
  const theme = String(row.theme || '');
  const group = theme.match(/[（(]([^）)]+)[）)]/u)?.[1];
  const text = group || theme.replace(/竞品对比|多车型对比|参数对比|对比|比较/gu, '');
  const names = text.split(/\s*(?:[、,，；;]|\bvs\.?\b|与|和)\s*/iu).map(name => name.trim()).filter(Boolean);
  const competitors = [...new Set(names)].filter(name => !/^(?:智己\s*)?LS8(?:纯电)?$/iu.test(name));
  return [GRAPHIC_PRODUCT_MODEL, ...(competitors.length ? competitors : ['竞品车型'])];
}

export function graphicComparisonBody(models, values) {
  return models.map((model, index) => model + '：' + (values[index] || '待补充资料')).join('\n');
}

export function createGraphicComparisonCopies(row, wiki, template = row.template) {
  const models = graphicComparisonModels(row);
    const comparisonRows = (template?.comparisonDimensions || COMPARISON_DIMENSIONS).map(dimension => ({ dimension, values: models.map(model => {
      const record = (wiki.records || []).find(item => [item.model, item.name, ...(item.aliases || [])].includes(model));
      return String(record?.parameters?.[dimension] || '待补充资料');
    }) }));
    return [{ title: template?.comparisonDimensions ? 'SUV金融优惠对比' : '车型参数对比', comparisonModels: models, comparisonRows,
      comparisonValues: models.map((_, index) => comparisonRows.map(item => item.values[index]).join('；')),
      body: comparisonRows.map(item => item.dimension + '\n' + graphicComparisonBody(models, item.values)).join('\n') }];
}

// Preserve edited cell values when upgrading older one-competitor-per-page drafts.
export function mergeGraphicComparisonPages(row) {
  if (row.pages?.some(page => page.variantOf || page.drawIndex !== undefined)) return row;
  if (row.pages?.length && isGraphicComparison(row) && !row.pages.every(page => page.copy?.comparisonRows?.length)) {
    const [copy] = createGraphicComparisonCopies(row, row.wiki || {});
    return { ...row, configRevision: row.configRevision + 1, copyConfirmedRevision: undefined, contentAttempt: undefined, status: 'copy',
      history: [...(row.history || []), { ...row, history: undefined }],
      pages: [{ ...row.pages[0], order: 1, copy, status: 'draft', versions: [], currentVersionId: undefined, review: { status: 'pending' } }] };
  }
  if (row.pages?.length === 1 && row.pages[0].copy?.comparisonRows && row.pages[0].copy.title.length > (row.template?.textSlots?.find(slot => slot.id === 'title')?.maxChars || 32)) {
    return { ...row, pages: [{ ...row.pages[0], copy: { ...row.pages[0].copy, title: '车型参数对比' } }] };
  }
  if (row.pages?.length <= 1 || !row.pages?.every(page => page.copy?.comparisonRows?.length && page.copy?.comparisonModels?.length)) return row;
  const models = [...new Set(row.pages.flatMap(page => page.copy.comparisonModels))];
  const dimensions = [...new Set(row.pages.flatMap(page => page.copy.comparisonRows.map(item => item.dimension)))];
  const comparisonRows = dimensions.map(dimension => ({ dimension, values: models.map(model => {
    const page = row.pages.find(page => page.copy.comparisonModels.includes(model) && page.copy.comparisonRows.some(item => item.dimension === dimension));
    return page?.copy.comparisonRows.find(item => item.dimension === dimension)?.values[page.copy.comparisonModels.indexOf(model)] || '待补充资料';
  }) }));
  const copy = { ...row.pages[0].copy, title: '车型参数对比', comparisonModels: models, comparisonRows,
    comparisonValues: models.map((_, index) => comparisonRows.map(item => item.values[index]).join('；')),
    body: comparisonRows.map(item => item.dimension + '\n' + graphicComparisonBody(models, item.values)).join('\n') };
  return { ...row, configRevision: row.configRevision + 1, copyConfirmedRevision: undefined, status: 'copy',
    history: [...(row.history || []), { ...row, history: undefined }],
    pages: [{ ...row.pages[0], order: 1, copy, status: 'copy', versions: [], currentVersionId: undefined, review: undefined }] };
}

// One stable image slot per model, including comparisons merged into one page.
export function graphicImageSlots(page, template) {
  const models = page.copy?.comparisonModels;
  if (!models?.length) return (template?.imageSlots || (page.assets || []).map(asset => ({ id: asset.slotId, label: asset.label }))).filter(slot => slot.id !== 'scene');
  return models.map((label, index) => ({ id: index === 0 ? 'product' : index === 1 ? 'competitor' : 'competitor-' + index, label }));
}
