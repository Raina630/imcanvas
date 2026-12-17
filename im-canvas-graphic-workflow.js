import { getGraphicPalette } from './im-canvas-graphic-palettes.js';
import { mergeGraphicComparisonPages } from './im-canvas-graphic-comparison.js';
import { repaintAdoptions } from './im-canvas-repaint-adoption.js';
import { graphicPosterHeadlines } from './im-canvas-graphic-headlines.js';
// Pure persisted state for graphic production. Media bytes live in ProjectFiles.
export const graphicId = prefix => prefix + '-' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2));
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const currentGraphicVersion = page => page?.versions?.find(item => item.id === page.currentVersionId);
export const graphicCopyConfirmed = row => Boolean(row?.approvalActive && row.pages?.length && row.copyConfirmedRevision === row.configRevision);
export const graphicExportable = row => graphicCopyConfirmed(row) && row.pages.every(page => page.status === 'ready' &&
  currentGraphicVersion(page)?.ref);
export const graphicApprovedPages = row => graphicCopyConfirmed(row) ? row.pages.filter(page =>
  page.status === 'ready' && currentGraphicVersion(page)?.ref && page.review?.status === 'approved' &&
  page.review.versionId === page.currentVersionId) : [];

export function graphicOutputChecks(row, page) {
  const version = currentGraphicVersion(page);
  if (page.status !== 'ready' || !graphicCopyConfirmed(row) || !version) return [];
  if (version.check) return [version.check];
  // Older local renders have no saved check; validate their current page content.
  return [checkGraphicPage(row, page)];
}
export function checkGraphicPage(row, page) {
  const issues = graphicCopyIssues({ ...row, pages: [page] }).map(message => ({ severity: 'error', message }));
  return { passed: !issues.length, issues, mode: 'local' };
}
export function createGraphicRun() { return { version: 1, rows: {}, exports: [] }; }
export function reconcileGraphicRun(value, approved = []) {
  const run = value || createGraphicRun(), rows = { ...run.rows };
  let changed = !value;
  const active = new Set();
  for (const entry of approved) {
    if (entry.task.contentType !== '图文讲解') continue;
    const id = entry.script.id, previous = rows[id];
    active.add(id);
    if (!previous || previous.scriptRevision !== entry.script.revision || previous.paletteId !== entry.task.paletteId) {
      rows[id] = { scriptId: id, taskId: entry.task.id, scriptRevision: entry.script.revision,
        scriptBody: entry.script.body, theme: entry.task.theme, sellingPoints: entry.task.sellingPoints,
        sequence: entry.task.sequence, ...(entry.task.drawCount !== undefined && { drawCount:entry.task.drawCount }), ...(entry.task.paletteId && { paletteId: entry.task.paletteId }), approvalActive: true, configRevision: (previous?.configRevision || 0) + 1,
        status: 'template', pages: [], ...(previous && { history: [...(previous.history || []), { ...previous, history: undefined }] }) };
      changed = true;
    } else if (!previous.approvalActive) { rows[id] = { ...previous, approvalActive: true }; changed = true; }
  }
  for (const [id, row] of Object.entries(rows)) if (row.approvalActive && !active.has(id)) {
    rows[id] = { ...row, approvalActive: false, copyConfirmedRevision: undefined, status: 'stale' }; changed = true;
  }
  for (const [id, row] of Object.entries(rows)) {
    const merged = mergeGraphicComparisonPages(row);
    if (merged !== row) { rows[id] = merged; changed = true; }
  }
  return changed ? { ...run, rows } : run;
}
export function updateGraphicRow(run, id, update) {
  const row = run?.rows?.[id];
  if (!row) return run;
  const next = update(row);
  return next === row || equal(next, row) ? run : { ...run, rows: { ...run.rows, [id]: next } };
}
export function presetGraphicTemplates(run, templates = [], recommend = () => '') {
  return Object.values(run.rows || {}).reduce((value, row) => {
    if (!row.approvalActive || row.templateRemoved || row.templateId || row.template || row.pages?.length) return value;
    const template = templates.find(item => item.id === recommend(row)) || templates[0];
    return template ? updateGraphicRow(value, row.scriptId, current => ({ ...current,
      templateId: template.id, template: structuredClone(template) })) : value;
  }, run);
}
export function setGraphicTemplate(run, ids, template) {
  return ids.reduce((value, id) => updateGraphicRow(value, id, row => {
    if (!row.approvalActive || row.templateId === template.id && row.template?.version === template.version) return row;
    return { ...row, templateId: template.id, template: structuredClone(template), templateRemoved: undefined,
      configRevision: row.configRevision + 1, copyConfirmedRevision: undefined, contentAttempt: undefined,
      status: 'template', pages: [], wiki: undefined, error: undefined,
      history: [...(row.history || []), { ...row, history: undefined }] };
  }), run);
}
export function removeGraphicTemplate(run, ids) {
  return ids.reduce((value, id) => updateGraphicRow(value, id, row => {
    if (!row.approvalActive || !row.templateId && !row.template) return row;
    return { ...row, templateId: undefined, template: undefined, templateRemoved: true,
      configRevision: row.configRevision + 1, copyConfirmedRevision: undefined, contentAttempt: undefined,
      status: 'template', pages: [], wiki: undefined, error: undefined,
      history: [...(row.history || []), { ...row, history: undefined }] };
  }), run);
}
export function graphicCopyIssues(row) {
  if (!row?.template || !row.pages?.length) return ['请先选择模板并生成每页文案。'];
  const issues = [];
  if (row.wiki?.missingFacts?.length) issues.push(...row.wiki.missingFacts.map(item => 'Wiki 待补充：' + item));
  for (const page of row.pages) {
    const headlines = graphicPosterHeadlines(page.copy);
    for (const [key, label] of [['primaryTitle', '一级标题'], ['secondaryTitle', '二级标题']]) {
      if (!headlines[key].trim()) issues.push('第 ' + page.order + ' 页缺少' + label);
    }
    if (page.copy?.comparisonModels?.length && (page.copy.comparisonModels.length !== page.copy.comparisonValues?.length || page.copy.comparisonValues.some(value => !String(value || '').trim() || /待补充资料/u.test(value)))) issues.push('第 ' + page.order + ' 页对比文案待补充。');
    for (const missing of page.missingFacts || []) issues.push('第 ' + page.order + ' 页待补充：' + missing);
    if (page.copy?.comparisonRows?.some(item => item.values.some(value => !String(value || '').trim() || /待补充资料/u.test(value)))) issues.push('第 ' + page.order + ' 页对比文案待补充。');
    for (const slot of row.template.textSlots || []) {
      if (page.copy?.comparisonRows && slot.id === 'body') continue;
      const value = String(page.copy?.[slot.id] || '');
      if (slot.required !== false && !value.trim()) issues.push('第 ' + page.order + ' 页缺少' + slot.label);
      if (Array.from(value).length > slot.maxChars) issues.push('第 ' + page.order + ' 页' + slot.label + '超出文字区容量（最多 ' + slot.maxChars + ' 字）。');
    }
  }
  return [...new Set(issues)];
}
export function editGraphicCopy(run, scriptId, pageId, copy) {
  return updateGraphicRow(run, scriptId, row => {
    const target = row.pages.find(page => page.id === pageId);
    if (!target || equal(target.copy, copy)) return row;
    return { ...row, configRevision: row.configRevision + 1, copyConfirmedRevision: undefined,
      contentAttempt: undefined, status: 'copy', error: undefined,
      pages: row.pages.map(page => ({ ...page, ...(page.id === pageId && { copy }),
        status: page.currentVersionId ? 'stale' : 'draft', attemptId: undefined, review: { status: 'pending' } })) };
  });
}
export function confirmGraphicCopy(run, id) {
  return updateGraphicRow(run, id, row => {
    const issues = graphicCopyIssues(row);
    if (issues.length) throw Error(issues.join('\n'));
    return { ...row, copyConfirmedRevision: row.configRevision, status: 'assets', error: undefined };
  });
}
export function updateGraphicPage(run, scriptId, pageId, update) {
  return updateGraphicRow(run, scriptId, row => {
    const page = row.pages.find(item => item.id === pageId);
    if (!page) return row;
    const next = update(page, row);
    return next === page ? row : { ...row, pages: row.pages.map(item => item.id === pageId ? next : item) };
  });
}
export function approveGraphicPage(run, scriptId, pageId, status, reason = '', expectedVersionId) {
  if (!['approved', 'rejected'].includes(status)) throw Error('审核状态无效。');
  const rejectionReason = typeof reason === 'string' ? reason.trim() : '';
  if (status === 'rejected' && !rejectionReason) throw Error('请填写不通过原因。');
  return updateGraphicPage(run, scriptId, pageId, (page, row) => {
    if (!graphicCopyConfirmed(row) || page.status !== 'ready' || !currentGraphicVersion(page)?.ref) throw Error('请先生成当前版本成图。');
    if (expectedVersionId && page.currentVersionId !== expectedVersionId) throw Error('成图版本已变化，请重新确认。');
    if (page.review?.status === status && page.review.versionId === page.currentVersionId && page.review.error === undefined
      && page.review.reason === (status === 'rejected' ? rejectionReason : undefined)) return page;
    return { ...page, review: { status, versionId: page.currentVersionId, at: new Date().toISOString(),
      ...(status === 'rejected' ? { reason: rejectionReason } : {}) } };
  });
}
export function adoptGraphicCandidate(run, scriptId, pageId, payload) {
  return updateGraphicRow(run, scriptId, row => {
    const page = row.pages.find(item => item.id === pageId);
    if (!page) throw Error('成图不存在，请重新打开。');
    if (!graphicCopyConfirmed(row) || page.status !== 'ready' || page.currentVersionId !== payload.baseVersionId) throw Error('源图版本已变化，请基于最新图片重新修改。');
    const selections = repaintAdoptions(payload);
    const versions = selections.map(item => {
      const copy = { ...page.copy, ...item.textValues };
      return { id: graphicId('graphic-version'), ref: item.candidate.ref, createdAt: new Date().toISOString(),
        check: checkGraphicPage(row, { ...page, copy }), baseVersionId: payload.baseVersionId, mode: item.mode, rect: item.rect, instruction: item.instruction, regions: item.regions, copy,
        providerMode: item.candidate.demo === false ? 'provider' : 'mock', configRevision: row.configRevision, previousCopy: page.copy };
    });
    const version = versions[0], copy = version.copy;
    const adopted = { ...page, copy, currentVersionId: version.id,
      versions: [...(page.versions || []), ...versions], status: 'ready', review: { status: 'pending' }, repaintDraft: undefined,
      revisions: [...(page.revisions || []), ...versions.map((item, index) => ({ ...item, candidateId: selections[index].candidate.id, candidateBatch: page.repaintDraft }))] };
    const additions = versions.slice(1).map(item => ({ ...adopted, id: graphicId('graphic-page'),
      variantOf: page.variantOf || page.id, copy: item.copy, currentVersionId: item.id,
      versions: [...(page.versions || []), item], revisions: adopted.revisions.filter(revision => revision.id === item.id),
    }));
    const pages = row.pages.flatMap(item => item.id === pageId ? [adopted, ...(row.drawCount !== undefined ? [] : additions)] : [item]);
    return { ...row, pages: pages.map((item, index) => ({ ...item, order: item.drawIndex !== undefined ? 1 : index + 1 })) };

  });
}
export function undoGraphicAdoption(run, scriptId, pageId) {
  return updateGraphicPage(run, scriptId, pageId, (page, row) => {
    const version = currentGraphicVersion(page);
    if (!graphicCopyConfirmed(row) || page.status !== 'ready' || !version?.baseVersionId || !page.versions.some(item => item.id === version.baseVersionId)) throw Error('当前图片没有可恢复的上一版。');
    return { ...page, currentVersionId: version.baseVersionId, copy: version.previousCopy || page.copy,
      review: { status: 'pending' }, repaintDraft: undefined, revisions: [...(page.revisions || []), {
        mode: 'restore', restoredVersionId: version.baseVersionId, undoneVersionId: version.id, createdAt: new Date().toISOString() }] };
  });
}
export function recoverGraphicRun(run, liveAttempts = new Set()) {
  let next = run;
  for (const row of Object.values(run.rows || {})) {
    if (row.contentAttempt && !liveAttempts.has(row.contentAttempt)) next = updateGraphicRow(next, row.scriptId, item => ({
      ...item, contentAttempt: undefined, status: 'interrupted', error: '内容生成已中断，可重新生成。' }));
    for (const page of row.pages || []) if (['queued', 'matching', 'generating'].includes(page.status) && !liveAttempts.has(page.attemptId)) {
      next = updateGraphicPage(next, row.scriptId, page.id, item => ({ ...item, status: 'interrupted', attemptId: undefined, error: '处理已中断，可重试本页。' }));
    }
  }
  return next;
}
export function graphicManifest(run, scriptIds, task = {}) {
  if (!scriptIds.length) throw Error('请先审核通过至少一张图片。');
  const rows = scriptIds.map(id => run.rows[id]);
  if (rows.some(row => !graphicCopyConfirmed(row) || !graphicApprovedPages(row).length)) throw Error('仅可导出已确认文案且当前版本审核通过的图片。');
  return { schemaVersion: 1, mode: 'mock', task, createdAt: new Date().toISOString(),
    sets: rows.sort((a, b) => a.sequence - b.sequence).map(row => ({ scriptId: row.scriptId, taskId: row.taskId,
      scriptRevision: row.scriptRevision, configRevision: row.configRevision, theme: row.theme, sequence: row.sequence,
      ...(row.paletteId && { paletteId: row.paletteId, paletteName: row.template.palette?.name || getGraphicPalette(row.paletteId)?.name || row.paletteId }),
      template: { id: row.template.id, version: row.template.version, name: row.template.name }, wiki: row.wiki,
      pages: graphicApprovedPages(row).sort((a, b) => (a.drawIndex || 1) - (b.drawIndex || 1) || a.order - b.order).map(page => ({ pageId: page.id, order: page.order,
        ...(page.drawIndex !== undefined && { drawIndex:page.drawIndex }),
        copy: page.copy, imageBrief: page.imageBrief, wikiRefs: page.wikiRefs, version: currentGraphicVersion(page), review: page.review })) })) };
}
