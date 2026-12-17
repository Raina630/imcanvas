import { drawIndexOf, taskDrawCount } from './im-canvas-production-draws.js';
import { useCallback, useEffect, useRef } from 'react';
import { collectApprovedScripts, collectOralPreparationScripts } from './im-canvas-production-workflow.js';
import { reconcileOralRun, validateOralRow, oralHumanSelection } from './im-canvas-production-assets.js';
import { isResetProductionJob } from './im-canvas-daily-reset.js';
import { normalizeProductionType } from './im-canvas-production-types.js';
import { createOralAutoPreparation } from './im-canvas-oral-auto-preparation.js';
import { createProductionAdapters } from './im-canvas-production-adapters.js';

export const productionApi = 'api/production-jobs';
export async function productionRequest(path, data, signal) {
  const response = await fetch(path, { cache: 'no-store', credentials: 'same-origin', signal,
    ...(data !== undefined && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }) });
  const value = await response.json().catch(() => null);
  if (!response.ok || !value) throw Object.assign(Error(value?.message || '口播任务服务暂不可用，请稍后重试。'),
    { statusCode:response.status, conflict:value?.conflict });
  return value;
}

export function productionJobAction(name, jobId, rowId, extra = {}, signal) {
  return productionRequest(productionApi + '/' + encodeURIComponent(jobId) + '/' + name, { rowId, ...extra }, signal);
}

export async function registerConfirmedProductionConfig(payload, canContinue = () => true) {
  try { return { payload, ...await productionRequest(productionApi + '/config', payload) }; }
  catch (error) {
    if (error.statusCode !== 409 || !['oral-assets', 'oral-scripts'].includes(error.conflict?.kind) || !error.conflict.configToken || !canContinue()) throw error;
    const registered = await productionRequest(productionApi + '/config', { ...payload, rebaseToken:error.conflict.configToken,
      restoreScripts: true });
    if (!canContinue()) throw Error('提交期间配置已更新，请按最新配置重新开工。');
    if (registered.resolvedConfig) return { ...registered, payload:registered.resolvedConfig };
    const rows = payload.rows.map(row => {
      const revision = registered.configRevisions?.[row.scriptId];
      if (!Number.isSafeInteger(revision) || revision < row.configRevision) throw Error('资产版本同步失败，请重新生成。');
      if (revision === row.configRevision) return row;
      const { confirmedRevision, confirmedAt, ...current } = row;
      return { ...current, configRevision:revision };
    });
    return { ...registered, payload:{ ...payload, rows } };
  }
}

export function oralApproved(nodes, scheduleId) {
  return collectApprovedScripts(nodes).filter(item => item.scheduleId === scheduleId && item.task.contentType === '数字人口播');
}

export function productionConfig(projectId, scheduleId, nodes, run) {
  const approved = oralApproved(nodes, scheduleId);
  const current = reconcileOralRun(run, approved);
  return { projectId, scheduleId, nodes, strategy: 'separate', keyframeReview: false,
    rows: approved.map(item => current.rows?.[item.script.id]).filter(Boolean) };
}

export function applyRegisteredOralConfig(daily, scheduleId, original, registered) {
  const run = daily.oral?.[scheduleId] || {};
  if (JSON.stringify(productionConfig(original.projectId, scheduleId, daily.nodes, run)) !== JSON.stringify(original)) return daily;
  const scripts = new Map(registered.nodes.filter(node => node.production?.role === 'script').map(node => [node.id, node]));
  const nodes = daily.nodes.map(node => scripts.has(node.id) ? { ...node, production:scripts.get(node.id).production } : node);
  const next = { ...run, serviceError:undefined, serviceErrorSource:undefined,
    rows:{ ...run.rows, ...Object.fromEntries(registered.rows.map(row => [row.scriptId, row])) } };
  return { ...daily, nodes, oral:{ ...daily.oral, [scheduleId]:reconcileOralRun(next, oralApproved(nodes, scheduleId)) } };
}

// Earlier clients persisted passive registration conflicts in the same field as
// user actions. Remove that legacy banner without erasing a failed submission.
export function clearLegacyOralSyncError(run, clearScriptAction = false) {
  const legacySyncErrors = ['脚本版本早于服务端记录，请刷新当前任务。', '资产配置版本早于服务端记录，请刷新当前任务。', '混剪配置版本早于服务端记录，请刷新当前任务。'];
  if (!legacySyncErrors.includes(run.serviceError) ||
    (run.serviceErrorSource === 'action' && !(clearScriptAction && run.serviceError === legacySyncErrors[0]))) return run;
  return { ...run, serviceError: undefined, serviceErrorSource: undefined };
}

export function productionCandidates(nodes, scheduleId, run) {
  const approved = oralApproved(nodes, scheduleId);
  const current = reconcileOralRun(run, approved);
  const control = nodes.find(node => node.id === scheduleId && node.production?.role === 'schedule');
  const selected = new Set(control?.production.selectedRowIds || []);
  const required = (control?.production.rows || []).filter(row => normalizeProductionType(row.contentType) === '数字人口播' && selected.has(row.id))
    .reduce((total, row) => total + row.quantity, 0);
  if (approved.length !== required) return [];
  const selection = oralHumanSelection(current, required);
  if (!selection.valid) return [];
  const rows = approved.map(item => current.rows?.[item.script.id]);
  if (rows.some((row, index) => !row || row.humanId !== selection.ids[
    Number.isSafeInteger(approved[index].task.sequence) && approved[index].task.sequence > 0 ? approved[index].task.sequence - 1 : index])) return [];
  return rows.filter(row => row &&
    !validateOralRow(row, 'separate').length &&
    new Set((current.jobs || []).filter(job => job.strategy === 'separate').flatMap(job =>
      (job.rows || []).filter(item => item.scriptId === row.scriptId &&
        item.snapshot?.scriptRevision === row.scriptRevision && item.snapshot?.configRevision === row.configRevision).map(drawIndexOf))).size < taskDrawCount(nodes, scheduleId));
}

// Wake the polling effect on submission, even if its idle timer just started.
export function productionPollInterval(runs) {
  const active = Object.values(runs || {}).some(run =>
    run?.jobs?.some(job => job.status === 'queued' || job.status === 'running'));
  return active ? 250 : 2000;
}

export function mergeProductionJob(run, job) {
  if (isResetProductionJob(run, job) && !canRecoverCurrentOralJob(run, job)) return run;
  const previous = (run.jobs || []).find(item => item.id === job.id);
  const time = value => typeof value === 'number' ? value : Date.parse(value) || 0;
  if (previous && time(previous.updatedAt) > time(job.updatedAt)) return run;
  if (JSON.stringify(previous) === JSON.stringify(job)) return run;
  return { ...run, jobs: [job, ...(run.jobs || []).filter(item => item.id !== job.id)]
    .sort((a, b) => time(b.createdAt) - time(a.createdAt)) };
}

// Older clients cleared every result when one group changed. Recover only
// immutable snapshots that still exactly match a currently prepared oral row.
export function canRecoverCurrentOralJob(run, job) {
  if (job.kind === 'mixcut') return false;
  return (job.rows || []).some(item => {
    const current = run?.rows?.[item.scriptId], snapshot = item.snapshot?.config || item.snapshot?.row || item.snapshot;
    return current && current.approvalActive !== false && snapshot?.assets && snapshot.taskId &&
      snapshot.scriptRevision === current.scriptRevision && snapshot.configRevision === current.configRevision &&
      (job.strategy || snapshot.strategy || 'separate') === (run.strategy || 'separate') &&
      ['taskId', 'humanId', 'voiceId', 'assets', 'audio'].every(key => JSON.stringify(snapshot[key]) === JSON.stringify(current[key]));
  });
}

export function productionTimeline(job, row) {
  const result = row.result;
  return { ...result.timeline, items: (result.timeline?.items || []).map((item, index) => {
    const broll = item.ref?.id?.endsWith('-broll') || (result.brollSrc && index === 1);
    const ref = { source: 'project', projectId: job.projectId, id: result.assetId + (broll ? '-broll' : '-human'),
      type: 'video', name: broll ? '产品空镜片段' : '数字人口播片段' };
    return { ...item, ref, key: JSON.stringify([ref.source, ref.projectId, ref.id]) };
  }) };
}

/** Mounted at editor scope: matching, job recovery and polling outlive task pages. */
export function useOralProduction({ projectId, scopeKey, dailyCreation, onChange, onSyncConfig, onArchive, catalog = [],
  readOnly = false, isCurrent = () => true, adapters }) {
  const context = useRef(null);
  const defaultAdapters = useRef(null);
  if (!defaultAdapters.current) defaultAdapters.current = createProductionAdapters();
  context.current = { projectId, scopeKey, dailyCreation, onChange, onSyncConfig, onArchive, readOnly, isCurrent, adapters: adapters || defaultAdapters.current };
  const preparation = useRef(null);
  useEffect(() => {
    const worker = createOralAutoPreparation(() => context.current);
    preparation.current = worker;
    return () => { worker.dispose(); if (preparation.current === worker) preparation.current = null; };
  }, [scopeKey]);
  useEffect(() => { preparation.current?.sync(); }, [scopeKey, readOnly, dailyCreation.nodes, dailyCreation.oral]);
  const inFlight = useRef(new Set());
  const syncTokens = useRef(new Map());
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const current = scope => alive.current && context.current.scopeKey === scope && context.current.isCurrent();
  const write = (scope, scheduleId, update) => {
    if (current(scope) && !context.current.readOnly) context.current.onChange(scheduleId,
      run => current(scope) && !context.current.readOnly ? update(run) : run, true);
  };

  useEffect(() => {
    if (readOnly || !isCurrent()) return;
    const approved = collectOralPreparationScripts(dailyCreation.nodes);
    const schedules = new Set([...approved.map(item => item.scheduleId), ...Object.keys(dailyCreation.oral || {})]);
    for (const scheduleId of schedules) {
      if (dailyCreation.nodes.find(node => node.id === scheduleId)?.locked) continue;
      const refs = approved.filter(item => item.scheduleId === scheduleId);
      const previous = dailyCreation.oral?.[scheduleId];
      const next = reconcileOralRun(previous, refs, catalog);
      if (next !== previous) write(scopeKey, scheduleId, run => reconcileOralRun(run, refs, catalog));
    }
  }, [dailyCreation.nodes, dailyCreation.oral, scopeKey, readOnly, catalog]);

  // Register revisions even when approval was revoked. A stale tab cannot submit
  // a configuration that this editor has already superseded on the server.
  useEffect(() => {
    if (readOnly || !isCurrent()) return;
    let disposed = false;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      for (const [scheduleId, run] of Object.entries(context.current.dailyCreation.oral || {})) {
        if (!current(scopeKey) || disposed) return;
        if (clearLegacyOralSyncError(run, true) !== run) write(scopeKey, scheduleId, previous => clearLegacyOralSyncError(previous, true));
        const payload = productionConfig(projectId, scheduleId, context.current.dailyCreation.nodes, run);
        const signature = JSON.stringify(payload);
        if (syncTokens.current.get(scheduleId)?.signature === signature) continue;
        try {
          const result = await productionRequest(productionApi + '/config', payload, controller.signal);
          if (!disposed && current(scopeKey)) {
            syncTokens.current.set(scheduleId, { signature, token: result.configToken });
          }
        } catch {
          // Passive registration must not publish or replace action feedback.
          // An explicit start registers again and reports any blocking failure.
        }
      }
    }, 300);
    return () => { disposed = true; clearTimeout(timer); controller.abort(); };
  }, [projectId, scopeKey, dailyCreation.nodes, JSON.stringify(Object.fromEntries(Object.entries(dailyCreation.oral || {})
    .map(([id, run]) => [id, { strategy: run.strategy, keyframeReview: run.keyframeReview, rows: run.rows }]))), readOnly]);

  const pollInterval = productionPollInterval(dailyCreation.oral);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    const archive = async job => {
      for (const row of job.rows || []) {
        if (!row.result?.src || !row.result?.assetId || !current(scopeKey) || context.current.readOnly) continue;
        const archived = context.current.dailyCreation.oral?.[job.scheduleId]?.archived || {};
        if (archived[row.result.assetId]?.clipTimeline) continue;
        try {
          const ref = await context.current.onArchive?.(job, row, controller.signal);
          if (ref) write(scopeKey, job.scheduleId, run => ({ ...run, archiveError: undefined,
            archived: { ...run.archived, [row.result.assetId]: ref } }));
        } catch (error) {
          if (!controller.signal.aborted) write(scopeKey, job.scheduleId, run => ({ ...run, archiveError: error.message }));
        }
      }
    };
    const poll = async () => {
      try {
        const result = await productionRequest(productionApi + '?' + new URLSearchParams({ project: projectId }), undefined, controller.signal);
        if (!current(scopeKey) || controller.signal.aborted) return;
        for (const job of result.jobs || []) {
          const run = context.current.dailyCreation.oral?.[job.scheduleId];
          if (isResetProductionJob(run, job) && !canRecoverCurrentOralJob(run, job)) continue;
          write(scopeKey, job.scheduleId, run => mergeProductionJob(run, job));
          await archive(job);
        }
        for (const [scheduleId, run] of Object.entries(context.current.dailyCreation.oral || {})) {
          const outputs = (run.jobs || []).flatMap(job => (job.rows || []).filter(row => row.result?.assetId));
          if (run.archiveError && outputs.length && outputs.every(row => run.archived?.[row.result.assetId]))
            write(scopeKey, scheduleId, previous => ({ ...previous, archiveError: undefined }));
        }
      } catch (error) {
        if (controller.signal.aborted || !current(scopeKey)) return;
      }
      if (!controller.signal.aborted && current(scopeKey)) timer = setTimeout(poll, pollInterval);
    };
    void poll();
    // Polling continues while the workbench is closed, and a fresh scope gets a
    // fresh controller so old account responses cannot land in the new document.
    return () => { clearTimeout(timer); controller.abort(); };
  }, [projectId, scopeKey, readOnly, pollInterval]);

  const start = useCallback(async scheduleId => {
    const scope = context.current.scopeKey, key = scope + ':' + scheduleId;
    if (!current(scope) || context.current.readOnly || inFlight.current.has(key)) return;
    inFlight.current.add(key);
    try {
      const initial = context.current;
      if (initial.dailyCreation.nodes.find(node => node.id === scheduleId)?.locked) throw Error('当前任务已锁定。');
      const run = initial.dailyCreation.oral?.[scheduleId] || {};
      const candidates = productionCandidates(initial.dailyCreation.nodes, scheduleId, run);
      if (!candidates.length) throw Error('没有可提交的条目，请补齐必需资产并确认当前版本音频。');
      const original = productionConfig(initial.projectId, scheduleId, initial.dailyCreation.nodes, run);
      const unchanged = () => current(scope) && !context.current.readOnly && JSON.stringify(original) === JSON.stringify(
        productionConfig(context.current.projectId, scheduleId, context.current.dailyCreation.nodes, context.current.dailyCreation.oral?.[scheduleId] || {}));
      const registered = await registerConfirmedProductionConfig(original, unchanged);
      const payload = registered.payload;
      if (!current(scope) || context.current.readOnly) return;
      if (!unchanged()) {
        throw Error('提交期间配置已更新，请按最新配置重新开工。');
      }
      if (registered.scriptRevisions) context.current.onSyncConfig?.(scheduleId, original, payload);
      else if (registered.configRevisions) write(scope, scheduleId, previous => ({ ...previous, serviceError:undefined,
        rows:{ ...previous.rows, ...Object.fromEntries(payload.rows.map(row => [row.scriptId, row])) } }));
      const job = await productionRequest(productionApi, { ...payload, configToken: registered.configToken,
        selectedScriptIds: candidates.map(row => row.scriptId) });
      write(scope, scheduleId, previous => ({ ...mergeProductionJob(previous, job), serviceError: undefined, serviceErrorSource: undefined,
        rows: Object.fromEntries(Object.entries(previous.rows || {}).map(([id, row]) => [id,
          candidates.some(item => item.scriptId === id && item.configRevision === row.configRevision)
            ? { ...row, confirmedRevision: row.configRevision } : row])) }));
    } catch (error) {
      write(scope, scheduleId, run => ({ ...run, serviceError: error.message, serviceErrorSource: 'action' }));
      throw error;
    } finally { inFlight.current.delete(key); }
  }, []);

  const action = useCallback(async (name, jobId, rowId, extra = {}) => {
    const scope = context.current.scopeKey, key = scope + ':' + jobId + ':' + name + ':' + rowId;
    if (!current(scope) || context.current.readOnly || inFlight.current.has(key)) return;
    const original = Object.values(context.current.dailyCreation.oral || {}).flatMap(run => run.jobs || []).find(job => job.id === jobId);
    if (original && context.current.dailyCreation.nodes.find(node => node.id === original.scheduleId)?.locked) throw Error('当前任务已锁定。');
    inFlight.current.add(key);
    try {
      const job = await productionJobAction(name, jobId, rowId, extra);
      if (!current(scope) || context.current.readOnly || context.current.dailyCreation.nodes.find(node => node.id === job.scheduleId)?.locked) return;
      write(scope, job.scheduleId, run => mergeProductionJob(run, job));
      return job;
    } finally { inFlight.current.delete(key); }
  }, []);
  const download = useCallback(async (jobId, rowIds) => {
    const scope = context.current.scopeKey;
    if (!current(scope)) return;
    const response = await fetch(productionApi + '/' + encodeURIComponent(jobId) + '/download', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rowIds }) });
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw Error(error?.message || '打包下载失败，请稍后重试。');
    }
    const blob = await response.blob();
    if (!current(scope)) return;
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = '数字人口播-' + jobId + '.zip';
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    return true;
  }, []);
  return { start, download, retry: (job, row) => action('retry', job, row), regenerate: (job, row) => action('regenerate', job, row), keyframes: (job, row) => action('keyframes', job, row),
    notify: (job, row) => action('notify', job, row), review: (job, row, decision, reason) => action('review', job, row, { decision, reason }) };
}
