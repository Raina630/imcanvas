// Persisted records may have the same fields in a different insertion order.
const signature = value => JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);

// Compare user inputs, excluding revisions and downstream output state.
export function graphicEditSignature(run, stage) {
  return signature(Object.entries(run.rows || {}).sort(([a], [b]) => a.localeCompare(b)).map(([id, row]) => [id, row?.scriptId,
    stage === 1 ? [row?.templateId, row?.template?.version, row?.templateRemoved] :
      (row?.pages || []).map(page => [page.id, stage === 2 ? page.copy : [page.assets, page.matchedAt]])]));
}

// Only changes to this step's inputs or its prerequisites invalidate a draft.
// Generation progress, reviews and archived outputs can settle independently.
function inputSignature(row, stage) {
  return signature(row ? [row.scriptId, row.taskId, row.scriptRevision, row.scriptBody, row.theme, row.sellingPoints,
    row.approvalActive !== false, row.templateId, row.template, row.templateRemoved,
    stage > 1 ? (row.pages || []).map(page => [page.id, page.copy, ...(stage === 3 ? [page.assets] : [])]) : null] : null);
}

export function commitGraphicDraft(current, baseline, draft, stage) {
  const rows = { ...current.rows };
  let changed = false;
  for (const [id, next] of Object.entries(draft.rows || {})) {
    const original = baseline.rows?.[id];
    if (graphicEditSignature({ rows: { [id]: original } }, stage) === graphicEditSignature({ rows: { [id]: next } }, stage)) continue;
    const latest = current.rows?.[id];
    if (!original || !latest || inputSignature(latest, stage) !== inputSignature(original, stage)) throw Error('内容版本已变化，请返回后重新修改。');
    const revision = Math.max(latest.configRevision || 0, original.configRevision || 0) +
      Math.max(1, (next.configRevision || 0) - (original.configRevision || 0));
    const pages = stage === 1 ? next.pages : (next.pages || []).map(page => {
      const saved = latest.pages.find(item => item.id === page.id);
      return { ...saved,
        ...(stage === 2 ? { copy: page.copy, matchedAt: undefined } : { assets: page.assets, matchedAt: page.matchedAt }),
        status: saved.currentVersionId ? 'stale' : 'draft', attemptId: undefined, error: undefined, review: { status: 'pending' } };
    });
    rows[id] = { ...latest,
      ...(stage === 1 && { templateId: next.templateId, template: next.template, templateRemoved: next.templateRemoved, wiki: next.wiki }),
      configRevision: revision, copyConfirmedRevision: stage === 3 ? revision : undefined,
      contentAttempt: undefined, status: stage === 1 ? 'template' : stage === 2 ? 'copy' : 'assets', error: undefined,
      pages, history: [...(latest.history || []), { ...latest, history: undefined }] };
    changed = true;
  }
  return changed ? { ...current, rows } : current;
}
