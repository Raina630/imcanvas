export function draftKey(project) {
  const scope = globalThis.IMCanvasProjectFiles?.projectListKey?.() || 'imCanvas.local';
  return scope + '.nightBatchDrafts.' + project;
}
export function readBatchDrafts(project, storage = localStorage) {
  try { const items=JSON.parse(storage.getItem(draftKey(project)) || '[]'); return Array.isArray(items) ? items.filter(item=>item?.status==='draft').sort((a,b)=>b.updatedAt-a.updatedAt) : []; } catch { return []; }
}
export function writeBatchDraft(project, draft, storage = localStorage) {
  storage.setItem(draftKey(project),JSON.stringify([draft,...readBatchDrafts(project,storage).filter(item=>item.id!==draft.id)]));
  globalThis.dispatchEvent?.(new Event('im-night-drafts'));
}
export function removeBatchDraft(project,id,storage = localStorage) {
  storage.setItem(draftKey(project),JSON.stringify(readBatchDrafts(project,storage).filter(item=>item.id!==id)));
  globalThis.dispatchEvent?.(new Event('im-night-drafts'));
}
export function mergeBatchDrafts(jobs,drafts) {
  const ids=new Set(drafts.map(item=>item.id));
  return [...drafts,...jobs.filter(item=>!ids.has(item.id))].sort((a,b)=>(b.updatedAt||b.createdAt)-(a.updatedAt||a.createdAt));
}
