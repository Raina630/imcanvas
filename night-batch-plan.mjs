import { copyFile, realpath, writeFile } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { failure } from './feishu-client.mjs';

const assetsRoot = fileURLToPath(new URL('./assets/', import.meta.url));
const imageData = /^data:image\/(jpeg|png|webp);base64,([a-z0-9+/=]+)$/i;
const storedAsset = /^asset-\d+-\d+\.(jpg|png|webp)$/;

function required(value, message) {
  if (typeof value !== 'string' || !value.trim()) throw failure(400, message);
  return value.trim();
}

function uniqueIdSet(items, label) {
  const ids = new Set(items.map(item => item.id));
  if (ids.size !== items.length) throw failure(400, label + '编号重复。');
  return ids;
}

function fields(value, keys) {
  return Object.fromEntries(keys.map(key => [key, typeof value[key] === 'string' ? value[key].trim() : '']));
}

async function bundledImage(src) {
  if (!src.startsWith('assets/') || /[%\\\0]/u.test(src) || !/\.(jpe?g|webp|png)$/i.test(extname(src)) ||
      src.split('/').some(part => !part || part.startsWith('.'))) throw failure(400, '请选择可用的图片素材。');
  const root = await realpath(assetsRoot);
  const path = await realpath(resolve(assetsRoot, src.slice(7))).catch(() => null);
  if (!path || relative(root, path).startsWith('..' + sep)) throw failure(400, '参考素材已失效，请重新选择。');
  return path;
}

export async function imagePath(dir, src, batchId = dir.split(sep).at(-1)) {
  const name = src.split('/').at(-1);
  if (storedAsset.test(name) && src === 'api/night-batches/' + batchId + '/' + name) return join(dir, name);
  return bundledImage(src);
}

async function prepareReference(asset, dir, batchId, i, j, existingImage) {
  const src = required(asset?.src, '请先匹配、上传或生成每项资产的参考图。');
  if (src.startsWith('assets/')) {
    await bundledImage(src);
    return src;
  }
  if (existingImage && src.startsWith('api/night-batches/')) {
    const source = existingImage(src);
    const filename = 'asset-' + i + '-' + j + extname(source);
    try { await copyFile(source, join(dir, filename)); }
    catch (error) {
      if (error.code === 'ENOENT') throw failure(400, '原任务参考图已失效，请重新选择。');
      throw error;
    }
    return 'api/night-batches/' + batchId + '/' + filename;
  }
  const match = imageData.exec(src);
  if (!match) throw failure(400, '参考图需要使用素材库图片或上传的 JPG、PNG、WebP 图片。');
  const [, mime, encoded] = match;
  const bytes = Buffer.from(encoded, 'base64');
  const kind = mime.toLowerCase();
  const valid = kind === 'jpeg' ? bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
    : kind === 'png' ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (!valid) throw failure(400, '参考图格式无效，请重新上传。');
  const filename = 'asset-' + i + '-' + j + '.' + (kind === 'jpeg' ? 'jpg' : kind);
  await writeFile(join(dir, filename), bytes);
  return 'api/night-batches/' + batchId + '/' + filename;
}

export async function prepareReviewedScripts(input, dir, id, boardMode, existingImage) {
  if (!Array.isArray(input) || !input.length) throw failure(400, '请添加并确认本批脚本。');
  const scripts = [];
  for (const [i, value] of input.entries()) {
    const name = required(value?.name, '请填写脚本名称。');
    const text = required(value.text, name + ' 缺少脚本正文。');
    if (!Array.isArray(value.shots) || !value.shots.length) throw failure(400, name + ' 至少需要一个镜头。');
    if (!Array.isArray(value.assets)) throw failure(400, name + ' 缺少已确认的资产列表。');
    const assets = [];
    for (const [j, asset] of value.assets.entries()) {
      const assetId = required(asset?.id, '资产缺少编号。');
      assets.push({ id: assetId, ...fields(asset, ['kind', 'name', 'description', 'source']),
        src: await prepareReference(asset, dir, id, i, j, existingImage) });
    }
    const assetIds = uniqueIdSet(assets, '资产');
    let end = 0;
    const shots = value.shots.map((shot, j) => {
      const description = required(shot?.description, name + ' 有镜头缺少画面描述。');
      const prompt = required(shot.prompt, name + ' 有镜头缺少最终提示词。');
      const duration = Number(shot.duration);
      if (!Number.isFinite(duration) || duration < 1 / 24 || duration > 3600) throw failure(400, '镜头时长无效。');
      const selected = shot.assetIds ?? [];
      if (!Array.isArray(selected) || !selected.every(key => assetIds.has(key))) throw failure(400, '镜头引用了不存在的资产。');
      if (!selected.length && boardMode !== 'ai') throw failure(400, name + ' 的镜头 ' + (j + 1) + ' 缺少参考素材，请关联图片或配置 AI 生图服务。');
      if (boardMode === 'ai' && selected.length > 16) throw failure(400, name + ' 的镜头 ' + (j + 1) + ' 超过 AI 服务的 16 张参考图上限。');
      const start = end;
      end = Number((end + duration).toFixed(3));
      return { id: shot.id || 'shot-' + j, number: j + 1, start, end, duration, description, prompt,
        ...fields(shot, ['framing', 'lighting', 'dialogue', 'sound', 'camera', 'motionPrompt', 'promptModel', 'synthesisMode']), assetIds: [...new Set(selected)] };
    });
    uniqueIdSet(shots, '镜头');
    scripts.push({ id: value.id || 'script-' + i, name, text, style: typeof value.style === 'string' ? value.style : '',
      assets, shots, boardsReady: false, videoReady: false });
  }
  uniqueIdSet(scripts, '脚本');
  return scripts;
}
