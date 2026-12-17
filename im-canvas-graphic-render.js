import { graphicImageSlots } from './im-canvas-graphic-comparison.js';
import { graphicPosterHeadlines } from './im-canvas-graphic-headlines.js';

// Fixed template rendering. No editable canvas layers are exposed to the user.
export function wrapGraphicText(context, text, width) {
  const lines = [];
  for (const paragraph of String(text || '').split('\n')) {
    let line = '';
    for (const letter of Array.from(paragraph)) {
      if (line && context.measureText(line + letter).width > width) { lines.push(line); line = letter; }
      else line += letter;
    }
    lines.push(line);
  }
  return lines;
}
export function loadGraphicImage(src) {
  return new Promise((resolve, reject) => {
    if (!src) { reject(Error('原图不可读取，请上传可用图片或更换素材。')); return; }
    const image = new Image();
    if (!/^(blob:|data:)/u.test(src)) image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(Error('图片无法读取，可能受跨域限制；请上传原图或更换素材。'));
    image.src = src;
  });
}
export function graphicCanvasBlob(canvas) {
  return new Promise((resolve, reject) => {
    try { canvas.toBlob(blob => blob ? resolve(blob) : reject(Error('图片编码失败，请重试。')), 'image/png'); }
    catch { reject(Error('图片不可导出，请上传允许读取的原图。')); }
  });
}
function canvasAt(width, height) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  return canvas;
}

// Keep old saved output styles stable until a task explicitly selects a palette.
const legacyComparisonColors = Object.freeze({
  gradientStart: '#e3effc', gradientMiddle: '#e8eaf8', gradientEnd: '#e5edf8',
  glow: '#f6ddd06b', glowTransparent: '#f6ddd000', accent: '#294d78',
  title: '#1c355c', mutedText: '#546d8b', text: '#2c405c', modelText: '#203c63',
  headerBackground: '#294c78', headerText: '#ffffff', labelBackground: '#d9e4f3', labelText: '#28476d',
  surface: '#ffffffb8', surfaceAlt: '#f5f8fdc7', border: '#8293ac', footerText: '#617792',
});
const graphicFont = '"PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif';
export function fitGraphicText(context, value, width, height, size, weight = 400) {
  let lines, lineHeight;
  do {
    context.font = `${weight} ${size}px ${graphicFont}`;
    if (/^[\d,.]+(?:元|%)?$/u.test(String(value || '').trim()) && context.measureText(String(value)).width > width && size > 1) {
      size = Math.max(1, Math.min(size - 1, Math.floor(size * width / context.measureText(String(value)).width)));
      continue;
    }
    lines = wrapGraphicText(context, value, Math.max(1, width));
    lineHeight = size * 1.45;
    if (lines.length * lineHeight <= height || size <= 1) break;
    size = Math.max(1, Math.min(size - 1, Math.floor(size * height / (lines.length * lineHeight))));
  } while (true);
  return { lines, lineHeight, size };
}
function centeredText(context, value, x, y, width, height, size, weight) {
  const { lines, lineHeight } = fitGraphicText(context, value, width - 28, height - 20, size, weight);
  context.textAlign = 'center'; context.textBaseline = 'top';
  lines.forEach((line, index) => context.fillText(line, x + width / 2, y + (height - lines.length * lineHeight) / 2 + index * lineHeight));
}

function mockImage(context, label, x, y, width, height) {
  context.fillStyle = '#dbe3e8'; context.fillRect(x, y, width, height);
  context.fillStyle = '#334858';
  centeredText(context, label, x, y, width, height, 22, 500);
}

async function renderComparison(context, canvas, template, page, resolveSrc, mock) {
  // Draw in template coordinates, retaining the exported template dimensions.
  const designHeight = canvas.height * 1080 / canvas.width;
  context.save(); context.scale(canvas.width / 1080, canvas.width / 1080);
  try {
    const models = page.copy.comparisonModels, rows = page.copy.comparisonRows;
    const colors = template.palette || legacyComparisonColors;
    if (!models?.length || rows.some(row => row.values?.length !== models.length)) throw Error('车型与对比文案数量不一致，请重新确认文案。');
    const background = context.createLinearGradient(0, 0, 1080, designHeight);
    background.addColorStop(0, colors.gradientStart); background.addColorStop(.55, colors.gradientMiddle); background.addColorStop(1, colors.gradientEnd);
    context.fillStyle = background; context.fillRect(0, 0, 1080, designHeight);
    const glow = context.createRadialGradient(1030, 420, 0, 1030, 420, 620);
    glow.addColorStop(0, colors.glow); glow.addColorStop(1, colors.glowTransparent);
    context.fillStyle = glow; context.fillRect(0, 0, 1080, designHeight);
    context.fillStyle = colors.accent; context.fillRect(48, 64, 42, 4);
    context.font = `500 18px ${graphicFont}`; context.textAlign = 'left'; context.textBaseline = 'top';
    const headlines = graphicPosterHeadlines(page.copy);
    const { lines: titleLines, lineHeight: titleLineHeight } = fitGraphicText(context, headlines.primaryTitle, 984, 174, 76, 800);
    context.fillStyle = colors.title || colors.text;
    titleLines.forEach((line, i) => context.fillText(line, 48, 110 + i * titleLineHeight));
    context.font = `400 25px ${graphicFont}`; context.fillStyle = colors.mutedText;
    context.fillText(headlines.secondaryTitle, 50, 110 + titleLines.length * titleLineHeight + 24);

    const x = 36, columnWidth = 1008 / (models.length + 1), labelWidth = columnWidth;
    const slots = graphicImageSlots(page, template);
    for (const [index, slot] of slots.entries()) {
      const left = x + labelWidth + index * columnWidth;
      context.fillStyle = colors.modelText || colors.text;
      centeredText(context, models[index], left, 330, columnWidth, 62, models.length > 4 ? 19 : 24, 700);
      const asset = page.assets?.find(item => item.slotId === slot.id);
      let src;
      try {
        if (!asset?.ref || !['matched', 'uploaded', 'generated'].includes(asset.status)) throw Error('请先补齐' + slot.label + '。');
        src = asset.src || await resolveSrc(asset.ref);
        const image = await loadGraphicImage(src);
        const width = columnWidth - 4, height = 166, scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
        context.drawImage(image, left + (columnWidth - image.naturalWidth * scale) / 2,
          400 + (height - image.naturalHeight * scale) / 2, image.naturalWidth * scale, image.naturalHeight * scale);
      } catch (error) {
        if (!mock) throw error;
        mockImage(context, models[index], left + 8, 400, columnWidth - 16, 166);
      } finally { if (src?.startsWith('blob:')) URL.revokeObjectURL(src); }
    }

    const entries = [{ dimension: '对比维度', values: models }, ...rows];
    const y = 588, headerHeight = 62, rowHeight = Math.min(144, (designHeight - 132 - y - headerHeight) / rows.length);
    entries.forEach((entry, ri) => {
      const top = ri ? y + headerHeight + (ri - 1) * rowHeight : y, height = ri ? rowHeight : headerHeight;
      let left = x;
      [entry.dimension, ...entry.values].forEach((value, ci) => {
        const width = ci ? columnWidth : labelWidth;
        context.fillStyle = ri === 0 ? colors.headerBackground : ci === 0 ? colors.labelBackground : ri % 2 ? colors.surface : colors.surfaceAlt;
        context.fillRect(left + 2, top + 2, width - 4, height - 4);
        context.fillStyle = ri === 0 ? colors.headerText : ci === 0 ? colors.labelText || colors.text : colors.text;
        centeredText(context, value, left, top, width, height, ri === 0 ? 20 : models.length > 4 ? 20 : 24,
          ri === 0 || ci === 0 ? 600 : 400);
        left += width;
      });
    });
  } finally { context.restore(); }
}

// A deterministic preview of the selected poster style. Text remains real
// content; only the image-production service is replaced by this local mock.
async function renderMockComparison(context, canvas, template, page, resolveSrc) {
  const colors = template.palette || legacyComparisonColors;
  const width = 1080, height = canvas.height * width / canvas.width;
  const models = page.copy.comparisonModels, rows = page.copy.comparisonRows;
  const left = 48, tableWidth = 984, tableTop = Math.round(height * .275), tableBottom = height - 76;
  const headerHeight = Math.min(324, height * .19), columnWidth = tableWidth / (models.length + 1);
  const rowHeight = (tableBottom - tableTop - headerHeight) / rows.length;
  context.save(); context.scale(canvas.width / width, canvas.width / width);
  try {
    const background = context.createLinearGradient(0, 0, width, height);
    background.addColorStop(0, colors.gradientStart); background.addColorStop(.5, colors.gradientMiddle); background.addColorStop(1, colors.gradientEnd);
    context.fillStyle = background; context.fillRect(0, 0, width, height);
    for (const [offset, opacity] of [[-300, '14'], [120, '09'], [850, '0c']]) {
      context.fillStyle = colors.accent + opacity;
      context.beginPath(); context.moveTo(0, offset + 550); context.lineTo(width, offset - 260);
      context.lineTo(width, offset - 130); context.lineTo(0, offset + 680); context.closePath(); context.fill();
    }
    context.save(); context.transform(1, 0, -.1, 1, 20, 0);
    const headlines = graphicPosterHeadlines(page.copy);
    const titleTop = height * .065, bannerTop = tableTop - 184, titleHeight = bannerTop - titleTop - 24;
    context.font = `900 112px ${graphicFont}`;
    const titleSize = Math.min(112, Math.floor(112 * 970 / Math.max(1, context.measureText(headlines.primaryTitle).width)));
    const { lines, lineHeight } = fitGraphicText(context, headlines.primaryTitle, 970, titleHeight, titleSize, 900);
    // Match the template's thick, forward-leaning display lettering.
    context.font = 'italic ' + context.font;
    const titleFill = context.createLinearGradient(0, titleTop, 0, titleTop + titleHeight);
    const highlight = colors.headerText === '#101820' ? '#' + [1, 3, 5].map(index => {
      const value = parseInt(colors.accent.slice(index, index + 2), 16);
      return Math.round(value + (255 - value) * .65).toString(16).padStart(2, '0');
    }).join('') : colors.title || colors.accent;
    titleFill.addColorStop(0, highlight); titleFill.addColorStop(1, colors.accent);
    context.fillStyle = titleFill; context.textAlign = 'left'; context.textBaseline = 'top';
    context.shadowColor = '#00000050'; context.shadowBlur = 8; context.shadowOffsetY = 5;
    lines.forEach((line, index) => context.fillText(line, 48, titleTop + index * lineHeight));
    context.restore();
    context.beginPath(); context.moveTo(80, bannerTop); context.lineTo(1032, bannerTop);
    context.lineTo(1000, bannerTop + 112); context.lineTo(48, bannerTop + 112); context.closePath();
    context.fillStyle = colors.labelBackground; context.fill();
    context.strokeStyle = colors.accent; context.lineWidth = 2; context.stroke();
    context.save(); context.transform(1, 0, -.08, 1, 34, 0);
    context.fillStyle = colors.text;
    const subtitle = fitGraphicText(context, headlines.secondaryTitle, 900, 90, 64, 800);
    context.font = 'italic ' + context.font; context.textAlign = 'center'; context.textBaseline = 'top';
    subtitle.lines.forEach((line, index) => context.fillText(line, 540, bannerTop + (112 - subtitle.lines.length * subtitle.lineHeight) / 2 + index * subtitle.lineHeight));
    context.restore();
    context.strokeStyle = colors.accent; context.lineWidth = 2;
    context.beginPath(); context.moveTo(48, tableTop - 42); context.lineTo(1032, tableTop - 42); context.stroke();

    context.beginPath(); context.roundRect(left, tableTop, tableWidth, tableBottom - tableTop, 28);
    context.fillStyle = colors.surface; context.fill();
    context.save(); context.clip();
    for (let column = 0; column <= models.length; column++) {
      context.fillStyle = column === 0 ? colors.labelBackground : column % 2 ? colors.surface : colors.surfaceAlt;
      context.fillRect(left + column * columnWidth, tableTop, columnWidth, tableBottom - tableTop);
    }
    context.fillStyle = colors.accent;
    centeredText(context, '对比维度', left, tableTop, columnWidth, headerHeight, 32, 700);
    const slots = graphicImageSlots(page, template);
    for (const [index, model] of models.entries()) {
      const x = left + (index + 1) * columnWidth;
      context.fillStyle = index === 0 ? colors.accent : colors.text;
      centeredText(context, model, x, tableTop + 16, columnWidth, 112, 32, 700);
      let src;
      try {
        const asset = page.assets?.find(item => item.slotId === slots[index]?.id);
        src = asset?.src || (asset?.ref && await resolveSrc(asset.ref));
        const image = await loadGraphicImage(src);
        const boxWidth = columnWidth - 16, boxHeight = headerHeight - 152;
        const scale = Math.min(boxWidth / image.naturalWidth, boxHeight / image.naturalHeight);
        context.drawImage(image, x + (columnWidth - image.naturalWidth * scale) / 2,
          tableTop + 140 + (boxHeight - image.naturalHeight * scale) / 2, image.naturalWidth * scale, image.naturalHeight * scale);
      } catch {
        mockImage(context, model, x + 12, tableTop + 116, columnWidth - 24, headerHeight - 140);
      } finally { if (src?.startsWith('blob:')) URL.revokeObjectURL(src); }
    }
    for (const [index, row] of rows.entries()) {
      const y = tableTop + headerHeight + index * rowHeight;
      [row.dimension, ...models.map((_, column) => row.values[column] || '')].forEach((value, column) => {
        context.fillStyle = column <= 1 ? colors.accent : colors.text;
        centeredText(context, value, left + column * columnWidth, y, columnWidth, rowHeight,
          column === 1 ? 38 : 30, column <= 1 ? 700 : 600);
      });
      if (index) {
        context.setLineDash([7, 5]); context.strokeStyle = colors.border; context.lineWidth = 1;
        context.beginPath(); context.moveTo(left, y); context.lineTo(left + tableWidth, y); context.stroke();
      }
    }
    context.setLineDash([]); context.strokeStyle = colors.border; context.lineWidth = 1;
    for (let column = 1; column <= models.length; column++) {
      const x = left + column * columnWidth;
      context.beginPath(); context.moveTo(x, tableTop); context.lineTo(x, tableBottom); context.stroke();
    }
    context.strokeStyle = colors.accent; context.lineWidth = 1.5;
    context.beginPath(); context.moveTo(left, tableTop + headerHeight); context.lineTo(left + tableWidth, tableTop + headerHeight); context.stroke();
    context.restore();
    context.strokeStyle = colors.accent; context.lineWidth = 2;
    context.beginPath(); context.roundRect(left, tableTop, tableWidth, tableBottom - tableTop, 28); context.stroke();
  } finally { context.restore(); }
}
export async function createGraphicPlaceholder({ row, page, slot, index = 0 }) {
  const canvas = canvasAt(1080, 720), context = canvas.getContext('2d');
  const colors = ['#dce5de', '#e7dfd2', '#dce3ea', '#eadfdb'];
  context.fillStyle = colors[index % colors.length]; context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#ffffff70'; context.beginPath(); context.arc(850, 130, 210, 0, Math.PI * 2); context.fill();
  context.fillStyle = '#526c6380'; context.beginPath(); context.moveTo(0, 570); context.lineTo(250, 300); context.lineTo(510, 550); context.lineTo(790, 350); context.lineTo(1080, 540); context.lineTo(1080, 720); context.lineTo(0, 720); context.fill();
  context.fillStyle = '#243c37'; context.font = '500 38px sans-serif';
  context.fillText(slot?.label || '场景配图', 60, 90);
  return graphicCanvasBlob(canvas);
}
export async function renderGraphicPage({ template, page, resolveSrc, mock = false }) {
  const canvas = canvasAt(template.width, template.height), context = canvas.getContext('2d');
  await document.fonts?.ready;
  if (page.copy.comparisonRows?.length) {
    if (mock) await renderMockComparison(context, canvas, template, page, resolveSrc);
    else await renderComparison(context, canvas, template, page, resolveSrc, mock);
    return graphicCanvasBlob(canvas);
  }
  context.fillStyle = template.background; context.fillRect(0, 0, canvas.width, canvas.height);
  for (const slot of graphicImageSlots(page, template)) {
    // Scene illustrations are optional, including in previously saved templates.
    if (slot.id === 'scene') continue;
    const asset = page.assets.find(item => item.slotId === slot.id);
    let src;
    const x = slot.rect.x * canvas.width, y = slot.rect.y * canvas.height, w = slot.rect.width * canvas.width, h = slot.rect.height * canvas.height;
    try {
      if (!asset?.ref || !['matched', 'uploaded', 'generated'].includes(asset.status)) throw Error('请先补齐' + slot.label + '。');
      src = asset.src || await resolveSrc(asset.ref);
      const image = await loadGraphicImage(src);
      const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
      context.save(); context.beginPath(); context.rect(x, y, w, h); context.clip();
      context.drawImage(image, x + (w - image.naturalWidth * scale) / 2, y + (h - image.naturalHeight * scale) / 2, image.naturalWidth * scale, image.naturalHeight * scale);
      context.restore();
    } catch (error) {
      if (!mock) throw error;
      mockImage(context, slot.label, x, y, w, h);
    } finally { if (src?.startsWith('blob:')) URL.revokeObjectURL(src); }
  }
  for (const slot of template.textSlots) {
    if (page.copy.comparisonRows && slot.id === 'body') continue;
    const x = slot.rect.x * canvas.width, y = slot.rect.y * canvas.height, w = slot.rect.width * canvas.width, h = slot.rect.height * canvas.height;
    const value = slot.id === 'title' ? graphicPosterHeadlines(page.copy).primaryTitle : page.copy[slot.id];
    const { lines, lineHeight } = fitGraphicText(context, value, w, h, slot.fontSize, slot.fontWeight || 400);
    context.fillStyle = slot.color; context.textBaseline = 'top';
    lines.forEach((line, index) => context.fillText(line, x, y + index * lineHeight));
  }
  if (page.copy.secondaryTitle) {
    context.fillStyle = template.palette?.text || template.accent;
    const { lines, lineHeight } = fitGraphicText(context, page.copy.secondaryTitle, canvas.width * .84, canvas.height * .035, 28, 600);
    lines.forEach((line, index) => context.fillText(line, canvas.width * .08, canvas.height * .195 + index * lineHeight));
  }
  context.fillStyle = template.accent; context.fillRect(canvas.width * .08, canvas.height * .035, 64, 6);
  return graphicCanvasBlob(canvas);
}
