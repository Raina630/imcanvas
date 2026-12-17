import { validDrawCount } from './im-canvas-production-draws.js';
import { applyGraphicPalette, getGraphicPalette } from './im-canvas-graphic-palettes.js';
import { graphicImageSlots } from './im-canvas-graphic-comparison.js';
import { graphicCopyIssues, graphicCopyConfirmed, graphicId } from './im-canvas-graphic-workflow.js';

const signature = value => JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
export const activeGraphicRows = run => Object.values(run.rows || {}).filter(row => row.approvalActive !== false)
  .sort((a, b) => (a.sequence || 1) - (b.sequence || 1) || a.scriptId.localeCompare(b.scriptId));

// Shared inputs never contain output versions or repaint edits. Legacy data is
// adapted on read; opening a task does not overwrite any of its saved suites.
export function graphicSharedContent(run = {}) {
  const rows = activeGraphicRows(run);
  const saved = run.sharedContent;
  if (saved && rows.some(row => row.scriptId === saved.scriptId && row.scriptRevision === saved.scriptRevision)) return saved;
  const source = rows.find(row => row.template && row.pages?.length) || rows[0];
  if (!source) return null;
  const { history, contentAttempt, error, ...input } = source;
  return { ...input, status: source.pages?.length ? 'copy' : 'template',
    ...(contentAttempt && { contentAttempt, status: source.status }),
    ...(['failed', 'interrupted'].includes(source.status) && { error, status: source.status }),
    pages: (source.pages || []).filter(page => !page.variantOf && (page.drawIndex ?? 1) === 1).map(page => ({
      id: page.id, order: page.order, label: page.label, copy: structuredClone(page.copy),
      imageBrief: page.imageBrief, wikiRefs: page.wikiRefs, missingFacts: page.missingFacts,
      assets: structuredClone(page.assets || []), matchedAt: page.matchedAt,
      status: 'draft', versions: [], review: { status: 'pending' },
    })) };
}

export function graphicSharedSignature(run) {
  const row = graphicSharedContent(run);
  return signature(row && [row.scriptId, row.scriptRevision, row.approvalActive, row.templateId, row.template,
    row.templateRemoved, row.wiki, (row.pages || []).map(page => [page.id, page.copy, page.imageBrief, page.wikiRefs,
      page.missingFacts, page.assets, page.matchedAt]),
    activeGraphicRows(run).map(item => [item.scriptId, item.paletteId, item.drawCount])]);
}

export function updateGraphicSharedContent(run, update) {
  const current = graphicSharedContent(run);
  if (!current) return run;
  const next = update(current);
  return next === current ? run : { ...run, sharedContent: next };
}

// Reuse the existing row input reducers without ever editing a result row.
export function reduceGraphicSharedContent(run, reduce) {
  return updateGraphicSharedContent(run, row => reduce({ rows: { [row.scriptId]: row } }, row).rows[row.scriptId]);
}

export function commitGraphicSharedDraft(current, baseline, draft) {
  if (graphicSharedSignature(baseline) === graphicSharedSignature(draft)) return current;
  if (graphicSharedSignature(current) !== graphicSharedSignature(baseline)) throw Error('内容版本已变化，请返回后重新修改。');
  const next = graphicSharedContent(draft), latest = graphicSharedContent(current);
  return { ...current, sharedContent: { ...next, configRevision: Math.max(next.configRevision || 1, (latest.configRevision || 0) + 1),
    copyConfirmedRevision: undefined, contentAttempt: undefined, error: undefined,
    history: latest.pages?.length ? [...(latest.history || []), { ...latest, history: undefined }] : latest.history } };
}

export function graphicSharedAssetIssues(row) {
  if (!row?.pages?.length) return [];
  return row.pages.flatMap(page => graphicImageSlots(page, row.template).filter(slot =>
    !(page.assets || []).some(asset => asset.slotId === slot.id && ['matched', 'uploaded', 'generated'].includes(asset.status)
      && Boolean(asset.src || asset.ref?.id || asset.ref?.src)))
    .map(slot => '第 ' + page.order + ' 页待补齐' + (slot.label || '配图')));
}

export function snapshotGraphicSharedContent(run, requiredCount, { mock = false } = {}) {
  const rows = activeGraphicRows(run), shared = graphicSharedContent(run);
  if (!Number.isSafeInteger(requiredCount) || requiredCount < 1 || rows.length !== requiredCount) throw Error('图文任务数量已变化，请重新打开任务。');
  if (rows.some(row => row.drawCount !== undefined && !validDrawCount(row.drawCount))) throw Error('每组抽卡份数须为大于 0 的整数。');
  const issues = [...graphicCopyIssues(shared), ...(mock ? [] : graphicSharedAssetIssues(shared))];
  if (!shared?.templateId || shared.templateRemoved) issues.push('请先选择图文模板。');
  if (shared?.contentAttempt || ['generating', 'matching'].includes(shared?.status)) issues.push('请等待内容与素材生成完成。');
  if (rows.some(row => row.drawCount !== undefined) && shared?.pages?.length !== 1) issues.push('每份图文须为一页，请重新生成单页文案。');
  if (rows.some(row => row.paletteId && !getGraphicPalette(row.paletteId))) issues.push('模板配色不可用，请重新选择。');
  if (issues.length) throw Error(issues.join('；'));
  // Re-entering the output stage or retrying must keep independent edits and IDs.
  if (shared.copyConfirmedRevision === shared.configRevision && rows.every(row => graphicCopyConfirmed(row) && row.sharedRevision === shared.configRevision &&
      (!row.paletteId || row.template?.palette?.id === row.paletteId) &&
      (row.drawCount === undefined || row.pages.length === row.drawCount && new Set(row.pages.map(page => page.drawIndex)).size === row.drawCount && row.pages.every(page => page.drawIndex >= 1 && page.drawIndex <= row.drawCount)))) return run;
  const nextRows = { ...run.rows };
  for (const row of rows) {
    const revision = (row.configRevision || 0) + 1;
    nextRows[row.scriptId] = { ...row, templateId: shared.templateId, template: row.paletteId ? applyGraphicPalette(shared.template, row.paletteId) : structuredClone(shared.template),
      templateRemoved: undefined, wiki: structuredClone(shared.wiki), sharedRevision: shared.configRevision,
      configRevision: revision, copyConfirmedRevision: revision, contentAttempt: undefined, status: 'assets', error: undefined,
      pages: Array.from({ length:row.drawCount ?? 1 }, (_, index) => shared.pages.map(page => ({ ...structuredClone(page), ...(row.drawCount !== undefined && { drawIndex:index + 1 }), id: graphicId('graphic-page'),
        matchedAt: page.matchedAt || new Date().toISOString(), status: 'draft', versions: [],
        currentVersionId: undefined, attemptId: undefined, error: undefined, review: { status: 'pending' } }))).flat(),
      history: row.pages?.length ? [...(row.history || []), { ...row, history: undefined }] : row.history };
  }
  return { ...run, rows: nextRows, sharedContent: { ...shared, copyConfirmedRevision: shared.configRevision, status: 'assets', error: undefined, contentAttempt: undefined } };
}
