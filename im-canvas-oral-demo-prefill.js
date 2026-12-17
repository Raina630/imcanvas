import { ORAL_DEMO_COPY, ORAL_DEMO_PREFILL_VERSION, isOralDemoTask } from './im-canvas-oral-demo-copy.js';
import { MOCK_SCRIPT_REVIEW_EXAMPLES, mockOralReviewBody, checkMockScriptBody, productionSkillKeys } from './im-canvas-production-adapters.js';
import { productionScriptsForSchedule, collectOralPreparationScripts, markScriptRunning,
  applyScriptGeneration, applyScriptCheck } from './im-canvas-production-workflow.js';
import { reconcileOralRun } from './im-canvas-production-assets.js';

// Initialize each task generation once so editing or optimizing a group remains durable.
export function prefillMockOralTasks(daily, catalog = []) {
  let next = daily;
  for (const control of daily.nodes) {
    const p = control.production;
    if (p?.role !== 'schedule' || !p.tasksConfirmedAt || control.locked ||
      !isOralDemoTask({ id: p.dailyRowId }) || p.rows?.[0]?.contentType !== '数字人口播') continue;
    const generation = p.generation || 0;
    const initialized = p.oralDemoPrefillVersion === ORAL_DEMO_PREFILL_VERSION && p.oralDemoPrefillGeneration === generation;
    const run = next.oral?.[control.id] || {};
    if (run.jobs?.length) continue;
    const scripts = productionScriptsForSchedule(next.nodes, control.id).sort((a, b) => a.production.task.sequence - b.production.task.sequence);
    if (scripts.length !== p.rows[0].quantity || scripts.some(node => node.locked ||
      ['queued', 'generating', 'checking', 'failed', 'interrupted'].includes(node.production.status))) continue;
    const legacyQuotes = MOCK_SCRIPT_REVIEW_EXAMPLES.map(issue => issue.quote).join('\n');
    const first = scripts.find(node => node.production.task.sequence === 1);
    if (initialized && ![legacyQuotes + '\n\n' + ORAL_DEMO_COPY,
      ORAL_DEMO_COPY + '\n\n' + legacyQuotes].includes(first?.content)) continue;
    let nodes = next.nodes;
    for (const script of initialized ? [first] : scripts) {
      const body = script.production.task.sequence === 1
        ? mockOralReviewBody() : ORAL_DEMO_COPY;
      const attemptId = 'oral-prefill:' + script.id + ':' + script.production.revision;
      nodes = markScriptRunning(nodes, script.id, attemptId);
      nodes = applyScriptGeneration(nodes, script.id, { attemptId, inputRevision: script.production.revision,
        body, skillKey: productionSkillKeys.数字人口播 });
      const revision = script.production.revision + 1;
      nodes = applyScriptCheck(nodes, script.id, { attemptId, inputRevision: revision,
        result: checkMockScriptBody({ task: script.production.task, body, revision }) });
    }
    nodes = nodes.map(node => node.id === control.id ? { ...node, production: { ...node.production,
      mockScriptReviewSeeded: true, oralDemoPrefillVersion: ORAL_DEMO_PREFILL_VERSION, oralDemoPrefillGeneration: generation } } : node);
    const entries = collectOralPreparationScripts(nodes).filter(entry => entry.scheduleId === control.id);
    const oral = reconcileOralRun(initialized ? run : { ...run, autoPrepare: true, mockScriptReviewResolved: {}, audioPreparation: {} }, entries, catalog);
    next = { ...next, nodes, oral: { ...next.oral, [control.id]: oral } };
  }
  return next;
}
