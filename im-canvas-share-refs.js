// Only physical uploads referenced in the shared document belong to its media set.
export function referencedUploads(projectId, document) {
  const uploads = new Map();
  const pending = [document];
  while (pending.length) {
    const item = pending.pop();
    if (!item || typeof item !== 'object') continue;
    if (item.source === 'project' && typeof item.id === 'string' && item.id && !/^canvas-(text|person):/.test(item.id)) {
      const ref = { ...item, projectId: item.projectId || projectId };
      uploads.set(JSON.stringify([ref.projectId, ref.id]), ref);
    }
    for (const child of Object.values(item)) if (child && typeof child === 'object') pending.push(child);
  }
  return uploads;
}
