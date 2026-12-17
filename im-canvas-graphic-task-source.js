import { validDrawCount } from './im-canvas-production-draws.js';
import { normalizeGraphicPaletteIds, getGraphicPalette } from './im-canvas-graphic-palettes.js';
import { collectApprovedScripts, updateDailyTaskBrief } from './im-canvas-production-workflow.js';
import { normalizeProductionType } from './im-canvas-production-types.js';

const graphicType = value => normalizeProductionType(value) === '图文讲解';

/** Historical script records stay readable, but daily graphics no longer run script jobs. */
export function isDailyGraphicScript(nodes, node) {
  if (node?.production?.role !== 'script' || !graphicType(node.production.task?.contentType)) return false;
  return nodes.some(control => control.id === node.production.scheduleId && control.production?.role === 'schedule' && control.production.dailyRowId);
}

/** Confirm the graphic brief directly; no script nodes, generation or self-check are needed. */
export function regenerateDailyGraphicTask(nodes, scheduleId, brief, now = Date.now()) {
  const control = nodes.find(node => node.id === scheduleId && node.production?.role === 'schedule');
  const p = control?.production;
  const hasPalettes = brief && Object.hasOwn(brief, 'graphicPaletteIds');
  const paletteInput = brief?.graphicPaletteIds;
  if (hasPalettes && (!Array.isArray(paletteInput) || !paletteInput.length || paletteInput.some(id => typeof id !== 'string' || !getGraphicPalette(id)))) return nodes;
  const graphicPaletteIds = hasPalettes ? normalizeGraphicPaletteIds(paletteInput) : null;
  const quantity = graphicPaletteIds?.length || brief?.quantity;
  if (!control || control.locked || !p.dailyRowId || p.rows?.length !== 1 || !graphicType(p.rows[0].contentType) ||
      nodes.some(node => node.production?.scheduleId === scheduleId && node.locked) ||
      brief?.drawCount !== undefined && !validDrawCount(brief.drawCount) ||
      !Number.isSafeInteger(quantity) || quantity < 1 || typeof brief.sellingPoints !== 'string') return nodes;
  const reset = nodes.filter(node => node.production?.scheduleId !== scheduleId).map(node => node !== control ? node : {
    ...node, production: { ...p, tasksConfirmedAt: undefined },
  });
  const edited = updateDailyTaskBrief(reset, scheduleId, { ...brief, quantity, ...(graphicPaletteIds && { graphicPaletteIds }) });
  return edited.map(node => node.id !== scheduleId ? node : { ...node,
    production: { ...node.production, graphicDirectBrief: true,
      generation: (p.generation || 0) + (p.tasksConfirmedAt ? 1 : 0),
      tasksConfirmedAt: new Date(now).toISOString() },
  });
}

/**
 * Adapt confirmed task briefs to the existing graphic row identity contract.
 * An approved historical script keeps its ID/revision so saved graphics survive
 * the navigation change. The `script` property is only a compatibility key for
 * graphic versions; direct tasks never receive a fake script review or approval.
 */
export function collectGraphicTasks(nodes = []) {
  const approved = collectApprovedScripts(nodes).filter(entry => graphicType(entry.task.contentType));
  const daily = nodes.filter(node => node.production?.role === 'schedule' && node.production.dailyRowId && node.production.tasksConfirmedAt);
  const dailyIds = new Set(daily.map(node => node.id));
  const result = approved.filter(entry => !dailyIds.has(entry.scheduleId));
  for (const control of daily) {
    const p = control.production;
    const selected = p.selectedRowIds ? new Set(p.selectedRowIds) : null;
    for (const row of p.rows || []) {
      if (!graphicType(row.contentType) || selected && !selected.has(row.id) || !Number.isSafeInteger(row.quantity) || row.quantity < 1) continue;
      for (let index = 0; index < row.quantity; index++) {
        const sequence = index + 1;
        const legacy = !p.graphicDirectBrief && approved.find(entry => entry.scheduleId === control.id && entry.task.sourceRowId === row.id && entry.task.sequence === sequence);
        if (legacy) { result.push(legacy); continue; }
        const id = control.id + '-graphic-' + encodeURIComponent(row.id) + '-' + sequence + '-generation-' + (p.generation || 0);
        const task = { id, date: row.date, contentType: '图文讲解', theme: row.theme,
          ...(row.projectName && { projectName: row.projectName }),
          sellingPoints: row.sellingPoints || '', sourceRowId: row.id, sequence,
          ...(row.drawCount !== undefined && { drawCount: row.drawCount }),
          ...(row.graphicPaletteIds?.[index] && { paletteId: row.graphicPaletteIds[index] }) };
        result.push({ scheduleId: control.id, sourceUrl: p.sourceUrl, sourceType: 'task-brief', task,
          script: { id, taskId: id, revision: p.revision || 1,
            body: ['主题：' + row.theme, row.sellingPoints && '核心卖点：' + row.sellingPoints].filter(Boolean).join('\n') } });
      }
    }
  }
  return result;
}
