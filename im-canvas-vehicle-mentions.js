// Full-width ASCII maps one-to-one, so matches keep their UTF-16 offsets in the original text.
function foldWidth(text) {
  return text.replace(/[！-～]/g, char => String.fromCharCode(char.charCodeAt(0) - 0xfee0));
}

export function parseVehicleMentions(text, modelCodes = globalThis.window?.IMLibrary?.getVehicleModelCodes() ?? []) {
  if (!text || !/[@＠]/.test(text)) return [];
  const folded = foldWidth(text);
  const known = new Set(modelCodes);
  const mentions = [];
  const pattern = /@[ \t\u00a0\u3000]*(?:智己[ \t\u00a0\u3000]*)?(LS?\d{1,2})(?![a-z0-9_]|[.-][a-z0-9])/gi;
  for (const match of folded.matchAll(pattern)) {
    const start = match.index;
    const code = match[1].toUpperCase();
    if (!known.has(code)) continue;
    const previousChar = folded[start - 1] || '';
    const followsMention = mentions.length > 0 && mentions[mentions.length - 1].end === start;
    if (!followsMention && /[a-z0-9._%+@-]/i.test(previousChar)) continue;
    mentions.push({ start, end:start + match[0].length, model:'智己' + code });
  }
  return mentions;
}
