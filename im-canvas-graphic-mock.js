import { graphicImageSlots } from './im-canvas-graphic-comparison.js';
import { COMPARISON_FINANCE_PLANS, comparisonFinanceExample } from './im-canvas-graphic-finance-demo.js';

// Illustrative local assets. Never used as verified vehicle specifications.
export const COMPARISON_MOCK_MODELS = Object.freeze({
  '智己LS8纯电': 'ls8', '理想i6': 'i6', '小鹏 G9L': 'g9l', '腾势N8': 'n8',
});
export function comparisonDemoWiki() {
  return { mode: 'mock', version: 'comparison-demo-4', label: '车型对比演示数据', missingFacts: [],
    financeBasis: { principal: 100000, months: 60, dailyDivisor: 30, checkedAt: '2026-12-12',
      method: '按固定本金计算费用，分期偿还本金；年化利率按实际还款现金流IRR月利率×12折算，不含服务费。' },
    records: Object.keys(COMPARISON_MOCK_MODELS).map((model, index) => ({ id: 'comparison-demo-' + index, model, title: model + '演示资料',
      financeSource: { ...COMPARISON_FINANCE_PLANS[model] },
      parameters: { '车型定位': ['纯电 SUV', '家庭舒适 SUV', '智能科技 SUV', '多用途家庭 SUV'][index],
        '车身尺寸': '宽适车身，满足家庭出行', '动力形式': '新能源驱动，平顺舒适',
        '续航表现': '覆盖日常通勤与周末出行', '座舱配置': '舒适座椅与智能语音交互', '智能驾驶': '领航辅助与智能泊车',
        ...comparisonFinanceExample(model).parameters } })) };
}
export function comparisonMockAsset(slot) {
  const key = COMPARISON_MOCK_MODELS[slot.label];
  if (!key) return { slotId: slot.id, label: slot.label, name: slot.label, status: 'missing' };
  const src = 'assets/graphic-mock-cars/' + key + '-mock-v1.png';
  const name = slot.label + ' · mock 素材';
  return { slotId: slot.id, label: slot.label, name, status: 'matched', mode: 'mock', src,
    ref: { source: 'demo', id: 'comparison-mock-' + key + '-v1', src, type: 'image', name } };
}
export function matchComparisonDemoAssets(page, template) {
  return { mode: 'mock', assets: graphicImageSlots(page, template).map(comparisonMockAsset) };
}

export const isComparisonMockRow = row => row.wiki?.mode === 'mock' && /^comparison-demo-\d+$/u.test(row.wiki.version || '');

function isLegacyComparisonDefault(asset) {
  const ref = asset.ref || {};
  if (!['demo', 'public', 'public-group'].includes(ref.source)) return false;
  return /(?:^|\/)assets\/(?:covers-real\/ls8-(?:hero|interior)\.jpg|public-design\/group-main\.png)(?:[?#].*)?$/u.test(asset.src || ref.src || '')
    || ['public-general-ls8-hero', 'sample-ls8-hero'].includes(ref.id)
    || /^(?:智己)?LS8[_ ]外观主视觉\.jpg$/iu.test(asset.name || ref.name || '');
}

// A library selection is stored as "uploaded" too. Keep custom photos, but
// never preserve a known photo of another vehicle merely because of that flag.
export function comparisonAssetMatchesSlot(asset, slot) {
  const expected = COMPARISON_MOCK_MODELS[slot.label];
  if (!expected) return true;
  const identity = [asset.src, asset.ref?.src, asset.ref?.id, asset.name, asset.ref?.name].filter(Boolean).join(' ').toLowerCase();
  const known = ['ls8', 'i6', 'g9l', 'n8'].filter(key => new RegExp('(?:^|[^a-z0-9])' + key + '(?:$|[^a-z0-9])', 'iu').test(identity)
    || identity.includes('智己' + key) || identity.includes('理想' + key) || identity.includes('小鹏 ' + key) || identity.includes('腾势' + key));
  return !known.length || known.every(key => key === expected);
}

export function mergeMatchedGraphicAssets(previous, result, page, template) {
  const slots = graphicImageSlots(page, template);
  return result.map(asset => {
    const slot = slots.find(item => item.id === asset.slotId);
    const old = previous.find(item => item.slotId === asset.slotId && ['uploaded', 'generated'].includes(item.status));
    const legacyDefault = page.copy?.comparisonModels?.length && isLegacyComparisonDefault(old || {});
    return old && !legacyDefault && (!slot || comparisonAssetMatchesSlot(old, slot)) ? old : asset;
  });
}

// Upgrade old defaults without resetting edited copy, custom images or history.
export function upgradeComparisonDemoRow(row, template) {
  if (!row.approvalActive || !row.template || row.comparisonMockAssetsVersion === 3) return row;
  const updatedTemplate = row.template.id === template.id && row.template.version < template.version ? {
    ...row.template, version: template.version, background: template.background, accent: template.accent, style: template.style,
  } : row.template;
  let changed = updatedTemplate !== row.template;
  const pages = (row.pages || []).map(page => {
    let replaced = false;
    const slots = graphicImageSlots(page, row.template);
    const assets = (page.assets || []).map(asset => {
      const legacy = isLegacyComparisonDefault(asset);
      const slot = slots.find(item => item.id === asset.slotId);
      const replacement = slot && comparisonMockAsset(slot);
      const wrongVehicle = slot && !comparisonAssetMatchesSlot(asset, slot);
      if ((!legacy && !wrongVehicle) || replacement?.status !== 'matched') return asset;
      replaced = true;
      return replacement;
    });
    if (!replaced && updatedTemplate === row.template) return page;
    changed = true;
    return { ...page, assets, status: page.currentVersionId ? 'stale' : 'draft', attemptId: undefined,
      error: undefined, review: { status: 'pending' } };
  });
  const revision = row.configRevision + (changed ? 1 : 0);
  return { ...row, template: updatedTemplate, pages, comparisonMockAssetsVersion: 3, configRevision: revision,
    ...(changed && { copyConfirmedRevision: row.copyConfirmedRevision === row.configRevision ? revision : undefined, contentAttempt: undefined }) };
}
