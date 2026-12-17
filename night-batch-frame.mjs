import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { failure } from './feishu-client.mjs';
import { imageConfig, requestBatchImage } from './night-batch-image.mjs';
import { imagePath } from './night-batch-plan.mjs';

const vehicle = /LS?\s*\d{1,2}|车身|车灯|车尾|车头|轮毂|座舱|座椅|车辆|汽车/iu;
const portrait = /面部|面容|脸部|表情|眼神|微笑|凝视|回眸|人物特写|肖像/u;
const setting = /空镜|空景|鸟瞰|城市天际线|环境全景|场地全景/u;

export function primaryReference(shot, references) {
  const visual = (shot.description || '').normalize('NFKC').toLowerCase();
  const subject = portrait.test(visual) ? 'character' : setting.test(visual) ? 'scene' : vehicle.test(visual) ? 'vehicle' : '';
  let best, high = -1;
  for (const ref of references) {
    const name = ref.name.normalize('NFKC').toLowerCase();
    let score = name && visual.includes(name) ? 5 : 0;
    if (subject === ref.kind) score += 10;
    if (subject === 'vehicle' && ref.kind === 'prop' && vehicle.test(name + ' ' + ref.src)) score += 10;
    if (score > high) { best = ref; high = score; }
  }
  return best;
}

export async function generateShotFrame(dir, script, shot, references, { env = process.env, fetchImpl = globalThis.fetch, batchId } = {}) {
  const { endpoint, key, model } = imageConfig(env);
  if (!key) throw failure(503, '此任务需要 AI 生图服务，请恢复模型配置后重试。');
  const prompt = ['生成一张用于视频的横幅分镜画面，采用 16:9 构图。', '最终提示词：' + shot.prompt,
    '镜头描述：' + shot.description, script.style && '全局风格：' + script.style,
    shot.framing && '景别：' + shot.framing, shot.lighting && '光影：' + shot.lighting, shot.camera && '运镜：' + shot.camera,
    ...references.map((asset, i) => '参考图 ' + (i + 1) + '：' + asset.name + '。' + asset.description)].filter(Boolean).join('\n');
  const size = /^gpt-image-2/.test(model) ? '1536x864' : '1536x1024';
  const params = { model, prompt, size, n: 1, output_format: 'jpeg' };
  if (!references.length) return requestBatchImage({ endpoint, key, fetchImpl, body: JSON.stringify(params) });

  // Include the actual snapshotted bytes in the same order as the reference labels.
  const form = new FormData();
  for (const [key, value] of Object.entries(params)) form.set(key, String(value));
  for (const [i, asset] of references.entries()) {
    const path = await imagePath(dir, asset.src, batchId);
    const ext = extname(path).toLowerCase();
    const type = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    form.append('image[]', new Blob([await readFile(path)], { type }), 'reference-' + (i + 1) + ext);
  }
  const edits = new URL(endpoint);
  edits.pathname = edits.pathname.replace(/\/[^/]*\/?$/u, '/edits');
  return requestBatchImage({ endpoint: env.IM_CANVAS_IMAGE_EDIT_API_URL || edits.href, key, fetchImpl, body: form });
}
