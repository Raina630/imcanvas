// Preview generation is free. Its estimate is never written to a billing ledger.
export function newPreviewId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes,b => b.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

export function completedPreview(node, succeeded) {
  const { eventId, actor, project, draft, readyAt } = node.pendingGeneration;
  if (!eventId || !actor) return null;
  return { id: eventId, userId: actor, time: readyAt, kind: draft.kind, model: draft.settings?.model || '画布预览',
    result: succeeded ? '成功' : '失败', source: '画布预览', quantity: draft.quantity || 1, duration: Number(draft.settings?.duration) || 0,
    elapsed: 1.5, cost: 0, refund: 0, request: { node: draft.nodeTitle, prompt: draft.prompt,
      project: project || '' } };
}

export async function saveCompletedPreview(record, session) {
  if (!record || !session?.authenticated || session.profile.id !== record.userId) return;
  if (session.mode === 'local') {
    localStorage.setItem('im.canvas.usage.preview.' + record.id, JSON.stringify(record));
    return;
  }
  const response = await fetch(new URL('api/usage/previews', document.baseURI), { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(record) });
  if (!response.ok) throw Error('预览已生成，用量记录保存失败');
}

export async function runCreationPreview(generate, input, notify) {
  const { kind, draft } = input;
  const session = window.IMAccess?.session;
  if (!session?.authenticated || !session.profile?.id) throw Error('请先登录后生成预览。');
  const id = newPreviewId(), start = Date.now(), media = kind === 'image' ? '图片' : '视频';
  let succeeded = false;
  let quantity = 1;
  try {
    const output = await generate(input);
    succeeded = Boolean(output?.src || output?.blob);
    if (kind === 'image') quantity = output?.items?.length || 1;
    return output;
  } finally {
    const current = window.IMAccess.session;
    if (current.mode === session.mode && current.profile?.id === session.profile.id) {
      const record = { id, userId: session.profile.id, time: start, source: '创作预览', kind: media,
        model: draft.model, result: succeeded ? '成功' : '失败', quantity,
        duration: kind === 'video' ? Number(draft.duration) || 0 : 0,
        elapsed: (Date.now()-start)/1000, cost: 0, refund: 0, request: { node: media + '创作', prompt: draft.prompt || '', project: '' } };
      try { await saveCompletedPreview(record,current); }
      catch { notify?.('本次预览的用量记录暂未保存'); }
    }
  }
}
