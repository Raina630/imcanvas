import { MIXCUT_CATALOG } from './im-canvas-mixcut-catalog.js';
export { MIXCUT_CATALOG } from './im-canvas-mixcut-catalog.js';
export { MIXCUT_TEMPLATES } from './im-canvas-mixcut-templates.js';
import { MIXCUT_TEMPLATES, resolveMixcutTemplate } from './im-canvas-mixcut-templates.js';

export const MIXCUT_DEFAULTS = Object.freeze({ count: 5, variantCount: 5, minScore: .70,
  usedPenalty: .5, maxOverlap: .5, templateId: 'style-2', narration: '', flowerText: '', subtitles: '' });
const fail = message => Object.assign(Error(message), { statusCode: 400 });
const compact = value => String(value || '').normalize('NFKC').toLowerCase().replace(/\s/gu, '');
const asNumber = value => typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
const fields = { narration: 20000, flowerText: 2000, subtitles: 20000 };

export function normalizeMixcutPresentation(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw fail('混剪画面设置格式无效。');
  const text = (value, max) => {
    if (typeof value !== 'string' || value.length > max) throw fail('混剪画面文本格式无效或超过长度限制。');
    return value.trim();
  };
  const titles = input.titles ?? [];
  if (!Array.isArray(titles) || titles.length > 3) throw fail('花字最多包含三级标题。');
  const notes = input.notes ?? {};
  if (!notes || typeof notes !== 'object' || Array.isArray(notes)) throw fail('画面小字格式无效。');
  if (input.aspectRatio !== undefined && input.aspectRatio !== '9:16') throw fail('当前混剪仅支持竖屏。');
  for (const key of ['guideArrow', 'coverEnabled']) if (input[key] !== undefined && typeof input[key] !== 'boolean') throw fail('混剪开关设置格式无效。');
  return { titles:titles.map(value => text(value, 600)),
    notes:{ left:text(notes.left ?? '', 2000), right:text(notes.right ?? '', 2000) },
    voiceId:text(input.voiceId ?? '', 200), aspectRatio:'9:16', bgmId:text(input.bgmId ?? '', 200),
    guideArrow:input.guideArrow ?? false, coverEnabled:input.coverEnabled ?? false };
}

function normalizeUploadedMaterials(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw fail('上传素材分配格式无效。');
  const entries = Object.entries(input);
  if (entries.length > 50 || entries.reduce((total, [, ids]) => total + (Array.isArray(ids) ? ids.length : 0), 0) > 250) throw fail('上传素材分配数量超过限制。');
  return Object.fromEntries(entries.map(([shotId, ids]) => {
    if (!/^shot-(?:[1-9]|[1-4][0-9]|50)$/.test(shotId) || !Array.isArray(ids) || ids.length > 50 ||
      ids.some(id => typeof id !== 'string' || !id.trim() || id.length > 300)) throw fail('请选择有效镜头和上传素材。');
    return [shotId, [...new Set(ids)]];
  }));
}

/** Canonical, serializable settings shared by the browser and queue. */
export function normalizeMixcutConfig(input = {}) {
  const config = {
    count: asNumber(input.count ?? input.variantCount ?? MIXCUT_DEFAULTS.count),
    minScore: asNumber(input.minScore ?? MIXCUT_DEFAULTS.minScore),
    usedPenalty: asNumber(input.usedPenalty ?? MIXCUT_DEFAULTS.usedPenalty),
    maxOverlap: asNumber(input.maxOverlap ?? MIXCUT_DEFAULTS.maxOverlap),
    templateId: input.templateId ?? MIXCUT_DEFAULTS.templateId,
    narration: input.narration ?? '', flowerText: input.flowerText ?? '',
    subtitles: input.subtitles ?? input.subtitleText ?? '',
    ...(input.presentation !== undefined && { presentation:normalizeMixcutPresentation(input.presentation) }),
    ...(input.targetModel && { targetModel: String(input.targetModel).toUpperCase() }),
    ...(input.uploadedMaterials !== undefined && { uploadedMaterials:normalizeUploadedMaterials(input.uploadedMaterials) }),
  };
  if (config.targetModel && !['LS9', 'LS8', 'LS6', 'LS7', 'L6', 'L7'].includes(config.targetModel)) throw fail('请选择可用的目标车型。');
  if (!Number.isSafeInteger(config.count) || config.count < 1 || config.count > 50) throw fail('成片数量须为 1–50 的整数。');
  if (!Number.isFinite(config.minScore) || config.minScore < 0 || config.minScore > 1) throw fail('素材相关性阈值须在 0–1 之间。');
  if (!Number.isFinite(config.usedPenalty) || config.usedPenalty < 0 || config.usedPenalty > 10) throw fail('已用素材降权系数须在 0–10 之间。');
  if (!Number.isFinite(config.maxOverlap) || config.maxOverlap < 0 || config.maxOverlap > 1) throw fail('素材组合重合率上限须在 0–1 之间。');
  const template = resolveMixcutTemplate(config.templateId, input.template);
  if (!template) throw fail('请选择可用的固定样式模板。');
  // Server-owned template identity participates in config/plan fingerprints;
  // callers cannot pin an obsolete or invented style version.
  config.templateVersion = template.version;
  if (template.kind === 'mixcut-template') config.template = template;
  for (const [field, max] of Object.entries(fields)) {
    if (typeof config[field] !== 'string' || config[field].length > max) throw fail('混剪文本格式无效或超过长度限制。');
    config[field] = config[field].trim();
  }
  return config;
}

const visualTerms = [
  ['外观', /外观|车身|前脸|全貌|造型|侧颜|腰线|车灯|大灯|轮毂|尾灯/u],
  ['座舱', /座舱|内饰|中控|大屏|屏幕|天幕|车机|联屏/u],
  ['座椅', /座椅|后排|乘坐|腿部|按摩/u],
  ['储物', /储物|后备[厢箱]|尾箱|装载|前备[厢箱]/u],
  ['行驶', /行驶|路跑|驾驶|领航|智驾|底盘|路况/u],
  ['续航', /续航|充电|快充|补能|增程/u],
  ['产品', /产品|空镜|细节|品牌|到店|门店|欢迎|开场|收尾|引导|权益/u],
];

export function mixcutQueryTerms(value) {
  const normalized = compact(value);
  return visualTerms.filter(([, pattern]) => pattern.test(normalized)).map(([term]) => term);
}

function modelsOf(value) { return [...new Set(compact(value).match(/(?:ls[0-9]{1,2}|l[0-9]{1,2})(?![0-9])/gu) || [])]; }
const estimateDuration = narration => Math.max(3, Math.round(String(narration || '').replace(/\s/gu, '').length / 4.5));
const header = /^镜头\s*[0-9一二三四五六七八九十百]+(?:\s*[｜|:：\-—]\s*|\s*)/u;
const stripMetadata = value => value.replace(/^(?:主题|内容类型|任务序号)[：:].*(?:\n|$)/gmu, '').trim();
function field(block, label) {
  const match = block.match(new RegExp('(?:^|\\n)' + label + '[：:]([^\\n]*)', 'u'));
  return match ? match[1].trim() : '';
}

/** Structured shots preserve the supplied narration. Plain text is split at
 * paragraph/sentence boundaries, without paraphrasing the user's words. */
export function parseMixcutShots(value) {
  const body = stripMetadata(typeof value === 'string' ? value : value?.body || '');
  if (!body) return [];
  const blocks = body.split(/(?=^镜头\s*[0-9一二三四五六七八九十百]+)/mu).filter(block => header.test(block));
  const parts = blocks.length ? blocks : body.split(/\n+|(?<=[。！？!?])/u).map(text => text.trim()).filter(Boolean);
  return parts.map((block, index) => {
    const first = block.split('\n')[0].trim();
    const label = blocks.length ? first.replace(header, '').trim() || '镜头 ' + (index + 1) : '镜头 ' + (index + 1);
    const visual = blocks.length ? field(block, '画面') || label : block;
    const narration = blocks.length ? field(block, '旁白') : block;
    const subtitle = blocks.length ? field(block, '字幕') : '';
    const explicit = block.match(/(?:时长\s*[：:]?\s*|[（(])([0-9]+(?:\.[0-9]+)?)\s*(?:秒|s)/iu);
    return { id: 'shot-' + (index + 1), shotId: 'shot-' + (index + 1), sequence: index + 1,
      label, name: label, visual, narration, subtitle,
      duration: explicit ? Number(explicit[1]) : estimateDuration(narration || subtitle || visual),
      query: [label, visual, narration, subtitle].join(' '),
    };
  });
}

/** Mock score is a deterministic tag coverage ratio, never a model probability.
 * An explicit unrelated model is filtered before scoring, including at threshold 0.
 * Fingerprints are mandatory: aliases of identical media cannot inflate capacity. */
export function searchMixcutAssets({ shot, catalog = MIXCUT_CATALOG, minScore = .70, model = '' } = {}) {
  const query = shot?.query || [shot?.visual, shot?.narration, shot?.label].filter(Boolean).join(' ');
  const terms = mixcutQueryTerms(query);
  const models = modelsOf(model || query);
  const best = new Map();
  for (const asset of catalog) {
    const fingerprint = asset.contentFingerprint || asset.fingerprint;
    const metadata = asset.metadata || {};
    if (!asset.assetId || !fingerprint || !asset.src || asset.available === false || !(asset.duration > 0)) continue;
    const assetModels = modelsOf(metadata.model || metadata.carModel || asset.name);
    if (models.length && (!assetModels.length || !assetModels.some(item => models.includes(item)))) continue;
    const assetTerms = mixcutQueryTerms([asset.name, ...(metadata.tags || []), metadata.description || ''].join(' '));
    const score = terms.length ? terms.filter(term => assetTerms.includes(term)).length / terms.length : 0;
    if (!terms.length || score < minScore || asset.duration < Number(shot?.duration || 0)) continue;
    const item = { ...asset, contentFingerprint: fingerprint, score, queryTerms: terms,
      matchedTerms: terms.filter(term => assetTerms.includes(term)) };
    const previous = best.get(fingerprint);
    if (!previous || score > previous.score || (score === previous.score && item.assetId.localeCompare(previous.assetId) < 0)) best.set(fingerprint, item);
  }
  return [...best.values()].sort((a, b) => b.score - a.score || a.assetId.localeCompare(b.assetId));
}

export const mixcutCombinationSignature = materials => materials.map(item => item.contentFingerprint).sort().join('|');
export function mixcutOverlap(left, right) {
  const a = new Set(left.map(item => typeof item === 'string' ? item : item.contentFingerprint));
  const b = new Set(right.map(item => typeof item === 'string' ? item : item.contentFingerprint));
  return a.size && b.size ? [...a].filter(value => b.has(value)).length / Math.min(a.size, b.size) : 0;
}

export function buildMixcutPlan({ script, config: input = {}, catalog = MIXCUT_CATALOG, manualCandidates = {} } = {}) {
  const config = normalizeMixcutConfig(input);
  const body = typeof script === 'string' ? script : script?.body || '';
  if (!String(body).trim()) throw fail('请先输入并确认脚本或旁白。');
  const shots = parseMixcutShots(body);
  if (config.narration && config.narration !== String(body).trim()) {
    const narration = parseMixcutShots(config.narration);
    if (narration.length !== shots.length) throw fail('单独旁白的段落数量须与脚本镜头数量一致，请返回脚本调整。');
    shots.forEach((shot, index) => {
      shot.narration = narration[index].narration || narration[index].visual;
      shot.duration = estimateDuration(shot.narration);
      shot.query = [shot.label, shot.visual, shot.narration, shot.subtitle].join(' ');
    });
  }
  if (!shots.length || shots.length > 50 || shots.some(shot => !(shot.duration > 0) || !Number.isFinite(shot.duration))) throw fail('脚本需包含 1–50 个有效镜头，且时长须大于零。');
  const model = config.targetModel || modelsOf(body).join(' ');
  for (const shotId of Object.keys(manualCandidates)) if (!shots.some(shot => shot.id === shotId)) throw fail('上传素材对应的镜头已不存在。');
  const pools = shots.map(shot => {
    const byFingerprint = new Map(searchMixcutAssets({ shot, catalog, model, minScore: config.minScore }).map(asset => [asset.contentFingerprint, asset]));
    for (const asset of manualCandidates[shot.id] || []) {
      if (!asset?.assetId || !asset.contentFingerprint || !asset.src || asset.available === false || !(asset.duration >= shot.duration)) continue;
      byFingerprint.set(asset.contentFingerprint, { ...asset });
    }
    return [...byFingerprint.values()];
  });
  const candidates = shots.map((shot, index) => ({ shotId: shot.id, label: shot.label, name: shot.label,
    duration: shot.duration, queryTerms: mixcutQueryTerms(shot.query), candidateCount: pools[index].length,
    count: pools[index].length, totalCount: catalog.length, assets:pools[index].map(asset => ({ ...asset })) }));
  const shortages = candidates.filter(item => !item.candidateCount).map(item => ({ shotId: item.shotId,
    message: `${item.label}：没有同时满足相关性和 ${item.duration} 秒时长的素材。` }));
  const variants = [], used = new Map(), signatures = new Set();
  let searchLimited = false;
  if (!shortages.length) {
    for (let sequence = 1; sequence <= config.count; sequence++) {
      const chosen = [], fingerprints = new Set();
      let visited = 0;
      const select = index => {
        if (++visited > 50000) { searchLimited = true; return false; }
        if (index === shots.length) {
          const signature = mixcutCombinationSignature(chosen);
          return !signatures.has(signature) && variants.every(previous => mixcutOverlap(chosen, previous.materials) <= config.maxOverlap);
        }
        const ranked = [...pools[index]].sort((a, b) => {
          const scoreA = (a.score ?? 1) / (1 + config.usedPenalty * (used.get(a.contentFingerprint) || 0));
          const scoreB = (b.score ?? 1) / (1 + config.usedPenalty * (used.get(b.contentFingerprint) || 0));
          return scoreB - scoreA || a.assetId.localeCompare(b.assetId);
        });
        for (const asset of ranked) {
          if (fingerprints.has(asset.contentFingerprint)) continue;
          chosen.push({ ...asset, shotId: shots[index].id, shotDuration: shots[index].duration });
          fingerprints.add(asset.contentFingerprint);
          // Every completed variant has exactly one distinct asset per shot.
          // Prune as soon as a partial combination already exceeds its bound.
          const over = variants.some(previous => previous.materials.filter(item => fingerprints.has(item.contentFingerprint)).length > config.maxOverlap * shots.length);
          if (!over && select(index + 1)) return true;
          fingerprints.delete(asset.contentFingerprint); chosen.pop();
          if (searchLimited) return false;
        }
        return false;
      };
      if (!select(0)) break;
      const signature = mixcutCombinationSignature(chosen);
      signatures.add(signature);
      chosen.forEach(item => used.set(item.contentFingerprint, (used.get(item.contentFingerprint) || 0) + 1));
      variants.push({ variantId: 'variant-' + String(sequence).padStart(2, '0'), sequence,
        materials: chosen.map(item => ({ ...item })), signature });
    }
  }
  if (variants.length < config.count && !shortages.length) shortages.push({ shotId: '',
    message: `当前规则下找到 ${variants.length}/${config.count} 个不同素材组合${searchLimited ? '（已达到本次检索上限）' : ''}。请降低成片数量、调整相关性或重合率上限，或补充素材。` });
  return { mode: 'mock', label: '本地样例 / 标签覆盖率检索 mock', ready: variants.length === config.count,
    requestedCount: config.count, readyCount: variants.length, available: variants.length,
    shots, candidates, shortages, issues: shortages, variants, config,
    template: JSON.parse(JSON.stringify(resolveMixcutTemplate(config.templateId, config.template))),
    scoring: '标签词项交集数 / 查询词项数；非语义模型置信度', dedupeScope: 'batch' };
}
