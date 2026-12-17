import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { access, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { oralAssetItems } from './im-canvas-production-assets.js';

const run = promisify(execFile);
const appRoot = fileURLToPath(new URL('.', import.meta.url));
const exists = path => access(path).then(() => true, () => false);
const ffmpeg = args => run('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', ...args], { timeout: 300000, maxBuffer: 1024 * 1024 });
const error = message => Object.assign(Error(message), { statusCode: 400 });
const formats = { '.png':'png_pipe', '.jpg':'jpeg_pipe', '.jpeg':'jpeg_pipe', '.webp':'webp_pipe', '.mp4':'mov', '.webm':'matroska', '.mp3':'mp3', '.wav':'wav', '.ogg':'ogg', '.aiff':'aiff' };
function input(path) {
  const format = formats[extname(path).toLowerCase()];
  if (!format) throw error('不支持的本地媒体格式。');
  // Force the expected demuxer: an uploaded playlist disguised as an MP4 must
  // never read other local files or initiate a network request.
  return ['-protocol_whitelist', 'file', '-f', format, '-i', path];
}
export async function validateProductionMedia(path, kind) {
  const probe = await run('ffprobe', ['-v', 'error', ...input(path), '-show_entries', 'stream=codec_type', '-of', 'json'], { timeout:30000, maxBuffer:1024 * 1024 });
  const expected = kind === 'audio' ? 'audio' : 'video';
  if (!JSON.parse(probe.stdout).streams?.some(stream => stream.codec_type === expected)) throw error(kind === 'audio' ? '音频文件不含可用音轨。' : '文件不含可用画面。');
}


/** Materialize only local packaged assets and uploaded media. Never fetch arbitrary URLs. */
export async function productionSource(dir, src, key, { root = appRoot, resolveMedia } = {}) {
  if (typeof src !== 'string' || !src) throw error('素材地址为空。');
  const data = /^data:(image\/(?:png|jpeg|webp)|audio\/(?:mpeg|mp3|wav|x-wav|ogg|webm)|video\/(?:mp4|webm));base64,([A-Za-z0-9+/=\r\n]+)$/.exec(src);
  if (data) {
    const bytes = Buffer.from(data[2], 'base64');
    if (!bytes.length || bytes.length > 24 * 1024 * 1024) throw error('上传媒体须小于 24 MiB。');
    const extension = ({ jpeg:'jpg', mpeg:'mp3', 'x-wav':'wav' })[data[1].split('/')[1]] || data[1].split('/')[1];
    const destination = join(dir, key + '.' + extension);
    await writeFile(destination, bytes);
    return destination;
  }
  let value;
  try { value = decodeURIComponent(src.split('?')[0]); } catch { throw error('素材地址无效。'); }
  if (/^[a-z]+:/i.test(value) || /[\\\0]/.test(value)) throw error('口播 mock 仅使用工作区本地媒体。');
  value = value.replace(/^\/IM_Canvas\//, '').replace(/^\//, '');
  if (value.startsWith('api/production-jobs/') && resolveMedia) return resolveMedia(value);
  if (!value.startsWith('assets/')) throw error('素材不属于当前工作区。');
  const assetRoot = await realpath(resolve(root, 'assets'));
  const actual = await realpath(resolve(root, value));
  const rel = relative(assetRoot, actual);
  if (rel.startsWith('..' + sep) || rel === '..' || rel.startsWith(sep) || !/\.(?:png|jpe?g|webp|mp4|webm|mp3|wav|ogg)$/i.test(actual)) throw error('不支持的素材路径。');
  return actual;
}

export async function prepareProductionFrames(dir, snapshot, options = {}) {
  const portrait = await productionSource(dir, snapshot.assets.human.src, 'human-input', options);
  const poster = join(dir, 'keyframe.jpg');
  if (!await exists(poster)) {
    await ffmpeg([...input(portrait), '-vf', 'scale=540:960:force_original_aspect_ratio=increase,crop=540:960,setsar=1', '-frames:v', '1', '-q:v', '3', poster + '.tmp.jpg']);
    await rename(poster + '.tmp.jpg', poster);
  }
  return { file: 'keyframe.jpg', label: 'mock 关键帧 · 静态数字人预览' };
}

async function speech(dir, snapshot, options) {
  if (snapshot.strategy === 'separate') return productionSource(dir, snapshot.audio.src, 'approved-audio', options);
  const output = join(dir, 'narration.wav');
  if (await exists(output)) return output;
  const textFile = join(dir, 'narration.txt');
  const spoken = join(dir, process.platform === 'darwin' ? 'narration.aiff' : 'narration-source.wav');
  const body = snapshot.script.body.replace(/^主题：.*\n内容类型：.*\n任务序号：.*\n?/u, '').replace(/【[^】]+】/gu, '');
  await writeFile(textFile, body);
  try {
    if (process.platform === 'darwin') await run('say', ['-v', 'Tingting', '-o', spoken, '-f', textFile], { timeout: 180000 });
    else {
      try { await run('espeak-ng', ['-v', 'zh', '-f', textFile, '-w', spoken], { timeout: 180000 }); }
      catch (cause) { if (cause.code !== 'ENOENT') throw cause; await run('espeak', ['-v', 'zh', '-f', textFile, '-w', spoken], { timeout: 180000 }); }
    }
    await ffmpeg([...input(spoken), '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le', output]);
    return output;
  } catch (cause) {
    throw Error('本地 mock 配音失败，请检查中文系统语音与 FFmpeg：' + cause.message);
  } finally { await Promise.all([textFile, spoken].map(path => rm(path, { force: true }))); }
}

const videoEncoding = ['-an', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
// Crop source material to the actual portrait canvas before compositing. The
// preview and downloaded MP4 therefore share a 9:16 frame without letterboxing.
const videoFilter = 'scale=540:960:force_original_aspect_ratio=increase,crop=540:960,setsar=1,fps=24';
async function joinClips(paths, destination) {
  await ffmpeg([...paths.flatMap(path => input(path)), '-filter_complex',
    paths.map((_, index) => '[' + index + ':v]').join('') + 'concat=n=' + paths.length + ':v=1:a=0[v]',
    '-map', '[v]', ...videoEncoding, destination]);
}

/** Real MP4 compositing; portrait motion and local speech are explicitly mock, not lip-sync. */
export async function renderProductionVideo(dir, snapshot, options = {}) {
  const portrait = await productionSource(dir, snapshot.assets.human.src, 'human-input', options);
  const scenes = oralAssetItems(snapshot, 'scene');
  const brolls = oralAssetItems(snapshot, 'broll');
  if (!scenes.length) throw error('请至少添加一个场景。');
  const audio = await speech(dir, snapshot, options);
  const info = await run('ffprobe', ['-v', 'error', ...input(audio), '-show_entries', 'format=duration', '-of', 'csv=p=0']);
  const audioDuration = Number(info.stdout.trim());
  if (!(audioDuration > 0) || audioDuration > 600) throw Error('音频时长无效或超过 mock 支持的 10 分钟。');
  const duration = Math.max(9, audioDuration);
  const first = brolls.length ? Math.round(duration * .30 * 24) / 24 : duration;
  const middle = brolls.length ? Math.round(duration * .45 * 24) / 24 : 0;
  const last = brolls.length ? duration - first - middle : 0;
  const output = join(dir, 'final.mp4');
  const humanClip = join(dir, 'human.mp4');
  const brollClip = join(dir, 'broll.mp4');
  if (!await exists(output)) {
    const humanParts = [];
    for (const [index, scene] of scenes.entries()) {
      const background = await productionSource(dir, scene.src, 'scene-input-' + index, options);
      const path = join(dir, 'human-part-' + index + '.mp4');
      await ffmpeg(['-loop', '1', ...input(background), '-loop', '1', ...input(portrait), '-filter_complex',
        '[0:v]' + videoFilter + '[bg];[1:v]scale=360:640:force_original_aspect_ratio=decrease,setsar=1,fps=24[person];[bg][person]overlay=(W-w)/2:H-h:shortest=1[v]',
        '-map', '[v]', '-t', String((first + last) / scenes.length), ...videoEncoding, path]);
      humanParts.push(path);
    }
    await joinClips(humanParts, humanClip);
    if (brolls.length) {
      const productParts = [];
      for (const [index, asset] of brolls.entries()) {
        const product = await productionSource(dir, asset.src, 'broll-input-' + index, options);
        const path = join(dir, 'broll-part-' + index + '.mp4');
        await ffmpeg(['-stream_loop', '-1', ...input(product), '-vf', videoFilter, '-t', String(middle / brolls.length), ...videoEncoding, path]);
        productParts.push(path);
      }
      await joinClips(productParts, brollClip);
    }
    const filter = brolls.length
      ? `[0:v]split=2[h1][h2];[h1]trim=duration=${first},setpts=PTS-STARTPTS[a];[h2]trim=start=${first},setpts=PTS-STARTPTS[c];[a][1:v][c]concat=n=3:v=1:a=0[v];[2:a]apad[audio]`
      : '[0:v]null[v];[1:a]apad[audio]';
    await ffmpeg([...input(humanClip), ...(brolls.length ? input(brollClip) : []), ...input(audio),
      '-filter_complex', filter,
      '-map', '[v]', '-map', '[audio]', '-t', String(duration), '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '24000', '-movflags', '+faststart', join(dir, 'final.tmp.mp4')]);
    await rename(join(dir, 'final.tmp.mp4'), output);
  }
  const humanRef = { source:'project', projectId:options.projectId, id:options.assetId + '-human', type:'video', name:'数字人口播片段' };
  const brollRef = { source:'project', projectId:options.projectId, id:options.assetId + '-broll', type:'video', name:brolls[0]?.name || '产品空镜' };
  const segments = brolls.length ? [[humanRef, first, '口播开场'], [brollRef, middle, '产品空镜'], [humanRef, last, '口播收尾']] : [[humanRef, duration, '数字人口播']];
  let start = 0;
  const items = segments.map(([ref, seconds, name], index) => {
    const item = { clipId: options.assetId + '-clip-' + index, key:JSON.stringify([ref.source, ref.projectId || '', ref.id]), ref,
      type:'video', name, duration:seconds, start, end:start + seconds };
    start += seconds;
    return item;
  });
  return { file:'final.mp4', humanFile:'human.mp4', ...(brolls.length && { brollFile:'broll.mp4' }), duration,
    timeline:{ version:1, items }, audioCheck:{ passed:true, mode:'mock', label:'mock / 规则自检',
      description:'仅检查本地音轨可解码及非空；语音质量、口型与音色还原待真实接口验证。' },
    mode:'mock', label:'本地 FFmpeg mock · 静态数字人' + (brolls.length ? ' + 产品空镜' : '') };
}
