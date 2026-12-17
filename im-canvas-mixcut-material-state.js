// Collections are scoped to a version and shot. An explicit empty collection
// stays empty after reopening; hiding the selected clip also clears its slot.
export function mixcutCollectionAssets(plan, variant, shotId) {
  const assets = (variant?.candidates || plan?.candidates)?.find(item => item.shotId === shotId)?.assets || [];
  const current = variant?.materials?.find(item => item.shotId === shotId);
  return current && !assets.some(item => item.assetId === current.assetId) ? [current, ...assets] : assets;
}

export const mixcutMaterialKey = asset => asset?.contentFingerprint || asset?.fingerprint || asset?.src || asset?.assetId || '';
const sectionOf = (index, length) => index === 0 ? 0 : index === length - 1 ? 2 : 1;

function rawCollectionIds(plan, variant, shotId, collections) {
  const saved = collections[variant?.variantId || 'pending']?.[shotId];
  if (Array.isArray(saved)) return saved;
  const current = variant?.materials?.find(item => item.shotId === shotId);
  const shots = variant?.shots || plan?.shots || [];
  const index = shots.findIndex(shot => (shot.shotId || shot.id) === shotId);
  const middle = index > 0 && index < shots.length - 1;
  return [...new Set([...(current ? [current.assetId] : []), ...mixcutCollectionAssets(plan, variant, shotId).map(item => item.assetId)])].slice(0, middle ? 3 : 1);
}

function collectionState(plan, variant, collections = {}) {
  const shots = variant?.shots || plan?.shots || [], assets = new Map(), owners = new Map();
  const rows = shots.map((shot, index) => {
    const id = shot.shotId || shot.id;
    for (const asset of mixcutCollectionAssets(plan, variant, id)) assets.set(asset.assetId, asset);
    return { id, section:sectionOf(index, shots.length), ids:rawCollectionIds(plan, variant, id, collections) };
  });
  // Frozen shot assignments take priority over automatically displayed alternatives.
  for (const material of variant?.materials || []) {
    assets.set(material.assetId, material);
    const row = rows.find(row => row.id === material.shotId), key = mixcutMaterialKey(material);
    if (row && !owners.has(key)) owners.set(key, row.section);
  }
  // Explicit additions precede default candidates when claiming an unused video.
  const saved = collections[variant?.variantId || 'pending'] || {};
  for (const row of [...rows.filter(row => Array.isArray(saved[row.id])), ...rows.filter(row => !Array.isArray(saved[row.id]))]) {
    for (const id of row.ids) {
      const key = mixcutMaterialKey(assets.get(id)) || id;
      if (!owners.has(key)) owners.set(key, row.section);
    }
  }
  return { rows, assets, owners };
}

export function mixcutCollectionIds(plan, variant, shotId, collections = {}) {
  const { rows, assets, owners } = collectionState(plan, variant, collections);
  const row = rows.find(row => row.id === shotId);
  if (!row) return rawCollectionIds(plan, variant, shotId, collections);
  const current = variant?.materials?.find(material => material.shotId === shotId);
  const seen = new Set();
  return row.ids.filter(id => {
    const key = mixcutMaterialKey(assets.get(id)) || id;
    if (owners.get(key) !== row.section || seen.has(key)) return false;
    if (current && row.ids.includes(current.assetId) && id !== current.assetId && key === mixcutMaterialKey(current)) return false;
    seen.add(key); return true;
  });
}

export function mixcutSectionAvailableAssets(plan, variant, shotId, collections = {}) {
  const { rows, owners } = collectionState(plan, variant, collections);
  const section = rows.find(row => row.id === shotId)?.section;
  return mixcutCollectionAssets(plan, variant, shotId).filter(asset => {
    const owner = owners.get(mixcutMaterialKey(asset));
    return owner === undefined || owner === section;
  });
}

/** Find a complete section assignment; never fall back to a repeated video. */
export function matchMixcutSection(plan, variant, shots, collections = {}) {
  const selected = new Set(mixcutSectionGallery(plan, variant, shots, collections).map(entry => mixcutMaterialKey(entry.asset)));
  const pools = shots.map(shot => mixcutSectionAvailableAssets(plan, variant, shot.shotId || shot.id, collections)
    .filter(asset => asset.src && asset.duration >= shot.duration)
    .sort((a, b) => Number(selected.has(mixcutMaterialKey(a))) - Number(selected.has(mixcutMaterialKey(b)))));
  const used = new Set(), chosen = []; let attempts = 0;
  const pick = index => {
    if (index === shots.length) return true;
    for (const asset of pools[index]) {
      if (++attempts > 20000) return false;
      const key = mixcutMaterialKey(asset);
      if (used.has(key)) continue;
      used.add(key); chosen[index] = asset;
      if (pick(index + 1)) return true;
      used.delete(key);
    }
    return false;
  };
  if (!pick(0)) throw Error('未找到足够的不重复素材，请添加或上传其他视频。');
  return chosen.map((asset, index) => ({ variantId:variant.variantId, shotId:shots[index].shotId || shots[index].id, assetId:asset.assetId }));
}

export function visibleMixcutPlan(plan, collections = {}) {
  if (!plan) return plan;
  const missing = [];
  const variants = (plan.variants || []).map(variant => {
    const seen = new Set();
    const materials = (variant.materials || []).filter(material => {
      const key = mixcutMaterialKey(material);
      if (seen.has(key) || !mixcutCollectionIds(plan, variant, material.shotId, collections).includes(material.assetId)) return false;
      seen.add(key); return true;
    });
    for (const shot of variant.shots || plan.shots || []) if (!materials.some(item => item.shotId === (shot.shotId || shot.id)))
      missing.push({ variantId: variant.variantId, shotId: shot.shotId || shot.id, label: shot.label });
    return { ...variant, materials };
  });
  return { ...plan, variants, missing, ready: Boolean(plan.ready && !missing.length) };
}

// A section shares one gallery while each asset keeps its valid shot assignments.
export function mixcutSectionGallery(plan, rawVariant, shots, collections = {}, order = []) {
  const visibleVariant = visibleMixcutPlan(plan, collections)?.variants?.find(variant =>
    variant.variantId === rawVariant?.variantId);
  const entries = new Map();
  for (const shot of shots || []) {
    const shotId = shot.shotId || shot.id;
    const ids = new Set(mixcutCollectionIds(plan, rawVariant, shotId, collections));
    for (const asset of mixcutCollectionAssets(plan, rawVariant, shotId)) {
      if (!asset?.assetId || !ids.has(asset.assetId)) continue;
      const key = mixcutMaterialKey(asset);
      if (!entries.has(key)) entries.set(key, { asset, shotIds: [], selectedShotIds: [] });
      const entry = entries.get(key);
      if (!entry.shotIds.includes(shotId)) entry.shotIds.push(shotId);
      if (visibleVariant?.materials?.some(material => material.shotId === shotId && material.assetId === asset.assetId) &&
          !entry.selectedShotIds.includes(shotId)) {
        if (!entry.selectedShotIds.length) entry.asset = asset;
        entry.selectedShotIds.push(shotId);
      }
    }
  }
  const sorted = [];
  for (const id of Array.isArray(order) ? order : []) {
    const key = [...entries].find(([, entry]) => entry.asset.assetId === id)?.[0];
    if (!key) continue;
    sorted.push(entries.get(key));
    entries.delete(key);
  }
  return [...sorted, ...entries.values()];
}

export function moveMixcutMaterial(ids, fromId, toId, placement) {
  if (!Array.isArray(ids)) return ids;
  if (ids.some(id => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length) return ids;
  if (placement !== undefined && placement !== 'before' && placement !== 'after') return ids;
  const fromIndex = ids.indexOf(fromId), toIndex = ids.indexOf(toId);
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return ids;
  // Three-argument callers retain the original target-index behavior. A drop
  // edge is measured before removal, so account for a source before its target.
  const insertionIndex = placement === undefined ? toIndex
    : toIndex + (placement === 'after' ? 1 : 0) - (fromIndex < toIndex ? 1 : 0);
  if (insertionIndex === fromIndex) return ids;
  const next = [...ids];
  next.splice(fromIndex, 1);
  next.splice(insertionIndex, 0, fromId);
  return next;
}

// Resolve a wrapped gallery's empty gaps as well as its card faces. The closest
// row wins vertically; within that row, each card's midpoint splits its edges.
export function mixcutMaterialDropTarget(cards, clientX, clientY) {
  if (!Array.isArray(cards) || !Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
  const rectangles = cards.filter(card => card && typeof card.assetId === 'string' && card.assetId.trim() &&
    ['left', 'top', 'right', 'bottom'].every(key => Number.isFinite(card[key])) &&
    card.right > card.left && card.bottom > card.top).sort((a, b) => a.top - b.top || a.left - b.left);
  if (!rectangles.length) return null;
  const distance = (value, start, end) => Math.max(start - value, value - end, 0);
  const closest = (items, value, start, end) => items.reduce((best, card) => {
    const delta = distance(value, card[start], card[end]) - distance(value, best[start], best[end]);
    const centerDelta = Math.abs(value - (card[start] + card[end]) / 2) - Math.abs(value - (best[start] + best[end]) / 2);
    return delta < 0 || (delta === 0 && centerDelta < 0) ? card : best;
  });
  const anchor = closest(rectangles, clientY, 'top', 'bottom');
  const row = rectangles.filter(card => card.top < anchor.bottom && card.bottom > anchor.top)
    .sort((a, b) => a.left - b.left);
  const target = closest(row, clientX, 'left', 'right');
  return { assetId: target.assetId, placement: clientX < (target.left + target.right) / 2 ? 'before' : 'after' };
}

// Reorder only materials already assigned to this section; candidate cards do
// not become selected merely because they appear in the gallery order.
export function mixcutSectionReplacements(plan, variantId, sectionShots, orderedAssetIds) {
  const variant = plan?.variants?.find(item => item.variantId === variantId);
  if (!variant) return [];
  const slots = (sectionShots || []).map(shot => ({ shot,
    material: variant.materials?.find(item => item.shotId === (shot.shotId || shot.id)) })).filter(item => item.material);
  const ranks = new Map();
  for (const id of Array.isArray(orderedAssetIds) ? orderedAssetIds : [])
    if (!ranks.has(id)) ranks.set(id, ranks.size);
  const materials = slots.map((slot, index) => ({ material: slot.material, index })).sort((a, b) => {
    const left = ranks.get(a.material.assetId) ?? Infinity, right = ranks.get(b.material.assetId) ?? Infinity;
    return left === right ? a.index - b.index : left < right ? -1 : 1;
  });
  return slots.flatMap(({ shot, material: previous }, index) => {
    const material = materials[index].material, shotId = shot.shotId || shot.id;
    if (!(Number(material.duration) >= Number(shot.duration)))
      throw Error('素材「' + (material.name || material.assetId) + '」短于「' + (shot.label || shotId) + '」所需时长，无法按此顺序排列。');
    return previous.assetId === material.assetId ? [] : [{ variantId, shotId, assetId: material.assetId }];
  });
}

export function mixcutPlanOrderReplacements(plan, orders = {}) {
  return (plan?.variants || []).flatMap(variant => {
    const sections = [[], [], []];
    (variant.shots || plan.shots || []).forEach((shot, index, shots) =>
      sections[index === 0 ? 0 : index === shots.length - 1 ? 2 : 1].push(shot));
    return sections.flatMap((shots, section) => {
      const order = orders[variant.variantId]?.[section];
      return Array.isArray(order) ? mixcutSectionReplacements(plan, variant.variantId, shots, order) : [];
    });
  });
}
