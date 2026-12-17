import { copyFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { productionSource } from './production-render.mjs';
import { oralAssetItems } from './im-canvas-production-assets.js';
import { simulateVideoGeneration } from './im-canvas-single-mixcut.js';
import { ORAL_DEMO } from './im-canvas-oral-demo.js';

export async function renderOralDemo(dir, snapshot, options = {}) {
  const source = await productionSource(dir, ORAL_DEMO.src, 'oral-demo', options);
  await copyFile(source, join(dir, 'final.tmp.mp4'));
  await rename(join(dir, 'final.tmp.mp4'), join(dir, 'final.mp4'));
  await copyFile(source, join(dir, 'human.mp4'));
  const broll = oralAssetItems(snapshot, 'broll')[0];
  if (broll) await copyFile(await productionSource(dir, broll.src, 'broll-input', options), join(dir, 'broll.mp4'));
  // Keep mock timing and progress consistent across oral and mixcut previews.
  await simulateVideoGeneration({ durationMs: options.durationMs, onProgress: options.onProgress, signal: options.signal });
  const ref = { source: 'project', projectId: options.projectId, id: options.assetId + '-human', type: 'video', name: '数字人讲车示例' };
  return { file: 'final.mp4', humanFile: 'human.mp4', ...(broll && { brollFile: 'broll.mp4' }),
    duration: ORAL_DEMO.duration, mode: 'mock', label: ORAL_DEMO.label,
    notice: '使用 mix-cut 数字人讲车示例，画面与配音为示例原片。',
    timeline: { version: 1, items: [{ clipId: options.assetId + '-clip-0', key: JSON.stringify([ref.source, ref.projectId || '', ref.id]),
      ref, type: 'video', name: ref.name, duration: ORAL_DEMO.duration, start: 0, end: ORAL_DEMO.duration }] },
    audioCheck: { passed: true, mode: 'mock', label: '示例视频原声', description: '使用 mix-cut 示例视频内置音轨。' } };
}
