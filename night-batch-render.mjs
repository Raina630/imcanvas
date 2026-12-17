import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { access, rename, rm, writeFile } from 'node:fs/promises';

import { generateShotFrame, primaryReference } from './night-batch-frame.mjs';
import { imagePath } from './night-batch-plan.mjs';

const run = promisify(execFile);
const angleRules = [
  [/座舱|座椅|内饰|车内|驾驶舱|方向盘|中控|后排/u, 'interior'],
  [/车侧|侧面|侧身|轮毂/u, 'side'],
  [/车灯|大灯|前脸|细节|特写/u, 'exterior']
];
export function legacyReferenceImages(script) {
  const model = /LS\s*9/iu.test(script.shots.map(shot => shot.description).join(' ')) ? 'ls9' : 'ls8';
  return script.shots.map(shot => {
    const direction = [shot.description, shot.framing, shot.lighting, shot.camera, shot.prompt].filter(Boolean).join(' ');
    const angle = angleRules.find(([pattern]) => pattern.test(direction))?.[1] || 'hero';
    const availableAngle = model === 'ls9' && angle !== 'interior' ? 'hero' : angle;
    return 'assets/covers-real/' + model + '-' + availableAngle + '.jpg';
  });
}
async function render(args, timeout = 300000) {
  await run('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', ...args], { timeout });
}

export async function renderBoards(dir, script, index, { boardMode = 'reference', ...provider } = {}) {
  // The local preview uses the same vehicle reference photography as the canvas.
  const fallbackImages = legacyReferenceImages(script);
  for (const [i, shot] of script.shots.entries()) {
    const board = join(dir, `board-${index}-${i}.jpg`);
    if (await access(board).then(() => true, () => false)) continue;
    const selected = (shot.assetIds || []).map(id => script.assets.find(asset => asset.id === id)).filter(Boolean);
    const visual = primaryReference(shot, selected);
    let generated;
    try {
      let source;
      if (boardMode === 'ai') {
        const { src } = await generateShotFrame(dir, script, shot, selected, provider);
        const comma = src.indexOf(',');
        const extension = src.slice(11, src.indexOf(';'));
        generated = join(dir, `frame-${index}-${i}.${extension}`);
        await writeFile(generated, Buffer.from(src.slice(comma + 1), 'base64'));
        source = generated;
      } else if (visual) source = await imagePath(dir, visual.src, provider.batchId);
      else source = fileURLToPath(new URL(fallbackImages[i], import.meta.url));
      const demuxer = { '.png': 'png_pipe', '.webp': 'webp_pipe' }[extname(source).toLowerCase()] || 'jpeg_pipe';
      const temp = board + '.tmp.jpg';
      await render(['-protocol_whitelist', 'file', '-f', demuxer, '-i', source,
        '-vf', 'scale=960:540:force_original_aspect_ratio=increase,crop=960:540,setsar=1',
        '-frames:v', '1', '-map_metadata', '-1', '-pix_fmt', 'yuvj420p', '-q:v', '3', temp]);
      await rename(temp, board);
    } finally {
      if (generated) await rm(generated, { force: true });
    }
  }
}

function subtitleTime(seconds) {
  return new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23).replace('.', ',');
}

export async function renderVideo(dir, script, index) {
  if (Array.isArray(script.assets)) return renderReviewedVideo(dir, script, index);

  const shots = script.shots;
  const captions = shots.map((shot, i) => [
    String(i + 1), subtitleTime(shot.start) + ' --> ' + subtitleTime(shot.end),
    shot.description.replace(/[\r\n]+/gu, ' ').replace(/[<>]/gu, '')
  ].join('\n')).join('\n\n');
  const subtitles = join(dir, 'captions-' + index + '.srt');
  await writeFile(subtitles, captions + '\n');
  const duration = shots.at(-1).end;
  const output = join(dir, 'video-' + index + '.mp4');
  const temporary = join(dir, 'rendering-' + index + '.mp4');
  // Each image starts on its approved framing and slowly pushes in until the next cut.
  const framesPerShot = 24 * duration / shots.length;
  const motion = `zoompan=z='1+0.035*mod(on,${framesPerShot})/${framesPerShot}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=${framesPerShot}:s=960x540:fps=24`;
  await render(['-framerate', '1', '-start_number', '0', '-i', join(dir, `board-${index}-%d.jpg`),
    '-f', 'srt', '-i', subtitles, '-map', '0:v', '-map', '1:s', '-vf', motion, '-t', String(duration),
    '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:s', 'mov_text', '-metadata:s:s:0', 'language=zho',
    '-disposition:s:0', 'default', '-movflags', '+faststart', temporary], Math.max(300000, duration * 2000));
  await rename(temporary, output);
}

async function renderVoice(dir, key, shot) {
  const wav = join(dir, 'voice-' + key + '.wav');
  const output = ['-t', String(shot.duration), '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le', wav];
  if (!shot.dialogue) {
    await render(['-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono', ...output]);
    return;
  }
  const textFile = join(dir, 'speech-' + key + '.txt');
  const spoken = join(dir, 'speech-' + key + (process.platform === 'darwin' ? '.aiff' : '.wav'));
  try {
    await writeFile(textFile, shot.dialogue);
    if (process.platform === 'darwin') {
      await run('say', ['-v', 'Tingting', '-o', spoken, '-f', textFile], { timeout: 120000 });
    } else {
      const args = ['-v', 'zh', '-f', textFile, '-w', spoken];
      try { await run('espeak-ng', args, { timeout: 120000 }); }
      catch (error) {
        if (error.code !== 'ENOENT') throw error;
        await run('espeak', args, { timeout: 120000 });
      }
    }
    const probe = await run('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=duration',
      '-of', 'csv=p=0', spoken]);
    const seconds = Number(probe.stdout.trim());
    if (!(seconds > 0)) throw Error('Empty voice output');
    const tempo = Math.max(1, seconds / shot.duration);
    await render(['-i', spoken, '-af', 'atempo=' + tempo.toFixed(4) + ',apad', ...output]);
  } catch (error) {
    error.userMessage = '镜头配音生成失败，请检查系统的中文语音服务和 FFmpeg 后重试。';
    throw error;
  } finally {
    await Promise.all([textFile, spoken].map(path => rm(path, { force: true })));
  }
}

function cameraMotion(shot, frames) {
  const direction = [shot.camera, shot.prompt].filter(Boolean).join(' ');
  const progress = 'on/' + Math.max(1, frames - 1);
  const pan = /横移|平移|环绕|摇镜|向左|向右/.test(direction);
  const zoom = /固定|静止/.test(direction) ? '1'
    : pan ? '1.10' : /拉远|拉镜|后拉|远离/.test(direction) ? '1.07-0.07*' + progress : '1+0.07*' + progress;
  const x = pan ? '(iw-iw/zoom)*' + (/向左/.test(direction) ? '(1-' + progress + ')' : progress) : 'iw/2-iw/zoom/2';
  return `zoompan=z='${zoom}':x='${x}':y='ih/2-ih/zoom/2':d=${frames}:s=960x540:fps=24`;
}

async function renderReviewedVideo(dir, script, index) {
  const clips = [], voices = [], captions = [];
  for (const [j, shot] of script.shots.entries()) {
    const key = index + '-' + j;
    const clip = 'clip-' + key + '.mp4', voice = 'voice-' + key + '.wav';
    const frames = Math.max(1, Math.round(shot.end * 24) - Math.round(shot.start * 24));
    const clipPath = join(dir, clip);
    if (!await access(clipPath).then(() => true, () => false)) {
      await renderVoice(dir, key, shot);
      await render(['-i', join(dir, 'board-' + key + '.jpg'), '-i', join(dir, voice),
        '-map', '0:v:0', '-map', '1:a:0', '-vf', cameraMotion(shot, frames), '-t', String(frames / 24),
        '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '24000',
        '-movflags', '+faststart', clipPath + '.tmp.mp4'], Math.max(300000, shot.duration * 2000));
      await rename(clipPath + '.tmp.mp4', clipPath);
    }
    clips.push("file '" + clip + "'");
    voices.push("file '" + voice + "'");
    captions.push([String(j + 1), subtitleTime(shot.start) + ' --> ' + subtitleTime(shot.end),
      (shot.dialogue || shot.description).replace(/[\r\n]+/gu, ' ').replace(/[<>]/gu, '')].join('\n'));
  }
  const clipList = join(dir, 'clips-' + index + '.txt');
  const voiceList = join(dir, 'voices-' + index + '.txt');
  const subtitles = join(dir, 'captions-' + index + '.srt');
  await Promise.all([writeFile(clipList, clips.join('\n')), writeFile(voiceList, voices.join('\n')),
    writeFile(subtitles, captions.join('\n\n') + '\n')]);
  const duration = script.shots.at(-1).end;
  const temp = join(dir, 'rendering-' + index + '.mp4');
  // Concat exposes AAC priming as a video timestamp offset. Start picture and narration together.
  await render(['-f', 'concat', '-safe', '1', '-i', clipList, '-f', 'concat', '-safe', '1', '-i', voiceList,
    '-f', 'srt', '-i', subtitles, '-map', '0:v:0', '-map', '1:a:0', '-map', '2:s:0', '-c:v', 'copy',
    '-bsf:v', 'setts=pts=PTS-STARTPTS:dts=DTS-STARTPTS', '-c:a', 'aac', '-ar', '24000', '-c:s', 'mov_text', '-metadata:s:s:0', 'language=zho',
    '-disposition:s:0', 'default', '-t', String(duration), '-movflags', '+faststart', temp], Math.max(300000, duration * 2000));
  await rename(temp, join(dir, 'video-' + index + '.mp4'));
}
