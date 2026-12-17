import { parseStoryboardScript } from './im-canvas-storyboard.js';
import { DEMO_GENERATION_MS } from './im-canvas-demo-timing.js';
import { assetSourceGroup } from './im-canvas-asset-directory.js';

import { basename, compact, entities, fields, findSubjects, readFields, startsWithField } from './im-canvas-storyboard-subjects.js';

const kindNames = { character: '角色', scene: '场景', prop: '道具' };

function candidateKind(item) {
  if (item.type === 'person' || /演员|数字人|肖像|角色|人物三视图/u.test(item.name)) return 'character';
  if (/场景|场地|环境|道路|街道|车库|日出|城市|广场|展厅|公路|门店|湖畔|海边|办公室|室内/u.test(item.name)) return 'scene';
  return 'prop';
}

export function getBatchCandidates(items = []) {
  const candidates = new Map();
  for (const item of items) {
    const isVideo = item.type === 'video';
    const src = isVideo ? item.poster : item.src;
    if (!src || !['image', 'person', 'group', 'video'].includes(item.type)) continue;
    const source = assetSourceGroup(item) === 'public' ? 'public' : 'personal';
    const id = item.key || JSON.stringify([item.source, item.projectId || '', item.id]);
    // A public file reused in a project appears in both directories.
    const key = JSON.stringify([source, id]);
    if (candidates.has(key)) continue;
    candidates.set(key, { id, name: item.name, kind: candidateKind(item), src, source,
      description: item.description || item.detail || '', tags: Array.isArray(item.aiTags) ? item.aiTags : [] });
  }
  return [...candidates.values()];
}

export function matchAsset(asset, candidates = []) {
  const name = compact(asset.name);
  if (!name || asset.src) return asset;
  const aliases = (entities[asset.kind] || []).find(entry => entry.split('|').some(alias => compact(alias) === name));
  const terms = aliases ? aliases.split('|').map(compact) : [name];
  let best, bestScore = 0;
  for (const item of candidates) {
    if (item.source !== 'public') continue;
    const title = compact(basename(item.name));
    const tags = (item.tags || []).map(compact);
    const score = terms.reduce((highest, term) => Math.max(highest, title === term ? 10 :
      title.includes(term) ? 7 : tags.includes(term) ? 5 : 0), 0);
    if (!score) continue;
    if (asset.kind === 'character' && item.kind !== 'character' && !terms.includes(title)) continue;
    const ranked = score + (item.kind === asset.kind ? 1 : 0);
    if (ranked > bestScore) { bestScore = ranked; best = item; }
  }
  return best ? { ...asset, src: best.src, source: best.source, candidateId: best.id } : asset;
}

export function composeShotPrompt(shot, script) {
  const referenced = (script.assets || []).filter(asset => shot.assetIds?.includes(asset.id));
  const subjects = referenced.map(asset => {
    const detail = asset.description && !shot.description?.includes(asset.description) ? '，' + asset.description : '';
    return kindNames[asset.kind] + '「' + asset.name + '」' + detail;
  });
  return [script.style, shot.description, ...subjects,
    ...[['景别', shot.framing], ['光影', shot.lighting], ['运镜', shot.camera], ['对白 / 旁白', shot.dialogue], ['音效', shot.sound]]
      .filter(([, value]) => value).map(([label, value]) => label + '：' + value)].filter(Boolean).join('\n');
}

function planShots(text) {
  const explicit = /^\s*(?:#{1,6}\s*)?(?:(?:分镜|镜头|镜|shot)\s*[#＃]?\s*[\d一二三四五六七八九十]+|第[\d一二三四五六七八九十]+镜|\d+[.)、）])/imu.test(text);
  // The storyboard parser already preserves multiline notes under numbered shot headings.
  // For unnumbered notes, keep production fields with the preceding picture description.
  let source = text;
  if (!explicit) {
    const shots = [];
    for (const raw of text.split(/\r\n?|\n/u)) {
      const line = raw.trim();
      if (!line) continue;
      if (shots.length && startsWithField.test(line) && !/^画面(?:描述)?\s*[:：]/u.test(line)) {
        shots[shots.length - 1] += ' | ' + line;
      } else if (line.search(fields) >= 0) shots.push(line);
      else shots.push(...line.split(/(?<=[。！？!?][”」]?)\s*(?=[^”」\s])/u));
    }
    source = shots.join('\n');
  }
  return parseStoryboardScript(source);
}

const mockCharacters = ['assets/digital-humans/previews/沉稳绅士.png', 'assets/digital-humans/previews/都会轻熟.png', 'assets/digital-humans/previews/元气校园.png'];

function defaultAssetDescription({ kind, name }, style, clause = '') {
  const tone = style ? '，风格与「' + style.replace(/[，。,.].*$/u, '') + '」保持一致' : '';
  const base = kind === 'character' ? '人物形象清晰，服装与造型在各镜头保持连贯'
    : kind === 'scene' ? '空间层次分明，光线与氛围统一' : '外观与材质细节清晰，保持品牌调性';
  const usage = clause && clause.length > name.length + 4 ? '。出场：' + clause : '';
  return base + tone + usage;
}

export function buildNightBatchPlan({ id, name, text }, candidates = []) {
  if (typeof text !== 'string' || !text.trim()) throw Error('请填写脚本正文。');
  const styleMatch = /^\s*(?:全局风格|视觉风格|风格)\s*[:：]\s*(.+)$/mu.exec(text);
  const body = styleMatch ? text.replace(styleMatch[0], '').trim() : text.trim();
  const parts = planShots(body);
  if (!parts.length) throw Error('请在「' + name + '」中填写镜头内容。');
  const script = { id, name, text, style: styleMatch?.[1].trim() || '写实商业摄影，保持主体造型与色调连贯。', shots: [], assets: [] };
  const publicCandidates = candidates.filter(item => item.source === 'public');
  const unique = new Map();
  for (const [index, part] of parts.entries()) {
    const meta = readFields(part.description);
    const durationHint = /[（(]\s*(\d+(?:\.\d+)?)\s*(?:秒|s)\s*[)）][:：]?/iu.exec(meta.description);
    const picture = durationHint ? meta.description.replace(durationHint[0], '').trim() : meta.description;
    const description = picture || [meta.character, meta.scene, meta.prop, meta.dialogue].filter(Boolean).join('，') || part.description;
    const duration = Number.parseFloat(meta.duration || durationHint?.[1]);
    const shot = { id: 'shot-' + (index + 1), number: index + 1, description,
      duration: Number.isFinite(duration) && duration > 0 ? duration : 3,
      framing: meta.framing || description.match(/大远景|远景|全景|中近景|中景|近景|特写/u)?.[0] || (index === 0 ? '全景' : '中景'),
      lighting: meta.lighting || (/夜|暗|地下|霓虹/u.test(description) ? '低照度，保留环境光与主体轮廓' : /夕阳|日落|黄昏/u.test(description) ? '暖色斜侧光' : '柔和自然光'),
      dialogue: meta.dialogue || description.match(/[“「]([^”」]+)[”」]/u)?.[1] || '',
      sound: meta.sound || (/街道|公路|行驶/u.test(description) ? '道路环境声' : '现场环境声'),
      camera: meta.camera || description.match(/平移|跟拍|推近|摇镜|固定镜头|航拍|俯拍/u)?.[0] || (index === 0 ? '缓慢推进' : '固定镜头'), assetIds: [], prompt: '' };
    const subjects = findSubjects(shot.description, meta, publicCandidates);
    if (!subjects.length) subjects.push({ kind: 'scene', name: '镜头 ' + shot.number + ' 场景' });
    for (const subject of subjects) {
      const key = subject.kind + ':' + compact(subject.name);
      let asset = unique.get(key);
      if (!asset) {
        const clause = description.split(/[。！？；，,\n]/u).find(part => compact(part).includes(compact(subject.name)));
        asset = matchAsset({ ...subject, id: 'asset-' + (unique.size + 1), description: defaultAssetDescription(subject, script.style, clause?.trim()), source: '', src: '' }, publicCandidates);
        unique.set(key, asset);
        script.assets.push(asset);
      }
      shot.assetIds.push(asset.id);
    }
    shot.prompt = meta.prompt || '';
    shot.motionPrompt = '';
    shot.promptModel = 'GVLM 3.1';
    shot.synthesisMode = 'smart';
    script.shots.push(shot);
  }
  // Prototype: characters without a library match get a mock character style automatically.
  script.assets.filter(asset => asset.kind === 'character' && !asset.src).forEach((asset, i) => {
    asset.src = mockCharacters[i % mockCharacters.length]; asset.source = 'public'; asset.candidateId = '';
  });
  return script;
}

const bundledImage = /^assets\/(?!.*(?:\.\.|[:?#\\]))[^\0]+\.(?:jpe?g|webp|png)$/iu;
const encodedJpeg = /^data:image\/jpeg;base64,[A-Za-z\d+/=]+$/u;

async function durableSrc(source) {
  if (bundledImage.test(source) || (source.length < 420000 && encodedJpeg.test(source))) return source;
  // Uploaded files, generated media and prior batch output must survive closing the editor.
  const img = new Image();
  img.src = source;
  try {
    await img.decode();
    const scale = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } catch { throw Error('无法读取参考图，请重新选择素材或上传图片。'); }
}

export async function applyNightBatchCandidate(asset, candidate) {
  return { ...asset, candidateId: candidate.id, source: candidate.source, src: await durableSrc(candidate.src) };
}

export async function uploadNightBatchAsset(asset, file) {
  if (!file || !file.size) throw Error('请选择有效的图片文件。');
  const src = URL.createObjectURL(file);
  try { return { ...asset, source: 'upload', candidateId: '', src: await durableSrc(src) }; }
  finally { URL.revokeObjectURL(src); }
}

export async function generateNightBatchAsset(asset, style, signal) {
  // Reference generation is a local preview in this prototype.
  await new Promise((resolve,reject) => {
    if (signal?.aborted) { reject(new DOMException('Aborted','AbortError')); return; }
    const abort = () => { clearTimeout(timer); reject(new DOMException('Aborted','AbortError')); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort',abort); resolve(); }, DEMO_GENERATION_MS);
    signal?.addEventListener('abort',abort,{once:true});
  });
  const src = asset.kind === 'character' ? 'assets/digital-humans/previews/沉稳绅士.png' :
    asset.kind === 'scene' ? 'assets/prompt-covers/architectural-light.jpg' : 'assets/covers-real/ls8-exterior.jpg';
  return { ...asset, src, source:'generated', candidateId:'' };
}

export async function prepareNightBatchScripts(scripts, editingId) {
  const images = new Map();
  const result = [];
  const savedMedia = editingId && 'api/night-batches/' + editingId + '/';
  for (const script of scripts) {
    const assets = [];
    for (const asset of script.assets) {
      if (!asset.src) throw Error('请为「' + script.name + '」的「' + asset.name + '」选择或生成素材。');
      if (savedMedia && asset.src.startsWith(savedMedia) &&
          /^(?:asset-\d+-\d+\.(?:jpg|png|webp)|board-\d+-\d+\.jpg)$/.test(asset.src.slice(savedMedia.length))) {
        assets.push(asset);
        continue;
      }
      if (!images.has(asset.src)) images.set(asset.src, await durableSrc(asset.src));
      assets.push({ ...asset, src: images.get(asset.src) });
    }
    result.push({ ...script, assets });
  }
  return result;
}
