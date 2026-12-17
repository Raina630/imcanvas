import { wrapGraphicText } from './im-canvas-graphic-render.js';

// Image-space geometry is independent of the canvas camera and its zoom level.
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, Number(value) || 0));

export function normalizeRepaintRect(rect) {
  if (!rect) return null;
  const x = clamp(rect.x), y = clamp(rect.y);
  const width = clamp(rect.width, 0, 1 - x), height = clamp(rect.height, 0, 1 - y);
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

export function repaintRectFromPoints(start, end) {
  return normalizeRepaintRect({ x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y) });
}

export function containedImageBounds(box, imageWidth, imageHeight) {
  if (!(imageWidth > 0 && imageHeight > 0 && box.width > 0 && box.height > 0)) return null;
  const scale = Math.min(box.width / imageWidth, box.height / imageHeight);
  const width = imageWidth * scale, height = imageHeight * scale;
  return { left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width, height, scale };
}

export function repaintPoint(clientX, clientY, bounds) {
  return { x: clamp((clientX - bounds.left) / bounds.width), y: clamp((clientY - bounds.top) / bounds.height) };
}

export function moveRepaintRect(rect, dx, dy) {
  if (!rect) return null;
  return { ...rect, x: clamp(rect.x + dx, 0, 1 - rect.width), y: clamp(rect.y + dy, 0, 1 - rect.height) };
}

export function resizeRepaintRect(rect, edge, dx, dy, minimum = .005) {
  if (!rect) return null;
  let x1 = rect.x, y1 = rect.y, x2 = rect.x + rect.width, y2 = rect.y + rect.height;
  if (edge.includes('w')) x1 = clamp(x1 + dx, 0, x2 - minimum);
  if (edge.includes('e')) x2 = clamp(x2 + dx, x1 + minimum, 1);
  if (edge.includes('n')) y1 = clamp(y1 + dy, 0, y2 - minimum);
  if (edge.includes('s')) y2 = clamp(y2 + dy, y1 + minimum, 1);
  return normalizeRepaintRect({ x: x1, y: y1, width: x2 - x1, height: y2 - y1 });
}

export function repaintRectPixels(rect, width, height) {
  const valid = normalizeRepaintRect(rect);
  if (!valid || !Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw Error('请选择有效的图片区域');
  // Ignore floating point noise at exact pixel boundaries (.2 + .4, etc.).
  const epsilon = 1e-7;
  const x = Math.min(width - 1, Math.floor(valid.x * width + epsilon)), y = Math.min(height - 1, Math.floor(valid.y * height + epsilon));
  return { x, y, width: Math.max(1, Math.min(width, Math.ceil((valid.x + valid.width) * width - epsilon)) - x),
    height: Math.max(1, Math.min(height, Math.ceil((valid.y + valid.height) * height - epsilon)) - y) };
}

// This exact replacement is also used by the browser PNG compositor. The edit
// provider cannot accidentally change any pixel outside the submitted region.
export function compositeRepaintPixels(original, candidate, width, height, rect) {
  if (original.length !== width * height * 4 || candidate.length !== original.length) throw Error('候选图片尺寸与原图不一致');
  const pixels = repaintRectPixels(rect, width, height);
  const result = new Uint8ClampedArray(original);
  for (let y = pixels.y; y < pixels.y + pixels.height; y++) {
    const start = (y * width + pixels.x) * 4;
    result.set(candidate.subarray(start, start + pixels.width * 4), start);
  }
  return result;
}

export function assertRepaintVersion(baseVersionId, currentVersionId) {
  if (baseVersionId == null || baseVersionId !== currentVersionId) throw Error('原图已更新，请关闭后重新打开重绘，避免覆盖新版本。');
  return true;
}

export function repaintQuantity(value) {
  return Math.max(1, Math.min(15, Math.round(Number(value) || 4)));
}

export function effectiveRepaintTextValues(textSlots, values, mode, rect) {
  const selected = normalizeRepaintRect(rect), epsilon = 1e-9;
  return Object.fromEntries(textSlots.filter(slot => {
    if (values[slot.id] === undefined) return false;
    if (mode !== 'local') return true;
    const area = normalizeRepaintRect(slot.rect);
    return selected && area && area.x + epsilon >= selected.x && area.y + epsilon >= selected.y &&
      area.x + area.width <= selected.x + selected.width + epsilon && area.y + area.height <= selected.y + selected.height + epsilon;
  }).map(slot => [slot.id, String(values[slot.id])]));
}

function durableReference(ref) {
  if (!ref?.id || !ref.source) return undefined;
  return Object.fromEntries(['id', 'source', 'projectId', 'name', 'type', 'nodeId'].filter(key => ref[key] !== undefined).map(key => [key, ref[key]]));
}
export function repaintRegions(input) {
  const regions = Array.isArray(input.regions) ? input.regions : input.rect ? [{ id: 'region-1', rect: input.rect, instruction: input.instruction }] : [];
  const used = new Set();
  return regions.flatMap((region, index) => {
    const rect = normalizeRepaintRect(region.rect);
    if (!rect) return [];
    let id = String(region.id || `region-${index + 1}`);
    while (used.has(id)) id += '-copy';
    used.add(id);
    return [{ id, rect, instruction: String(region.instruction || '') }];
  });
}
function savedCandidate(candidate) {
  const result = Object.fromEntries(['id', 'index', 'status', 'width', 'height', 'demo', 'label', 'error'].filter(key => candidate[key] !== undefined).map(key => [key, candidate[key]]));
  if (durableReference(candidate.ref)) result.ref = durableReference(candidate.ref);
  if (candidate.context) result.context = { baseVersionId: candidate.context.baseVersionId,
    instruction: candidate.context.instruction || '', mode: candidate.context.mode === 'full' ? 'full' : 'local',
    rect: normalizeRepaintRect(candidate.context.rect), textValues: { ...candidate.context.textValues } };
  if (candidate.context?.regions) result.context.regions = repaintRegions(candidate.context);
  return result;
}

// Deliberate allow-list: object URLs, Blob instances, decoded images and signals
// never become part of the saved canvas document.
export function serializeRepaintSnapshot(input) {
  const snapshot = { version: 2, baseVersionId: input.baseVersionId, batchId: input.batchId || null,
    selectedId: input.selectedId || null, candidates: (input.candidates || []).map(savedCandidate),
    mode: input.mode === 'full' ? 'full' : 'local', rect: normalizeRepaintRect(input.rect),
    instruction: input.instruction || '', quantity: repaintQuantity(input.quantity), textValues: { ...input.textValues } };
  snapshot.regions = repaintRegions(input);
  snapshot.selectedIds = [...new Set(input.selectedIds || (input.selectedId ? [input.selectedId] : []))];
  if (input.archivedBatches?.length) snapshot.archivedBatches = input.archivedBatches.map(batch => {
    const { archivedBatches: _nested, ...flat } = serializeRepaintSnapshot({ ...batch, archivedBatches: [] });
    return flat;
  });
  return snapshot;
}

// Each region edits the previous composite. A provider's incidental changes
// outside that region are discarded before the next instruction is applied.
export async function generateRepaintCandidate(input, provider = createDemoRepaint, media = {}) {
  const resolve = media.resolve || resolveRepaintMedia, load = media.load || loadRepaintImage;
  const composite = media.composite || compositeRepaintBlob, png = media.png || repaintImagePng;
  const steps = input.mode === 'full' ? [{ rect: null, instruction: input.instruction }] : repaintRegions(input);
  if (!steps.length || steps.some(step => !step.instruction?.trim())) throw Error('请填写每个区域的修改说明。');
  let image = input.image, src = input.source.src, blob, demo = false, label;
  const owned = new Set();
  try {
    for (const step of steps) {
      input.signal?.throwIfAborted();
      let output = await provider({ ...input, image, source: { ...input.source, src }, rect: step.rect,
        instruction: step.instruction.trim(), textValues: effectiveRepaintTextValues(input.textSlots || [], input.textValues || {}, input.mode, step.rect) });
      input.signal?.throwIfAborted();
      if (output instanceof Blob) output = { blob: output };
      if (!output) throw Error('未返回候选图片，请重试。');
      const resolved = await resolve(output.ref ? { assetRef: output.ref, src: output.src } : output);
      if (resolved.ownedUrl) owned.add(resolved.src);
      const edited = await load(resolved.src);
      blob = input.mode === 'full' ? await png(edited) : await composite(image, edited, step.rect);
      input.signal?.throwIfAborted();
      const previous = src;
      src = URL.createObjectURL(blob); owned.add(src);
      image = await load(src);
      if (owned.has(previous)) { URL.revokeObjectURL(previous); owned.delete(previous); }
      if (resolved.ownedUrl) { URL.revokeObjectURL(resolved.src); owned.delete(resolved.src); }
      demo ||= output.demo === true;
      label = output.label;
    }
    return { blob, width: image.naturalWidth, height: image.naturalHeight, demo, label };
  } finally {
    for (const url of owned) URL.revokeObjectURL(url);
  }
}

export function restoreRepaintSnapshot(input, baseVersionId) {
  const data = Array.isArray(input) ? { candidates: input, baseVersionId } : input || {};
  const snapshot = serializeRepaintSnapshot({ ...data, baseVersionId: data.baseVersionId ?? baseVersionId });
  const restore = batch => ({ ...batch, candidates: batch.candidates.map(candidate => {
    if (candidate.context?.baseVersionId && candidate.context.baseVersionId !== baseVersionId || batch.baseVersionId !== baseVersionId)
      return { ...candidate, status: 'stale', error: '原图版本已更新，请基于当前原图重新生成。' };
    if (candidate.status === 'queued' || candidate.status === 'generating') return { ...candidate, status: 'failed', error: '上次生成已中断，可重试此张。' };
    if (candidate.status === 'ready' && !candidate.ref) return { ...candidate, status: 'failed', error: '候选缺少持久素材引用，请重新生成。' };
    return candidate;
  }) });
  return { ...restore(snapshot), archivedBatches: (snapshot.archivedBatches || []).map(restore) };
}

export async function resolveRepaintMedia(source) {
  if (source?.blob) return { ...source, src: source.src || URL.createObjectURL(source.blob), ownedUrl: !source.src };
  if (source?.src) return source;
  const reference = source?.assetRef || source?.ref || source;
  const file = await globalThis.IMCanvasProjectFiles?.resolveCanvasAsset(reference);
  if (!file?.src && !file?.blob) throw Error('无法读取原图，请重新选择素材或上传图片。');
  return resolveRepaintMedia({ ...source, ...file });
}

export async function loadRepaintImage(src) {
  const image = new Image();
  if (/^https?:/i.test(src)) image.crossOrigin = 'anonymous';
  image.src = src;
  try { await image.decode(); }
  catch { throw Error('原图无法读取。跨域图片需要源站允许读取，可先上传图片后重试。'); }
  return image;
}

function imageCanvas(image) {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth || image.width;
  canvas.height = image.naturalHeight || image.height;
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(image, 0, 0);
  return canvas;
}

export async function repaintImagePng(image) {
  const canvas = imageCanvas(image);
  let blob;
  try { blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png')); }
  catch { throw Error('图片不允许跨域读取，请先上传到素材库。'); }
  if (!blob) throw Error('图片保存失败，请重试。');
  return blob;
}

export async function compositeRepaintBlob(originalImage, candidateImage, rect) {
  const original = imageCanvas(originalImage), edited = imageCanvas(candidateImage);
  if (edited.width !== original.width || edited.height !== original.height) throw Error('局部候选必须保持原图尺寸，请重试或选择整图重生成。');
  const context = original.getContext('2d'), patch = edited.getContext('2d');
  try {
    const pixels = context.getImageData(0, 0, original.width, original.height);
    const result = compositeRepaintPixels(pixels.data, patch.getImageData(0, 0, edited.width, edited.height).data, original.width, original.height, rect);
    pixels.data.set(result);
    context.putImageData(pixels, 0, 0);
  } catch (error) {
    if (error.name === 'SecurityError') throw Error('原图不允许跨域读取，请上传图片或选用可读取的素材。');
    throw error;
  }
  const blob = await new Promise(resolve => original.toBlob(resolve, 'image/png'));
  if (!blob) throw Error('候选保存失败，请重试。');
  return blob;
}

export function layoutRepaintText(context, slot, text, imageWidth, imageHeight) {
  const x = slot.rect.x * imageWidth, y = slot.rect.y * imageHeight;
  const width = slot.rect.width * imageWidth, height = slot.rect.height * imageHeight;
  const fontSize = Number(slot.fontSize) || Math.max(12, Math.round(height / 3));
  const lineHeight = fontSize * 1.35;
  context.font = `${slot.fontWeight || 400} ${fontSize}px ${slot.fontFamily || '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif'}`;
  const lines = wrapGraphicText(context, text, width);
  if (Number.isFinite(slot.maxLines) && lines.length > slot.maxLines || lines.length * lineHeight > height ||
    lines.some(line => context.measureText(line).width > width))
    throw Error((slot.label || slot.id || '文字') + '无法放入文字区，请减少文字后重试。');
  return { x, y, width, height, lines, lineHeight, font: context.font };
}

// Explicit prototype provider. It renders known template text deterministically;
// other instructions produce labelled demo variants, never a claimed AI edit.
export async function createDemoRepaint({ image, mode, rect, candidateIndex = 0, textSlots = [], textValues = {} }) {
  const canvas = imageCanvas(image), context = canvas.getContext('2d');
  await document.fonts?.ready;
  const area = repaintRectPixels(mode === 'local' ? rect : { x: 0, y: 0, width: 1, height: 1 }, canvas.width, canvas.height);
  context.save();
  context.beginPath(); context.rect(area.x, area.y, area.width, area.height); context.clip();
  const slots = textSlots.filter(slot => slot.rect && textValues[slot.id] !== undefined &&
    (mode !== 'local' || slot.rect.x < rect.x + rect.width && slot.rect.x + slot.rect.width > rect.x &&
      slot.rect.y < rect.y + rect.height && slot.rect.y + slot.rect.height > rect.y));
  if (slots.length) {
    for (const slot of slots) {
      const bounds = repaintRectPixels(slot.rect, canvas.width, canvas.height);
      const layout = layoutRepaintText(context, slot, textValues[slot.id], canvas.width, canvas.height);
      context.fillStyle = slot.background || '#ffffff'; context.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);
      context.fillStyle = slot.color || '#201c36';
      context.textAlign = slot.align || 'left'; context.textBaseline = 'top';
      const x = slot.align === 'center' ? layout.x + layout.width / 2 : slot.align === 'right' ? layout.x + layout.width : layout.x;
      layout.lines.forEach((line, index) => context.fillText(line, x, layout.y + index * layout.lineHeight));
    }
  } else {
    context.fillStyle = ['#eee7ff', '#e5ecff', '#e4f4ed', '#fff1dc'][candidateIndex % 4];
    context.fillRect(area.x, area.y, area.width, area.height);
    context.fillStyle = '#51416e';
    context.font = `600 ${Math.max(12, Math.min(32, area.width / 15))}px sans-serif`;
    context.textAlign = 'center'; context.textBaseline = 'middle';
    context.fillText(`演示候选 ${candidateIndex + 1}`, area.x + area.width / 2, area.y + area.height / 2, Math.max(1, area.width - 8));
  }
  context.restore();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw Error('演示候选生成失败，原图可能不允许跨域读取。');
  return { blob, width: canvas.width, height: canvas.height, demo: true, label: slots.length ? '演示 · 固定文字区排版' : '演示候选' };
}
