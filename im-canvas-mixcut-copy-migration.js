import { isLS9MixcutTask, LS9_MIXCUT_CONTENT, LS9_MIXCUT_PARAGRAPHS, LS9_MIXCUT_THEME, LS9_MIXCUT_BRIEF } from './im-canvas-mixcut-brief.js';
import { ls9MixcutScriptBody, mixcutMockCopy, mixcutSubtitles } from './im-canvas-mixcut-input.js';
import { resetProductionRun } from './im-canvas-daily-reset.js';
import { normalizeProductionEdits } from './im-canvas-production-workflow.js';

// Repair only the exact former demo copy; preserve every user-edited title.
export function migrateMixcutCopy(daily = {}) {
  const aligned = alignLS9MixcutTask(daily);
  let nodes = aligned.nodes || [], mixcut = aligned.mixcut || {}, changed = aligned !== daily;
  const previousTitle = LS9_MIXCUT_PARAGRAPHS.join('\n\n');
  const trimPresentation = presentation => presentation?.titles?.[2] === previousTitle
    ? { ...presentation, titles: [...presentation.titles.slice(0, 2), LS9_MIXCUT_PARAGRAPHS[0]] } : presentation;
  for (const control of nodes) {
    if (control.production?.role !== 'schedule' || control.locked || !isLS9MixcutTask(control.production.rows?.[0])) continue;
    const run = mixcut[control.id];
    if (!run || run.jobs?.some(job => job.rows?.some(row => ['queued', 'preparing', 'rendering'].includes(row.status)))) continue;
    const presentation = trimPresentation(run.presentation);
    let copyChanged = presentation !== run.presentation;
    const scriptCopies = Object.fromEntries(Object.entries(run.scriptCopies || {}).map(([id, copy]) => {
      const next = trimPresentation(copy.presentation);
      if (next === copy.presentation) return [id, copy];
      copyChanged = true;
      return [id, { ...copy, presentation: next, flowerConfirmedFor: undefined }];
    }));
    if (!copyChanged) continue;
    const edited = nodes.map(node => {
      if (node.production?.scheduleId !== control.id || node.production.role !== 'script' || node.locked) return node;
      const blocks = String(node.content || '').split(/(?=^镜头\s*\d+)/mu);
      const shots = blocks.filter(block => /^镜头/u.test(block));
      if (shots.length !== 7 || !shots[0].includes('旗舰车型全貌与预售信息') || !shots[0].includes('33.98')) return node;
      const header = blocks.filter(block => !/^镜头/u.test(block)).join('').trimEnd();
      const content = header + '\n固定花字：' + LS9_MIXCUT_CONTENT.join(' / ').replace(/\n/gu, ' ') + '\n\n' + shots.slice(1).map((block, index) =>
        block.replace(/^镜头\s*\d+/u, '镜头' + (index + 1)).trim()).join('\n\n');
      return { ...node, content };
    });
    nodes = normalizeProductionEdits(nodes, edited);
    mixcut = { ...mixcut, [control.id]: { ...run, presentation, scriptCopies, flowerText:(presentation?.titles || []).filter(Boolean).join('\n'),
      flowerConfirmedFor:undefined, stage:1, configRevision:(run.configRevision || 1) + 1,
      plan:undefined, planSignature:undefined, materialOverrides:undefined, materialCollections:undefined, materialOrders:undefined, requestId:undefined } };
    changed = true;
  }
  return changed ? { ...aligned, nodes, mixcut } : daily;
}


const previousFlagshipTheme = 'LS9预售-全新LS9 2.0，2026年旗舰定鼎之作｜35万级9系旗舰，50万内最强';

// Bring the second sample task onto the same brief and copy as the first one.
// Stable row/script IDs keep it a separate task in the list.
export function alignLS9MixcutTask(daily = {}) {
  let nodes = daily.nodes || [], mixcut = daily.mixcut || {}, changed = false;
  const alignRow = row => row?.theme === previousFlagshipTheme && /^mock-.*-ls9-presale-flagship$/u.test(row.id)
    ? { ...row, theme: LS9_MIXCUT_THEME, sellingPoints: LS9_MIXCUT_BRIEF } : row;
  for (const control of nodes) {
    if (control.production?.role !== 'schedule' || control.locked) continue;
    const row = control.production.rows?.[0], nextRow = alignRow(row);
    if (nextRow === row) continue;
    const run = mixcut[control.id] || {};
    if (run.jobs?.some(job => job.rows?.some(row => ['queued', 'preparing', 'rendering'].includes(row.status)))) continue;
    const source = nodes.find(node => node.production?.role === 'schedule' && node.production.rows?.[0]?.date === row.date &&
      node.production.rows[0].id === row.id.replace(/ls9-presale-flagship$/u, 'ls9-presale-chassis-driving'));
    const sourceRun = mixcut[source?.id] || {};
    const sourceScripts = nodes.filter(node => node.production?.role === 'script' && node.production.scheduleId === source?.id);
    const scripts = nodes.filter(node => node.production?.role === 'script' && node.production.scheduleId === control.id);
    const copy = mixcutMockCopy(nextRow);
    const presentation = { ...sourceRun.presentation, titles:[...(sourceRun.presentation?.titles || copy.titles)], notes:{ ...copy.notes, ...sourceRun.presentation?.notes } };
    const scriptCopies = {};
    const edited = nodes.map(node => {
      if (node === control) return { ...node, title: nextRow.theme, production:{ ...node.production, rows:[nextRow] } };
      if (!scripts.includes(node) || node.locked) return node;
      const task = { ...node.production.task, theme:nextRow.theme, sellingPoints:nextRow.sellingPoints };
      const original = sourceScripts.find(script => script.production.task.sequence === task.sequence);
      const sourceCopy = sourceRun.scriptCopies?.[original?.id];
      scriptCopies[node.id] = { presentation:{ ...presentation, ...sourceCopy?.presentation }, flowerConfirmedFor:undefined };
      const content = original?.content?.trim() ? original.content : ls9MixcutScriptBody(task);
      return { ...node, title:'视频混剪 · ' + task.theme + ' ' + task.sequence, content,
        production:{ ...node.production, task } };
    });
    nodes = normalizeProductionEdits(nodes, edited);
    const firstScript = nodes.find(node => node.id === scripts[0]?.id);
    mixcut = { ...mixcut, [control.id]: resetProductionRun(run, { ...run,
      presentation, scriptCopies, scriptId:firstScript?.id, scriptRevision:firstScript?.production.revision,
      flowerText:presentation.titles.filter(Boolean).join('\n'), flowerConfirmedFor:undefined,
      subtitles:mixcutSubtitles(firstScript?.content || ''), subtitlesSource:'script', targetModel:sourceRun.targetModel || 'LS9',
      ...(sourceRun.templateId && { templateId:sourceRun.templateId }),
      stage:1, configRevision:(run.configRevision || 1) + 1,
      plan:undefined, planSignature:undefined, materialOverrides:undefined, materialCollections:undefined,
      materialOrders:undefined, uploadedMaterials:undefined, scriptUploads:undefined, jobs:[], selectedRows:{}, requestId:undefined }) };
    changed = true;
  }
  return changed ? { ...daily, nodes, mixcut } : daily;
}
