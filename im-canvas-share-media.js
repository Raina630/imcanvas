import { referencedUploads } from './im-canvas-share-refs.js';

let active;
const limit = 128 * 1024 * 1024;

async function mediaUrl(shareId, identity) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity));
  const key = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return new URL('api/canvas-shares/' + encodeURIComponent(shareId) + '/assets/' + key, document.baseURI).href;
}

// Called with the saved document before rendering a shared canvas.
export function setShareMediaContext(projectId, shareId, document) {
  if (!shareId) { active = undefined; return; }
  if (active?.shareId !== shareId) active = { shareId, projectId, remote: new Set(), pending: new Map() };
  if (document) {
    active.remote = new Set(referencedUploads(projectId, document).keys());
  }
  window.IMCanvasProjectFiles.shareMediaUrl = async ref => {
    if (!active) return null;
    const identity = JSON.stringify([ref.projectId || active.projectId, ref.id]);
    return active.remote.has(identity) ? mediaUrl(active.shareId, identity) : null;
  };
}

async function uploadOne(context, identity, ref) {
  const files = window.IMCanvasProjectFiles;
  const record = await files.get(ref.projectId, ref.id);
  const blob = record?.blob;
  if (!blob) return; // A removed local original was already unavailable on this canvas.
  if (blob.size > limit) throw Error('“' + (ref.name || blob.name || '附件') + '”超过单个共享附件 128 MiB 的上限。');
  const url = await mediaUrl(context.shareId, identity);
  const response = await fetch(url, { method: 'PUT', credentials: 'same-origin',
    headers: { 'Content-Type': blob.type || 'application/octet-stream' }, body: blob });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw Error(result?.error || '附件共享失败，请重试。');
  }
  context.remote.add(identity);
}

export async function uploadShareMedia(shareId, projectId, document, { initial = false } = {}) {
  if (active?.shareId !== shareId) setShareMediaContext(projectId, shareId);
  const context = active;
  for (const [identity, ref] of referencedUploads(projectId, document)) {
    if (!initial && context.remote.has(identity)) continue;
    if (!context.pending.has(identity)) {
      context.pending.set(identity, uploadOne(context, identity, ref).finally(() => context.pending.delete(identity)));
    }
    await context.pending.get(identity);
  }
}
