// All document writes use the revision that was loaded, including writes from the original project URL.
import { uploadShareMedia } from './im-canvas-share-media.js';

export async function shareRequest(path = '', method = 'GET', payload) {
  const response = await fetch('api/canvas-shares' + path, {
    method, credentials: 'same-origin', cache: 'no-store',
    ...(payload && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw Object.assign(new Error(result?.error || result?.message || '无法连接画布分享服务'), { status: response.status });
  }
  return result;
}

export function sharedDocumentWriter(share, revision, onChange, onSaved) {
  const path = '/' + encodeURIComponent(share.id) + '/document';
  let pending, sending, error;
  let savedRevision = revision;
  async function drain() {
    while (pending && !error) {
      const raw = pending;
      pending = null;
      try {
        const doc = JSON.parse(raw);
        const result = await shareRequest(path, 'PUT', { document: doc, revision: savedRevision });
        savedRevision = result.revision;
        await uploadShareMedia(share.id, share.projectId, doc);
        onSaved?.(raw);
      } catch (failure) {
        pending ||= raw;
        error = failure;
        onChange(failure);
      }
    }
  }
  function flush() {
    if (!sending) sending = drain().finally(() => { sending = null; if (pending && !error) flush(); });
    return sending;
  }
  return {
    save(raw) { pending = raw; flush(); },
    async saveAndWait(raw) { pending = raw; await flush(); if (error) throw error; },
    retry() { error = null; onChange(null); return flush(); },
    get busy() { return Boolean(pending || sending); },
    get revision() { return savedRevision; },
    get draft() { return pending; }
  };
}
