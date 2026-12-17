function namePattern(name) {
  const code = name.replace(/[ \t\u00a0\u3000]/g, '');
  const model = /^(L)(S?)(\d{1,2})$/i.exec(code);
  const literal = model
    ? model.slice(1).filter(Boolean).join('[ \\t\\u00a0\\u3000]*')
    : name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const before = /^[a-z\d]/i.test(name) ? '(?<![a-z0-9])' : '';
  const after = /[a-z\d]$/i.test(name) ? '(?![a-z0-9])' : '';
  return new RegExp(before + '(?=(' + literal + ')' + after + ')', 'giu');
}

export function shotAssetRanges(description, assets = []) {
  if (!description || !assets.length) return [];
  const names = assets.map(asset => ({ id: asset.id, name: asset.name?.trim() }))
    .filter(asset => asset.name)
    .sort((left, right) => right.name.length - left.name.length);
  const occupied = new Uint8Array(description.length);
  const ranges = [];
  for (const { id, name } of names) {
    for (const match of description.matchAll(namePattern(name))) {
      const start = match.index;
      const end = start + match[1].length;
      if (occupied.subarray(start, end).includes(1)) continue;
      occupied.fill(1, start, end);
      ranges.push({ start, end, assetId: id });
    }
  }
  return ranges.sort((left, right) => left.start - right.start);
}
