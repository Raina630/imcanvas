import { DEMO_GENERATION_MS } from './im-canvas-demo-timing.js';
/** Shared execution boundary extracted from the AI-视频混剪 prototype.
 * This adapter simulates its existing stages and returns an explicitly marked
 * pre-rendered template demo video. It does not render the submitted plan.
 * Replace `provider` to integrate the existing real single-video service.
 */
export const MIXCUT_STAGES = Object.freeze([
  { name: '素材预处理', description: '提取关键帧与画面特征', end: 20 },
  { name: '节奏对齐', description: '匹配脚本节奏与转场', end: 45 },
  { name: '字幕生成', description: '自动生成语音与字幕', end: 70 },
  { name: '画质增强', description: '色彩校正与清晰度优化', end: 90 },
  { name: '合成输出', description: '渲染最终视频文件', end: 100 },
]);

const styleNumbers = [1, 2, 4, 5, 8, 9, 10];
export const MIXCUT_TEMPLATES = Object.freeze(styleNumbers.map((number, index) => Object.freeze({
  id: 'style-' + (index + 1), name: '风格' + ['一', '二', '三', '四', '五', '六', '七'][index],
  thumb: `assets/flower-styles/style-${number}.jpg`, preview: `assets/flower-styles/style-${number}.jpg`,
  text3: `assets/flower-styles/typo-3line-${String(number).padStart(2, '0')}.png`,
  ...([1, 4].includes(number) ? { text2: `assets/flower-styles/typo-2line-${number}.png` } : {}),
  subtitleStyle: Object.freeze({ id: 'white-outline-bottom', name: '白字黑描边 · 底部安全区',
    fontFamily: 'sans-serif', color: '#ffffff', outlineColor: '#000000', position: 'bottom-safe' }),
  version: 1,
})));

function cancelled(signal) {
  if (signal?.reason instanceof Error) return signal.reason;
  return Object.assign(Error('混剪已取消'), { name: 'AbortError' });
}

export async function simulateVideoGeneration({ durationMs = DEMO_GENERATION_MS, onProgress = () => {}, signal } = {}) {
  if (signal?.aborted) throw cancelled(signal);
  if (!Number.isFinite(durationMs) || durationMs < 0) throw Error('混剪模拟时长无效。');
  onProgress(0);
  await new Promise((resolve, reject) => {
    let elapsed = 0, timer;
    const cleanup = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); };
    const abort = () => { cleanup(); reject(cancelled(signal)); };
    const step = () => {
      try {
        if (signal?.aborted) return abort();
        elapsed = Math.min(durationMs, elapsed + Math.min(100, durationMs));
        onProgress(durationMs ? Math.min(100, elapsed / durationMs * 100) : 100);
        if (elapsed >= durationMs) { cleanup(); resolve(); }
        else timer = setTimeout(step, Math.min(100, durationMs - elapsed));
      } catch (error) { cleanup(); reject(error); }
    };
    signal?.addEventListener('abort', abort, { once: true });
    timer = setTimeout(step, Math.min(100, durationMs));
  });
}

export async function singleMixcut({ snapshot = {}, materials, onProgress = () => {}, signal,
  durationMs, demoSrc = 'assets/mixcut/demo.mp4', provider } = {}) {
  if (signal?.aborted) throw cancelled(signal);
  if (provider) return provider({ snapshot, materials: materials || snapshot.materials || [], onProgress, signal });
  await simulateVideoGeneration({ durationMs, signal, onProgress: progress => onProgress(progress,
    MIXCUT_STAGES.find(stage => progress < stage.end) || MIXCUT_STAGES.at(-1)) });
  return { src: demoSrc, mode: 'mock', label: '混剪 mock 示例 · 预制模板效果片，当前任务未执行真实拼接',
    duration: 67, variantId: snapshot.variantId, templateId: snapshot.templateId,
    plannedMaterials: (materials || snapshot.materials || []).map(item => ({ ...item })) };
}
