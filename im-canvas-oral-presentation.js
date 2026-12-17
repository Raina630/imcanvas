const definitions = [
  ['caige', '财哥', '直男财经.mp3', ['室内.png', '户外.jpg', '车内.png', '车外.png']],
  ['feifei', '菲菲', '菲菲音色.mp3', ['室内（默认）.png', '冬日坡道.png', '江边低日光.png', '车内.jpeg']],
  ['yangge', '阳哥', '阳哥_音色.mp3', ['场景图.png']],
  ['shanshan', '珊珊', '姗姗音色.mp3', ['室内（默认）.png', '户外.jpg']],
];
export const ORAL_PRESENTERS = Object.freeze(definitions.map(([key, name, voice, outfits]) => {
  const base = 'assets/oral-presenters/' + name + '/';
  // Keep saved option IDs stable when promoting the new default to the front.
  const choices = outfits.map((file, index) => ({ id: 'oral-' + key + '-outfit-' + (index + 1),
    name: file.replace(/\.[^.]+$/u, '').replace('（默认）', ''), src: base + '造型场景_' + file }));
  if (key === 'caige') choices.sort((a, b) => Number(b.name === '车外') - Number(a.name === '车外'));
  return { id: 'oral-' + key, name, positioning: '口播主播', avatar: base + '原始形象_正面照.png',
    views: base + '原始形象_三视图.png', voiceId: 'oral-' + key + '-voice', voiceSrc: base + voice,
    outfits: choices };
}));
export const ORAL_PRESET_VOICES = Object.freeze(ORAL_PRESENTERS.map(person => ({
  id: person.voiceId, name: person.name, description: '主播原声音色', src: person.voiceSrc,
})));
export const ORAL_TEMPLATES = Object.freeze(Array.from({ length: 6 }, (_, index) => {
  const number = String(index + 1).padStart(2, '0');
  const id = 'oral-template-' + number;
  return { id, kind: 'oral-template', name: '视频模版 ' + number, src: 'assets/oral-templates/截图-' + number + '.png',
    status: 'matched', ref: { id, type: 'image', source: 'demo', name: '视频模版 ' + number } };
}));
export function oralOutfits(humanId) { return ORAL_PRESENTERS.find(person => person.id === humanId)?.outfits || []; }
export function defaultOralPresentation(humanId, previous) {
  const outfits = oralOutfits(humanId);
  const known = outfits.some(outfit => outfit.id === previous?.outfitId);
  const manual = previous?.outfitSelection === 'manual' && (known || previous.outfitId === null);
  const legacyDefault = humanId === 'oral-caige' && previous?.outfitId === 'oral-caige-outfit-1' && !manual;
  const savedTemplate = previous && Object.hasOwn(previous, 'template') ? previous.template : ORAL_TEMPLATES[1];
  const templateManual = previous?.templateSelection === 'manual';
  const template = savedTemplate?.id === 'oral-template-01' && !templateManual ? ORAL_TEMPLATES[1] : savedTemplate;
  return { outfitId: previous?.outfitId === null ? null : known && !legacyDefault ? previous.outfitId : outfits[0]?.id || '',
    ...(manual && { outfitSelection: 'manual' }),
    template, ...(templateManual && { templateSelection: 'manual' }) };
}
// These are preview preferences, deliberately independent of rendering revisions.
export function setOralPresentation(run, scriptId, patch) {
  const row = run?.rows?.[scriptId];
  if (!row) return run;
  if (patch.outfitId !== undefined && patch.outfitId !== null && !oralOutfits(row.humanId).some(item => item.id === patch.outfitId)) return run;
  const presentation = { ...defaultOralPresentation(row.humanId, row.presentation), ...patch,
    ...(Object.hasOwn(patch, 'outfitId') && { outfitSelection: 'manual' }),
    ...(Object.hasOwn(patch, 'template') && { templateSelection: 'manual' }) };
  if (JSON.stringify(presentation) === JSON.stringify(row.presentation)) return run;
  return { ...run, rows: { ...run.rows, [scriptId]: { ...row, presentation } } };
}
export function addOralTemplate(run, scriptId, template) {
  if (!template?.id || !template.src || template.kind !== 'oral-template' || template.ref?.type !== 'image' || !run?.rows?.[scriptId]) return run;
  const uploadedTemplates = [...(run.uploadedTemplates || []).filter(item => item.id !== template.id), template];
  return setOralPresentation({ ...run, uploadedTemplates }, scriptId, { template });
}
