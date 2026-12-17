import { approveProductionScripts } from './im-canvas-production-workflow.js';

// Keep reset jobs out of polling recovery, including jobs accepted by another tab
// before the reset. Their archived project files remain independent assets.
export function resetProductionRun(previous = {}, next = {}, now = Date.now()) {
  return { ...next, resetAt: new Date(now).toISOString(),
    ignoredJobIds: [...new Set([...(previous.ignoredJobIds || []), ...(previous.jobs || []).map(job => job.id)])] };
}

export function isResetProductionJob(run, job) {
  return Boolean(run?.ignoredJobIds?.includes(job.id) ||
    (run?.resetAt && Date.parse(job.createdAt) <= Date.parse(run.resetAt)));
}

export function resetDailyDownstream(daily, scheduleId) {
  const next = { ...daily };
  for (const collection of ['oral', 'graphic', 'mixcut']) {
    const previous = daily[collection]?.[scheduleId] || {};
    // Version counters remain monotonic even though their content is reset.
    const counters = collection === 'oral' ? { uploadedTemplates: previous.uploadedTemplates || [], ...(Object.hasOwn(previous, 'presenterId') && { presenterId: previous.presenterId, requiredHumanCount: previous.requiredHumanCount, humanSelectionInitialized: true }), rows: Object.fromEntries(Object.entries(previous.rows || {}).map(([id, row]) =>
      [id, { scriptId: id, humanId: row.humanId, presentation: row.presentation, configRevision: row.configRevision, approvalActive: false }])) }
      : collection === 'mixcut' ? { configRevision: (previous.configRevision || 1) + 1, ...(previous.uploadedTemplates && { uploadedTemplates:previous.uploadedTemplates }) } : {};
    next[collection] = { ...daily[collection], [scheduleId]: resetProductionRun(previous, counters) };
  }
  return next;
}

export function commitDailyScriptDraft(daily, scheduleId, draftNodes, scriptIds, resetDownstream) {
  const control = daily.nodes.find(node => node.id === scheduleId && node.production?.role === 'schedule');
  if (!control || control.locked) return daily;
  const drafts = new Map(draftNodes.filter(node => node.production?.scheduleId === scheduleId).map(node => [node.id, node]));
  const merged = daily.nodes.map(node => !node.locked && drafts.has(node.id) ? drafts.get(node.id) : node);
  return { ...(resetDownstream ? resetDailyDownstream(daily, scheduleId) : daily),
    nodes: approveProductionScripts(merged, scheduleId, scriptIds) };
}

export function hasDailyDownstream(oral = {}, graphic = {}, mixcut = {}) {
  return Boolean(oral.humanSelectionInitialized || oral.humansConfirmedAt || oral.jobs?.length ||
    Object.keys(oral.rows || {}).length || Object.keys(graphic.rows || {}).length || mixcut.scriptId || mixcut.jobs?.length);
}

export const oralConfigSignature = run => JSON.stringify(Object.values(run?.rows || {}).map(row =>
  [row.scriptId, row.scriptRevision, row.configRevision, row.humanId, row.voiceId, row.assets, row.audio?.id, row.audio?.src]));

// Commit only edited oral inputs; completed background outputs and other groups
// remain owned by the latest saved run until the user confirms their changes.
export function commitOralAssetDraft(current, baseline, draft) {
  const signature = row => row ? oralConfigSignature({ rows:{ row } }) : '';
  const rows = { ...current.rows };
  for (const [id, row] of Object.entries(draft.rows || {})) {
    if (signature(row) === signature(baseline.rows?.[id])) continue;
    if (signature(current.rows?.[id]) !== signature(baseline.rows?.[id])) throw Error('资产配置已更新，请恢复后重新修改。');
    rows[id] = row;
  }
  const templatesChanged = JSON.stringify(draft.uploadedTemplates) !== JSON.stringify(baseline.uploadedTemplates);
  return { ...current, rows, ...(templatesChanged && { uploadedTemplates:draft.uploadedTemplates }) };
}

// A full page refresh restarts daily creation without removing canvas media.
export function resetDailyProgress(daily, now = Date.now()) {
  if (!daily || !Array.isArray(daily.nodes)) return daily;
  const generation = Math.max(now, (daily.refreshGeneration || 0) + 1);
  const controls = daily.nodes.filter(node => node.production?.role === 'schedule');
  const locked = new Set(controls.filter(node => node.locked).map(node => node.id));
  const ids = new Set([...controls.map(node => node.id),
    ...['oral', 'graphic', 'mixcut'].flatMap(key => Object.keys(daily[key] || {}))].filter(id => !locked.has(id)));
  let next = { ...daily, refreshGeneration:generation };
  for (const id of ids) {
    next = resetDailyDownstream(next, id);
    next.oral[id] = { ...next.oral[id], rows:{} };
  }
  return { ...next, nodes:daily.nodes.filter(node => !ids.has(node.production?.scheduleId)).map(node => {
    if (!ids.has(node.id) || node.production?.role !== 'schedule') return node;
    const { tasksConfirmedAt, oralDemoPrefillVersion, oralDemoPrefillGeneration, mockScriptReviewSeeded, ...production } = node.production;
    return { ...node, production:{ ...production, generation:Math.max(generation, (production.generation || 0) + 1),
      revision:(production.revision || 1) + 1, status:undefined, error:undefined, attemptId:undefined } };
  }) };
}
