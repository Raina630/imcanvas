import { collectOralPreparationScripts, canApproveScript } from './im-canvas-production-workflow.js';
import { audioMatchesRow, setOralAudio, approveOralAudio } from './im-canvas-production-assets.js';
import { ORAL_DEMO_PREFILL_VERSION, isOralDemoTask } from './im-canvas-oral-demo-copy.js';
import { needsOralDemoAudioUpgrade } from './im-canvas-oral-demo-audio.js';

const signature = (entry, row) => JSON.stringify([entry.script.id, entry.script.revision,
  row.configRevision, row.humanId, row.voiceId]);

// Editor-owned requests keep preparing every group when the user changes tabs.
export function createOralAutoPreparation(getContext) {
  const requests = new Map();
  let disposed = false;
  const entries = context => collectOralPreparationScripts(context.dailyCreation.nodes);
  const allowed = context => !disposed && !context.readOnly && context.isCurrent();
  function current(request) {
    const context = getContext();
    if (!allowed(context) || request.controller.signal.aborted || context.scopeKey !== request.scope) return false;
    const run = context.dailyCreation.oral?.[request.entry.scheduleId];
    const row = run?.rows?.[request.entry.script.id];
    const node = context.dailyCreation.nodes.find(node => node.id === request.entry.script.id);
    const control = context.dailyCreation.nodes.find(node => node.id === request.entry.scheduleId);
    const presetReady = !isOralDemoTask(request.entry.task) || (control?.production.oralDemoPrefillVersion === ORAL_DEMO_PREFILL_VERSION &&
      control.production.oralDemoPrefillGeneration === (control.production.generation || 0));
    return Boolean(presetReady && run?.autoPrepare && row && canApproveScript(node) && !node?.locked && !control?.locked &&
      !['queued', 'generating', 'checking', 'failed', 'interrupted'].includes(node?.production.status) &&
      node?.content === request.entry.script.body && node.production.revision === request.entry.script.revision &&
      signature(request.entry, row) === request.signature);
  }
  function write(request, update) {
    if (!current(request)) return;
    getContext().onChange(request.entry.scheduleId, run => current(request) &&
      run.autoPrepare && run.rows?.[request.entry.script.id] &&
      signature(request.entry, run.rows[request.entry.script.id]) === request.signature ? update(run) : run, true);
  }
  const status = (request, state, error) => run => ({ ...run,
    audioPreparation: { ...run.audioPreparation, [request.entry.script.id]: { signature: request.signature, status: state, error } } });
  async function prepare(request) {
    const { entry, row, controller } = request;
    try {
      write(request, status(request, 'generating'));
      const adapters = getContext().adapters;
      const audio = await adapters.audio.generate({ script: entry.script, row, signal: controller.signal });
      if (!current(request)) return;
      const check = await adapters.quality.checkAudio({ audio, row, script: entry.script, signal: controller.signal });
      if (!current(request)) return;
      if (check?.passed !== true) throw Error(check?.issues?.[0]?.message || '配音自检未通过，请重新生成。');
      write(request, run => status(request, 'ready')(approveOralAudio(
        setOralAudio(run, entry.script.id, { ...audio, check }), entry.script.id)));
    } catch (error) {
      if (error.name !== 'AbortError') write(request, status(request, 'failed', error.message || '口播音频生成失败，请重试。'));
    } finally {
      if (requests.get(entry.script.id) === request) requests.delete(entry.script.id);
    }
  }
  function sync() {
    for (const [id, request] of requests) if (!current(request)) {
      request.controller.abort(); requests.delete(id);
    }
    const context = getContext();
    if (!allowed(context)) return;
    for (const entry of entries(context)) {
      const run = context.dailyCreation.oral?.[entry.scheduleId], row = run?.rows?.[entry.script.id];
      if (!run?.autoPrepare || !row || !row.humanId || !row.voiceId || !entry.script.body.trim() ||
        (audioMatchesRow(row.audio, row) && row.audio.check?.passed && row.audio.approvedAt &&
          !needsOralDemoAudioUpgrade(row.audio, entry.script, row))) continue;
      const key = signature(entry, row);
      if (requests.has(entry.script.id) ||
        (run.audioPreparation?.[entry.script.id]?.signature === key && run.audioPreparation[entry.script.id].status === 'failed')) continue;
      const request = { entry, row, signature: key, scope: context.scopeKey, controller: new AbortController() };
      if (!current(request)) continue;
      requests.set(entry.script.id, request);
      void prepare(request);
    }
  }
  return { sync, dispose() { disposed = true; requests.forEach(request => request.controller.abort()); requests.clear(); } };
}
