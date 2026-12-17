import { drawKey, drawIndexOf } from './im-canvas-production-draws.js';
import { mentionFacetValues, searchAssetMentions } from './im-canvas-asset-directory.js';
import { ORAL_PRESENTERS, ORAL_PRESET_VOICES, defaultOralPresentation } from './im-canvas-oral-presentation.js';
import { oralBrollCatalog, isLegacyOralBroll } from './im-canvas-oral-broll-catalog.js';

/** Shared, serializable oral-production preparation model (browser + server).
 * Asset statuses never encode omission: optional omissions use `ignored`.
 */
export const ORAL_STRATEGIES = Object.freeze(['separate', 'combined']);
const additionalHumans = [
  ['dh-elegant', '知性优雅', '专业产品讲解官', ['专业', '品质', '舒适']],
  ['dh-sweet-cool', '甜酷时髦', '潮流出行体验官', ['潮流', '时尚', '年轻']],
  ['dh-gentleman', '沉稳绅士', '旗舰产品讲解官', ['旗舰', '底盘', '商务']],
  ['dh-minimal-cool', '极简清冷', '科技产品体验官', ['科技', '纯电', '智驾']],
  ['dh-campus', '元气校园', '活力生活分享官', ['校园', '活力', '促销']],
  ['dh-lady', '精致名媛', '精致生活体验官', ['精致', '座舱', '豪华']],
  ['dh-french', '法式文艺', '生活美学分享官', ['生活', '设计', '旅行']],
  ['dh-city', '都会轻熟', '都市出行体验官', ['都市', '通勤', '城市']],
];
export const ORAL_VOICES = Object.freeze([
  ...ORAL_PRESET_VOICES,
  { id: 'casual-voice', name: '日系松弛', description: '自然亲切 · 生活体验', src: 'assets/digital-humans/日系松弛-音色.mp3' },
  { id: 'sport-voice', name: '学院运动', description: '明亮轻快 · 活力讲述', src: 'assets/digital-humans/学院运动-音色.mp3' },
  { id: 'moto-voice', name: '摩登机车', description: '鲜明有力 · 产品讲解', src: 'assets/digital-humans/摩登机车-音色.mp3' },
  ...additionalHumans.map(([id, name, description]) => ({ id: id + '-voice', name, description, src: 'assets/digital-humans/' + name + '-音色.mp3' })),
]);
export const DIGITAL_HUMANS = Object.freeze([
  ...ORAL_PRESENTERS,
  { id: 'person-casual', name: '日系松弛', positioning: '生活方式体验官', avatar: 'assets/digital-humans/previews/日系松弛.png', voiceId: 'casual-voice' },
  { id: 'person-sport', name: '学院运动', positioning: '出行体验分享官', avatar: 'assets/digital-humans/previews/学院运动.png', voiceId: 'sport-voice' },
  { id: 'person-moto', name: '摩登机车', positioning: '产品细节讲述官', avatar: 'assets/digital-humans/previews/摩登机车.png', voiceId: 'moto-voice' },
  ...additionalHumans.map(([id, name, positioning, keywords]) => ({ id, name, positioning, keywords,
    avatar: 'assets/digital-humans/previews/' + name + '.png', voiceId: id + '-voice' })),
]);
export const ORAL_ASSET_KINDS = Object.freeze(['human', 'scene', 'prop', 'broll']);
export const ORAL_ASSET_LABELS = Object.freeze({ human: '数字人形象', scene: '场景', prop: '道具', broll: '空镜' });
const statuses = new Set(['matched', 'missing', 'uploaded', 'generated']);
const optional = new Set(['scene', 'prop']);
const usableStatuses = new Set(['matched', 'uploaded', 'generated']);
export function isDurableOralSource(src, type = 'image') {
  if (typeof src !== 'string' || !(src.startsWith('assets/') || src.startsWith('/IM_Canvas/api/production-jobs/assets/'))) return false;
  let pathname;
  try { pathname = decodeURIComponent(src.split(/[?#]/u)[0]); } catch { return false; }
  if (pathname.split('/').includes('..') || pathname.includes('\\')) return false;
  return (type === 'video' ? /\.(mp4|webm)$/iu : /\.(png|jpe?g|webp)$/iu).test(pathname);
}
const publicHumanAliases = { 'dh-jp-casual': 'person-casual', 'dh-academy-sport': 'person-sport', 'dh-modern-moto': 'person-moto' };
const canonicalHumanId = id => publicHumanAliases[id] || id;
const humanById = id => DIGITAL_HUMANS.find(item => item.id === canonicalHumanId(id));
// Slots belong to scripts. Repeated identities and explicit empty slots retain
// their positions so editing one script never changes another assignment.
const selectionIds = ids => (Array.isArray(ids) ? ids : []).map(canonicalHumanId)
  .filter(id => id === '' || id === null || humanById(id)).map(id => id || '');
const humanIndex = (entry, index) => Number.isSafeInteger(entry.task?.sequence) && entry.task.sequence > 0 ? entry.task.sequence - 1 : index;
const voiceById = id => ORAL_VOICES.find(item => item.id === id);
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const stamp = () => new Date().toISOString();
function hash(value) { let h = 2166136261; for (const c of String(value)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0).toString(36); }
const missingAsset = kind => ({ id: 'missing-' + kind, kind, name: '缺少' + ORAL_ASSET_LABELS[kind], status: 'missing', ignored: false });
function asset(kind, id, name, src, extra = {}) {
  const type = kind === 'broll' ? 'video' : 'image';
  return { id, kind, name, src, status: 'matched', ignored: false, ref: { source: kind === 'human' ? 'public' : 'demo', id, type, name }, ...extra };
}
export function matchOralAssets(entry, humanId, catalog = [], { excludedBrollSources = [] } = {}) {
  const human = humanById(humanId);
  const body = [entry?.script?.body, entry?.task?.theme, entry?.task?.sellingPoints].join(' ');
  const model9 = /LS\s*9/iu.test(body);
  const interior = /座舱|后排|座椅|内饰/u.test(body);
  const sceneId = model9 ? (interior ? 'ls9-interior' : 'ls9-hero') : interior ? 'ls8-interior' : 'ls8-hero';
  const matches = {
    human: human ? asset('human', human.id, human.name, human.avatar) : missingAsset('human'),
    scene: asset('scene', sceneId, interior ? '座舱实拍场景' : '产品展示场景', 'assets/covers-real/' + sceneId + '.jpg'),
    // Props are never guessed from an unrelated product photo.
    prop: missingAsset('prop'),
    broll: missingAsset('broll'),
  };
  // Reuse the canvas directory's name/keyword search and product facets. An
  // unrelated model must never silently satisfy a required product shot.
  for (const kind of ['scene', 'prop', 'broll']) {
    const type = kind === 'broll' ? 'video' : 'image';
    const pool = kind === 'broll' ? oralBrollCatalog(catalog).filter(item => !excludedBrollSources.includes(item.src)) : catalog;
    const candidates = pool.filter(item => item?.id && isDurableOralSource(item.src, type) && item.type === type && item.available !== false);
    const hints = kind === 'prop' ? (body.match(/(?:道具[：:]?)([^，。；\n]{2,16})/u) || []).slice(1)
      : kind === 'broll' ? [model9 ? 'LS9' : 'LS8', ...String(entry?.task?.sellingPoints || '').split(/[；;、]/u)]
      : [interior ? '座舱' : '场景', model9 ? 'LS9' : 'LS8'];
    const ranked = [...new Map(hints.filter(Boolean).flatMap(query => searchAssetMentions(candidates, query)).map(item => [item.id, item])).values()]
      .filter(item => { const models = mentionFacetValues(item).model; return !models.length || models.some(model => model.toUpperCase() === (model9 ? 'LS9' : 'LS8')); });
    if (kind === 'broll') {
      const relevance = item => (item.keywords || []).filter(word => word.length >= 2 && !/LS9|LS8|产品实拍/iu.test(word) && body.includes(word)).length;
      ranked.sort((a, b) => relevance(b) - relevance(a) || Number(b.source === 'project') - Number(a.source === 'project'));
    }
    const selected = ranked[0];
    if (selected) matches[kind] = { ...asset(kind, selected.id, selected.name, selected.src),
      ...(selected.assetId && { assetId: selected.assetId, duration: selected.duration, metadata: selected.metadata,
        contentFingerprint: selected.contentFingerprint }),
      ref: { source: selected.source || 'public', id: selected.id, type, name: selected.name,
        ...(selected.projectId && { projectId: selected.projectId }) }, ...(selected.poster && { poster: selected.poster }) };
    if (kind === 'broll' && model9 && selected?.assetId) {
      matches.brolls = ranked.filter(item => item.assetId).slice(0, 3).map(item => ({
        ...asset(kind, item.id, item.name, item.src),
        assetId: item.assetId, duration: item.duration, metadata: item.metadata, contentFingerprint: item.contentFingerprint,
        ref: { source: item.source || 'public', id: item.id, type, name: item.name },
        ...(item.poster && { poster: item.poster }),
      }));
    }
  }
  return matches;
}
export function createOralRun() {
  return { version: 1, strategy: 'separate', keyframeReview: false, selectedHumanIds: [], rows: {}, jobs: [] };
}
function newRow(entry, humanId, previous, catalog) {
  const human = humanById(humanId);
  return { scriptId: entry.script.id, scriptRevision: entry.script.revision, taskId: entry.task.id,
    configRevision: (previous?.configRevision || 0) + 1, approvalActive: true,
    ...(entry.task.drawCount !== undefined && { drawCount:entry.task.drawCount }),
    humanId: human?.id || '', voiceId: human?.voiceId || '', assets: matchOralAssets(entry, human?.id, catalog),
    presentation: defaultOralPresentation(humanId, previous?.presentation),
    ...(previous && { history: [...(previous.history || []), { ...previous, history: undefined }] }) };
}
/** Call after every approved-script change. Each newly approved item matches now,
 * independently of other scripts. Identity is stable when nothing changed.
 */
export function reconcileOralRun(value, approved = [], catalog = []) {
  let run = setOralStrategy(value || createOralRun(), 'separate');
  if (run.keyframeReview) {
    run = { ...run, keyframeReview: false, rows: Object.fromEntries(Object.entries(run.rows || {}).map(([id, row]) => [id,
      { ...row, audio: audioMatchesRow(row.audio, row) ? row.audio : undefined,
        configRevision: row.configRevision + 1, confirmedRevision: undefined, confirmedAt: undefined }])) };
  }
  let changed = run !== value;
  let rows = { ...(run.rows || {}) };
  const entries = approved.filter(entry => entry.task?.contentType === '数字人口播');
  const active = new Set(entries.map(entry => entry.script.id));
  const selected = Object.hasOwn(run, 'presenterId')
    ? Array.from({ length: run.requiredHumanCount || entries.length }, () => humanById(run.presenterId)?.id || '')
    : selectionIds(run.selectedHumanIds);
  const humanScriptSignature = JSON.stringify(entries.map(entry => [entry.script.id, entry.script.revision, entry.task.id, entry.task.sequence]));
  const scriptsChanged = run.humanScriptSignature !== humanScriptSignature;
  if (!equal(run.selectedHumanIds, selected) || scriptsChanged) changed = true;
  entries.forEach((entry, index) => {
    const previous = rows[entry.script.id];
    const humanId = selected[humanIndex(entry, index)] || '';
    if (!previous || previous.scriptRevision !== entry.script.revision || previous.taskId !== entry.task.id) {
      const next = newRow(entry, humanId, previous, catalog);
      // Editing copy does not replace the user's scene/b-roll selections.
      rows[entry.script.id] = previous?.taskId === entry.task.id
        ? { ...next, assets: { ...previous.assets, human: next.assets.human } } : next;
      changed = true;
    } else if (!previous.approvalActive) {
      rows[entry.script.id] = { ...previous, approvalActive: true };
      changed = true;
    }
    const assigned = assignHuman({ ...run, rows }, entry.script.id, humanId);
    if (assigned.rows !== rows) { rows = assigned.rows; changed = true; }
    const currentRow = rows[entry.script.id];
    const brolls = oralAssetItems(currentRow, 'broll');
    if (brolls.some(isLegacyOralBroll)) {
      const used = brolls.filter(item => !isLegacyOralBroll(item)).map(item => item.src);
      const replacements = brolls.map(item => {
        if (!isLegacyOralBroll(item)) return item;
        const replacement = matchOralAssets(entry, humanId, catalog, { excludedBrollSources: used }).broll;
        if (isOralAssetUsable(replacement)) used.push(replacement.src);
        return replacement;
      }).filter(isOralAssetUsable);
      rows[entry.script.id] = { ...currentRow, assets: { ...currentRow.assets,
        broll: replacements[0] || missingAsset('broll'), brolls: replacements },
        configRevision: currentRow.configRevision + 1, confirmedRevision: undefined, confirmedAt: undefined };
      changed = true;
    }
    if (!rows[entry.script.id].presentation) {
      rows[entry.script.id] = { ...rows[entry.script.id], presentation: defaultOralPresentation(humanId) };
      changed = true;
    }
    if (run.autoPrepare && !rows[entry.script.id].autoMaterialsMatched) {
      const previousRow = rows[entry.script.id], matched = matchOralAssets(entry, humanId, catalog);
      const missingScene = !oralAssetItems(previousRow, 'scene').length;
      const missingBroll = !oralAssetItems(previousRow, 'broll').length;
      const fillScene = missingScene && isOralAssetUsable(matched.scene);
      const fillBroll = missingBroll && isOralAssetUsable(matched.broll);
      if (fillScene || fillBroll || !missingBroll) {
        rows[entry.script.id] = { ...previousRow,
          assets: { ...previousRow.assets,
            ...(fillScene && { scene: matched.scene, scenes: undefined }),
            ...(fillBroll && { broll: matched.broll, brolls: matched.brolls }) },
          autoMaterialsMatched: !missingBroll || fillBroll,
          ...((fillScene || fillBroll) && { configRevision: previousRow.configRevision + 1,
            confirmedRevision: undefined, confirmedAt: undefined }) };
        changed = true;
      }
    }
  });
  for (const [id, row] of Object.entries(rows)) {
    if (row.approvalActive && !active.has(id)) {
      rows[id] = { ...row, approvalActive: false, confirmedRevision: undefined };
      changed = true;
    }
  }
  return changed ? { ...createOralRun(), ...run, selectedHumanIds: selected, humanScriptSignature, rows,
    ...((scriptsChanged || !equal(run.selectedHumanIds, selected)) && { humansConfirmedAt: undefined }) } : run;
}
function changeRow(run, scriptId, patch, { dropAudio = false } = {}) {
  const row = run?.rows?.[scriptId];
  if (!row) return run;
  const next = typeof patch === 'function' ? patch(row) : { ...row, ...patch };
  if (equal(row, next)) return run;
  return { ...run, rows: { ...run.rows, [scriptId]: { ...next,
    ...(dropAudio && { audio: undefined }), configRevision: row.configRevision + 1, confirmedRevision: undefined, confirmedAt: undefined } } };
}
export function assignHuman(run, scriptId, humanId) {
  if (humanId && !humanById(humanId)) throw Error('请选择目录中的预制数字人。');
  humanId = canonicalHumanId(humanId);
  const row = run?.rows?.[scriptId], human = humanById(humanId);
  if (!row || row.humanId === humanId) return run;
  return changeRow(run, scriptId, { ...row, humanId: human?.id || '', voiceId: human?.voiceId || '',
    presentation: defaultOralPresentation(humanId, row.presentation),
    assets: { ...row.assets, human: human ? asset('human', human.id, human.name, human.avatar) : missingAsset('human') } }, { dropAudio: true });
}
export function assignVoice(run, scriptId, voiceId) {
  if (voiceId && !voiceById(voiceId)) throw Error('请选择目录中的音色。');
  return changeRow(run, scriptId, row => ({ ...row, voiceId }), { dropAudio: true });
}
export function oralHumanSelection(run, requiredCount) {
  const ids = selectionIds(run?.selectedHumanIds);
  const required = Number.isSafeInteger(requiredCount) && requiredCount > 0 ? requiredCount : 0;
  const selected = ids.filter(Boolean).length, remaining = Math.max(0, required - selected), excess = Math.max(0, selected - required);
  const valid = required > 0 && selected === required && ids.slice(0, required).filter(Boolean).length === required;
  const issues = !required ? ['任务脚本数量无效。'] : remaining ? ['请为剩余 ' + remaining + ' 条脚本添加数字人。']
    : excess ? ['请移除 ' + excess + ' 位数字人，每条脚本对应一位。'] : [];
  return { required, selected, remaining, excess, valid, issues, ids };
}
export function setHumanSelection(value, ids, approved = [], requiredCount = approved.length) {
  let run = reconcileOralRun(value, approved);
  const selectedHumanIds = selectionIds(ids);
  if (!equal(run.selectedHumanIds, selectedHumanIds)) run = { ...run, selectedHumanIds, humansConfirmedAt: undefined };
  if (run.requiredHumanCount !== requiredCount) run = { ...run, requiredHumanCount: requiredCount };
  // Exactly one assignment per input; selecting more humans never creates scripts.
  approved.forEach((entry, index) => { run = assignHuman(run, entry.script.id, selectedHumanIds[humanIndex(entry, index)] || ''); });
  return run;
}
export function matchOralHumanSelection(run, approved, requiredCount, catalog = []) {
  const current = reconcileOralRun(run, approved, catalog);
  const selected = selectionIds(current.selectedHumanIds);
  const text = approved.map(entry => [entry.task?.theme, entry.task?.sellingPoints, entry.script?.body].join(' ')).join(' ');
  const keywords = { 'person-casual': ['生活', '家庭', '出行', '周末'], 'person-sport': ['运动', '活力', '驾控', '底盘'], 'person-moto': ['性能', '科技', '智驾', '产品'] };
  const score = human => [human.name, human.positioning, ...(human.keywords || keywords[human.id] || [])]
    .reduce((sum, word) => sum + (word && text.includes(word) ? 1 : 0), 0);
  const ranked = [...ORAL_PRESENTERS].sort((a, b) => score(b) - score(a));
  const matches = ranked.filter(human => !selected.includes(human.id));
  const required = Number.isSafeInteger(requiredCount) && requiredCount > 0 ? requiredCount : 0;
  const ids = [...selected];
  let reused = 0;
  for (let index = 0; index < required; index++) {
    if (!ids[index]) ids[index] = (matches.shift() || ranked[reused++ % ranked.length]).id;
  }
  return setHumanSelection(current, ids, approved, requiredCount);
}
/** Match on first entry only. Deliberately removed slots survive remount/reload. */
export function initializeOralHumanSelection(run, approved, requiredCount, catalog = []) {
  if (Object.hasOwn(run || {}, 'presenterId')) return setOralPresenter(run, run.presenterId, approved, requiredCount);
  if (run?.humanSelectionInitialized || !Number.isSafeInteger(requiredCount) || requiredCount < 1) return run;
  return { ...matchOralHumanSelection(run, approved, requiredCount, catalog), humanSelectionInitialized: true };
}
export function setOralPresenter(run, humanId, approved = [], requiredCount = approved.length) {
  const presenterId = humanById(humanId)?.id || '';
  return { ...setHumanSelection({ ...run, presenterId }, Array.from({ length: requiredCount }, () => presenterId), approved, requiredCount),
    presenterId, humanSelectionInitialized: true };
}
export function setOralHumanSlot(run, index, humanId, approved, requiredCount) {
  if (!Number.isSafeInteger(index) || index < 0 || index >= requiredCount) return run;
  humanId = canonicalHumanId(humanId);
  if (humanId && !humanById(humanId)) return run;
  const selected = selectionIds(run?.selectedHumanIds);
  const ids = Array.from({ length: requiredCount }, (_, slot) => selected[slot] || '');
  ids[index] = humanId || '';
  return { ...setHumanSelection(run, ids, approved, requiredCount), humanSelectionInitialized: true };
}
export function setOralStrategy(run, strategy) {
  if (!ORAL_STRATEGIES.includes(strategy)) throw Error('生成策略不受支持。');
  if (run.strategy === strategy) return run;
  // Separate audio remains reusable across a strategy change if its binding still
  // matches; asset confirmations bind the strategy and must always be renewed.
  const rows = Object.fromEntries(Object.entries(run.rows || {}).map(([id, row]) => [id,
    { ...row, audio: audioMatchesRow(row.audio, row) ? row.audio : undefined,
      configRevision: row.configRevision + 1, confirmedRevision: undefined, confirmedAt: undefined }]));
  return { ...run, strategy, rows };
}
export function updateOralAsset(run, scriptId, kind, replacement) {
  if (!ORAL_ASSET_KINDS.includes(kind)) throw Error('不支持此素材类型。');
  if (!replacement || !statuses.has(replacement.status)) throw Error('素材状态无效。');
  if (replacement.ignored && !optional.has(kind)) throw Error(ORAL_ASSET_LABELS[kind] + '不可忽略。');
  return changeRow(run, scriptId, row => ({ ...row, assets: { ...row.assets,
    [kind]: { ...replacement, kind, ignored: Boolean(replacement.ignored) },
    ...(Array.isArray(row.assets?.[kind + 's']) && { [kind + 's']: isOralAssetUsable(replacement) ? [{ ...replacement, kind }] : [] }) } }), { dropAudio: kind === 'human' });
}

/** Explicit lists take precedence; old saved tasks retain their single assets. */
export function oralAssetItems(row, kind) {
  const list = row?.assets?.[kind + 's'];
  if (Array.isArray(list)) return list;
  const item = row?.assets?.[kind];
  return item && !item.ignored && (item.src || item.status !== 'missing') ? [item] : [];
}

export function setOralAssetItems(run, scriptId, kind, items) {
  if (!['scene', 'broll'].includes(kind) || !Array.isArray(items)) throw Error('素材列表无效。');
  if (kind === 'scene' && !items.length) throw Error('请至少保留一个场景。');
  if (items.some(item => !isOralAssetUsable(item))) throw Error('请添加可用素材。');
  if (kind === 'broll' && items.some(item => !String(item.ref.type).startsWith('video'))) throw Error('空镜必须是可用视频。');
  if (kind === 'scene' && items.some(item => !String(item.ref.type).startsWith('image'))) throw Error('场景必须是可用图片。');
  return changeRow(run, scriptId, row => ({ ...row, assets: { ...row.assets,
    [kind + 's']: items.map(item => ({ ...item, kind })), [kind]: items[0] || missingAsset(kind) } }));
}
export function ignoreOralAsset(run, scriptId, kind, ignored = true) {
  if (!optional.has(kind)) throw Error(ORAL_ASSET_LABELS[kind] + '不可忽略。');
  const row = run?.rows?.[scriptId];
  return row ? updateOralAsset(run, scriptId, kind, { ...(row.assets[kind] || missingAsset(kind)), ignored }) : run;
}
export function audioMatchesRow(audio, row) {
  return Boolean(audio?.src && row && audio.scriptRevision === row.scriptRevision && audio.humanId === row.humanId && audio.voiceId === row.voiceId);
}

// Show the latest submitted output for each current script/configuration only.
export function oralGenerationOutputs(run = {}) {
  const latest = new Map();
  const timestamp = value => typeof value === 'number' ? value : Date.parse(value) || 0;
  const jobs = [...(run.jobs || [])].sort((a, b) => timestamp(b.createdAt) - timestamp(a.createdAt));
  for (const job of jobs) for (const row of job.rows || []) {
    const prepared = run.rows?.[row.scriptId];
    const config = row.snapshot?.config || row.snapshot?.row || row.snapshot || row;
    const revision = row.scriptRevision ?? row.snapshot?.script?.revision ?? config.scriptRevision;
    if (!prepared || prepared.approvalActive === false || prepared.scriptRevision !== revision ||
      prepared.configRevision !== config.configRevision || (job.strategy || config.strategy || 'separate') !== (run.strategy || 'separate')) continue;
    const slot = drawKey(row);
    if (!latest.has(slot)) latest.set(slot, { job, row });
  }
  return [...latest.values()].sort((a, b) => (a.row.sequence || a.row.snapshot?.task?.sequence || 0) - (b.row.sequence || b.row.snapshot?.task?.sequence || 0) || drawIndexOf(a.row) - drawIndexOf(b.row));
}

export function oralGenerationState(run, pending = false, requiredCount) {
  const outputs = oralGenerationOutputs(run);
  const finished = row => ['completed', 'succeeded', 'ready', 'approved', 'rejected'].includes(row.status);
  const waiting = row => ['waiting_keyframes', 'awaiting_keyframes', 'awaiting-keyframes'].includes(row.status);
  const completedOutputs = outputs.filter(({ row }) => finished(row));
  const failedOutputs = outputs.filter(({ row }) => row.status === 'failed');
  const waitingOutputs = outputs.filter(({ row }) => waiting(row));
  const expectedCount = requiredCount ?? Object.values(run?.rows || {}).filter(row => row.approvalActive !== false).length;
  const missingCount = Math.max(0, expectedCount - outputs.length);
  const generating = pending || !outputs.length || outputs.some(({ row }) => !finished(row) && row.status !== 'failed' && !waiting(row));
  const title = generating ? '批量生成中...' : waitingOutputs.length ? '请确认视频关键帧' : failedOutputs.length ? completedOutputs.length ? '部分视频生成失败' : '视频生成失败' : missingCount ? '待生成剩余视频' : '已完成';
  return { outputs, completedOutputs, failedOutputs, waitingOutputs, generating, title, expectedCount, missingCount };
}
export function setOralAudio(run, scriptId, audio) {
  const row = run?.rows?.[scriptId];
  if (!row || !audioMatchesRow(audio, row)) return run; // Late response for old configuration.
  return changeRow(run, scriptId, { ...row, audio: { ...audio, approvedAt: undefined } });
}
export function approveOralAudio(run, scriptId, now = stamp()) {
  const row = run?.rows?.[scriptId];
  if (!row || !audioMatchesRow(row.audio, row) || row.audio.check?.passed !== true) return run;
  if (row.audio.approvedAt) return run;
  return changeRow(run, scriptId, { ...row, audio: { ...row.audio, approvedAt: now } });
}
export function isOralAssetUsable(item) {
  return Boolean(item && usableStatuses.has(item.status) && !item.ignored && item.src && item.ref?.id);
}
export function validateOralRow(row, strategy = 'separate') {
  const issues = [];
  if (!row) return ['脚本尚未准备素材。'];
  if (!ORAL_STRATEGIES.includes(strategy)) issues.push('生成策略无效。');
  if (row.approvalActive === false) issues.push('脚本已修改，请重新自检和确认。');
  if (!Number.isSafeInteger(row.scriptRevision) || row.scriptRevision < 1 || !Number.isSafeInteger(row.configRevision) || row.configRevision < 1) issues.push('配置版本无效，请重新准备。');
  if (!humanById(row.humanId)) issues.push('请选择预制数字人。');
  if (!voiceById(row.voiceId)) issues.push('请选择音色。');
  if (!isOralAssetUsable(row.assets?.human)) issues.push('数字人形象缺失，请补齐。');
  for (const kind of ['scene', 'broll']) {
    const items = oralAssetItems(row, kind);
    if (kind === 'scene' && !items.length) issues.push('请至少添加一个场景。');
    if (items.some(item => !isOralAssetUsable(item))) issues.push(ORAL_ASSET_LABELS[kind] + '缺失，请补齐。');
    if (items.some(item => !String(item?.ref?.type || '').startsWith(kind === 'scene' ? 'image' : 'video')))
      issues.push(kind === 'scene' ? '场景必须是可用图片。' : '空镜必须是可用视频。');
  }
  if (row.assets?.human?.status === 'matched' && row.assets.human.ref?.id !== row.humanId) issues.push('数字人形象与分配不一致。');
  if (strategy === 'separate') {
    if (!audioMatchesRow(row.audio, row) || row.audio.check?.passed !== true ||
      (row.audio.check.inputRevision !== undefined && row.audio.check.inputRevision !== row.scriptRevision)) issues.push('当前版本音频需生成并通过 mock / 规则自检。');
    else if (!row.audio.approvedAt) issues.push('请试听并确认当前版本音频。');
  }
  return issues;
}
export function estimateOralRun(run, approved = []) {
  const rows = approved.map(entry => run?.rows?.[entry.script.id]).filter(Boolean);
  const duration = approved.reduce((sum, entry) => sum + Math.max(6, Math.min(60, Math.ceil(String(entry.script.body || '').length / 7))), 0);
  const seconds = Math.round(duration * (run?.strategy === 'combined' ? 1.1 : .8) + rows.length * (run?.keyframeReview ? 8 : 3));
  const cost = Number((duration * (run?.strategy === 'combined' ? .045 : .04) + rows.reduce((n, row) => n + Object.values(row.assets || {}).filter(item => item.status === 'generated').length * .2, 0)).toFixed(2));
  return { seconds, cost, label: 'mock 估算', duration };
}
export function generateOralAsset(kind, row) {
  if (!ORAL_ASSET_KINDS.includes(kind)) throw Error('不支持此素材类型。');
  if (kind === 'broll') return matchOralAssets({ task: { theme: row?.task?.theme || 'LS9' } }, row?.humanId).broll;
  const id = 'oral-mock-' + kind + '-' + hash([row?.scriptId, row?.scriptRevision, row?.configRevision].join(':'));
  const src = kind === 'human'
    ? humanById(row?.humanId)?.avatar || 'assets/digital-human-front.jpg' : 'assets/mock-generated-image.svg';
  return { ...asset(kind, id, ORAL_ASSET_LABELS[kind] + ' · AIGC mock', src), status: 'generated', mode: 'mock', label: 'AIGC mock（示例素材）',
    ref: { source: 'production-generated', id, type: kind === 'broll' ? 'video' : 'image', name: ORAL_ASSET_LABELS[kind] + ' · AIGC mock' } };
}
/** Upload bytes to the owned persistent media store; only stable references enter the document. */
export async function uploadOralAsset(kind, file) {
  if (![...ORAL_ASSET_KINDS, 'oral-template', 'mixcut-template'].includes(kind)) throw Error('不支持此素材类型。');
  if (!file?.size) throw Error('请选择有内容的文件。');
  const accepted = kind === 'broll' ? ['video/mp4', 'video/webm'] : ['image/png', 'image/jpeg', 'image/webp'];
  if (!accepted.includes(file.type)) throw Error(kind === 'broll' ? '空镜请上传 MP4 或 WebM 视频。' : '请上传 PNG、JPEG 或 WebP 图片。');
  if (file.size > 12 * 1024 * 1024) throw Error('当前本地上传支持单个文件不超过 12 MB。');
  const src = await new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(Error('读取文件失败，请重试。')); reader.readAsDataURL(file);
  });
  const response = await fetch('api/production-jobs/assets', { method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, name: file.name, src }) });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw Error(result?.message || '素材上传失败，请重试。');
  const saved = result.asset || result;
  if (!saved.src || !saved.ref?.id) throw Error('上传结果缺少稳定素材引用，请重试。');
  return { ...saved, kind, status: 'uploaded', ignored: false };
}
export function confirmOralRows(run, scriptIds, now = stamp()) {
  const wanted = new Set(scriptIds);
  return { ...run, rows: Object.fromEntries(Object.entries(run.rows || {}).map(([id, row]) => [id,
    wanted.has(id) && !validateOralRow(row, run.strategy).length ? { ...row, confirmedRevision: row.configRevision, confirmedAt: now } : row])) };
}
