import { previewMixcutMaterials } from './im-canvas-mixcut-material-draft.js';
import { useCallback, useEffect, useRef } from 'react';
import { collectApprovedScripts, productionScriptsForSchedule } from './im-canvas-production-workflow.js';
import { productionApi, productionPollInterval, mergeProductionJob, clearLegacyOralSyncError } from './im-canvas-production-jobs.js';
import { MIXCUT_DEFAULTS } from './im-canvas-mixcut-plan.js';
import { mixcutSubtitles as mixcutScriptSubtitles } from './im-canvas-mixcut-input.js';
import { isResetProductionJob } from './im-canvas-daily-reset.js';
import { visibleMixcutPlan, mixcutCollectionIds, mixcutPlanOrderReplacements } from './im-canvas-mixcut-material-state.js';

const finished = row => Boolean(row.result?.src) && ['completed', 'succeeded', 'ready', 'approved', 'rejected'].includes(row.status);
export const mixcutApproved = (nodes, scheduleId) => collectApprovedScripts(nodes)
  .filter(entry => entry.scheduleId === scheduleId && entry.task.contentType === '产品混剪');

export function mixcutConfig(projectId, scheduleId, nodes, run = {}) {
  const approved = mixcutApproved(nodes, scheduleId);
  const scriptId = run.scriptId || approved[0]?.script.id || '';
  const node = nodes.find(item => item.id === scriptId);
  const scriptRevision = node?.production?.revision || run.scriptRevision || 0;
  const scripts = productionScriptsForSchedule(nodes, scheduleId).sort((a, b) => a.production.task.sequence - b.production.task.sequence);
  const grouped = Boolean(run.scriptGroupsEnabled || run.sharedMaterials);
  const selectedNodes = nodes.filter(item => item.id === scheduleId || (grouped ? item.production?.scheduleId === scheduleId : item.id === scriptId || item.production?.scriptId === scriptId));
  return { kind: 'mixcut', projectId, scheduleId, nodes: selectedNodes, scriptId, scriptRevision,
    configRevision: run.configRevision || 1, narration: '',
    flowerText: run.flowerText || '', subtitles: run.subtitles || '',
    presentation: run.presentation,
    ...(run.targetModel && { targetModel: run.targetModel }),
    ...(run.uploadedMaterials && { uploadedMaterials: run.uploadedMaterials }),
    ...(grouped && { scriptGroups: scripts.map(script => {
      const copy = run.scriptCopies?.[script.id];
      return { scriptId: script.id, scriptRevision: script.production.revision,
        presentation: { ...run.presentation, ...copy?.presentation },
        ...(run.scriptUploads?.[script.id] && { uploadedMaterials:run.scriptUploads[script.id] }),
        flowerText: (copy?.presentation?.titles || run.presentation?.titles || []).filter(Boolean).join('\n'),
        subtitles: mixcutScriptSubtitles(script.content) };
    }) }),
    templateId: run.templateId || MIXCUT_DEFAULTS.templateId, count: grouped ? scripts.length || run.count || 1 : run.count ?? MIXCUT_DEFAULTS.count ?? 3,
    ...(run.uploadedTemplates?.find(template => template.id === run.templateId) && { template:run.uploadedTemplates.find(template => template.id === run.templateId) }),
    minScore: run.minScore ?? MIXCUT_DEFAULTS.minScore, usedPenalty: run.usedPenalty ?? MIXCUT_DEFAULTS.usedPenalty,
    maxOverlap: run.maxOverlap ?? MIXCUT_DEFAULTS.maxOverlap };
}

export function updateMixcutConfig(run = {}, patch) {
  if (!Object.entries(patch).some(([key, value]) => run[key] !== value)) return run;
  const keepMaterials = Object.keys(patch).every(key => ['presentation', 'flowerText', 'subtitles', 'templateId', 'scriptCopies'].includes(key));
  return { ...run, ...patch, configRevision: (run.configRevision || 1) + 1,
    ...(['scriptId', 'scriptRevision'].some(key => Object.hasOwn(patch, key) && run[key] !== patch[key]) && !Object.hasOwn(patch, 'uploadedMaterials') && { uploadedMaterials: undefined }),
    ...(['scriptId', 'scriptRevision', 'count', 'targetModel', 'minScore', 'usedPenalty', 'maxOverlap'].some(key => Object.hasOwn(patch, key) && run[key] !== patch[key]) && { materialOverrides: undefined, materialCollections: undefined, materialOrders: undefined }),
    plan: keepMaterials ? run.plan : undefined, planSignature: undefined, requestId: undefined, serviceError: undefined, serviceErrorSource: undefined };
}

// Keep one replayable assignment per group/shot, regardless of whether the
// server replacement was a single choice or an atomic reorder of several clips.
export function mergeMixcutMaterialOverrides(previous = [], replacement) {
  const saved = Array.isArray(previous) ? previous : [];
  const replacements = replacement && Object.hasOwn(replacement, 'replacements') ? replacement.replacements : [replacement];
  const valid = item => item && ['variantId', 'shotId', 'assetId'].every(key => typeof item[key] === 'string' && item[key].trim());
  if (!Array.isArray(replacements) || !replacements.length || !replacements.every(valid)) return saved;
  let next = saved;
  for (const { variantId, shotId, assetId } of replacements) {
    next = [...next.filter(item => item.variantId !== variantId || item.shotId !== shotId), { variantId, shotId, assetId }];
  }
  return next;
}

export function reconcileMixcutRun(run, nodes, scheduleId) {
  const approved = mixcutApproved(nodes, scheduleId);
  const initial = run || {};
  if (initial.sharedMaterials && !initial.scriptGroupsEnabled)
    return updateMixcutConfig({ ...initial, sharedMaterials:undefined }, { scriptGroupsEnabled:true, stage:1 });
  const scriptId = initial.scriptId || approved[0]?.script.id;
  if (!scriptId) return initial;
  const revision = nodes.find(node => node.id === scriptId)?.production?.revision || 0;
  const defaults = { count: MIXCUT_DEFAULTS.count ?? 3, templateId: MIXCUT_DEFAULTS.templateId,
    minScore: MIXCUT_DEFAULTS.minScore, usedPenalty: MIXCUT_DEFAULTS.usedPenalty,
    maxOverlap: MIXCUT_DEFAULTS.maxOverlap, flowerText: '', subtitles: '', configRevision: 1 };
  if (!run?.scriptId) return { ...defaults, ...run, scriptId, scriptRevision: revision };
  if (initial.scriptId === scriptId && initial.scriptRevision === revision) return initial;
  return updateMixcutConfig({ ...defaults, ...initial }, { scriptId, scriptRevision: revision });
}

export function mixcutJobSummary(job) {
  const rows = job?.rows || [];
  return { total: rows.length, completed: rows.filter(finished).length,
    approved: rows.filter(row => finished(row) && row.review?.decision === 'approved').length,
    rejected: rows.filter(row => row.review?.decision === 'rejected').length,
    failed: rows.filter(row => row.status === 'failed').length,
    active: rows.filter(row => !finished(row) && !['failed', 'cancelled'].includes(row.status)).length };
}

async function request(path, data, signal) {
  const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', signal,
    ...(data !== undefined && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }) });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw Object.assign(Error(result?.message || '视频混剪服务暂不可用，请稍后重试。'),
    { statusCode:response.status, conflict:result?.conflict });
  return result;
}

export async function registerConfirmedMixcutConfig(payload, canContinue = () => true) {
  try { return await request(productionApi + '/config', payload); }
  catch (error) {
    if (error.statusCode !== 409 || !['mixcut-config', 'mixcut-scripts'].includes(error.conflict?.kind) ||
      !error.conflict.configToken || !canContinue()) throw error;
    return request(productionApi + '/config', { ...payload, rebaseToken:error.conflict.configToken, restoreScripts:true });
  }
}

export function applyRegisteredMixcutConfig(daily, scheduleId, original, registered) {
  const run = daily.mixcut?.[scheduleId] || {};
  if (JSON.stringify(mixcutConfig(original.projectId, scheduleId, daily.nodes, run)) !== JSON.stringify(original)) return daily;
  const scripts = new Map(registered.nodes.filter(node => node.production?.role === 'script').map(node => [node.id, node]));
  return { ...daily, nodes:daily.nodes.map(node => scripts.has(node.id) ? { ...node, production:scripts.get(node.id).production } : node),
    mixcut:{ ...daily.mixcut, [scheduleId]:{ ...run, configRevision:registered.configRevision,
      scriptRevision:registered.scriptRevision, serviceError:undefined, serviceErrorSource:undefined } } };
}

const signatureOf = payload => JSON.stringify(payload);
const newRequestId = () => globalThis.crypto?.randomUUID?.() || 'mixcut-' + Date.now() + '-' + Math.random().toString(36).slice(2);

/** Editor-scoped polling survives closing the workbench and guards account/project switches. */
export function useMixcutProduction({ projectId, scopeKey, dailyCreation, onChange, onArchive, onSyncConfig,
  readOnly = false, isCurrent = () => true }) {
  const context = useRef(null), alive = useRef(true), pending = useRef(new Set()), requestIds = useRef(new Map());
  context.current = { projectId, scopeKey, dailyCreation, onChange, onArchive, onSyncConfig, readOnly, isCurrent };
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const current = scope => alive.current && context.current.scopeKey === scope && context.current.isCurrent();
  const write = (scope, scheduleId, update) => {
    if (current(scope) && !context.current.readOnly) context.current.onChange(scheduleId,
      run => current(scope) ? update(run || {}) : run, true);
  };
  const payloadFor = scheduleId => {
    const value = context.current;
    return mixcutConfig(value.projectId, scheduleId, value.dailyCreation.nodes, value.dailyCreation.mixcut?.[scheduleId]);
  };
  const mutable = (scope, scheduleId) => {
    if (!current(scope) || context.current.readOnly) return false;
    if (context.current.dailyCreation.nodes.find(node => node.id === scheduleId)?.locked) throw Error('当前任务已锁定。');
    return true;
  };

  useEffect(() => {
    if (readOnly || !isCurrent()) return;
    const schedules = new Set([...collectApprovedScripts(dailyCreation.nodes)
      .filter(entry => entry.task.contentType === '产品混剪').map(entry => entry.scheduleId), ...Object.keys(dailyCreation.mixcut || {})]);
    for (const scheduleId of schedules) {
      if (dailyCreation.nodes.find(node => node.id === scheduleId)?.locked) continue;
      const previous = dailyCreation.mixcut?.[scheduleId];
      const next = reconcileMixcutRun(previous, dailyCreation.nodes, scheduleId);
      if (next !== previous) write(scopeKey, scheduleId, run => reconcileMixcutRun(run, context.current.dailyCreation.nodes, scheduleId));
    }
  }, [dailyCreation.nodes, dailyCreation.mixcut, scopeKey, readOnly]);

  // Register revoked approvals as well, so another tab cannot submit their old token.
  const configurations = JSON.stringify(Object.fromEntries(Object.entries(dailyCreation.mixcut || {})
    .map(([scheduleId, run]) => [scheduleId, mixcutConfig(projectId, scheduleId, dailyCreation.nodes, run)])));
  useEffect(() => {
    if (readOnly || !isCurrent()) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      for (const [scheduleId, payload] of Object.entries(JSON.parse(configurations))) {
        if (!current(scopeKey) || controller.signal.aborted) return;
        const run = context.current.dailyCreation.mixcut?.[scheduleId];
        if (run && clearLegacyOralSyncError(run) !== run) write(scopeKey, scheduleId, clearLegacyOralSyncError);
        try { await request(productionApi + '/config', payload, controller.signal); }
        catch { /* Background synchronization must not overwrite action feedback. */ }
      }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [configurations, scopeKey, readOnly]);

  const pollInterval = productionPollInterval(dailyCreation.mixcut);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    const poll = async () => {
      try {
        const result = await request(productionApi + '?' + new URLSearchParams({ project: projectId, kind: 'mixcut' }), undefined, controller.signal);
        if (!current(scopeKey) || controller.signal.aborted) return;
        for (const job of result.jobs || []) {
          if (job.kind !== 'mixcut') continue;
          if (isResetProductionJob(context.current.dailyCreation.mixcut?.[job.scheduleId], job)) continue;
          write(scopeKey, job.scheduleId, run => mergeProductionJob(run, job));
          for (const row of job.rows || []) {
            if (!row.result?.src || !row.result?.assetId || context.current.readOnly || !context.current.onArchive) continue;
            if (context.current.dailyCreation.mixcut?.[job.scheduleId]?.archived?.[row.result.assetId]) continue;
            try {
              const ref = await context.current.onArchive(job, row, controller.signal);
              if (ref) write(scopeKey, job.scheduleId, run => ({ ...run, archiveError: undefined,
                archived: { ...run.archived, [row.result.assetId]: ref } }));
            } catch (error) {
              if (!controller.signal.aborted) write(scopeKey, job.scheduleId, run => ({ ...run, archiveError: error.message }));
            }
          }
        }
      } catch (error) {
        if (controller.signal.aborted || !current(scopeKey)) return;
      }
      if (!controller.signal.aborted && current(scopeKey)) timer = setTimeout(poll, pollInterval);
    };
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [projectId, scopeKey, readOnly, pollInterval]);

  const plan = useCallback(async (scheduleId, prepared = {}) => {
    const scope = context.current.scopeKey, key = scope + ':plan:' + scheduleId;
    if (!mutable(scope, scheduleId) || pending.current.has(key)) return;
    pending.current.add(key);
    try {
      const value = context.current;
      const saved = value.dailyCreation.mixcut?.[scheduleId] || {};
      const selected = prepared.scriptId ? { scriptId: prepared.scriptId, scriptRevision: prepared.scriptRevision } : {};
      const nextRun = { ...saved, ...prepared.run, ...selected };
      let payload = mixcutConfig(value.projectId, scheduleId, prepared.nodes || value.dailyCreation.nodes, nextRun);
      let signature = signatureOf(payload);
      const unchanged = () => mutable(scope, scheduleId) && signatureOf(payloadFor(scheduleId)) === signature;
      const registration = prepared.restoreVersions && value.onSyncConfig
        ? await registerConfirmedMixcutConfig(payload, unchanged) : await request(productionApi + '/config', payload);
      if (!mutable(scope, scheduleId)) return;
      if (registration.resolvedConfig) {
        if (!unchanged()) throw Error('脚本或配置已更新，请重新匹配素材。');
        const restored = applyRegisteredMixcutConfig(context.current.dailyCreation, scheduleId, payload, registration.resolvedConfig);
        const expected = mixcutConfig(value.projectId, scheduleId, restored.nodes, restored.mixcut[scheduleId]);
        context.current.onSyncConfig(scheduleId, payload, registration.resolvedConfig);
        payload = payloadFor(scheduleId);
        if (signatureOf(payload) !== signatureOf(expected)) throw Error('混剪版本同步尚未完成，请重试匹配素材。');
        signature = signatureOf(payload);
      }
      let result = await request(productionApi + '/mixcut-plan', { ...payload, configToken: registration.configToken });
      if (result.ready && nextRun.materialOverrides?.length && mutable(scope, scheduleId)) {
        result = await request(productionApi + '/mixcut-plan/replace', { projectId: value.projectId, scheduleId,
          planToken: result.planToken, replacements: nextRun.materialOverrides });
      }
      if (!mutable(scope, scheduleId) || signatureOf(payloadFor(scheduleId)) !== signature)
        throw Error('脚本或配置已更新，请重新检索素材。');
      const requestId = newRequestId();
      requestIds.current.set(scope + ':' + result.planToken, requestId);
      write(scope, scheduleId, run => ({ ...run, scriptId:payload.scriptId, scriptRevision:payload.scriptRevision,
        stage: 2, plan: result, planSignature: signature, requestId, serviceError: undefined, serviceErrorSource: undefined }));
      return result;
    } catch (error) { write(scope, scheduleId, run => ({ ...run, serviceError: error.message, serviceErrorSource: 'action' })); throw error; }
    finally { pending.current.delete(key); }
  }, []);

  const replace = useCallback(async (scheduleId, replacement) => {
    const scope = context.current.scopeKey, key = scope + ':replace:' + scheduleId;
    if (!mutable(scope, scheduleId) || pending.current.has(key)) return;
    pending.current.add(key);
    try {
      const run = context.current.dailyCreation.mixcut?.[scheduleId] || {};
      let prepared = run.plan;
      if (!prepared?.ready || run.planSignature !== signatureOf(payloadFor(scheduleId))) prepared = await plan(scheduleId);
      if (!prepared?.ready || !mutable(scope, scheduleId)) throw Error('素材匹配尚未完成。');
      const signature = signatureOf(payloadFor(scheduleId));
      const result = await request(productionApi + '/mixcut-plan/replace', { projectId: context.current.projectId,
        scheduleId, planToken: prepared.planToken, ...replacement });
      if (!mutable(scope, scheduleId) || signatureOf(payloadFor(scheduleId)) !== signature) throw Error('脚本或配置已更新，请重新检索素材。');
      const requestId = newRequestId();
      requestIds.current.set(scope + ':' + result.planToken, requestId);
      write(scope, scheduleId, previous => {
        const materialCollections = { ...previous.materialCollections };
        for (const { variantId, shotId, assetId } of mergeMixcutMaterialOverrides([], replacement)) {
          const variant = previous.plan?.variants?.find(item => item.variantId === variantId);
          const ids = mixcutCollectionIds(previous.plan, variant, shotId, materialCollections);
          materialCollections[variantId] = { ...materialCollections[variantId], [shotId]: [...new Set([...ids, assetId])] };
        }
        return { ...previous, plan: result, planSignature: signature, requestId, serviceError: undefined, serviceErrorSource: undefined, materialCollections,
          materialOverrides: mergeMixcutMaterialOverrides(previous.materialOverrides, replacement) };
      });
      return result;
    } catch (error) { write(scope, scheduleId, run => ({ ...run, serviceError: error.message, serviceErrorSource: 'action' })); throw error; }
    finally { pending.current.delete(key); }
  }, [plan]);

  const start = useCallback(async scheduleId => {
    const scope = context.current.scopeKey, key = scope + ':start:' + scheduleId;
    if (!mutable(scope, scheduleId) || pending.current.has(key)) return;
    pending.current.add(key);
    try {
      let run = context.current.dailyCreation.mixcut?.[scheduleId] || {};
      if (visibleMixcutPlan(run.plan, run.materialCollections)?.missing?.length)
        throw Error('部分视频素材已移除，请为缺少素材的片段添加并选择视频后再出片。');
      if (!run.plan?.ready || run.planSignature !== signatureOf(payloadFor(scheduleId))) {
        const fresh = await plan(scheduleId);
        run = { ...context.current.dailyCreation.mixcut?.[scheduleId], plan: fresh,
          planSignature: signatureOf(payloadFor(scheduleId)) };
      }
      if (!run.plan?.ready || !run.plan.planToken) throw Error('请先检索素材，素材充足后再开始生成。');
      if (visibleMixcutPlan(run.plan, run.materialCollections)?.missing?.length)
        throw Error('部分视频素材已移除，请先补齐各片段的视频。');
      const replacements = mixcutPlanOrderReplacements(run.plan, run.materialOrders);
      if (replacements.length) {
        const reordered = await replace(scheduleId, { replacements });
        if (!reordered?.ready || !mutable(scope, scheduleId)) throw Error('素材顺序尚未保存，请重试。');
        run = { ...run, ...context.current.dailyCreation.mixcut?.[scheduleId], plan: reordered,
          planSignature: signatureOf(payloadFor(scheduleId)) };
      }
      if (run.planSignature !== signatureOf(payloadFor(scheduleId))) throw Error('脚本或配置已更新，请重新检索素材。');
      const requestKey = scope + ':' + run.plan.planToken;
      const requestId = requestIds.current.get(requestKey) || run.requestId || newRequestId();
      requestIds.current.set(requestKey, requestId);
      const job = await request(productionApi, { kind: 'mixcut', projectId: context.current.projectId, scheduleId,
        planToken: run.plan.planToken, configToken: run.plan.configToken, requestId });
      write(scope, scheduleId, previous => ({ ...mergeProductionJob(previous, job), serviceError: undefined, serviceErrorSource: undefined,
        ...(previous.plan?.planToken === run.plan.planToken && { planSignature: undefined, requestId: undefined }) }));
      return job;
    } catch (error) { write(scope, scheduleId, run => ({ ...run, serviceError: error.message, serviceErrorSource: 'action' })); throw error; }
    finally { pending.current.delete(key); }
  }, [plan, replace]);

  const upload = useCallback(async (scheduleId, { file, ...selection }) => {
    const scope = context.current.scopeKey;
    if (!mutable(scope, scheduleId) || !file) return;
    if (!['video/mp4', 'video/webm'].includes(file.type) || file.size > 12 * 1024 * 1024) throw Error('请选择不超过 12 MB 的 MP4 或 WebM 视频。');
    const src = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result); reader.onerror = () => reject(Error('无法读取视频。')); reader.readAsDataURL(file);
    });
    if (!mutable(scope, scheduleId)) return;
    const asset = await request(productionApi + '/assets', { kind: 'broll', name: file.name, src });
    if (!mutable(scope, scheduleId)) return;
    const saved = context.current.dailyCreation.mixcut?.[scheduleId] || {};
    if (!selection.variantId || !saved.plan?.ready || !saved.plan?.planToken) {
      const scriptId = saved.plan?.variants?.find(variant => variant.variantId === selection.variantId)?.scriptId;
      const assignments = scriptId ? saved.scriptUploads?.[scriptId] : saved.uploadedMaterials;
      const uploadedMaterials = { ...assignments, [selection.shotId]: [...new Set([...(assignments?.[selection.shotId] || []), asset.id])] };
      const patch = scriptId ? { scriptUploads:{ ...saved.scriptUploads, [scriptId]:uploadedMaterials } } : { uploadedMaterials };
      const nextRun = updateMixcutConfig(saved, patch);
      write(scope, scheduleId, previous => updateMixcutConfig(previous, patch));
      return plan(scheduleId, { run: nextRun });
    }
    return replace(scheduleId, { ...selection, assetId: asset.id });
  }, [replace, plan]);

  const preview = useCallback(async (scheduleId, prepared, command, data = {}) => {
    const scope = context.current.scopeKey;
    const check = () => { if (!mutable(scope, scheduleId)) throw Error('当前任务已切换或只读。'); };
    check();
    let input = data;
    if (command === 'upload') {
      const { file, ...selection } = data;
      if (!file || !['video/mp4', 'video/webm'].includes(file.type) || file.size > 12 * 1024 * 1024) throw Error('请选择不超过 12 MB 的 MP4 或 WebM 视频。');
      const src = await new Promise((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(Error('无法读取视频。')); reader.readAsDataURL(file);
      });
      check(); input = { ...selection, name: file.name, src };
    }
    return previewMixcutMaterials({ projectId: context.current.projectId, scheduleId,
      nodes: context.current.dailyCreation.nodes, run: prepared, savedRun: context.current.dailyCreation.mixcut?.[scheduleId] || {} }, command, input,
      (path, payload) => request(productionApi + path, payload), check);
  }, []);

  const action = useCallback(async (name, jobId, data) => {
    const scope = context.current.scopeKey, key = scope + ':' + jobId + ':' + name + ':' + (data?.rowId || '');
    if (!current(scope) || context.current.readOnly || pending.current.has(key)) return;
    const job = Object.values(context.current.dailyCreation.mixcut || {}).flatMap(run => run.jobs || []).find(item => item.id === jobId);
    if (job && !mutable(scope, job.scheduleId)) return;
    pending.current.add(key);
    try {
      const updated = await request(productionApi + '/' + encodeURIComponent(jobId) + '/' + name, data || {});
      write(scope, updated.scheduleId, run => mergeProductionJob(run, updated));
      return updated;
    } finally { pending.current.delete(key); }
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
    link.href = url; link.download = '视频混剪-' + jobId + '.zip';
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  }, []);
  return { plan, start, replace, upload, preview, download, retry: (jobId, rowId) => action('retry', jobId, { rowId }),
    regenerate: (jobId, rowId) => action('regenerate', jobId, { rowId }),
    cover: (jobId, rowId, options = {}) => action('cover', jobId, { rowId, ...(options.regenerate && { regenerate: true }) }),
    deleteCover: (jobId, rowId) => action('cover-delete', jobId, { rowId }),
    review: (jobId, rowId, decision, reason) => action('review', jobId, { rowId, decision, reason }),
    notify: jobId => action('notify', jobId, {}) };
}
