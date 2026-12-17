import { prepareProductionFrames } from './production-render.mjs';
import { renderOralDemo } from './production-oral-demo.mjs';
import { productionSource } from './production-render.mjs';
import { access, copyFile, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { singleMixcut } from './im-canvas-single-mixcut.js';
import { buildMixcutPlan } from './im-canvas-mixcut-plan.js';

const ls9Notice = '模拟任务使用同一示例视频：LS9 荧光网格预制效果片，含六段素材、中文示例旁白、花字与字幕；当前任务配置尚未动态渲染。';

export function usesLS9Cover(result) {
  // Older demo results predate coverPreset. Do not treat other mock videos as LS9.
  return result.mode === 'mock' && (result.coverPreset === 'ls9' || (!result.coverPreset && result.notice === ls9Notice));
}

export async function copyLS9Cover(dir) {
  const temporary = join(dir, 'cover-' + randomUUID() + '.tmp.png');
  try {
    await copyFile(new URL('./assets/mixcut/ls9-cover.png', import.meta.url), temporary);
    await rename(temporary, join(dir, 'cover.png'));
    return 'cover.png';
  } finally {
    await rm(temporary, { force:true });
  }
}

async function renderMixcutMock(dir, snapshot, options = {}) {
  const [output, coverFile] = await Promise.all([
    singleMixcut({ snapshot, materials:snapshot.materials, onProgress:options.onProgress, durationMs:options.durationMs }),
    copyLS9Cover(dir).catch(() => undefined),
  ]);
  const destination = join(dir, 'final.mp4');
  if (!await access(destination).then(() => true, () => false)) {
    const source = await productionSource(dir, output.src, 'mixcut-demo', options);
    await copyFile(source, destination + '.tmp');
    await rename(destination + '.tmp', destination);
  }
  return { ...output, file:'final.mp4', coverFile, coverPreset:'ls9', mode:'mock', notice:ls9Notice };
}

/** Injectable provider boundary. The mock notifier never sends an external message. */
export function createProductionProviders(overrides = {}) {
  return {
    prepare: overrides.prepare || prepareProductionFrames,
    render: overrides.render || renderOralDemo,
    planMixcut: overrides.planMixcut || buildMixcutPlan,
    renderMixcut: overrides.renderMixcut || renderMixcutMock,
    notify: overrides.notify || (async ({ key, jobId, rowId }) => ({ key, jobId, rowId, mode:'mock',
      label:'飞书机器人通知 mock', message:'视频生成已完成' })),
    estimate: overrides.estimate || (async ({ rows = [], strategy = 'separate' }) => ({ mode:'mock',
      seconds:rows.length * (strategy === 'separate' ? 45 : 60), cost:rows.length * (strategy === 'separate' ? .6 : .8), currency:'CNY' })),
  };
}
