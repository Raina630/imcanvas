import { graphicImageSlots } from './im-canvas-graphic-comparison.js';

export function reuseGraphicAssets(run) {
  const rows = Object.values(run.rows || {}).filter(row => row.approvalActive !== false);
  const source = rows[0];
  if (!source?.pages?.length) return run;
  const assets = new Map();
  for (const page of source.pages) {
    for (const slot of graphicImageSlots(page, source.template)) {
      const key = page.copy?.comparisonModels?.length ? slot.label : slot.id;
      if (!assets.has(key)) assets.set(key, (page.assets || []).find(asset => asset.slotId === slot.id) || null);
    }
  }
  let changed = false;
  const nextRows = { ...run.rows };
  for (const row of rows.slice(1)) {
    const pages = (row.pages || []).map(page => {
      const nextAssets = graphicImageSlots(page, row.template).flatMap(slot => {
        const key = page.copy?.comparisonModels?.length ? slot.label : slot.id;
        const asset = assets.has(key) ? assets.get(key) : (page.assets || []).find(item => item.slotId === slot.id);
        return asset ? [{ ...asset, slotId: slot.id }] : [];
      });
      if (JSON.stringify(nextAssets) === JSON.stringify(page.assets || [])) return page;
      changed = true;
      return { ...page, assets: nextAssets, matchedAt: source.pages[0].matchedAt,
        status: page.currentVersionId ? 'stale' : 'draft', attemptId: undefined, review: { status: 'pending' } };
    });
    nextRows[row.scriptId] = { ...row, pages };
  }
  return changed ? { ...run, rows: nextRows } : run;
}
