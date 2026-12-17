// Validate the entire selection before either caller changes its document.
export function repaintAdoptions(payload) {
  const candidates = payload.candidates ?? (payload.candidate ? [payload.candidate] : []);
  if (!Array.isArray(candidates) || !candidates.length) throw Error('请选择需要采纳的候选图片。');
  const seen = new Set();
  return candidates.map(candidate => {
    if (!candidate?.ref?.id || candidate.status && candidate.status !== 'ready') throw Error('候选图片尚未保存，请重试。');
    if (candidate.context?.baseVersionId != null && candidate.context.baseVersionId !== payload.baseVersionId) throw Error('源图版本已变化，请基于最新图片重新修改。');
    const key = candidate.id || JSON.stringify([candidate.ref.source, candidate.ref.projectId, candidate.ref.id]);
    if (seen.has(key)) throw Error('候选图片不能重复采纳。');
    seen.add(key);
    return { ...payload, ...candidate.context, candidate, baseVersionId: payload.baseVersionId };
  });
}
