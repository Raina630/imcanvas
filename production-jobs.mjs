import { taskDrawCount, drawIndexOf, expandDraws } from './im-canvas-production-draws.js';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { access, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { collectApprovedScripts, isScriptApproved } from './im-canvas-production-workflow.js';
import { validateOralRow, oralAssetItems } from './im-canvas-production-assets.js';
import { productionSource, validateProductionMedia } from './production-render.mjs';
import { copyLS9Cover, createProductionProviders, usesLS9Cover } from './production-providers.mjs';
import { inspectMixcut, mixcutConfigInput, mixcutTerminal, planMixcutScriptGroups } from './production-mixcut.mjs';
import { mixcutCombinationSignature, mixcutOverlap, parseMixcutShots } from './im-canvas-mixcut-plan.js';
import { uploadedMixcutTemplate } from './im-canvas-mixcut-templates.js';

const clone = value => JSON.parse(JSON.stringify(value));
const run = promisify(execFile);
const fail = (code, message) => Object.assign(Error(message), { statusCode:code });
const digest = value => createHash('sha256').update(value).digest('hex');
const sorted = value => Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().filter(key => value[key] !== undefined).map(key => [key, sorted(value[key])])) : value;
const canonical = value => JSON.stringify(sorted(value));
const identifier = value => typeof value === 'string' && value.trim() && value.length <= 300;
const keyFor = (owner, project, schedule, kind = 'oral') => digest(canonical(kind === 'oral' ? [owner, project, schedule] : [owner, project, schedule, kind]));
const mediaURL = (job, row, file) => '/IM_Canvas/api/production-jobs/' + job.id + '/' + row.id + '/' + file;

function configInput(input = {}) {
  if (input.kind === 'mixcut') return mixcutConfigInput(input);
  if (input.kind && input.kind !== 'oral') throw fail(400, '不支持此任务类型。');
  if (!identifier(input.projectId) || !identifier(input.scheduleId)) throw fail(400, '缺少当前项目或任务标识。');
  if (!['separate', 'combined'].includes(input.strategy)) throw fail(400, '未知音视频生成策略。');
  if (!Array.isArray(input.nodes) || !Array.isArray(input.rows) || input.rows.length > 200 || input.nodes.length > 3000) throw fail(400, '口播任务数据格式无效。');
  const nodes = input.nodes.filter(node => node?.id === input.scheduleId || node?.production?.scheduleId === input.scheduleId);
  const control = nodes.find(node => node.id === input.scheduleId && node.production?.role === 'schedule');
  if (!control) throw fail(400, '当前每日任务不存在。');
  if (control.locked) throw fail(403, '当前任务已锁定。');
  try { taskDrawCount(nodes, input.scheduleId); } catch (error) { throw fail(400, error.message); }
  const rows = clone(input.rows).sort((a, b) => String(a.scriptId).localeCompare(String(b.scriptId)));
  if (new Set(rows.map(row => row.scriptId)).size !== rows.length) throw fail(400, '同一脚本只能配置一行资产。');
  return clone({ projectId:input.projectId, scheduleId:input.scheduleId, nodes, rows, strategy:input.strategy, keyframeReview:Boolean(input.keyframeReview) });
}

function inspect(config, selectedIds) {
  const approved = collectApprovedScripts(config.nodes).filter(entry => entry.scheduleId === config.scheduleId && entry.task.contentType === '数字人口播');
  const scripts = new Map(approved.map(entry => [entry.script.id, entry]));
  const selected = selectedIds ? new Set(selectedIds) : new Set(config.rows.map(row => row.scriptId));
  const rows = config.rows.filter(row => selected.has(row.scriptId));
  const issues = [];
  if (selected.size !== rows.length) issues.push({ scriptId:'', issues:['选择的脚本已不存在，请刷新任务。'] });
  for (const row of rows) {
    const entry = scripts.get(row.scriptId);
    const errors = [];
    if (!entry) errors.push('脚本需通过当前版本自检并经人工确认。');
    else if (row.scriptRevision !== entry.script.revision || row.taskId !== entry.task.id) errors.push('脚本版本或所属任务已变化，请重新准备。');
    if (!Number.isSafeInteger(row.configRevision) || row.configRevision < 1) errors.push('资产配置版本无效。');
    const source = config.nodes.find(node => node.production?.scriptId === row.scriptId);
    if (source?.locked) errors.push('当前脚本已锁定。');
    errors.push(...validateOralRow(row, config.strategy));
    if (errors.length) issues.push({ scriptId:row.scriptId, issues:errors });
  }
  return { rows, scripts, issues };
}

function refresh(job) {
  const rows = job.rows;
  job.updatedAt = new Date(Math.max(Date.now(), (Date.parse(job.updatedAt) || 0) + 1)).toISOString();
  job.revision = (job.revision || 0) + 1;
  job.progress = rows.length ? Math.round(rows.reduce((sum, row) => sum + row.progress, 0) / rows.length) : 0;
  job.status = rows.every(row => row.status === 'completed') ? 'completed'
    : rows.every(row => row.status === 'failed') ? 'failed'
    : rows.some(row => ['preparing', 'rendering'].includes(row.status)) ? 'running'
    : rows.some(row => row.status === 'queued') ? 'queued'
    : rows.some(row => row.status === 'awaiting-keyframes') ? 'awaiting-keyframes' : 'partial';
}

/** Durable per-owner queue. Submission freezes business data; providers receive only that snapshot. */
export async function openProductionJobs({ root, providers: overrides = {}, now = Date.now } = {}) {
  if (!root) throw Error('口播任务服务需要持久化目录。');
  root = resolve(root);
  await mkdir(root, { recursive:true });
  root = await realpath(root);
  const file = join(root, 'production-jobs.json');
  let state;
  try { state = JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; state = { version:1, jobs:[], configs:{} }; }
  if (state.version !== 1 || !Array.isArray(state.jobs) || !state.configs) throw Error('口播任务存储格式无效。');
  state.assets ||= [];
  state.mixcutPlans ||= {};
  const providers = createProductionProviders(overrides);
  let chain = Promise.resolve(), ticking = false;
  const at = () => new Date(now()).toISOString();
  async function save() {
    const temporary = file + '.' + randomUUID() + '.tmp';
    await writeFile(temporary, JSON.stringify(state));
    await rename(temporary, file);
  }
  function transaction(work) {
    const promise = chain.then(async () => { const output = await work(); await save(); return clone(output); });
    chain = promise.catch(() => {});
    return promise;
  }
  const own = (owner, id) => {
    const job = state.jobs.find(item => item.id === id && item.owner === owner);
    if (!job) throw fail(404, '口播任务不存在。');
    return job;
  };
  const rowFor = (job, id) => {
    const row = job.rows.find(item => item.id === id || (job.kind === 'mixcut' ? item.variantId === id : item.scriptId === id));
    if (!row) throw fail(404, '口播任务条目不存在。');
    return row;
  };
  const external = job => { const copy = clone(job); copy.kind ||= 'oral'; delete copy.owner; return copy; };
  const rowDir = (job, row) => join(root, job.id, row.id);
  const media = (owner, id, rowId, name) => {
    const job = own(owner, id), row = rowFor(job, rowId);
    if (job.kind === 'mixcut' && !['final.mp4', 'cover.jpg', 'cover.png'].includes(name)) throw fail(404, '混剪媒体不存在。');
    if (!['keyframe.jpg', 'final.mp4', 'human.mp4', 'broll.mp4', 'cover.jpg', 'cover.png'].includes(name)) throw fail(404, '媒体不存在。');
    if ((name === 'cover.jpg' || name === 'cover.png') && row.cover?.file !== name) throw fail(404, '封面尚未生成。');
    if (name === 'keyframe.jpg' ? !row.keyframe : !row.result) throw fail(404, '媒体尚未生成。');
    return join(rowDir(job, row), name);
  };
  const coverInfo = (job, row, file, mode) => ({
    file, mode, src:mediaURL(job, row, file) + '?v=' + randomUUID(), generatedAt:at(),
  });
  async function frameCover(job, row, regenerate = false) {
    const destination = join(rowDir(job, row), 'cover.jpg');
    const video = join(rowDir(job, row), 'final.mp4');
    let frameTime = 0;
    const temporary = join(rowDir(job, row), 'cover-' + randomUUID() + '.tmp.jpg');
    try {
      if (regenerate) {
        const probe = await run('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov', '-i', video,
          '-show_entries', 'format=duration', '-of', 'json'], { timeout:30000, maxBuffer:1024 * 1024 });
        const duration = Number(JSON.parse(probe.stdout).format?.duration);
        if (duration > .1) frameTime = Math.min(((row.cover?.frameTime || 0) + duration / 5) % duration, duration - .1);
      }
      await run('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-protocol_whitelist', 'file',
        '-f', 'mov', '-i', video, '-ss', String(frameTime), '-frames:v', '1', '-q:v', '2', temporary],
        { timeout:30000, maxBuffer:1024 * 1024 });
      await validateProductionMedia(temporary, 'image');
      await rename(temporary, destination);
    } catch { throw fail(409, '封面生成失败，请重试。'); }
    finally { await rm(temporary, { force:true }); }
    return { ...coverInfo(job, row, 'cover.jpg', 'frame'), frameTime };
  }
  const assetMedia = (owner, id, name) => {
    const asset = state.assets.find(item => item.owner === owner && item.id === id && item.file === name);
    if (!asset) throw fail(404, '上传素材不存在。');
    return join(root, 'uploads', asset.id, asset.file);
  };
  async function upload(owner, input = {}) {
    if (!['human', 'scene', 'prop', 'broll', 'oral-template', 'mixcut-template'].includes(input.kind)) throw fail(400, '不支持此素材类型。');
    const match = /^data:(image\/(?:png|jpeg|webp)|video\/(?:mp4|webm));base64,([A-Za-z0-9+/=\r\n]+)$/.exec(input.src || '');
    if (!match || (input.kind === 'broll' ? !match[1].startsWith('video/') : !match[1].startsWith('image/'))) throw fail(400, '请选择正确类型的图片或视频。');
    const bytes = Buffer.from(match[2], 'base64');
    if (!bytes.length || bytes.length > 12 * 1024 * 1024) throw fail(413, '本地素材须不超过 12 MB。');
    const id = 'asset-' + digest(owner + ':' + input.kind + ':' + digest(bytes)).slice(0, 32);
    const extension = match[1].endsWith('jpeg') ? 'jpg' : match[1].split('/')[1];
    const name = String(input.name || '上传素材').slice(0, 240);
    return transaction(async () => {
      const existing = state.assets.find(item => item.id === id && item.owner === owner);
      if (existing) { const result = clone(existing); delete result.owner; return result; }
      const dir = join(root, 'uploads', id);
      await mkdir(dir, { recursive:true });
      const filename = 'file.' + extension;
      await writeFile(join(dir, filename + '.tmp'), bytes);
      await rename(join(dir, filename + '.tmp'), join(dir, filename));
      const type = input.kind === 'broll' ? 'video' : 'image';
      const asset = { id, owner, kind:input.kind, name, status:'uploaded', ignored:false, file:filename,
        src:'/IM_Canvas/api/production-jobs/assets/' + id + '/' + filename,
        ref:{ source:'production-upload', id, type, name } };
      state.assets.push(asset);
      const result = clone(asset); delete result.owner; return result;
    });
  }
  async function resolveOwnMedia(owner, value) {
    const [, , id, rowId, name, ...rest] = value.split('/');
    if (rest.length) throw fail(400, '无效媒体地址。');
    const candidate = await realpath(id === 'assets' ? assetMedia(owner, rowId, name) : media(owner, id, rowId, name));
    const rel = relative(root, candidate);
    if (rel.startsWith('..' + sep) || rel === '..') throw fail(400, '无效媒体地址。');
    return candidate;
  }
  async function probeOwnedBroll(owner, assetId) {
    const uploaded = state.assets.find(item => item.owner === owner && item.id === assetId && item.kind === 'broll');
    if (!uploaded) throw fail(404, '素材不属于当前镜头或当前用户。');
    const path = assetMedia(owner, uploaded.id, uploaded.file);
    let info;
    try {
      const probe = await run('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file', '-f', uploaded.file.endsWith('.webm') ? 'matroska' : 'mov',
        '-i', path, '-show_entries', 'format=duration:stream=codec_type,duration', '-of', 'json'], { timeout:30000, maxBuffer:1024 * 1024 });
      info = JSON.parse(probe.stdout);
    } catch { throw fail(400, '所选文件无法读取为有效视频。'); }
    const duration = Number(info.format?.duration) || Math.max(0, ...(info.streams || []).map(stream => Number(stream.duration) || 0));
    if (!info.streams?.some(stream => stream.codec_type === 'video') || !Number.isFinite(duration) || duration <= 0) throw fail(400, '文件不含可用视频画面或时长。');
    return { assetId:uploaded.id, name:uploaded.name, src:uploaded.src, duration,
      contentFingerprint:'sha256:' + digest(await readFile(path)), metadata:{ name:uploaded.name, source:'production-upload' } };
  }
  // A restart never loses the frozen snapshot or a completed item. Output filenames
  // are deterministic, allowing the local renderer to reuse an already written MP4.
  let recovered = false;
  for (const job of state.jobs) {
    if (job.notification?.status === 'sending') { job.notification.status = 'pending'; recovered = true; }
    for (const row of job.rows) {
      if (['preparing', 'rendering'].includes(row.status)) { row.status = 'queued'; row.progress = 0; recovered = true; }
      if (row.notification?.status === 'sending') { row.notification.status = 'pending'; recovered = true; }
    }
    if (mixcutTerminal(job) && !job.notification) { job.notification = { status:'pending', attempts:0 }; recovered = true; }
    refresh(job);
  }
  if (recovered) await save();

  async function sync(owner, input) {
    const config = configInput(input);
    return transaction(() => {
      const key = keyFor(owner, config.projectId, config.scheduleId, config.kind);
      const current = state.configs[key];
      if (config.kind === 'mixcut' && config.template?.kind === 'mixcut-template') {
        const asset = state.assets.find(item => item.owner === owner && item.id === config.templateId && item.kind === 'mixcut-template');
        if (!asset || canonical(config.template) !== canonical(uploadedMixcutTemplate(asset))) throw fail(404, '上传模板不存在，请重新上传。');
      }
      // Only an explicit generation request may renew the assets the user just
      // reviewed. Background sync and stale tokens keep their existing gates.
      if (input.rebaseToken && input.rebaseToken !== current?.token) throw fail(409, '资产配置已再次变化，请重新确认后生成。');
      if (input.restoreScripts && !input.rebaseToken) throw fail(409, '恢复脚本需要当前任务版本。');
      const mixcutRebase = config.kind === 'mixcut' && Boolean(input.rebaseToken);
      if (mixcutRebase) {
        const control = config.nodes.find(node => node.id === config.scheduleId);
        const previousControl = current.config.nodes.find(node => node.id === config.scheduleId);
        const taskScope = node => canonical([node?.production?.date, node?.production?.dailyRowId,
          node?.production?.sourceUrl, node?.production?.rows?.map(row => [row.id, row.date])]);
        if (taskScope(control) !== taskScope(previousControl)) throw fail(409, '当前任务所属排期已变化，请重新确认。');
        if (config.nodes.some(node => node.production?.role === 'script' && (!isScriptApproved(node) ||
          !(control.production.rows || []).some(row => row.id === node.production.task?.sourceRowId))) || inspectMixcut(config).issues.length)
          throw fail(409, '恢复混剪版本前，请自检并确认当前任务的全部脚本。');
      }
      const versions = clone(state.configs[key]?.versions || { scripts:{}, rows:{} });
      const scriptRevisions = {};
      for (const node of config.nodes.filter(node => node.production?.role === 'script')) {
        const p = node.production, id = p.scriptId;
        const fingerprint = digest(canonical([node.content || '', p.task]));
        const previous = versions.scripts[id];
        if (previous && (p.revision < previous.revision || p.revision === previous.revision && fingerprint !== previous.fingerprint)) {
          if (!input.restoreScripts || !isScriptApproved(node)) {
            throw Object.assign(fail(409, '脚本版本早于服务端记录，请刷新当前任务。'),
              { conflict: { kind:config.kind === 'mixcut' ? 'mixcut-scripts' : 'oral-scripts', configToken:current.token } });
          }
          const revision = previous.revision + 1;
          for (const row of (config.rows || []).filter(row => row.scriptId === id)) {
            if (row.scriptRevision !== p.revision) throw fail(409, '脚本与资产版本不一致，请重新准备。');
            if (row.audio?.scriptRevision === p.revision) row.audio.scriptRevision = revision;
            if (row.audio?.check?.inputRevision === p.revision) row.audio.check.inputRevision = revision;
            row.scriptRevision = revision;
          }
          if (config.kind === 'mixcut') {
            if (config.scriptId === id) config.scriptRevision = revision;
            for (const group of config.scriptGroups || []) if (group.scriptId === id) group.scriptRevision = revision;
          }
          p.revision = revision;
          p.approvedRevision = revision;
          p.check.inputRevision = revision;
          scriptRevisions[id] = revision;
        }
        versions.scripts[id] = { revision:p.revision, fingerprint };
      }
      for (const row of config.rows || []) {
        const fingerprint = digest(canonical([row.taskId, row.scriptRevision, row.humanId, row.voiceId, row.assets, row.audio]));
        const previous = versions.rows[row.scriptId];
        if (previous && (row.configRevision < previous.revision || row.configRevision === previous.revision && fingerprint !== previous.fingerprint)) {
          if (!input.rebaseToken) throw Object.assign(fail(409, '资产配置版本早于服务端记录，请刷新当前任务。'),
            { conflict: { kind:'oral-assets', configToken:current.token } });
          row.configRevision = previous.revision + 1;
          delete row.confirmedRevision;
          delete row.confirmedAt;
        }
        versions.rows[row.scriptId] = { revision:row.configRevision, fingerprint };
      }
      if (config.kind === 'mixcut') {
        const fingerprint = digest(canonical({ ...config, nodes:undefined, configRevision:undefined,
          template:undefined, templateVersion:undefined }));
        const previous = versions.rows[config.scriptId];
        if (previous && (config.configRevision < previous.revision || config.configRevision === previous.revision && fingerprint !== previous.fingerprint)) {
          if (!mixcutRebase) throw Object.assign(fail(409, '混剪配置版本早于服务端记录，请刷新当前任务。'),
            { conflict: { kind:'mixcut-config', configToken:current.token } });
          config.configRevision = previous.revision + 1;
        }
        versions.rows[config.scriptId] = { revision:config.configRevision, fingerprint };
      }
      const token = digest(canonical(config));
      state.configs[key] = { token, config, versions, at:at() };
      return { configToken:token, ...(input.rebaseToken && !mixcutRebase && { configRevisions:Object.fromEntries(config.rows.map(row => [row.scriptId, row.configRevision])) }),
        ...(mixcutRebase && { configRevision:config.configRevision }),
        ...((Object.keys(scriptRevisions).length || mixcutRebase) && { scriptRevisions, resolvedConfig:config }),
        issues:config.kind === 'mixcut' ? inspectMixcut(config).issues : inspect(config).issues };
    });
  }
  async function mixcutPlan(owner, input = {}) {
    if (!identifier(input.projectId) || !identifier(input.scheduleId)) throw fail(400, '缺少当前项目或任务标识。');
    return transaction(async () => {
      const configKey = keyFor(owner, input.projectId, input.scheduleId, 'mixcut');
      const current = state.configs[configKey];
      if (!input.configToken || current?.token !== input.configToken) throw fail(409, '混剪配置已变化，请重新检索素材。');
      if (!input.preview && input.nodes && digest(canonical(mixcutConfigInput(input))) !== current.token) throw fail(409, '预检配置与当前版本不一致。');
      const config = input.preview ? mixcutConfigInput(input) : current.config;
      if (input.preview && (config.scriptId !== current.config.scriptId || config.scriptRevision !== current.config.scriptRevision ||
        canonical(config.nodes) !== canonical(current.config.nodes))) throw fail(409, '脚本已变化，请先确认文案后再调整素材。');
      const configToken = input.preview ? digest(canonical(config)) : current.token;
      const { entry, entries, issues } = inspectMixcut(config);
      if (issues.length) throw fail(409, issues.flatMap(item => item.issues).join('；'));
      const manualCandidates = {}, uploaded = new Map();
      const groups = config.scriptGroups ? entries : [entry];
      for (const group of groups) {
        const shotIds = new Set(parseMixcutShots(group.script).map(shot => shot.id));
        const candidates = {};
        for (const [shotId, assetIds] of Object.entries(group.copy?.uploadedMaterials || config.uploadedMaterials || {})) {
          if (!shotIds.has(shotId)) throw fail(400, '上传素材对应的镜头已不存在。');
          candidates[shotId] = [];
          for (const assetId of assetIds) {
            if (!uploaded.has(assetId)) uploaded.set(assetId, await probeOwnedBroll(owner, assetId));
            candidates[shotId].push(clone(uploaded.get(assetId)));
          }
        }
        manualCandidates[group.script.id] = candidates;
      }
      const plan = config.scriptGroups
        ? await planMixcutScriptGroups(entries, config, providers.planMixcut, manualCandidates)
        : await providers.planMixcut({ script:clone(entry.script), config:clone(config), manualCandidates:manualCandidates[entry.script.id] });
      const response = { ...clone(plan), configToken };
      if (!plan.ready || plan.variants?.length !== config.count) return response;
      const planToken = 'mixplan-' + randomUUID();
      state.mixcutPlans[planToken] = { owner, configKey, configToken, at:at(),
        config:clone(config), script:clone(entry.script), task:clone(entry.task), plan:clone(plan),
        ...(input.preview && { preview:true, baseConfigToken:current.token }) };
      // A bounded preflight history is enough; accepted jobs already own the snapshot.
      const old = Object.entries(state.mixcutPlans).filter(([, value]) => value.configKey === configKey);
      for (const [token] of old.slice(0, Math.max(0, old.length - 20))) delete state.mixcutPlans[token];
      return { ...response, planToken };
    });
  }
  async function replaceMixcutMaterial(owner, input = {}) {
    for (const key of ['projectId', 'scheduleId', 'planToken']) {
      if (!identifier(input[key])) throw fail(400, '请选择有效的混剪版本、镜头和素材。');
    }
    const replacements = input.replacements === undefined ? [input] : input.replacements;
    if (!Array.isArray(replacements) || !replacements.length || replacements.length > 2500 || replacements.some(item =>
      !item || ['variantId', 'shotId', 'assetId'].some(key => !identifier(item[key]))) ||
      new Set(replacements.map(item => canonical([item.variantId, item.shotId]))).size !== replacements.length) {
      throw fail(400, '请选择有效且不重复的混剪镜头和素材。');
    }
    return transaction(async () => {
      const configKey = keyFor(owner, input.projectId, input.scheduleId, 'mixcut');
      const frozen = state.mixcutPlans[input.planToken], current = state.configs[configKey];
      if (!frozen || frozen.owner !== owner || frozen.configKey !== configKey) throw fail(409, '素材计划不存在，请重新检索素材。');
      if (current?.token !== (frozen.preview ? frozen.baseConfigToken : frozen.configToken)) throw fail(409, '脚本或混剪配置已变化，请重新检索素材。');
      const { issues } = inspectMixcut(frozen.config);
      if (issues.length) throw fail(409, issues.flatMap(item => item.issues).join('；'));
      const plan = clone(frozen.plan);
      const uploads = new Map();
      for (const selection of replacements) {
        const variant = plan.variants.find(item => item.variantId === selection.variantId);
        const shot = (variant?.shots || plan.shots).find(item => item.id === selection.shotId || item.shotId === selection.shotId);
        const candidate = (variant?.candidates || plan.candidates).find(item => item.shotId === selection.shotId);
        if (!variant || !shot || !candidate) throw fail(404, '混剪版本或镜头不存在。');
        let asset = candidate.assets?.find(item => item.assetId === selection.assetId);
        if (!asset) {
          if (!uploads.has(selection.assetId)) uploads.set(selection.assetId, await probeOwnedBroll(owner, selection.assetId));
          asset = uploads.get(selection.assetId);
          candidate.assets = [...(candidate.assets || []), clone(asset)];
          candidate.candidateCount = candidate.count = candidate.assets.length;
        }
        if (asset.duration < shot.duration) throw fail(409, '所选素材短于当前镜头时长。');
        const index = variant.materials.findIndex(item => item.shotId === selection.shotId);
        if (index < 0) throw fail(404, '混剪镜头不存在。');
        variant.materials[index] = { ...clone(asset), shotId:selection.shotId, shotDuration:shot.duration };
      }
      for (const [index, variant] of plan.variants.entries()) {
        if (new Set(variant.materials.map(item => item.contentFingerprint)).size !== variant.materials.length) throw fail(409, '同一成片不能重复使用相同素材。');
        variant.signature = mixcutCombinationSignature(variant.materials);
        if (!frozen.config.scriptGroups && plan.variants.slice(0, index).some(item => item.signature === variant.signature ||
          mixcutOverlap(item.materials, variant.materials) > frozen.config.maxOverlap)) {
          throw fail(409, '所选素材与其他版本过于相似，请选择其他素材。');
        }
      }
      const planToken = 'mixplan-' + randomUUID();
      state.mixcutPlans[planToken] = { ...clone(frozen), at:at(), plan };
      delete state.mixcutPlans[input.planToken];
      const uploadedAssets = [...uploads.values()].map(clone);
      return { ...plan, configToken:frozen.configToken, planToken, ...(uploadedAssets.length && { uploadedAssets }),
        ...(uploadedAssets.length === 1 && { uploadedAsset:uploadedAssets[0] }) };
    });
  }
  async function createMixcut(owner, input = {}) {
    if (!identifier(input.projectId) || !identifier(input.scheduleId) || !identifier(input.requestId)) throw fail(400, '缺少混剪项目、任务或提交标识。');
    return transaction(async () => {
      const prior = state.jobs.find(job => job.owner === owner && job.kind === 'mixcut' && job.projectId === input.projectId &&
        job.scheduleId === input.scheduleId && job.requestId === input.requestId);
      if (prior) {
        if (prior.planToken !== input.planToken) throw fail(409, '同一提交标识不能用于不同素材计划。');
        return external(prior);
      }
      const configKey = keyFor(owner, input.projectId, input.scheduleId, 'mixcut');
      const plan = state.mixcutPlans[input.planToken];
      const current = state.configs[configKey];
      if (!plan || plan.owner !== owner || plan.configKey !== configKey) throw fail(409, '素材计划不存在，请重新检索素材。');
      if (plan.preview) throw fail(409, '请先确认修改，再重新匹配素材后生成。');
      if (!input.configToken || input.configToken !== plan.configToken || current?.token !== plan.configToken) throw fail(409, '脚本或混剪配置已变化，请重新检索素材。');
      const { issues } = inspectMixcut(current.config);
      if (issues.length) throw fail(409, issues.flatMap(item => item.issues).join('；'));
      if (!plan.plan.ready || plan.plan.variants.length !== plan.config.count) throw fail(409, '素材不足，无法创建完整批次。');
      const job = { id:'mixcut-' + randomUUID(), kind:'mixcut', owner, projectId:input.projectId, scheduleId:input.scheduleId,
        configToken:plan.configToken, planToken:input.planToken, requestId:input.requestId,
        confirmedAt:at(), createdAt:at(), updatedAt:at(), status:'queued', progress:0, mode:'mock', rows:[] };
      const entries = inspectMixcut(plan.config).entries;
      const outputs = plan.config.scriptGroups ? plan.plan.variants.map(variant => {
        const entry = entries.find(entry => entry.script.id === variant.scriptId);
        if (!entry) throw fail(409, '素材组对应的脚本已变化，请重新匹配。');
        return { ...variant, script:entry.script, task:entry.task, copy:entry.copy };
      }) : plan.plan.variants;
      const draws = taskDrawCount(plan.config.nodes, plan.config.scheduleId);
      job.rows = expandDraws(outputs, draws).map(variant => ({
        id:'variant-' + digest(canonical([job.id, variant.variantId, variant.drawIndex])).slice(0, 20), variantId:variant.variantId,
        sequence:variant.sequence, drawIndex:variant.drawIndex, scriptId:(variant.script || plan.script).id, scriptRevision:(variant.script || plan.script).revision,
        configRevision:plan.config.configRevision, executionKey:digest(canonical([job.id, variant.variantId, variant.drawIndex, variant.signature])),
        status:'queued', progress:0, attempts:0,
        snapshot:clone({ ...plan.config, nodes:undefined, scriptGroups:undefined, script:plan.script, task:plan.task,
          ...variant, ...variant.copy, copy:undefined, assetsConfirmedAt:at(), mode:'mock' }),
      }));
      // Validate every unique frozen reference before accepting the batch. No client catalog is trusted.
      const dir = rowDir(job, job.rows[0]);
      await mkdir(dir, { recursive:true });
      const sources = new Set(job.rows.flatMap(row => row.snapshot.materials.map(item => item.src)));
      for (const src of sources) {
        try { await productionSource(dir, src, 'material-check', { resolveMedia:value => resolveOwnMedia(owner, value) }); }
        catch (cause) { throw fail(409, '检索素材不可用：' + cause.message); }
      }
      state.jobs.push(job);
      return external(job);
    });
  }
  async function create(owner, input) {
    if (input.kind === 'mixcut') return createMixcut(owner, input);
    const config = configInput(input);
    const token = digest(canonical(config));
    if (input.selectedScriptIds !== undefined && (!Array.isArray(input.selectedScriptIds) || !input.selectedScriptIds.length || new Set(input.selectedScriptIds).size !== input.selectedScriptIds.length)) throw fail(400, '请选择至少一条未提交的有效脚本。');
    return transaction(async () => {
      const current = state.configs[keyFor(owner, config.projectId, config.scheduleId)];
      if (!input.configToken || current?.token !== input.configToken || token !== input.configToken) throw fail(409, '任务或资产配置已变化，请重新提交当前版本。');
      let { rows, scripts, issues } = inspect(current.config, input.selectedScriptIds);
      if (!rows.length) throw fail(400, '没有可执行的口播脚本。');
      if (issues.length) throw fail(409, issues.map(item => item.issues.join('；')).join('；'));
      // Each item has an independent execution identity, so overlapping or partial
      // submissions cannot create another successful render of the same snapshot.
      const draws = taskDrawCount(config.nodes, config.scheduleId);
      rows = expandDraws(rows, draws);
      const executionKey = row => digest(canonical([...(draws > 1 ? [row.drawIndex] : []), owner, config.projectId, config.scheduleId, config.strategy, config.keyframeReview, row.scriptId, row.scriptRevision, row.configRevision, row.taskId, row.humanId, row.voiceId, row.assets, row.audio, scripts.get(row.scriptId)?.script.body]));
      const existingRows = state.jobs.filter(job => job.owner === owner && job.projectId === config.projectId && job.scheduleId === config.scheduleId).flatMap(job => job.rows.map(row => ({ job, row })));
      const seen = new Set(existingRows.map(item => item.row.executionKey));
      const requested = rows;
      rows = rows.filter(row => !seen.has(executionKey(row)));
      if (!rows.length) return external(existingRows.find(item => requested.some(row => executionKey(row) === item.row.executionKey)).job);
      const subset = rows.map(row => [row.scriptId, row.scriptRevision, row.configRevision, row.drawIndex]);
      const submissionKey = digest(canonical([owner, config.projectId, config.scheduleId, token, subset]));
      const duplicate = state.jobs.find(job => job.owner === owner && job.submissionKey === submissionKey);
      if (duplicate) return external(duplicate);
      const job = { id:'oral-' + randomUUID(), owner, projectId:config.projectId, scheduleId:config.scheduleId,
        configToken:token, submissionKey, strategy:config.strategy, keyframeReview:config.keyframeReview,
        confirmedAt:at(), createdAt:at(), updatedAt:at(), status:'queued', progress:0, mode:'mock', rows:[] };
      job.rows = rows.map(row => {
        const entry = scripts.get(row.scriptId);
        return { id:'row-' + digest(row.scriptId + (draws > 1 ? ':draw:' + row.drawIndex : '')).slice(0, 16), scriptId:row.scriptId,
          ...(config.nodes.find(node => node.id === config.scheduleId)?.production.rows[0].drawCount !== undefined && { drawIndex:row.drawIndex }),
          scriptRevision:row.scriptRevision, configRevision:row.configRevision, executionKey:executionKey(row), status:'queued', progress:0, attempts:0,
          snapshot:{ ...clone(row), task:clone(entry.task), script:clone(entry.script),
            strategy:config.strategy, keyframeReview:config.keyframeReview, assetsConfirmedAt:at() } };
      });
      for (const row of job.rows) {
        const dir = rowDir(job, row);
        await mkdir(dir, { recursive:true });
        const options = { resolveMedia:value => resolveOwnMedia(owner, value) };
        try {
          const human = await productionSource(dir, row.snapshot.assets.human.src, 'human-input', options);
          await validateProductionMedia(human, 'human');
          for (const kind of ['scene', 'broll']) for (const [index, asset] of oralAssetItems(row.snapshot, kind).entries()) {
            const source = await productionSource(dir, asset.src, kind + '-input-' + index, options);
            await validateProductionMedia(source, kind);
          }
          if (config.strategy === 'separate') {
            const audio = await productionSource(dir, row.snapshot.audio.src, 'approved-audio', options);
            await validateProductionMedia(audio, 'audio');
          }
        } catch (cause) { throw fail(409, '素材不可用：' + cause.message); }
      }
      state.jobs.push(job);
      return external(job);
    });
  }
  async function sendNotification(jobId, rowId) {
    let payload;
    await transaction(() => {
      const job = state.jobs.find(item => item.id === jobId), row = rowFor(job, rowId);
      if (!row.result || row.notification?.status === 'sent' || row.notification?.status === 'sending') return null;
      const key = job.id + ':' + row.id + ':generated';
      row.notification = { ...row.notification, key, status:'sending', attempts:(row.notification?.attempts || 0) + 1 };
      refresh(job);
      payload = { key, jobId:job.id, rowId:row.id, projectId:job.projectId, result:clone(row.result) };
      return null;
    });
    if (!payload) return;
    try {
      const result = await providers.notify(payload);
      await transaction(() => {
        const job = state.jobs.find(item => item.id === jobId), row = rowFor(job, rowId);
        row.notification = { ...row.notification, status:'sent', sentAt:at(), receipt:result, error:undefined };
        refresh(job);
        return null;
      });
    } catch (cause) {
      await transaction(() => {
        const job = state.jobs.find(item => item.id === jobId), row = rowFor(job, rowId);
        row.notification = { ...row.notification, status:'failed', error:cause.message || '通知失败，可单独重试。' };
        refresh(job);
        return null;
      });
    }
  }
  function queueBatchNotification(job) {
    if (mixcutTerminal(job) && !job.notification) job.notification = { status:'pending', attempts:0 };
  }
  async function sendBatchNotification(jobId) {
    let payload;
    await transaction(() => {
      const job = state.jobs.find(item => item.id === jobId);
      if (!mixcutTerminal(job) || ['sent', 'sending'].includes(job.notification?.status)) return null;
      const key = job.id + ':batch:generated';
      job.notification = { ...job.notification, key, status:'sending', attempts:(job.notification?.attempts || 0) + 1 };
      payload = { kind:'mixcut', key, jobId:job.id, projectId:job.projectId, mode:'mock',
        summary:{ total:job.rows.length, completed:job.rows.filter(row => row.status === 'completed').length,
          failed:job.rows.filter(row => row.status === 'failed').length } };
      refresh(job); return null;
    });
    if (!payload) return;
    try {
      const receipt = await providers.notify(payload);
      await transaction(() => {
        const job = state.jobs.find(item => item.id === jobId);
        job.notification = { ...job.notification, status:'sent', sentAt:at(), receipt, error:undefined };
        refresh(job); return null;
      });
    } catch (cause) {
      await transaction(() => {
        const job = state.jobs.find(item => item.id === jobId);
        job.notification = { ...job.notification, status:'failed', error:cause.message || '通知失败，可单独重试。' };
        refresh(job); return null;
      });
    }
  }
  async function tick() {
    if (ticking) return;
    ticking = true;
    try {
      await chain;
      const targets = [];
      if (state.jobs.some(job => job.rows.some(row => row.status === 'queued'))) await transaction(() => {
        let mixcutCount = 0, oralCount = 0;
        for (const job of state.jobs) {
          for (const row of job.rows) {
            if (row.status !== 'queued' || (job.kind === 'mixcut' ? mixcutCount >= 3 : oralCount >= 1)) continue;
            row.status = 'preparing'; row.progress = 10; row.attempts++; row.error = undefined;
            if (job.kind === 'mixcut') mixcutCount++; else oralCount++;
            refresh(job); targets.push({ jobId:job.id, rowId:row.id });
          }
        }
        return null;
      });
      await Promise.all(targets.map(async target => {
        const job = state.jobs.find(item => item.id === target.jobId), row = rowFor(job, target.rowId);
        const dir = rowDir(job, row);
        const options = { assetId:'production-' + job.id + '-' + row.id, projectId:job.projectId, resolveMedia:value => resolveOwnMedia(job.owner, value),
          // A restart requeues in-flight rows at 0%. Keep transient progress visible
          // to polling clients without rewriting the entire queue for each frame.
          onProgress:progress => {
            if (row.status !== 'rendering' || !Number.isFinite(progress)) return;
            const next = Math.min(99, Math.round(progress));
            if (next > row.progress) { row.progress = next; refresh(job); }
          } };
        try {
          await mkdir(dir, { recursive:true });
          if (job.kind === 'mixcut') {
            await transaction(() => { row.status = 'rendering'; row.progress = 40; refresh(job); return null; });
            const { coverFile, ...output } = await providers.renderMixcut(dir, clone(row.snapshot), options);
            if (output.file && output.file !== 'final.mp4') throw Error('混剪输出文件名无效。');
            // Publish the video and its cover together. A missing cover must not block review.
            const cover = coverFile === 'cover.png' ? coverInfo(job, row, coverFile, 'preset')
              : usesLS9Cover(output) ? undefined : await frameCover(job, row).catch(() => undefined);
            await transaction(() => {
              if (cover) row.cover = cover;
              row.result = { ...output, file:'final.mp4', src:mediaURL(job, row, 'final.mp4'),
                assetId:options.assetId, completedAt:at(), mode:output.mode || 'mock' };
              row.status = 'completed'; row.progress = 100; queueBatchNotification(job); refresh(job); return null;
            });
          } else {
          const prepared = row.keyframe || await providers.prepare(dir, clone(row.snapshot), options);
          await transaction(() => {
            row.keyframe = { ...prepared, src:mediaURL(job, row, prepared.file || 'keyframe.jpg') };
            row.status = job.keyframeReview && !row.keyframe.approvedAt ? 'awaiting-keyframes' : 'rendering';
            row.progress = row.status === 'rendering' ? 40 : 25; refresh(job); return null;
          });
          if (row.status === 'rendering') {
            const output = await providers.render(dir, clone(row.snapshot), options);
            await transaction(() => {
              row.result = { ...output, src:mediaURL(job, row, output.file || 'final.mp4'),
                humanSrc:mediaURL(job, row, output.humanFile || 'human.mp4'),
                ...(oralAssetItems(row.snapshot, 'broll').length && { brollSrc:mediaURL(job, row, output.brollFile || 'broll.mp4') }),
                poster:row.keyframe.src, assetId:options.assetId, completedAt:at() };
              row.status = 'completed'; row.progress = 100; row.notification = { status:'pending', attempts:0 };
              refresh(job); return null;
            });
            await sendNotification(job.id, row.id);
          }
          }
        } catch (cause) {
          await transaction(() => { row.status = 'failed'; row.error = cause.message || '生成失败，可重试此条。'; queueBatchNotification(job); refresh(job); return null; });
        }
      }));
      // Durable outbox retries only pending delivery; failed delivery requires its own action.
      const pending = state.jobs.filter(job => job.kind !== 'mixcut').flatMap(job => job.rows.filter(row => row.result && row.notification?.status === 'pending').map(row => [job.id, row.id]));
      for (const [jobId, rowId] of pending) await sendNotification(jobId, rowId);
      for (const job of state.jobs.filter(job => mixcutTerminal(job) && job.notification?.status === 'pending')) await sendBatchNotification(job.id);
    } finally { ticking = false; }
  }
  return {
    sync, create, tick, media, upload, assetMedia, mixcutPlan, replaceMixcutMaterial,
    list(owner, projectId, kind = 'oral') { return state.jobs.filter(job => job.owner === owner &&
      (!projectId || job.projectId === projectId) && (job.kind || 'oral') === kind).map(external); },
    detail(owner, id) { return external(own(owner, id)); },
    retry(owner, id, rowId) { return transaction(() => {
      const job = own(owner, id), rows = rowId ? [rowFor(job, rowId)] : job.rows;
      for (const row of rows) if (row.status === 'failed') { row.status = 'queued'; row.error = undefined; row.progress = 0; }
      refresh(job); return external(job);
    }); },
    regenerate(owner, id, rowId) { return transaction(async () => {
      if (!identifier(rowId)) throw fail(400, '请选择一条需要重新生成的视频。');
      const original = own(owner, id), source = rowFor(original, rowId);
      if (original.kind === 'mixcut') {
        if (!['completed', 'failed'].includes(source.status)) throw fail(409, '此条仍在生成中，请等待完成后再重新生成。');
        const generationRoot = source.generationRoot || original.id + ':' + source.id;
        const related = state.jobs.filter(job => job.owner === owner && job.kind === 'mixcut' &&
          job.projectId === original.projectId && job.scheduleId === original.scheduleId).flatMap(job =>
          job.rows.filter(row => row.generationRoot === generationRoot || job.id === original.id && row.id === source.id)
            .map(row => ({ job, row })));
        if (related.some(({ row }) => !['completed', 'failed'].includes(row.status))) throw fail(409, '此条已有正在执行的生成任务。');
        const latest = related.at(-1);
        if (latest.job.id !== original.id || latest.row.id !== source.id) throw fail(409, '此条已产生新版本，请刷新后重新生成。');
        const createdAt = new Date(Math.max(now(), ...related.map(({ job }) => (Date.parse(job.createdAt) || 0) + 1))).toISOString();
        const job = { id:'mixcut-' + randomUUID(), kind:'mixcut', owner, projectId:original.projectId, scheduleId:original.scheduleId,
          configToken:original.configToken, planToken:original.planToken, regeneratedFrom:{ jobId:original.id, rowId:source.id },
          confirmedAt:at(), createdAt, updatedAt:createdAt, status:'queued', progress:0, mode:original.mode || 'mock', rows:[] };
        const row = { id:'variant-' + randomUUID(), variantId:source.variantId, sequence:source.sequence, drawIndex:drawIndexOf(source),
          scriptId:source.scriptId, scriptRevision:source.scriptRevision, configRevision:source.configRevision,
          generationRoot, executionKey:digest(canonical([source.executionKey, job.id])), status:'queued', progress:0, attempts:0,
          snapshot:clone(source.snapshot), ...(source.result && { previousResult:clone(source.result) }) };
        job.rows = [row];
        await mkdir(rowDir(job, row), { recursive:true });
        state.jobs.push(job);
        return external(job);
      }
      if (!['completed', 'failed'].includes(source.status)) throw fail(409, '此条仍在生成中，请等待完成后再重新生成。');
      const related = state.jobs.filter(job => job.owner === owner && (job.kind || 'oral') === 'oral' &&
        job.projectId === original.projectId && job.scheduleId === original.scheduleId)
        .flatMap(job => job.rows.filter(row => row.scriptId === source.scriptId && drawIndexOf(row) === drawIndexOf(source)).map(row => ({ job, row })));
      if (related.some(({ row }) => !['completed', 'failed'].includes(row.status))) throw fail(409, '此脚本已有正在执行的生成任务。');
      const latest = related.map((item, index) => ({ ...item, index })).sort((a, b) =>
        (Date.parse(b.job.createdAt) || 0) - (Date.parse(a.job.createdAt) || 0) || b.index - a.index)[0];
      if (latest?.job.id !== original.id || latest.row.id !== source.id) throw fail(409, '此条已产生新版本，请刷新后重新生成。');
      const current = state.configs[keyFor(owner, original.projectId, original.scheduleId)];
      const inspected = current && inspect(current.config, [source.scriptId]);
      const configured = inspected?.rows[0];
      if (!configured || inspected.issues.length || configured.scriptRevision !== source.scriptRevision ||
        configured.configRevision !== source.configRevision || current.config.strategy !== original.strategy ||
        current.config.keyframeReview !== original.keyframeReview) throw fail(409, '任务或资产配置已变化，请重新确认当前版本。');
      const createdAt = new Date(Math.max(now(), ...related.map(({ job }) => (Date.parse(job.createdAt) || 0) + 1))).toISOString();
      const job = { id:'oral-' + randomUUID(), owner, projectId:original.projectId, scheduleId:original.scheduleId,
        configToken:current.token, strategy:original.strategy, keyframeReview:original.keyframeReview,
        regeneratedFrom:{ jobId:original.id, rowId:source.id }, confirmedAt:at(), createdAt, updatedAt:createdAt,
        status:'queued', progress:0, mode:original.mode || 'mock', rows:[] };
      const previousResult = source.result || source.previousResult;
      const row = { id:source.id, scriptId:source.scriptId, ...(source.drawIndex !== undefined && { drawIndex:source.drawIndex }), scriptRevision:source.scriptRevision, configRevision:source.configRevision,
        executionKey:digest(canonical([source.executionKey, job.id])), status:'queued', progress:0, attempts:0,
        snapshot:clone(source.snapshot), ...(previousResult && { previousResult:clone(previousResult) }) };
      job.rows = [row];
      // A new job owns a fresh directory. Deterministic renderer filenames can
      // never reuse or overwrite the previous successful version's files.
      await mkdir(rowDir(job, row), { recursive:true });
      state.jobs.push(job);
      return external(job);
    }); },
    keyframes(owner, id, rowId) { return transaction(() => {
      const job = own(owner, id), row = rowFor(job, rowId);
      if (row.status === 'awaiting-keyframes') { row.keyframe.approvedAt = at(); row.status = 'queued'; refresh(job); }
      else if (!row.keyframe?.approvedAt) throw fail(409, '此条当前无需关键帧确认。');
      return external(job);
    }); },
    async notify(owner, id, rowId) {
      const job = own(owner, id);
      if (job.kind === 'mixcut') {
        if (!mixcutTerminal(job)) throw fail(409, '批次尚未结束。');
        await sendBatchNotification(id); return external(job);
      }
      const row = rowFor(job, rowId);
      if (!row.result) throw fail(409, '成片尚未生成。');
      await sendNotification(id, row.id);
      return external(job);
    },
    review(owner, id, { rowId, decision, reason } = {}) { return transaction(() => {
      const job = own(owner, id), row = rowFor(job, rowId);
      if (!row.result || row.status !== 'completed') throw fail(409, '成片尚未生成。');
      if (!['approved', 'rejected'].includes(decision)) throw fail(400, '审核结果无效。');
      const reviewReason = typeof reason === 'string' ? reason.trim() : '';
      if (decision === 'rejected' && !reviewReason) throw fail(400, '请填写不通过原因。');
      if (row.review?.decision === decision && row.review.resultAssetId === row.result.assetId &&
          (decision === 'approved' || row.review.reason === reviewReason)) return external(job);
      row.review = { decision, ...(decision === 'rejected' ? { reason: reviewReason } : {}), resultAssetId: row.result.assetId, at: at() };
      refresh(job); return external(job);
    }); },
    cover(owner, id, rowId, { regenerate = false } = {}) { return transaction(async () => {
      const job = own(owner, id), row = rowFor(job, rowId);
      if (typeof regenerate !== 'boolean') throw fail(400, '封面生成设置格式无效。');
      if (job.kind !== 'mixcut') throw fail(400, '此封面接口仅用于产品混剪。');
      if (row.status !== 'completed' || !row.result) throw fail(409, '请等待视频生成完成后再生成封面。');
      const preset = usesLS9Cover(row.result);
      if (!regenerate && row.cover && (!preset || row.cover.mode === 'preset') &&
          await access(media(owner, id, row.id, row.cover.file)).then(() => true, () => false)) return external(job);
      if (preset) {
        try { row.cover = coverInfo(job, row, await copyLS9Cover(rowDir(job, row)), 'preset'); }
        catch { throw fail(409, '无法读取指定的 LS9 封面，请检查封面文件后重试。'); }
      } else {
        row.cover = await frameCover(job, row, regenerate);
      }
      refresh(job); return external(job);
    }); },
    deleteCover(owner, id, rowId) { return transaction(async () => {
      const job = own(owner, id), row = rowFor(job, rowId);
      if (job.kind !== 'mixcut') throw fail(400, '此封面接口仅用于产品混剪。');
      if (row.cover) await rm(media(owner, id, row.id, row.cover.file), { force:true });
      delete row.cover;
      refresh(job); return external(job);
    }); },
    async download(owner, id, { rowIds, includeCover = false } = {}) {
      await chain;
      if (typeof includeCover !== 'boolean') throw fail(400, '封面导出设置格式无效。');
      const job = own(owner, id);
      const kind = job.kind || 'oral';
      if (rowIds !== undefined && (!Array.isArray(rowIds) || !rowIds.length || rowIds.some(value => !identifier(value)) || new Set(rowIds).size !== rowIds.length)) throw fail(400, '请选择有效且不重复的成片。');
      const rows = rowIds ? rowIds.map(rowId => rowFor(job, rowId)) : job.rows.filter(row => row.review?.decision === 'approved');
      if (new Set(rows.map(row => row.id)).size !== rows.length) throw fail(400, '下载成片不可重复。');
      if (!rows.length) throw fail(409, '请先通过至少一条成片。');
      if (rows.some(row => row.status !== 'completed' || !row.result || (!rowIds && row.review?.decision !== 'approved'))) throw fail(409, '仅可下载已完成的成片。');
      const entries = [];
      const manifest = { version:1, kind, mode:job.mode, jobId:job.id, projectId:job.projectId,
        notice:kind === 'mixcut' ? '预制混剪示例效果片；当前任务的素材组合为检索计划，尚未按实时配置动态渲染。' : '数字人口播成片；视频及审核记录按所选版本导出。', createdAt:at(), rows:[] };
      for (const row of rows) {
        const path = media(owner, id, row.id, 'final.mp4');
        try { await access(path); } catch { throw fail(409, '部分成片文件不可用，请重试生成。'); }
        const name = (row.drawIndex !== undefined ? 'group-' + String(row.sequence || row.snapshot?.task?.sequence || 1).padStart(2, '0') + '-draw-' + String(row.drawIndex).padStart(2, '0') + '-' : '') + String(row.sequence || row.snapshot?.task?.sequence || job.rows.indexOf(row) + 1).padStart(3, '0') + '-' + row.id + (kind === 'mixcut' ? '-mock' : '') + '.mp4';
        entries.push({ name, path });
        let cover;
        if (row.cover) {
          cover = name.replace(/\.mp4$/, '-' + row.cover.file);
          const coverPath = media(owner, id, row.id, row.cover.file);
          try { await access(coverPath); } catch { throw fail(409, '封面文件不可用，请重新生成封面。'); }
          entries.push({ name:cover, path:coverPath });
        }
        manifest.rows.push({ ...(row.drawIndex !== undefined && { drawIndex:row.drawIndex }), rowId:row.id, variantId:row.variantId, file:name, scriptId:row.scriptId,
          ...(row.review && { review:clone(row.review) }), ...(cover && { cover }), snapshot:clone(row.snapshot), mode:row.result.mode });
      }
      entries.push({ name:'manifest.json', data:JSON.stringify(manifest, null, 2) });
      return { filename:job.id + (rowIds ? '-selected' : '-approved') + (kind === 'mixcut' ? '-mock' : '') + '.zip', entries, manifest };
    },
  };
}
