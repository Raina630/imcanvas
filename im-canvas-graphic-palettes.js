// Shared by the visible palette previews and the final image renderer.
const mix = (from, to, amount) => '#' + [1, 3, 5].map(index => Math.round(
  parseInt(from.slice(index, index + 2), 16) * (1 - amount) + parseInt(to.slice(index, index + 2), 16) * amount,
).toString(16).padStart(2, '0')).join('');
const luminance = color => [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16) / 255)
  .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
  .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + .05) / (Math.min(luminance(a), luminance(b)) + .05);
function palette(id, name, background, text, accent) {
  const headerText = contrast(accent, '#101820') > contrast(accent, '#FFFFFF') ? '#101820' : '#FFFFFF';
  return Object.freeze({ id, name, background, text, accent,
    title: contrast(background, accent) >= 4.5 ? accent : text,
    surface: mix(background, text, .035), surfaceAlt: mix(background, text, .065),
    labelBackground: mix(background, text, .095), headerBackground: accent, headerText,
    mutedText: mix(text, background, .2), border: mix(background, text, .24),
    gradientStart: background, gradientMiddle: mix(background, text, .02), gradientEnd: mix(background, text, .04),
    glow: accent + '22', glowTransparent: accent + '00' });
}
export const GRAPHIC_PALETTES = Object.freeze([
  palette('black-gold', '黑金质感', '#18232B', '#F6F0E4', '#E5B77B'),
  palette('navy-cyan', '深蓝冰青', '#0B1B32', '#EAF5FF', '#60C8F2'),
  palette('forest-gold', '墨绿香槟', '#102E29', '#F3F1E7', '#D6BE88'),
  palette('ivory-navy', '米白藏蓝', '#F6F3EC', '#1F3553', '#315B8A'),
  palette('silver-tech', '银灰科技', '#EDF1F5', '#263445', '#56718E'),
  palette('wine-rose', '酒红玫瑰', '#321A24', '#FFF0F2', '#E9A6B0'),
  palette('violet', '暗紫星光', '#241D38', '#F3EEFF', '#BAA5E8'),
  palette('warm-amber', '暖白琥珀', '#FFF5EA', '#40332A', '#B95814'),
]);
export const DEFAULT_GRAPHIC_PALETTE_IDS = Object.freeze(GRAPHIC_PALETTES.slice(0, 5).map(item => item.id));
export function normalizeGraphicPaletteIds(value) {
  const selected = new Set(Array.isArray(value) ? value : []);
  return GRAPHIC_PALETTES.filter(item => selected.has(item.id)).map(item => item.id);
}
export function getGraphicPalette(id) { return GRAPHIC_PALETTES.find(item => item.id === id); }
export function applyGraphicPalette(template, id) {
  const selected = getGraphicPalette(id), result = structuredClone(template);
  if (!selected) return result;
  result.palette = structuredClone(selected);
  result.background = selected.background; result.accent = selected.accent;
  result.textSlots = (result.textSlots || []).map(slot => ({ ...slot, color: selected.text, background: selected.background }));
  return result;
}
