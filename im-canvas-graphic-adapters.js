import { graphicImageSlots } from './im-canvas-graphic-comparison.js';
import { graphicId } from './im-canvas-graphic-workflow.js';
import { graphicPosterHeadlines } from './im-canvas-graphic-headlines.js';
import { createGraphicComparisonCopies, isGraphicComparison } from './im-canvas-graphic-comparison.js';
import { isComparisonMockRow, matchComparisonDemoAssets } from './im-canvas-graphic-mock.js';
import { DEMO_GENERATION_MS } from './im-canvas-demo-timing.js';

const textSlots = [
  { id: 'title', label: '标题', required: true, maxChars: 32, rect: { x: .08, y: .07, width: .84, height: .12 }, fontSize: 60, maxLines: 2, color: '#172b34', background: '#f7f5ef', fontWeight: 700 },
  { id: 'body', label: '正文', required: true, maxChars: 150, rect: { x: .08, y: .66, width: .84, height: .26 }, fontSize: 32, maxLines: 8, color: '#344850', background: '#f7f5ef' },
];
export const DEFAULT_GRAPHIC_TEMPLATE_ID = 'graphic-suv-finance';
export const GRAPHIC_TEMPLATES = Object.freeze([
  // Keep the reference at its original portrait ratio.

  { id: 'graphic-comparison', version: 3, name: '热门轿跑六车对比', preview: 'assets/graphic-templates/sedan-six-car-comparison.jpg', description: '六款热门轿跑配置与操控对比', taskTypes: ['comparison'], style: '黑金质感 · 六车卡片', width: 1080, height: 1440,
    size: { width: 1080, height: 1440 }, background: '#e4edf9', accent: '#233f68', textSlots,
    imageSlots: [{ id: 'product', label: '本品配图', rect: { x: .08, y: .23, width: .40, height: .37 } }, { id: 'competitor', label: '竞品配图', rect: { x: .52, y: .23, width: .40, height: .37 } }] },
  { id: 'graphic-selling', version: 2, name: '双车购养成本对比', preview: 'assets/graphic-templates/ownership-cost-comparison.jpg', description: '双车购置费用与长期养车成本对照', taskTypes: ['selling-points'], style: '蓝金质感 · 成本表格', width: 1080, height: 1440,
    size: { width: 1080, height: 1440 }, background: '#f7f5ef', accent: '#806a4e', textSlots,
    imageSlots: [{ id: 'product', label: '产品细节', rect: { x: .08, y: .23, width: .84, height: .37 } }] },
  { id: 'graphic-scene', version: 2, name: '旗舰SUV三车对比', preview: 'assets/graphic-templates/flagship-three-car-comparison.jpg', description: '三款旗舰SUV的车型与核心配置展示', taskTypes: ['scene'], style: '城市暮色 · 三车分层', width: 1080, height: 1440,
    size: { width: 1080, height: 1440 }, background: '#f7f5ef', accent: '#546c80', textSlots,
    imageSlots: [] },
  { id: 'graphic-steering', version: 1, name: '机械与线控转向对比', preview: 'assets/graphic-templates/steering-technology-comparison.jpg', description: '机械转向与线控转向技术原理对照', taskTypes: ['comparison'], style: '黑金墨绿 · 技术剖析', width: 1080, height: 1440,
    size: { width: 1080, height: 1440 }, background: '#071510', accent: '#d7bc86', textSlots,
    imageSlots: [] },
  { id: 'graphic-finance', version: 1, name: '购车金融方案对比', preview: 'assets/graphic-templates/finance-plan-comparison.jpg', description: '多车型金融方案与月供费用对照', taskTypes: ['comparison'], style: '深蓝金色 · 阶梯图表', width: 1080, height: 1440,
    size: { width: 1080, height: 1440 }, background: '#0d2031', accent: '#d7bc86', textSlots,
    imageSlots: [] },
  { id: 'graphic-flagship-specs', version: 1, name: '旗舰三车多维对比', preview: 'assets/graphic-templates/flagship-specification-comparison.jpg', description: '线控、智驾、三电与座舱的多维度配置对照', taskTypes: ['comparison'], style: '深色长图 · 图文分栏', width: 1080, height: 1440,
    size: { width: 1080, height: 1440 }, background: '#06111b', accent: '#d7bc86', textSlots,
    imageSlots: [] },
  { id: 'graphic-flagship-dual', version: 1, name: '旗舰六座双车对比', preview: 'assets/graphic-templates/flagship-dual-car-comparison.jpg', description: '两款旗舰六座车型的核心配置逐项对比', taskTypes: ['comparison'], style: '墨绿铜金 · 双车表格', width: 1080, height: 1440,
    size: { width: 1080, height: 1440 }, background: '#062b2c', accent: '#d7bc86', textSlots,
    imageSlots: [] },
  { id: DEFAULT_GRAPHIC_TEMPLATE_ID, version: 1, name: 'SUV金融优惠对比', preview: 'assets/graphic-templates/suv-finance-comparison.png', description: '金融方案、贷款金额、年化利率、年化费率、利息费用、月供与日供对照', taskTypes: ['comparison'], style: '黑金质感 · 金融对比长图', width: 1080, height: 1920,
    size: { width: 1080, height: 1920 }, background: '#18232b', accent: '#e5b77b', textSlots,
    comparisonDimensions: ['金融方案', '贷款金额', '年化利率', '年化费率', '利息费用', '月供', '日供'],
    imageSlots: [] },
]);
export function recommendGraphicTemplate(row = {}) {
  const text = [row.theme, row.sellingPoints, row.scriptBody].join(' ');
  if (/金融|贷款|月供|日供/u.test(text)) return DEFAULT_GRAPHIC_TEMPLATE_ID;
  return /竞品|对比|比较/u.test(text) ? 'graphic-comparison' : /场景|周末|出游|生活/u.test(text) ? 'graphic-scene' : 'graphic-selling';
}
// Intentionally local, read-only fixtures. These are demonstrations, not a live wiki.
export const GRAPHIC_WIKI_FIXTURE = Object.freeze({
  version: 'demo-wiki-1', mode: 'mock', label: '示例 AI wiki（非真实品牌资料）',
  records: [
    { id: 'demo-brand', kind: 'brand', title: '品牌表达示例', facts: ['围绕使用场景讲解，不增加未经资料确认的参数与承诺。'] },
    { id: 'demo-product', kind: 'product', title: '产品讲解示例', facts: ['使用产品全貌与细节图说明主题，具体配置以已核实资料为准。'] },
    { id: 'demo-competitor-a', kind: 'competitor', aliases: ['竞品A', '竞品 A', '示例竞品'], title: '竞品 A 示例资料', facts: ['此条仅用于演示对比版式，不包含真实竞品配置或性能结论。'] },
  ],
});
export function readGraphicWiki({ task = {}, template, fixture = GRAPHIC_WIKI_FIXTURE }) {
  const text = [task.theme, task.sellingPoints, task.scriptBody].join(' ');
  const comparison = template?.id === 'graphic-comparison' || /竞品|对比|比较/u.test(text);
  const competitor = fixture.records.find(record => record.kind === 'competitor' && record.aliases?.some(name => text.includes(name)));
  const records = fixture.records.filter(record => record.kind !== 'competitor' || record === competitor);
  return { version: fixture.version, mode: 'mock', label: fixture.label, records: structuredClone(records),
    missingFacts: comparison && !competitor ? ['未在只读 wiki 中找到本次任务指定的竞品资料，请先补充 wiki 后重新生成。'] : [],
    readAt: new Date().toISOString() };
}
export function generateGraphicContent({ row, template, wiki }) {
  const points = (Array.isArray(row.sellingPoints) ? row.sellingPoints : String(row.sellingPoints || '').split(/[；;、\n]/u)).map(item => item.trim()).filter(Boolean);
  const source = wiki.records.map(record => ({ id: record.id, title: record.title, version: wiki.version, mode: 'mock' }));
  const comparison = isGraphicComparison(row, template);
  const singlePage = row.drawCount !== undefined;
  const pages = comparison ? createGraphicComparisonCopies(row, wiki, template) : [{ title: row.theme, body: '从产品全貌与实际使用场景出发，结合细节图了解本次体验主题。' },
    ...points.map(point => ({ title: point, body: '通过对应细节图说明「' + point + '」的使用场景。具体配置及参数以已核实的 wiki 资料为准。' })),
    { title: '体验要点回顾', body: '回顾本次讲解的使用场景与体验要点，欢迎结合实车进一步了解。' }];
  const outputPages = singlePage ? [{ ...pages[0], ...(comparison ? {} : { body: [row.theme, ...points].join('；') }) }] : pages;
  return { mode: 'mock', skillKey: 'marketing.graphic-explanation.pages', pages: outputPages.map((copy, index) => ({
    id: graphicId('graphic-page'), order: index + 1, copy: { ...copy, ...graphicPosterHeadlines(copy) }, imageBrief: index ? '展示' + copy.title + '对应的产品细节或使用场景；不绘制未经核实的参数。' : '产品全貌与主题场景，预留模板文字区，不生成额外文字。',
    wikiRefs: source, missingFacts: [...wiki.missingFacts], assets: graphicImageSlots({ copy }, template).map(slot => ({ slotId: slot.id, name: slot.label, status: 'missing' })),
    status: 'draft', versions: [], review: { status: 'pending' } })) };
}
export function matchGraphicAssets({ row, page, template, catalog = [] }) {
  if (isComparisonMockRow(row)) return matchComparisonDemoAssets(page, template);
  const text = [row.theme, row.sellingPoints, page.imageBrief].join(' ');
  const model = text.match(/\b(?:LS\s*[689]|L[67])\b/iu)?.[0].replace(/\s/g, '').toUpperCase();
  const topic = page.copy?.title || '';
  const topicGroups = [['座椅', '座位'], ['中控', '屏幕'], ['后备厢', '后备箱', '尾箱'], ['轮毂', '车轮'], ['座舱', '内饰']];
  const requiredTerms = page.order === 1 ? null : topicGroups.find(terms => terms.some(term => topic.includes(term)));
  const visual = catalog.filter(item => item.type === 'image' && item.available !== false && item.id && item.source !== 'canvas-node');
  return { mode: 'mock', assets: graphicImageSlots(page, template).map(slot => {
    // Never use the product's photograph to fill a competitor or scene slot.
    if (slot.id !== 'product') return { slotId: slot.id, name: slot.label, status: 'missing' };
    const selected = visual.map(item => {
      const description = [item.name, item.model, item.keywords, item.tags, JSON.stringify(item.aiTags || {})].join(' ');
      const foundModel = description.match(/\b(?:LS\s*[689]|L[67])\b/iu)?.[0].replace(/\s/g, '').toUpperCase();
      if (model && foundModel && model !== foundModel) return { item, score: -1 };
      if (requiredTerms && !requiredTerms.some(term => description.includes(term))) return { item, score: -1 };
      const hints = [model, ...String(row.sellingPoints || '').split(/[；;、]/u), /座舱|座椅|中控/u.test(text) ? '座舱' : '外观'].filter(Boolean);
      return { item, score: hints.reduce((score, hint) => score + (description.toUpperCase().includes(String(hint).toUpperCase()) ? 1 : 0), 0) };
    }).filter(item => item.score > 0).sort((a, b) => b.score - a.score)[0]?.item;
    return selected ? { slotId: slot.id, name: selected.name, status: 'matched', ref: { source: selected.source || 'project', id: selected.id,
      projectId: selected.projectId, name: selected.name, type: 'image' }, ...(selected.src && !selected.src.startsWith('blob:') && { src: selected.src }) }
      : { slotId: slot.id, name: slot.label, status: 'missing' };
  }) };
}
export function createGraphicAdapters({ providers = {}, delayMs } = {}) {
  const defaults = {
    templates: { list: async () => ({ items: structuredClone(GRAPHIC_TEMPLATES), mode: 'mock' }) },
    wiki: { read: readGraphicWiki }, skills: { generateGraphic: generateGraphicContent }, assets: { match: matchGraphicAssets },
    images: {
      async generate(input) { if (input.page?.copy?.comparisonModels?.length) throw Error('请上传或选择' + input.slot.label + '的车型图片后重试。'); const { createGraphicPlaceholder } = await import('./im-canvas-graphic-render.js'); return { blob: await createGraphicPlaceholder(input), mode: 'mock' }; },
      async edit(input) { const { createDemoRepaint } = await import('./im-canvas-image-repaint.js'); return createDemoRepaint(input); },
    },
  };
  const result = {};
  for (const [group, methods] of Object.entries(defaults)) result[group] = Object.fromEntries(Object.entries(methods).map(([method, fallback]) => [method, async (input = {}) => {
    input.signal?.throwIfAborted();
    const provider = providers[group]?.[method];
    // Copy gets one wait. Lookups and individual image slots share the page job's timing.
    const simulate = !provider && (method === 'generateGraphic' || method === 'edit');
    const waitMs = delayMs ?? (simulate ? DEMO_GENERATION_MS : 0);
    if (waitMs) await new Promise((resolve, reject) => {
      const cancel = () => { clearTimeout(timer); reject(input.signal.reason || new DOMException('已取消', 'AbortError')); };
      const timer = setTimeout(() => { input.signal?.removeEventListener('abort', cancel); resolve(); }, waitMs);
      input.signal?.addEventListener('abort', cancel, { once: true });
    });
    input.signal?.throwIfAborted();
    const output = await (provider || fallback)(input);
    input.signal?.throwIfAborted();
    return output;
  }]));
  return result;
}
