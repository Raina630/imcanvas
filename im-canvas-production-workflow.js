import { normalizeGraphicPaletteIds, getGraphicPalette } from './im-canvas-graphic-palettes.js';
import { validDrawCount } from './im-canvas-production-draws.js';
import { oralBriefText } from './im-canvas-oral-brief.js';
import { appendCanvasNodes } from './im-canvas-node-names.js';
import { freeCardPosition, nodeBounds } from './im-canvas-human-nodes.js';
import { normalizeProductionType, productionTypeLabel } from './im-canvas-production-types.js';

export const BUSINESS_TIME_ZONE = 'Asia/Shanghai';
export const SCHEDULE_SOURCE = 'https://my.feishu.cn/sheets/CXnis5Q3GhWqcttOKCbc41H9nAf?sheet=PujGQ3';
export const CONTENT_TYPES = Object.freeze(['数字人口播', '图文讲解', '产品混剪']);

/** @typedef {{id:string,date:string,contentType:string,theme:string,projectName?:string,sellingPoints:string,sourceRowId:string,sequence:number,paletteId?:string}} Task */
/** @typedef {{id:string,taskId:string,body:string,revision:number,skillKey?:string,check?:object,approvedRevision?:number,approvedAt?:string}} Script */
/** @typedef {{id:string,name:string,positioning:string,avatar:string,voiceId:string}} DigitalHuman */
/** @typedef {{id:string,kind:'human'|'scene'|'prop'|'broll',status:'matched'|'missing'|'uploaded'|'generated',ignored?:boolean,src?:string,ref?:object}} AssetItem */
/** @typedef {{scriptId:string,scriptRevision:number,taskId:string,configRevision:number,humanId:string,voiceId:string,assets:Object<string,AssetItem>,audio?:object,confirmedRevision?:number}} OralPreparationRow */
/** @typedef {{id:string,projectId:string,scheduleId:string,strategy:'separate'|'combined',keyframeReview:boolean,rows:Array<object>,status:string}} RenderJob */

const text = value => String(value ?? '').trim();
// Empty selections stay in the form draft. Persist only complete, known selections.
function validGraphicPaletteIds(value) {
  return Array.isArray(value) && value.length && value.every(id => typeof id === 'string' && getGraphicPalette(id))
    ? normalizeGraphicPaletteIds(value) : null;
}
const nowISO = value => new Date(value ?? Date.now()).toISOString();
const activeStatuses = new Set(['queued', 'generating', 'checking']);
function hash(value) {
  let result = 2166136261;
  for (const char of String(value)) result = Math.imul(result ^ char.codePointAt(0), 16777619);
  return (result >>> 0).toString(36);
}
const bodyHash = node => hash(node.content || '');
const taskSignature = task => JSON.stringify([task?.date, normalizeProductionType(task?.contentType), task?.theme, task?.sellingPoints]);
const clearReview = production => ({ ...production, check: undefined, approvedRevision: undefined, approvedAt: undefined, error: undefined });
const sameScript = (node, id) => node.id === id && node.production?.role === 'script';
const isDailyMixcutRow = (control, row) => Boolean(control?.production?.dailyRowId) &&
  normalizeProductionType(row?.contentType) === '产品混剪';

export function businessDate(now = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(now));
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function normalizeScheduleRows(rawRows, date = businessDate()) {
  if (!Array.isArray(rawRows)) throw Error('排期数据格式错误，请重新读取。');
  if (!validDate(date)) throw Error('业务日期格式错误。');
  const rows = [], issues = [], ids = new Set();
  rawRows.forEach((raw, index) => {
    const row = raw && typeof raw === 'object' ? raw : {};
    const id = text(row.id ?? row.rowId) || 'row-' + (index + 1);
    const rowDate = text(row.date ?? row['日期']);
    const issue = message => issues.push({ rowId: id, rowNumber: index + 1, message });
    if (!validDate(rowDate)) { issue('日期须为有效的 YYYY-MM-DD 日期。'); return; }
    if (rowDate !== date) return;
    const contentType = normalizeProductionType(row.contentType ?? row.taskType ?? row.type ?? row['任务类型'] ?? row['内容类型']);
    const quantityRaw = row.quantity ?? row['数量'];
    let quantity = !['string', 'number'].includes(typeof quantityRaw) ||
      (typeof quantityRaw === 'string' && !quantityRaw.trim()) ? NaN : Number(quantityRaw);
    const theme = text(row.theme ?? row['任务主题'] ?? row['主题']);
    const projectName = text(row.projectName ?? row['所属项目']);
    const sellingPoints = Array.isArray(row.sellingPoints ?? row['卖点'])
      ? (row.sellingPoints ?? row['卖点']).map(text).filter(Boolean).join('、') : text(row.sellingPoints ?? row['卖点']);
    const hasPalettes = contentType === '图文讲解' && Object.hasOwn(row, 'graphicPaletteIds');
    const graphicPaletteIds = hasPalettes ? validGraphicPaletteIds(row.graphicPaletteIds) : null;
    if (graphicPaletteIds) quantity = graphicPaletteIds.length;
    const invalid = [];
    if (hasPalettes && !graphicPaletteIds) invalid.push('模板配色须为有效且非空的配色列表');
    if (!CONTENT_TYPES.includes(contentType)) invalid.push('任务类型须为数字人口播、图文讲解或视频混剪');
    if (!Number.isSafeInteger(quantity) || quantity < 1) invalid.push('数量须为正整数');
    if (row.drawCount !== undefined && !validDrawCount(row.drawCount)) invalid.push('每组抽卡份数须为正整数');
    if (!theme) invalid.push('缺少主题');
    if (ids.has(id)) invalid.push('排期行标识重复');
    if (invalid.length) { issue(invalid.join('；') + '。'); return; }
    ids.add(id);
    rows.push({ id, date: rowDate, contentType, quantity, ...(row.drawCount !== undefined && { drawCount: row.drawCount }), theme, ...(projectName && { projectName }), sellingPoints, ...(graphicPaletteIds && { graphicPaletteIds }) });
  });
  return { rows, issues };
}

export function productionScheduleId(date, sourceUrl = SCHEDULE_SOURCE) {
  return 'production-' + hash(sourceUrl) + '-' + date;
}

/** A daily workbench run represents one source row, including all its copies. */
export function dailyTaskId(date, rowId, sourceUrl = SCHEDULE_SOURCE) {
  return 'daily-' + hash(sourceUrl) + '-' + date + '-' + hash(rowId);
}

export function dailyCreationHash({ date = businessDate(), rowId } = {}) {
  if (!validDate(date)) throw Error('每日创作日期格式错误。');
  const query = new URLSearchParams({ date });
  if (text(rowId)) query.set('row', text(rowId));
  return '#daily-creation?' + query;
}

export function parseDailyCreationEntry(fragment, today = businessDate()) {
  const raw = String(fragment || '');
  const separator = raw.indexOf('?');
  const route = separator === -1 ? raw : raw.slice(0, separator);
  if (route !== '#daily-creation') return null;
  const query = new URLSearchParams(separator === -1 ? '' : raw.slice(separator + 1));
  if (query.getAll('date').length > 1 || query.getAll('row').length > 1) return null;
  const date = query.has('date') ? query.get('date') : today;
  if (!validDate(date)) return null;
  const rowId = text(query.get('row'));
  return { date, ...(rowId && { rowId }) };
}

function dailyState(value) {
  return value?.version === 1 && Array.isArray(value.nodes) ? value
    : { ...(value && typeof value === 'object' ? value : {}), version: 1,
      nodes: Array.isArray(value?.nodes) ? value.nodes : [] };
}

/** Opening a task takes a snapshot only; script execution remains an explicit action. */
export function ensureDailyTask(dailyCreation, { row, sourceUrl = SCHEDULE_SOURCE }) {
  const state = dailyState(dailyCreation);
  const normalized = normalizeScheduleRows([row], text(row?.date));
  if (!normalized.rows.length) throw Error(normalized.issues[0]?.message || '此任务排期无法读取。');
  let snapshot = normalized.rows[0];
  const runId = dailyTaskId(snapshot.date, snapshot.id, sourceUrl);
  const existing = state.nodes.find(node => node.id === runId && node.production?.role === 'schedule');
  if (existing?.production.tasksConfirmedAt) return { state, runId };
  if (existing) {
    if (existing.production.taskBriefEdited && existing.production.rows?.[0]) {
      const brief = existing.production.rows[0];
      snapshot = { ...snapshot, quantity: brief.quantity, ...(brief.drawCount !== undefined && { drawCount: brief.drawCount }), sellingPoints: oralBriefText({ ...snapshot, sellingPoints: brief.sellingPoints }),
        ...(snapshot.contentType === '图文讲解' && brief.graphicPaletteIds && { graphicPaletteIds: [...brief.graphicPaletteIds] }) };
    }
    if (JSON.stringify(existing.production.rows?.[0]) === JSON.stringify(snapshot) &&
      existing.production.selectedRowIds?.length === 1 && existing.production.selectedRowIds[0] === snapshot.id) return { state, runId };
    return { runId, state: { ...state, nodes: state.nodes.map(node => node === existing ? {
      ...node, title: snapshot.theme,
      production: { ...node.production, revision: (node.production.revision || 1) + 1,
        rows: [snapshot], selectedRowIds: [snapshot.id], issues: [], error: undefined },
    } : node) } };
  }
  const control = { id: runId, kind: '文本', title: snapshot.theme, groupId: runId + '-group',
    x: 0, y: 0, width: 660, height: 620, content: '',
    production: { role: 'schedule', schemaVersion: 1, revision: 1, date: snapshot.date,
      sourceUrl, dailyRowId: snapshot.id, ...(state.refreshGeneration && { generation:state.refreshGeneration }), rows: [snapshot], issues: [], selectedRowIds: [snapshot.id] } };
  return { runId, state: { ...state, nodes: [...state.nodes, control] } };
}

/** Save editable daily-task fields without changing already started work. */
export function updateDailyTaskBrief(nodes, scheduleId, brief = {}) {
  const { quantity: requestedQuantity, sellingPoints } = brief;
  if (typeof sellingPoints !== 'string') return nodes;
  const control = nodes.find(node => node.id === scheduleId && node.production?.role === 'schedule');
  const p = control?.production;
  if (!control || control.locked || p.tasksConfirmedAt || !p.dailyRowId || p.rows?.length !== 1) return nodes;
  const row = p.rows[0], points = text(sellingPoints);
  const drawCount = Object.hasOwn(brief, 'drawCount') ? brief.drawCount : row.drawCount;
  if (drawCount !== undefined && !validDrawCount(drawCount)) return nodes;
  const hasPalettes = normalizeProductionType(row.contentType) === '图文讲解' && Object.hasOwn(brief, 'graphicPaletteIds');
  const graphicPaletteIds = hasPalettes ? validGraphicPaletteIds(brief.graphicPaletteIds) : null;
  if (hasPalettes && !graphicPaletteIds) return nodes;
  const selectedPalettes = graphicPaletteIds || row.graphicPaletteIds;
  const quantity = selectedPalettes?.length || requestedQuantity;
  if (!Number.isSafeInteger(quantity) || quantity < 1) return nodes;
  if (p.taskBriefEdited && row.drawCount === drawCount && row.quantity === quantity && row.sellingPoints === points &&
      (!hasPalettes || JSON.stringify(row.graphicPaletteIds) === JSON.stringify(graphicPaletteIds))) return nodes;
  return nodes.map(node => node !== control ? node : { ...node,
    production: { ...p, revision: (p.revision || 1) + 1, taskBriefEdited: true,
      rows: [{ ...row, quantity, ...(drawCount !== undefined && { drawCount }), sellingPoints: points, ...(hasPalettes && { graphicPaletteIds }) }] },
  });
}

/** Replace this task's scripts with a new generation; old responses cannot match its IDs. */
export function regenerateDailyTask(nodes, scheduleId, brief, now = Date.now()) {
  const control = nodes.find(node => node.id === scheduleId && node.production?.role === 'schedule');
  if (!control || control.locked || !control.production.dailyRowId || control.production.rows?.length !== 1 ||
      nodes.some(node => node.production?.scheduleId === scheduleId && node.locked) ||
      brief?.drawCount !== undefined && !validDrawCount(brief.drawCount) ||
      !Number.isSafeInteger(brief?.quantity) || brief.quantity < 1 || typeof brief.sellingPoints !== 'string') return nodes;
  if (!control.production.tasksConfirmedAt) return confirmProductionTasks(updateDailyTaskBrief(nodes, scheduleId, brief), scheduleId, now);
  const generation = (control.production.generation || 0) + 1;
  const reset = nodes.filter(node => node.production?.scheduleId !== scheduleId).map(node => node !== control ? node : {
    ...node, production: { ...node.production, tasksConfirmedAt: undefined, generation },
  });
  return confirmProductionTasks(updateDailyTaskBrief(reset, scheduleId, brief), scheduleId, now);
}

export function findDailyTask(nodes, date, rowId, sourceUrl = SCHEDULE_SOURCE) {
  const id = dailyTaskId(date, rowId, sourceUrl);
  return nodes.find(node => node.id === id && node.production?.role === 'schedule');
}

/** Preserve old canvas cards as snapshots while adopting their business records once. */
export function migrateDailyCreation(doc = {}) {
  const canvasNodes = Array.isArray(doc.nodes) ? doc.nodes : [];
  const original = dailyState(doc.dailyCreation);
  let state = original;
  const canonicalRuns = new Set(state.nodes.filter(node => node.production?.role === 'schedule').map(node => node.id));
  const occupiedIds = new Set(state.nodes.map(node => node.id));
  const migrated = new Set(Array.isArray(state.legacyMigrations) ? state.legacyMigrations : []);
  const legacyRuns = new Map();
  let changed = state !== doc.dailyCreation;

  for (const control of canvasNodes.filter(node => node.production?.role === 'schedule')) {
    const p = control.production;
    const sourceUrl = p.sourceUrl || SCHEDULE_SOURCE;
    const rows = Array.isArray(p.rows) ? p.rows : [];
    const selected = new Set(Array.isArray(p.selectedRowIds) ? p.selectedRowIds : rows.map(row => row.id));
    const runIds = [];
    for (const row of rows) {
      let ensured;
      try { ensured = ensureDailyTask(state, { row, sourceUrl }); }
      catch { continue; } // The complete invalid record remains on its historical canvas card.
      const { runId } = ensured;
      runIds.push(runId);
      if (canonicalRuns.has(runId)) continue;
      state = ensured.state;
      const confirmed = Boolean(p.tasksConfirmedAt) && selected.has(row.id);
      state = { ...state, nodes: state.nodes.map(node => node.id === runId ? {
        ...node, production: { ...node.production,
          ...(confirmed && { tasksConfirmedAt: p.tasksConfirmedAt,
            // Historical confirmed runs may still reference a later candidate.
            ...(isDailyMixcutRow(node, row) && { rows: [{ ...node.production.rows[0], quantity: Number(row.quantity) }] }) }),
          legacyScheduleId: control.id },
      } : node) };
      occupiedIds.add(runId);
      if (confirmed) {
        const scripts = canvasNodes.filter(node => node.production?.role === 'script' &&
          node.production.scheduleId === control.id && node.production.task?.sourceRowId === row.id);
        const additions = [];
        for (const script of scripts) {
          if (occupiedIds.has(script.id)) continue;
          const { pendingGeneration, agentTask, storyboardPending, ...record } = script;
          additions.push({ ...record, groupId: runId + '-group',
            production: { ...record.production, scheduleId: runId, task: { ...record.production.task } } });
          occupiedIds.add(script.id);
        }
        if (additions.length) state = { ...state, nodes: [...state.nodes, ...additions] };
      }
      canonicalRuns.add(runId);
    }
    legacyRuns.set(control.id, runIds);
    migrated.add(control.id);
  }

  if (legacyRuns.size) {
    state = { ...state, legacyMigrations: [...migrated] };
    changed = true;
  }
  if (state.nodes.some(node => node.production?.role === 'script' && activeStatuses.has(node.production.status))) {
    state = { ...state, nodes: recoverProductionNodes(state.nodes) };
    changed = true;
  }
  const nodes = canvasNodes.map(node => {
    const p = node.production;
    if (!p || !['schedule', 'script'].includes(p.role)) return node;
    const { pendingGeneration, agentTask, storyboardPending, ...source } = node;
    const copy = detachProductionCopy(source);
    const runIds = p.role === 'schedule' ? legacyRuns.get(node.id) || []
      : legacyRuns.get(p.scheduleId) || [];
    const title = p.role === 'schedule' ? (p.date ? p.date + ' · ' : '') + '每日创作 · 历史快照'
      : (node.title || '脚本') + ' · 历史快照';
    changed = true;
    return { ...copy, title,
      ...(p.role === 'schedule' && node.content && { content: copy.content + '\n\n原内容：\n' + node.content }),
      legacyProduction: p,
      dailyCreationLegacy: { version: 1, role: p.role, runIds },
    };
  });
  return { nodes, dailyCreation: state, changed };
}

/** Keep migrated daily-task snapshots in storage without expanding them on the canvas. */
export function restoreDailyCreationCanvas(doc = {}) {
  const migrated = migrateDailyCreation(doc);
  const snapshots = migrated.nodes.filter(node => node.dailyCreationLegacy);
  if (!snapshots.length) return { ...migrated, edges: doc.edges || [] };
  const hiddenIds = new Set(snapshots.map(node => node.id));
  const archived = new Map((migrated.dailyCreation.legacyCanvasNodes || []).map(node => [node.id, node]));
  snapshots.forEach(node => archived.set(node.id, node));
  const edges = doc.edges || [];
  const archivedEdges = new Map((migrated.dailyCreation.legacyCanvasEdges || []).map(edge => [edge.id || JSON.stringify(edge), edge]));
  edges.filter(edge => hiddenIds.has(edge.from) || hiddenIds.has(edge.to))
    .forEach(edge => archivedEdges.set(edge.id || JSON.stringify(edge), edge));
  return { ...migrated, changed: true,
    nodes: migrated.nodes.filter(node => !hiddenIds.has(node.id)),
    edges: edges.filter(edge => !hiddenIds.has(edge.from) && !hiddenIds.has(edge.to)),
    dailyCreation: { ...migrated.dailyCreation, legacyCanvasNodes: [...archived.values()], legacyCanvasEdges: [...archivedEdges.values()] },
  };
}

export function appendProductionSchedule(current, { rows, issues = [], date = businessDate(), sourceUrl = SCHEDULE_SOURCE }, position) {
  const id = productionScheduleId(date, sourceUrl);
  const existing = current.nodes.find(node => node.id === id && node.production?.role === 'schedule');
  if (existing?.production.tasksConfirmedAt) return {};
  if (existing) {
    const known = new Set(existing.production.rows.map(row => row.id));
    const selected = new Set(existing.production.selectedRowIds || []);
    const selectedRowIds = rows.filter(row => selected.has(row.id) || !known.has(row.id)).map(row => row.id);
    return { nodes: current.nodes.map(node => node.id === id ? {
      ...node, production: { ...node.production, rows, issues, selectedRowIds, error: undefined },
    } : node) };
  }
  const occupied = current.nodes.map(nodeBounds);
  const origin = freeCardPosition(position?.x ?? 116, position?.y ?? 112,
    (position?.x ?? 116) + 660, 660, 620, occupied);
  const node = { id, kind: '文本', title: date + ' · 今日生产', groupId: id + '-group',
    x: origin.x, y: origin.y, width: 660, height: 620, content: '',
    production: { role: 'schedule', schemaVersion: 1, revision: 1, date, sourceUrl, rows, issues,
      selectedRowIds: rows.map(row => row.id) } };
  const additions = appendCanvasNodes(current, [node]);
  const groups = current.groupNames || { byId: {}, nextNumber: 1, nextManualNumber: 1 };
  return { ...additions, groupNames: { ...groups, byId: { ...groups.byId, [node.groupId]: date + ' · 内容生产' } } };
}

export function setProductionSelection(nodes, scheduleId, rowId, selected) {
  return nodes.map(node => {
    if (node.id !== scheduleId || node.production?.role !== 'schedule' || node.production.tasksConfirmedAt) return node;
    if (!node.production.rows.some(row => row.id === rowId)) return node;
    const ids = new Set(node.production.selectedRowIds);
    const use = selected ?? !ids.has(rowId);
    if (use) ids.add(rowId); else ids.delete(rowId);
    return { ...node, production: { ...node.production, selectedRowIds: [...ids] } };
  });
}

export function confirmProductionTasks(nodes, scheduleId, now = Date.now()) {
  const control = nodes.find(node => node.id === scheduleId && node.production?.role === 'schedule');
  if (!control || control.production.tasksConfirmedAt) return nodes;
  const selected = new Set(control.production.selectedRowIds || []);
  const snapshots = control.production.rows;
  const rows = snapshots.filter(row => selected.has(row.id));
  if (!rows.length) return nodes;
  const additions = [], revised = new Map();
  const occupied = nodes.map(nodeBounds);
  for (const row of rows) {
    for (let index = 0; index < row.quantity; index++) {
      const baseId = scheduleId + '-task-' + hash(row.id) + '-' + (index + 1);
      const suffix = control.production.generation ? '-generation-' + control.production.generation : '';
      const taskId = baseId + suffix;
      const id = baseId + '-script' + suffix;
      const task = { id: taskId, date: row.date, contentType: row.contentType, theme: row.theme,
        ...(row.projectName && { projectName: row.projectName }),
        sellingPoints: row.sellingPoints, sourceRowId: row.id, sequence: index + 1,
        ...(row.drawCount !== undefined && { drawCount: row.drawCount }),
        ...(row.graphicPaletteIds?.[index] && { paletteId: row.graphicPaletteIds[index] }) };
      const existing = nodes.find(node => node.id === id);
      if (existing) {
        if (existing.production?.role === 'script' && (taskSignature(existing.production.task) !== taskSignature(task) || existing.production.task.paletteId !== task.paletteId)) {
          revised.set(id, { ...existing, generatedPreview: undefined, pendingGeneration: undefined,
            production: { ...clearReview(existing.production), task,
              revision: existing.production.revision + 1, bodyHash: bodyHash(existing),
              status: 'needs-check', attemptId: undefined } });
        }
        continue;
      }
      const position = freeCardPosition(control.x + 736, control.y, control.x + 736 + 900, 420, 440, occupied);
      const node = { id, groupId: control.groupId, kind: '文本', title: productionTypeLabel(row.contentType) + ' · ' + row.theme + ' ' + (index + 1),
        ...position, width: 420, height: 440, content: '',
        production: { role: 'script', schemaVersion: 1, scheduleId, task, scriptId: id, revision: 1,
          bodyHash: hash(''), status: 'queued' } };
      additions.push(node);
      occupied.push(nodeBounds(node));
    }
  }
  return [...nodes.map(node => node.id === scheduleId ? {
    ...node, production: { ...node.production, rows: snapshots, tasksConfirmedAt: nowISO(now) },
  } : revised.get(node.id) || node), ...additions];
}

export function productionEdges(nodes, existingEdges = []) {
  const ids = new Set(existingEdges.map(edge => edge.id));
  const nodeIds = new Set(nodes.map(node => node.id));
  const added = nodes.flatMap(node => {
    if (node.production?.role !== 'script' || !nodeIds.has(node.production.scheduleId)) return [];
    const id = node.production.scheduleId + '-to-' + node.id;
    return ids.has(id) ? [] : [{ id, from: node.production.scheduleId, to: node.id, fromSide: 'right', toSide: 'left', directed: true }];
  });
  return [...existingEdges, ...added];
}

export function markScriptRunning(nodes, id, attemptId) {
  if (!attemptId) throw Error('生成请求缺少标识。');
  return nodes.map(node => sameScript(node, id) ? { ...node,
    production: { ...clearReview(node.production), status: 'generating', attemptId } } : node);
}

export function applyScriptGeneration(nodes, id, { attemptId, inputRevision, body, skillKey }) {
  return nodes.map(node => {
    if (!sameScript(node, id)) return node;
    const p = node.production;
    if (p.attemptId !== attemptId || p.revision !== inputRevision || p.status !== 'generating') return node;
    if (typeof body !== 'string' || !body.trim()) return { ...node,
      production: { ...clearReview(p), status: 'failed', attemptId: undefined, error: 'Skill 未返回脚本内容，请重试。' } };
    return { ...node, content: body,
      production: { ...clearReview(p), revision: p.revision + 1, bodyHash: hash(body), status: 'checking', attemptId, skillKey } };
  });
}

export function markScriptChecking(nodes, id, attemptId) {
  if (!attemptId) throw Error('自检请求缺少标识。');
  return nodes.map(node => sameScript(node, id) ? { ...node,
    production: { ...clearReview(node.production), status: 'checking', attemptId } } : node);
}

export function applyScriptCheck(nodes, id, { attemptId, inputRevision, result }) {
  return nodes.map(node => {
    if (!sameScript(node, id)) return node;
    const p = node.production;
    if (p.attemptId !== attemptId || p.revision !== inputRevision || p.status !== 'checking') return node;
    const issues = Array.isArray(result?.issues) ? result.issues : [];
    const passed = (result?.passed === true || result?.status === 'passed') &&
      !issues.some(issue => ['blocking', 'error'].includes(issue.severity));
    const check = { ...result, passed, status: passed ? 'passed' : 'failed', issues, inputRevision };
    return { ...node, production: { ...p, check, status: passed ? 'ready' : 'needs-check', error: undefined } };
  });
}

export function failProductionScript(nodes, id, { attemptId, inputRevision, error }) {
  return nodes.map(node => {
    if (!sameScript(node, id)) return node;
    const p = node.production;
    if (p.attemptId !== attemptId || p.revision !== inputRevision || !activeStatuses.has(p.status)) return node;
    return { ...node, production: { ...clearReview(p), attemptId: undefined, status: 'failed',
      error: error instanceof Error ? error.message : text(error) || '生成或自检失败，请重试。' } };
  });
}

export function canApproveScript(node) {
  const p = node?.production;
  return p?.role === 'script' && Boolean(node.content?.trim()) && p.bodyHash === bodyHash(node) && p.check?.passed === true &&
    p.check.inputRevision === p.revision && !activeStatuses.has(p.status) &&
    !['failed', 'interrupted'].includes(p.status);
}

export function isScriptApproved(node) {
  return canApproveScript(node) && node.production.approvedRevision === node.production.revision;
}

export function approveProductionScripts(nodes, scheduleId, ids, now = Date.now()) {
  const wanted = ids ? new Set(ids) : null;
  return nodes.map(node => {
    if (node.production?.scheduleId !== scheduleId || (wanted && !wanted.has(node.id)) || !canApproveScript(node) || isScriptApproved(node)) return node;
    return { ...node, production: { ...node.production, approvedRevision: node.production.revision,
      approvedAt: nowISO(now), status: 'approved' } };
  });
}

export function normalizeProductionEdits(beforeNodes, nextNodes) {
  const before = new Map(beforeNodes.map(node => [node.id, node]));
  return nextNodes.map(node => {
    const old = before.get(node.id);
    if (node.production?.role !== 'script' || old?.production?.role !== 'script') return node;
    const contentChanged = (node.content || '') !== (old.content || '');
    const taskChanged = taskSignature(node.production.task) !== taskSignature(old.production.task);
    if (!contentChanged && !taskChanged) return node;
    // A matched generation response advances the body and revision together. User edits
    // change content alone and cannot retain approval from its previous revision.
    const generated = !taskChanged && old.production.status === 'generating' && node.production.status === 'checking' &&
      old.production.attemptId === node.production.attemptId && node.production.revision > old.production.revision &&
      node.production.bodyHash === bodyHash(node);
    if (generated) return node;
    return { ...node, generatedPreview: undefined, pendingGeneration: undefined,
      production: { ...clearReview(node.production), revision: old.production.revision + 1,
        bodyHash: bodyHash(node), attemptId: undefined, status: 'needs-check' } };
  });
}

export function recoverProductionNodes(nodes) {
  return nodes.map(node => node.production?.role === 'script' && activeStatuses.has(node.production.status) ? {
    ...node, production: { ...clearReview(node.production), status: 'interrupted', attemptId: undefined,
      error: '上次请求已中断，可重试。' },
  } : node);
}

/** Copies are ordinary canvas documents, never another execution or approval. */
export function detachProductionCopy(node) {
  if (!node.production) return node;
  const { production, ...copy } = node;
  if (production.role !== 'schedule') return copy;
  const selected = new Set(production.selectedRowIds || []);
  const rows = production.rows || [];
  const total = rows.filter(row => selected.has(row.id)).reduce((sum, row) => sum + row.quantity, 0);
  return { ...copy, title: (node.title || '今日任务') + ' · 排期快照',
    content: [
      `排期快照：${production.date || ''}（北京时间）`,
      `已选择 ${total} 条内容任务。此副本为普通文本，不携带生产状态或确认记录。`,
      ...rows.map(row => `${selected.has(row.id) ? '已选' : '未选'}｜${productionTypeLabel(row.contentType)} × ${row.quantity}｜${row.theme}${row.projectName ? '\n所属项目：' + row.projectName : ''}\n卖点：${row.sellingPoints}`),
      production.sourceUrl ? '来源：' + production.sourceUrl : '',
    ].filter(Boolean).join('\n\n') };
}

/** Undo can restore an active snapshot after its request has already completed. */
export function recoverOrphanProductionNodes(nodes, liveAttempts = new Map()) {
  let changed = false;
  const next = nodes.map(node => {
    const p = node.production;
    if (p?.role === 'script' && p.error === '恢复的请求已中断，可重试。') {
      node = { ...node, production: { ...p, error: undefined } };
      changed = true;
    }
    if (p?.role !== 'script' || !['generating', 'checking'].includes(p.status)) return node;
    if (p.attemptId && liveAttempts.get(node.id) === p.attemptId) return node;
    changed = true;
    return { ...node, production: { ...clearReview(p), status: 'interrupted', attemptId: undefined,
      error: undefined } };
  });
  return changed ? next : nodes;
}

/** Only the confirmed selection and its exact task snapshot belong to this run. */
export function productionScriptsForSchedule(nodes, scheduleId) {
  const control = nodes.find(node => node.id === scheduleId && node.production?.role === 'schedule');
  if (!control?.production.tasksConfirmedAt) return [];
  const selected = new Set(control.production.selectedRowIds || []);
  const rows = new Map((control.production.rows || []).filter(row => selected.has(row.id)).map(row => [row.id, row]));
  return nodes.filter(node => {
    const p = node.production;
    if (p?.role !== 'script' || p.scheduleId !== scheduleId) return false;
    const task = p.task, source = rows.get(task?.sourceRowId);
    return Boolean(source) && Number.isSafeInteger(task.sequence) && task.sequence > 0 &&
      task.sequence <= source.quantity && taskSignature(task) === taskSignature(source) &&
      task.paletteId === source.graphicPaletteIds?.[task.sequence - 1];
  });
}

/** Resolve the one current script without changing historical nodes or signed inputs. */
export function dailyMixcutScript(nodes, scheduleId, preferredId) {
  const scripts = productionScriptsForSchedule(nodes, scheduleId).sort((a, b) => {
    const sequence = a.production.task.sequence - b.production.task.sequence;
    return sequence || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });
  return scripts.find(node => node.id === preferredId) || scripts.find(isScriptApproved) ||
    scripts.find(node => text(node.content)) || scripts[0];
}

/** Keep a session's choice stable when editing or generating revokes its approval. */
export function createDailyMixcutResolver() {
  const selectedIds = new Map();
  return (nodes, scheduleId, preferredId) => {
    const scripts = productionScriptsForSchedule(nodes, scheduleId);
    const selected = scripts.find(node => node.id === preferredId) ||
      scripts.find(node => node.id === selectedIds.get(scheduleId)) || dailyMixcutScript(nodes, scheduleId);
    if (selected) selectedIds.set(scheduleId, selected.id);
    else selectedIds.delete(scheduleId);
    return selected;
  };
}

/** All scripts belonging to the current daily task can generate and be edited. */
export function isCurrentDailyMixcutScript(nodes, node, mixcutBySchedule = {}) {
  const production = node?.production;
  if (production?.role !== 'script') return true;
  const control = nodes.find(item => item.id === production.scheduleId && item.production?.role === 'schedule');
  const row = control?.production.rows?.find(item => item.id === production.task?.sourceRowId) || control?.production.rows?.[0];
  if (!isDailyMixcutRow(control, row)) return true;
  return productionScriptsForSchedule(nodes, control.id).some(script => script.id === node.id);
}

export function productionSummary(nodes, scheduleId) {
  const scripts = productionScriptsForSchedule(nodes, scheduleId);
  const summary = { total: scripts.length, approved: 0, ready: 0, failed: 0, active: 0, pending: 0,
    byType: Object.fromEntries(CONTENT_TYPES.map(type => [type, { total: 0, approved: 0 }])) };
  for (const node of scripts) {
    const p = node.production;
    if (isScriptApproved(node)) summary.approved++;
    else if (canApproveScript(node)) summary.ready++;
    else if (activeStatuses.has(p.status)) summary.active++;
    else if (p.status === 'failed' || p.status === 'interrupted' || p.check?.passed === false) summary.failed++;
    else summary.pending++;
    const type = summary.byType[normalizeProductionType(p.task.contentType)];
    if (type) { type.total++; if (isScriptApproved(node)) type.approved++; }
  }
  return summary;
}

export function collectApprovedScripts(nodes) { return collectScripts(nodes, true); }

// Preparation must include pending/unconfirmed scripts without granting approval.
export function collectOralPreparationScripts(nodes) {
  return collectScripts(nodes, false).filter(entry => entry.task.contentType === '数字人口播');
}

function collectScripts(nodes, approvedOnly) {
  const schedules = new Map(nodes.filter(node => node.production?.role === 'schedule' && node.production.tasksConfirmedAt).map(node => [node.id, node]));
  const eligible = [...schedules.keys()].flatMap(id => productionScriptsForSchedule(nodes, id));
  const seen = new Set();
  return eligible.filter(node => {
    if ((approvedOnly && !isScriptApproved(node)) || !schedules.has(node.production.scheduleId) || seen.has(node.production.task.id)) return false;
    seen.add(node.production.task.id);
    return true;
  }).map(node => {
    const p = node.production;
    return { task: { ...p.task, contentType: normalizeProductionType(p.task.contentType) }, script: { id: p.scriptId, taskId: p.task.id, body: node.content, revision: p.revision,
      skillKey: p.skillKey, check: p.check, approvedRevision: p.approvedRevision, approvedAt: p.approvedAt },
    scheduleId: p.scheduleId, sourceUrl: schedules.get(p.scheduleId).production.sourceUrl };
  });
}
