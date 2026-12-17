import { MIXCUT_DEFAULTS } from './im-canvas-mixcut-plan.js';
import { resetProductionRun } from './im-canvas-daily-reset.js';

const inputKeys = ['scriptId', 'scriptRevision', 'count', 'templateId', 'flowerText', 'subtitles', 'subtitlesSource',
  'targetModel', 'minScore', 'usedPenalty', 'maxOverlap', 'presentation', 'uploadedMaterials',
  'materialOverrides', 'materialCollections', 'materialOrders', 'flowerConfirmedFor', 'sharedMaterials', 'scriptGroupsEnabled', 'scriptCopies', 'scriptUploads'];

// Navigation, playback, export selection and polling updates are not edits.
export function mixcutEditSignature(run = {}) {
  const { coverEnabled, ...presentation } = run.presentation || {};
  const values = Object.fromEntries(inputKeys.filter(key => key !== 'flowerConfirmedFor').map(key => [key,
    key === 'presentation' ? presentation : key === 'scriptCopies' ? Object.fromEntries(Object.entries(run.scriptCopies || {}).map(([id, copy]) => {
      const { flowerConfirmedFor, ...content } = copy;
      return [id, content];
    })) : run[key] ?? MIXCUT_DEFAULTS[key] ?? null]));
  return JSON.stringify(values);
}

export function commitMixcutDraft(previous, baseline, draft, resetOutput = false) {
  if (mixcutEditSignature(previous) !== mixcutEditSignature(baseline)) throw Error('配置已更新，请返回后重新修改。');
  const next = { ...previous, ...Object.fromEntries(inputKeys.map(key => [key, draft[key]])),
    // Output-only cover preference may have changed independently.
    presentation: { ...draft.presentation, coverEnabled: previous.presentation?.coverEnabled ?? draft.presentation?.coverEnabled },
    configRevision: Math.max(previous.configRevision || 1, draft.configRevision || 1) + 1,
    plan: draft.plan, planSignature: undefined, requestId: undefined, serviceError: undefined };
  return resetOutput ? resetProductionRun(previous, { ...next, jobs: [], selectedRows: {} }) : next;
}
