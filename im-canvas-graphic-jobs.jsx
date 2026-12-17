import { checkGraphicPage } from './im-canvas-graphic-workflow.js';
import { DEMO_GENERATION_MS } from './im-canvas-demo-timing.js';
import { graphicPosterHeadlines } from './im-canvas-graphic-headlines.js';
import { graphicImageSlots } from './im-canvas-graphic-comparison.js';
import { comparisonDemoWiki, matchComparisonDemoAssets, upgradeComparisonDemoRow, mergeMatchedGraphicAssets } from './im-canvas-graphic-mock.js';
import { commitGraphicDraft } from './im-canvas-graphic-edit-draft.js';
import { useEffect, useRef, useState } from 'react';
import { collectGraphicTasks } from './im-canvas-graphic-task-source.js';
import { createGraphicAdapters, generateGraphicContent, GRAPHIC_TEMPLATES, recommendGraphicTemplate } from './im-canvas-graphic-adapters.js';
import { adoptGraphicCandidate, approveGraphicPage, confirmGraphicCopy, createGraphicRun, currentGraphicVersion,
  editGraphicCopy, graphicCopyConfirmed, graphicId, graphicManifest, reconcileGraphicRun, recoverGraphicRun,
  presetGraphicTemplates, setGraphicTemplate, removeGraphicTemplate, undoGraphicAdoption, updateGraphicPage, updateGraphicRow } from './im-canvas-graphic-workflow.js';
import { createGraphicQueue, settleGraphicJobs } from './im-canvas-graphic-execution.js';
import { renderGraphicPage } from './im-canvas-graphic-render.js';
import { createGraphicZip, graphicExportEntries, safeGraphicFilename } from './im-canvas-graphic-export.js';
import { graphicSharedContent, updateGraphicSharedContent, commitGraphicSharedDraft, snapshotGraphicSharedContent } from './im-canvas-graphic-shared-content.js';

// Local illustrative data for the mock comparison task.
const isComparisonDemo = control => /^mock-\d{4}-\d{2}-\d{2}-competitor-comparison$/u.test(control?.production?.dailyRowId || '');
function seedComparisonDemo(run) {
  if (run.sharedContent) return run;
  const row = graphicSharedContent(run);
  if (!row?.template) return run;
  if (row.pages?.length) return { ...run, sharedContent: upgradeComparisonDemoRow(row, GRAPHIC_TEMPLATES[0]) };
  const wiki = comparisonDemoWiki(), result = generateGraphicContent({ row, template: row.template, wiki });
  return { ...run, comparisonDemoVersion: 4, sharedContent: { ...row, wiki,
    pages: result.pages.map(page => ({ ...page, assets: mergeMatchedGraphicAssets(page.assets,
      matchComparisonDemoAssets(page, row.template).assets, page, row.template), matchedAt: new Date().toISOString() })),
    status: 'copy', copyConfirmedRevision: undefined } };
}

export function useGraphicProduction({ projectId, scopeKey, dailyCreation, onChange, catalog = [], readOnly = false, isCurrent = () => true, providers }) {
  const context = useRef(null), optimistic = useRef({ rendered: null, runs: {} }), mounted = useRef(true), live = useRef(new Set());
  const queue = useRef(null), adapters = useRef(createGraphicAdapters({ providers }));
  const [templates, setTemplates] = useState(GRAPHIC_TEMPLATES);
  context.current = { projectId, scopeKey, dailyCreation, onChange, catalog, readOnly, isCurrent };
  const current = scope => mounted.current && context.current.scopeKey === scope && !context.current.readOnly && context.current.isCurrent();
  const writable = (scope, id) => {
    const control = context.current.dailyCreation.nodes.find(node => node.id === id && node.production?.role === 'schedule');
    return current(scope) && Boolean(control) && !control.locked;
  };
  const requireCurrent = scope => { if (!current(scope)) throw Error('任务只读或账号、项目已切换。'); };
  function runs() {
    const rendered = context.current.dailyCreation.graphic;
    if (optimistic.current.rendered !== rendered) optimistic.current = { rendered, runs: { ...rendered } };
    return optimistic.current.runs;
  }
  const runAt = id => runs()[id] || createGraphicRun();
  function write(scope, id, update, settle = true) {
    if (!writable(scope, id)) return;
    const next = update(runAt(id)); optimistic.current.runs = { ...runs(), [id]: next };
    context.current.onChange(id, previous => writable(scope, id) ? update(previous?.version ? previous : createGraphicRun()) : previous, settle);
    return next;
  }
  function mutate(id, update) { const scope = context.current.scopeKey; requireCurrent(scope); return write(scope, id, update, false); }
  async function getSrc(ref) {
    if (ref?.src && !ref.src.startsWith('blob:')) return ref.src;
    const record = await window.IMCanvasProjectFiles.resolveCanvasAsset(ref);
    if (record?.blob) return URL.createObjectURL(record.blob);
    if (record?.src) return record.src;
    const item = context.current.catalog.find(item => item.id === ref?.id && item.source === ref?.source);
    if (item?.blob) return URL.createObjectURL(item.blob);
    if (item?.src) return item.src;
    throw Error('图片素材不可读取，请上传原图或更换素材。');
  }
  async function saveImage(blob, name = '图文成图.png', id = graphicId('graphic-asset')) {
    const scope = context.current.scopeKey, project = context.current.projectId;
    requireCurrent(scope);
    if (!(blob instanceof Blob)) throw Error('图片文件无效。');
    const filename = /\.(png|jpe?g|webp)$/iu.test(name) ? name : name + '.png';
    await window.IMCanvasProjectFiles.addIfAbsent(project, id, new File([blob], filename, { type: blob.type || 'image/png' }), () => requireCurrent(scope));
    requireCurrent(scope);
    return { source: 'project', projectId: project, id, type: 'image', name: filename };
  }
  useEffect(() => {
    mounted.current = true; const work = createGraphicQueue(2); queue.current = work;
    const controller = new AbortController();
    adapters.current.templates.list({ signal: controller.signal }).then(result => { if (!controller.signal.aborted) setTemplates(result.items); }).catch(() => {});
    return () => { mounted.current = false; work.dispose(); controller.abort(); live.current.clear(); };
  }, [scopeKey]);
  useEffect(() => {
    if (readOnly || !isCurrent()) return;
    const scope = scopeKey, approved = collectGraphicTasks(dailyCreation.nodes);
    for (const id of new Set([...approved.map(item => item.scheduleId), ...Object.keys(dailyCreation.graphic || {})])) {
      if (dailyCreation.nodes.find(node => node.id === id)?.locked) continue;
      const update = value => {
        let prepared = presetGraphicTemplates(recoverGraphicRun(reconcileGraphicRun(value, approved.filter(item => item.scheduleId === id)), live.current), templates, recommendGraphicTemplate);
        if (prepared.sharedContent?.contentAttempt && !live.current.has(prepared.sharedContent.contentAttempt)) {
          prepared = updateGraphicSharedContent(prepared, row => ({ ...row, contentAttempt: undefined, status: 'interrupted', error: '内容处理已中断，请重试。' }));
        }
        return isComparisonDemo(dailyCreation.nodes.find(node => node.id === id)) ? seedComparisonDemo(prepared) : prepared;
      };
      const before = runs()[id], next = update(before);
      if (next !== before) write(scope, id, update);
    }
  }, [dailyCreation.nodes, dailyCreation.graphic, scopeKey, readOnly, templates]);
  const ensureEditable = scheduleId => {
    requireCurrent(context.current.scopeKey);
    const control = context.current.dailyCreation.nodes.find(node => node.id === scheduleId && node.production?.role === 'schedule');
    if (!control || control.locked) throw Error('当前任务不存在或已锁定。');
  };
  const sourceCurrent = (scheduleId, row) => collectGraphicTasks(context.current.dailyCreation.nodes).some(entry =>
    entry.scheduleId === scheduleId && entry.script.id === row.scriptId && entry.script.revision === row.scriptRevision);
  function commitSharedDraft(scheduleId, baseline, draft) {
    ensureEditable(scheduleId);
    return mutate(scheduleId, run => commitGraphicSharedDraft(run, baseline, draft));
  }
  async function matchSharedPages(scheduleId, row, signal) {
    const demo = isComparisonDemo(context.current.dailyCreation.nodes.find(node => node.id === scheduleId));
    return Promise.all(row.pages.map(async page => {
      const result = demo ? matchComparisonDemoAssets(page, row.template) : await adapters.current.assets.match({ row, page, template: row.template, catalog: context.current.catalog, signal });
      return { ...page, assets: mergeMatchedGraphicAssets(page.assets, result.assets, page, row.template), matchedAt: new Date().toISOString() };
    }));
  }
  async function processSharedContent(scheduleId, generate) {
    ensureEditable(scheduleId); const scope = context.current.scopeKey;
    return queue.current.enqueue(scheduleId + ':shared-content', async signal => {
      ensureEditable(scheduleId);
      const row = graphicSharedContent(runAt(scheduleId));
      if (!row?.template || !sourceCurrent(scheduleId, row)) throw Error('请先选择图文模板。');
      if (!generate && !row.pages?.length) throw Error('请先生成文案。');
      const token = graphicId('graphic-shared-content'), revision = row.configRevision;
      const valid = item => item.scriptId === row.scriptId && item.scriptRevision === row.scriptRevision &&
        sourceCurrent(scheduleId, item) && item.configRevision === revision && item.contentAttempt === token;
      const update = fn => write(scope, scheduleId, run => updateGraphicSharedContent(run, item => valid(item) ? fn(item) : item));
      live.current.add(token);
      write(scope, scheduleId, run => updateGraphicSharedContent(run, item => ({ ...item, contentAttempt: token,
        copyConfirmedRevision: undefined, status: generate ? 'generating' : 'matching', error: undefined })), false);
      try {
        let working = graphicSharedContent(runAt(scheduleId));
        if (generate) {
          const demo = isComparisonDemo(context.current.dailyCreation.nodes.find(node => node.id === scheduleId));
          const wiki = demo ? comparisonDemoWiki() : await adapters.current.wiki.read({ task: row, template: row.template, signal });
          const result = await adapters.current.skills.generateGraphic({ row, template: row.template, wiki, signal });
          if (!Array.isArray(result.pages) || !result.pages.length || result.pages.some(page => !page || typeof page !== 'object')) throw Error('图文 Skill 未返回有效页面，请重试。');
          const pages = result.pages.map((page, index) => ({ ...page, id: page.id || graphicId('graphic-shared-page'), order: index + 1,
            copy: page.copy || {}, assets: page.assets || [], status: 'draft', versions: [], currentVersionId: undefined, review: { status: 'pending' } }));
          update(item => ({ ...item, wiki, pages, status: 'matching',
            history: item.pages?.length ? [...(item.history || []), { ...item, history: undefined, contentAttempt: undefined }] : item.history }));
          working = graphicSharedContent(runAt(scheduleId));
        }
        if (!current(scope) || !valid(working)) throw Error('内容版本已变化，请按最新内容重试。');
        const pages = await matchSharedPages(scheduleId, working, signal);
        update(item => ({ ...item, pages, status: 'copy', contentAttempt: undefined }));
      } catch (error) {
        if (error.name !== 'AbortError') update(item => ({ ...item, status: 'failed', contentAttempt: undefined, error: error.message }));
        throw error;
      } finally { live.current.delete(token); }
    });
  }
  function confirmSharedContent(scheduleId, requiredCount) {
    ensureEditable(scheduleId);
    return mutate(scheduleId, run => {
      const normalized = updateGraphicSharedContent(run, row => {
        if (row.pages.every(page => page.copy.primaryTitle !== undefined && page.copy.secondaryTitle !== undefined)) return row;
        return { ...row, configRevision: row.configRevision + 1, copyConfirmedRevision: undefined,
          pages: row.pages.map(page => ({ ...page, copy: { ...page.copy, ...graphicPosterHeadlines(page.copy) } })) };
      });
      return snapshotGraphicSharedContent(normalized, requiredCount, { mock: true });
    });
  }
  function applyTemplate(scheduleId, ids, templateId) {
    ensureEditable(scheduleId); const template = templates.find(item => item.id === templateId);
    if (!template) throw Error('模板不可用，请重新选择。');
    return mutate(scheduleId, run => setGraphicTemplate(run, ids, template));
  }
  function removeTemplate(scheduleId, ids) {
    ensureEditable(scheduleId);
    return mutate(scheduleId, run => removeGraphicTemplate(run, ids));
  }
  async function generateContent(scheduleId, ids) {
    ensureEditable(scheduleId); const scope = context.current.scopeKey;
    const demo = isComparisonDemo(context.current.dailyCreation.nodes.find(node => node.id === scheduleId));
    return settleGraphicJobs(ids.map(id => queue.current.enqueue(scheduleId + ':content:' + id, async signal => {
      ensureEditable(scheduleId); let row = runAt(scheduleId).rows[id];
      if (!row?.approvalActive || !row.template) throw Error('请先选择本套图文模板。');
      const revision = row.configRevision, token = graphicId('graphic-content'); live.current.add(token);
      const validRow = item => item.approvalActive && sourceCurrent(scheduleId, item) && item.configRevision === revision && item.contentAttempt === token;
      write(scope, scheduleId, run => updateGraphicRow(run, id, item => ({ ...item, status: 'generating', contentAttempt: token, copyConfirmedRevision: undefined, error: undefined })), false);
      try {
        const wiki = demo ? comparisonDemoWiki() : await adapters.current.wiki.read({ task: row, template: row.template, signal });
        const result = await adapters.current.skills.generateGraphic({ row, template: row.template, wiki, signal });
        if (!Array.isArray(result.pages) || !result.pages.length) throw Error('图文 Skill 未返回页面，请重试。');
        write(scope, scheduleId, run => updateGraphicRow(run, id, item => validRow(item) ? { ...item, wiki,
          pages: result.pages, status: 'copy', contentAttempt: undefined, copyConfirmedRevision: undefined,
          history: item.pages?.length ? [...(item.history || []), { ...item, history: undefined }] : item.history } : item));
      } catch (error) {
        if (error.name !== 'AbortError') write(scope, scheduleId, run => updateGraphicRow(run, id, item => validRow(item) ? { ...item, status: 'failed', contentAttempt: undefined, error: error.message } : item));
        throw error;
      } finally { live.current.delete(token); }
    })));
  }
  async function matchAssets(scheduleId, id) {
    ensureEditable(scheduleId); const scope = context.current.scopeKey, row = runAt(scheduleId).rows[id];
    if (!graphicCopyConfirmed(row)) throw Error('请先确认本套图文文字。');
    const revision = row.configRevision;
    await settleGraphicJobs(row.pages.map(page => queue.current.enqueue(scheduleId + ':match:' + page.id, async signal => {
      const demo = isComparisonDemo(context.current.dailyCreation.nodes.find(node => node.id === scheduleId));
      const result = demo ? matchComparisonDemoAssets(page, row.template) : await adapters.current.assets.match({ row, page, template: row.template, catalog: context.current.catalog, signal });
      write(scope, scheduleId, run => updateGraphicPage(run, id, page.id, (item, latest) => {
        if (latest.configRevision !== revision || !graphicCopyConfirmed(latest) || !sourceCurrent(scheduleId, latest)) return item;
        const assets = mergeMatchedGraphicAssets(item.assets, result.assets, item, row.template);
        const changed = JSON.stringify(assets) !== JSON.stringify(item.assets);
        return { ...item, assets, matchedAt: new Date().toISOString(), ...(changed && { status: item.currentVersionId ? 'stale' : 'draft', review: { status: 'pending' }, attemptId: undefined }) };
      }));
    })));
  }
  async function generateImages(scheduleId, id, pageIds) {
    ensureEditable(scheduleId); const scope = context.current.scopeKey, row = runAt(scheduleId).rows[id];
    if (!graphicCopyConfirmed(row)) throw Error('请先确认本套图文文字。');
    const pages = row.pages.filter(page => !['queued', 'matching', 'generating'].includes(page.status) && (pageIds ? pageIds.includes(page.id) : page.status !== 'ready'));
    return settleGraphicJobs(pages.map(page => {
      const token = graphicId('graphic-render'), revision = row.configRevision; live.current.add(token);
      write(scope, scheduleId, run => updateGraphicPage(run, id, page.id, item => ({ ...item, status: 'queued', progress: 0, attemptId: token, error: undefined })), false);
      return queue.current.enqueue(scheduleId + ':render:' + page.id, async signal => {
        const check = () => { ensureEditable(scheduleId); requireCurrent(scope); signal.throwIfAborted(); const latest = runAt(scheduleId).rows[id];
          if (!graphicCopyConfirmed(latest) || !sourceCurrent(scheduleId, latest) || latest.configRevision !== revision || latest.pages.find(item => item.id === page.id)?.attemptId !== token) throw Error('内容版本已变化，请按最新内容重试。'); };
        const update = fn => write(scope, scheduleId, run => updateGraphicPage(run, id, page.id, (item, latest) =>
          sourceCurrent(scheduleId, latest) && latest.configRevision === revision && item.attemptId === token ? fn(item) : item));
        try {
          check(); update(item => ({ ...item, status: 'matching', progress: 12 }));
          let working = runAt(scheduleId).rows[id].pages.find(item => item.id === page.id);
          if (!working.matchedAt) {
            const demo = isComparisonDemo(context.current.dailyCreation.nodes.find(node => node.id === scheduleId));
            const result = demo ? matchComparisonDemoAssets(working, row.template) : await adapters.current.assets.match({ row, page: working, template: row.template, catalog: context.current.catalog, signal }); check();
            update(item => ({ ...item, assets: mergeMatchedGraphicAssets(item.assets, result.assets, item, row.template), matchedAt: new Date().toISOString() }));
          }
          update(item => ({ ...item, status: 'generating', progress: 30 }));
          for (const [index, slot] of graphicImageSlots(page, row.template).entries()) {
            if (slot.id === 'scene') continue;
            working = runAt(scheduleId).rows[id].pages.find(item => item.id === page.id);
            if (working.assets.find(asset => asset.slotId === slot.id)?.ref) continue;
            const result = await adapters.current.images.generate({ row, page: working, slot, index, signal }); check();
            const ref = result.ref || await saveImage(result.blob, row.theme + '-' + page.order + '-' + slot.label + '.png'); check();
            update(item => ({ ...item, assets: [...item.assets.filter(asset => asset.slotId !== slot.id), { slotId: slot.id, label: slot.label, name: slot.label, ref, status: 'generated', mode: result.mode || 'mock' }] }));
          }
          check(); working = runAt(scheduleId).rows[id].pages.find(item => item.id === page.id);
          if (!providers?.images?.generate || isComparisonDemo(context.current.dailyCreation.nodes.find(node => node.id === scheduleId))) {
            // One simulated wait per poster, regardless of how many slots it contains.
            const steps = [55, 85];
            for (const progress of steps) {
              await new Promise((resolve, reject) => {
                const cancel = () => { clearTimeout(timer); reject(new DOMException('已取消', 'AbortError')); };
                const timer = setTimeout(() => { signal.removeEventListener('abort', cancel); resolve(); }, DEMO_GENERATION_MS / steps.length);
                signal.addEventListener('abort', cancel, { once: true });
                if (signal.aborted) cancel();
              });
              check(); update(item => ({ ...item, progress }));
            }
          }
          update(item => ({ ...item, status: 'rendering', progress: 92 }));
          const blob = await renderGraphicPage({ template: row.template, page: working, resolveSrc: getSrc }); check();
          const ref = await saveImage(blob, row.theme + (row.template?.palette ? '-' + row.template.palette.name : '') + (page.drawIndex !== undefined ? '-draw-' + String(page.drawIndex).padStart(2, '0') : '') + '-' + String(page.order).padStart(2, '0') + '.png'); check();
          const version = { id: graphicId('graphic-version'), ref, createdAt: new Date().toISOString(), configRevision: revision, check: checkGraphicPage(row, working) };
          update(item => ({ ...item, status: 'ready', progress: 100, attemptId: undefined, currentVersionId: version.id, versions: [...item.versions, version], review: { status: 'pending' } }));
        } catch (error) {
          if (error.name !== 'AbortError') update(item => ({ ...item, status: 'failed', attemptId: undefined, error: error.message }));
          throw error;
        } finally { live.current.delete(token); }
      });
    }));
  }
  // Result previews are local fixtures composed from the confirmed text and
  // palette. They never invoke matching, image-generation or review providers.
  async function mockImages(scheduleId, id, pageIds) {
    ensureEditable(scheduleId);
    const scope = context.current.scopeKey, row = runAt(scheduleId).rows[id];
    if (!graphicCopyConfirmed(row)) return;
    const revision = row.configRevision;
    return Promise.all(row.pages.filter(page => !pageIds || pageIds.includes(page.id)).map(async page => {
      const key = scope + ':mock:' + id + ':' + page.id + ':' + revision;
      if (live.current.has(key)) return;
      live.current.add(key);
      const valid = () => current(scope) && runAt(scheduleId).rows[id]?.configRevision === revision && sourceCurrent(scheduleId, runAt(scheduleId).rows[id]);
      const update = fn => write(scope, scheduleId, run => updateGraphicPage(run, id, page.id, (item, latest) =>
        latest.configRevision === revision && graphicCopyConfirmed(latest) && sourceCurrent(scheduleId, latest) ? fn(item) : item));
      try {
        update(item => ({ ...item, status: 'queued', progress: 0, attemptId: key, error: undefined }));
        const steps = [35, 75];
        for (const progress of steps) {
          await new Promise(resolve => setTimeout(resolve, DEMO_GENERATION_MS / steps.length));
          if (!valid()) return;
          update(item => ({ ...item, status: 'generating', progress }));
        }
        const matches = matchComparisonDemoAssets(page, row.template).assets;
        const working = { ...page, assets: mergeMatchedGraphicAssets(page.assets || [], matches, page, row.template) };
        const blob = await renderGraphicPage({ template: row.template, page: working, resolveSrc: getSrc, mock: true });
        if (!valid()) return;
        const ref = await saveImage(blob, row.theme + (row.template.palette ? '-' + row.template.palette.name : '') + '-' + String(page.order).padStart(2, '0') + '.png');
        if (!valid()) return;
        const version = { id: graphicId('graphic-mock'), ref, mode: 'mock', createdAt: new Date().toISOString(),
          configRevision: revision, copy: structuredClone(page.copy), check: checkGraphicPage(row, working) };
        update(item => ({ ...item, status: 'ready', progress: 100, attemptId: undefined, error: undefined,
          currentVersionId: version.id, versions: [...(item.versions || []), version], review: { status: 'pending' } }));
      } finally { live.current.delete(key); }
    }));
  }
  function removeAsset(scheduleId, id, targets) {
    ensureEditable(scheduleId);
    return mutate(scheduleId, run => targets.reduce((next, target) => updateGraphicPage(next, id, target.pageId, page => ({ ...page,
      assets: page.assets.filter(asset => asset.slotId !== target.slotId), status: page.currentVersionId ? 'stale' : 'draft', attemptId: undefined, review: { status: 'pending' },
    })), run));
  }
  async function replaceAsset(scheduleId, id, pageId, slotId, fileOrRef, targets = [{ pageId, slotId }]) {
    ensureEditable(scheduleId); const scope = context.current.scopeKey, revision = runAt(scheduleId).rows[id]?.configRevision;
    const raw = fileOrRef.ref || fileOrRef;
    const ref = fileOrRef instanceof Blob ? await saveImage(fileOrRef, fileOrRef.name || '上传配图.png') : {
      source: raw.source || 'project', id: raw.id, projectId: raw.projectId, type: 'image', name: raw.name,
      ...(raw.src && !raw.src.startsWith('blob:') && { src: raw.src }) };
    if (!ref.id) throw Error('素材引用无效，请重新选择。');
    requireCurrent(scope);
    return mutate(scheduleId, run => targets.reduce((next, target) => updateGraphicPage(next, id, target.pageId, (page, row) => {
      if (row.configRevision !== revision) throw Error('内容已更新，请重新选择图片。');
      return { ...page, assets: [...page.assets.filter(asset => asset.slotId !== target.slotId), { slotId: target.slotId, ref, name: ref.name, status: 'uploaded' }],
        status: page.currentVersionId ? 'stale' : 'draft', attemptId: undefined, review: { status: 'pending' }, matchedAt: new Date().toISOString() };
    }), run));
  }
  async function exportGraphic(scheduleId, ids) {
    ensureEditable(scheduleId); const scope = context.current.scopeKey;
    const control = context.current.dailyCreation.nodes.find(node => node.id === scheduleId);
    const manifest = graphicManifest(runAt(scheduleId), ids, { scheduleId, projectId, theme: control?.production?.rows?.[0]?.theme || '图文任务' });
    const fingerprint = JSON.stringify(manifest.sets.map(set => [set.scriptId, set.configRevision, set.pages.map(page => page.version.id)]));
    write(scope, scheduleId, run => ({ ...run, exportStatus: 'preparing', exportError: undefined }), false);
    try {
      const blobs = new Map();
      for (const set of manifest.sets) for (const page of set.pages) {
        requireCurrent(scope);
        const ref = page.version.ref, stored = await window.IMCanvasProjectFiles.get(ref.projectId || projectId, ref.id);
        if (!stored?.blob) throw Error('成图归档文件不存在，请重新生成该页。');
        blobs.set(ref.id, stored.blob);
      }
      const zip = await createGraphicZip(graphicExportEntries(manifest, blobs)); requireCurrent(scope);
      const latest = graphicManifest(runAt(scheduleId), ids, manifest.task);
      if (fingerprint !== JSON.stringify(latest.sets.map(set => [set.scriptId, set.configRevision, set.pages.map(page => page.version.id)]))) throw Error('导出期间成图版本变化，请重新审核后导出。');
      const existing = runAt(scheduleId).exports.find(item => item.fingerprint === fingerprint);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(projectId + ':' + scheduleId + ':' + fingerprint));
      const archiveId = existing?.id || 'graphic-archive-' + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('').slice(0, 32);
      await window.IMCanvasProjectFiles.addIfAbsent(projectId, archiveId, new File([JSON.stringify(manifest, null, 2)], '图文任务-' + scheduleId + '-manifest.json', { type: 'application/json' }), () => requireCurrent(scope));
      requireCurrent(scope); ensureEditable(scheduleId);
      if (ids.some(id => !sourceCurrent(scheduleId, runAt(scheduleId).rows[id]))) throw Error('脚本确认状态已变化，请重新确认后导出。');
      const atDownload = graphicManifest(runAt(scheduleId), ids, manifest.task);
      if (fingerprint !== JSON.stringify(atDownload.sets.map(set => [set.scriptId, set.configRevision, set.pages.map(page => page.version.id)]))) throw Error('归档期间成图版本变化，请重新审核后导出。');
      const url = URL.createObjectURL(zip), anchor = document.createElement('a'); anchor.href = url; anchor.download = safeGraphicFilename(manifest.task.theme) + '.zip';
      document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
      write(scope, scheduleId, run => ({ ...run, exportStatus: 'download-started', exportError: undefined, notice: '归档完成，下载已发起。', exports: [
        { id: archiveId, fingerprint, scriptIds: ids, createdAt: new Date().toISOString(), archiveStatus: 'complete', downloadStatus: 'initiated', manifest },
        ...run.exports.filter(item => item.fingerprint !== fingerprint) ] }));
    } catch (error) { write(scope, scheduleId, run => ({ ...run, exportStatus: 'failed', exportError: error.message })); throw error; }
  }
  return { commitDraft: (scheduleId, baseline, draft, stage) => {
    ensureEditable(scheduleId);
    return mutate(scheduleId, current => commitGraphicDraft(current, baseline, draft, stage));
  }, templates, recommend: recommendGraphicTemplate, getSrc, saveImage, applyTemplate, removeTemplate, generateContent, matchAssets, generateImages, replaceAsset, removeAsset,
    commitSharedDraft, generateSharedContent: (scheduleId, templateId) => {
      if (templateId) {
        ensureEditable(scheduleId);
        const template = templates.find(item => item.id === templateId);
        if (!template) throw Error('模板不可用，请重新选择。');
        mutate(scheduleId, current => {
          const prepared = presetGraphicTemplates(reconcileGraphicRun(current,
            collectGraphicTasks(context.current.dailyCreation.nodes).filter(item => item.scheduleId === scheduleId)), templates, recommendGraphicTemplate);
          return updateGraphicSharedContent(prepared, row => row.templateId === templateId ? row
            : setGraphicTemplate({ rows: { [row.scriptId]: row } }, [row.scriptId], template).rows[row.scriptId]);
        });
      }
      return processSharedContent(scheduleId, true);
    },
    matchSharedAssets: scheduleId => processSharedContent(scheduleId, false), confirmSharedContent,
    editImage: providers?.images?.edit ? input => adapters.current.images.edit(input) : undefined,
    saveRepaint: (scheduleId, id, pageId, snapshot) => {
      ensureEditable(scheduleId); const scope = context.current.scopeKey;
      return write(scope, scheduleId, run => updateGraphicPage(run, id, pageId, page =>
        page.currentVersionId === snapshot.baseVersionId ? { ...page, repaintDraft: snapshot } : page));
    },
    editCopy: (scheduleId, id, pageId, copy) => { ensureEditable(scheduleId); return mutate(scheduleId, run => editGraphicCopy(run, id, pageId, copy)); },
    confirmCopy: (scheduleId, id) => { ensureEditable(scheduleId); return mutate(scheduleId, run => confirmGraphicCopy(run, id)); },
    review: (scheduleId, id, pageId, status, reason, expectedVersionId) => {
      ensureEditable(scheduleId);
      return mutate(scheduleId, run => {
        if (!sourceCurrent(scheduleId, run.rows[id] || {})) throw Error('内容版本已变化，请刷新后重试。');
        return approveGraphicPage(run, id, pageId, status, reason, expectedVersionId);
      });
    },
    adopt: (scheduleId, id, pageId, payload) => { ensureEditable(scheduleId); return mutate(scheduleId, run => adoptGraphicCandidate(run, id, pageId, payload)); },
    undoAdopt: (scheduleId, id, pageId) => { ensureEditable(scheduleId); return mutate(scheduleId, run => undoGraphicAdoption(run, id, pageId)); },
    mockImages, export: exportGraphic };
}
