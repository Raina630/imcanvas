import { taskDrawCount } from './im-canvas-production-draws.js';
import { collectApprovedScripts, productionScriptsForSchedule } from './im-canvas-production-workflow.js';
import { normalizeMixcutConfig, normalizeMixcutPresentation } from './im-canvas-mixcut-plan.js';
import { resolveMixcutTemplate } from './im-canvas-mixcut-templates.js';

const fail = (statusCode, message) => Object.assign(Error(message), { statusCode });
const clone = value => JSON.parse(JSON.stringify(value));
const identifier = value => typeof value === 'string' && value.trim() && value.length <= 300;

/** Persist only business configuration; candidates always come from the server provider. */
export function mixcutConfigInput(input = {}) {
  if (!identifier(input.projectId) || !identifier(input.scheduleId)) throw fail(400, '缺少当前项目或任务标识。');
  if (!Array.isArray(input.nodes) || input.nodes.length > 3000) throw fail(400, '混剪任务数据格式无效。');
  const nodes = input.nodes.filter(node => node?.id === input.scheduleId || node?.production?.scheduleId === input.scheduleId);
  const control = nodes.find(node => node.id === input.scheduleId && node.production?.role === 'schedule');
  if (!control) throw fail(400, '当前每日任务不存在。');
  if (control.locked) throw fail(403, '当前任务已锁定。');
  try { taskDrawCount(nodes, input.scheduleId); } catch (error) { throw fail(400, error.message); }
  if (input.scriptId && !identifier(input.scriptId)) throw fail(400, '脚本标识无效。');
  if (!Number.isSafeInteger(input.configRevision) || input.configRevision < 1) throw fail(400, '混剪配置版本无效。');
  if (input.scriptId && (!Number.isSafeInteger(input.scriptRevision) || input.scriptRevision < 1)) throw fail(400, '脚本版本无效。');
  let config;
  try { config = normalizeMixcutConfig(input); }
  catch (cause) { throw fail(400, cause.message || '混剪配置无效。'); }
  if (input.scriptGroups !== undefined) {
    if (!Array.isArray(input.scriptGroups) || !input.scriptGroups.length || input.scriptGroups.length > 50 || config.count !== input.scriptGroups.length ||
      new Set(input.scriptGroups.map(group => group?.scriptId)).size !== input.scriptGroups.length) throw fail(400, '脚本组与素材组数量须一致，且为 1–50 组。');
    config.scriptGroups = input.scriptGroups.map(group => {
      if (!identifier(group?.scriptId) || !Number.isSafeInteger(group.scriptRevision) || group.scriptRevision < 1 ||
        typeof group.flowerText !== 'string' || group.flowerText.length > 2000 || typeof group.subtitles !== 'string' || group.subtitles.length > 20000)
        throw fail(400, '脚本组配置无效。');
      return { scriptId: group.scriptId, scriptRevision: group.scriptRevision,
        ...(group.uploadedMaterials && { uploadedMaterials: normalizeMixcutConfig({ count:1, uploadedMaterials:group.uploadedMaterials }).uploadedMaterials }),
        presentation: normalizeMixcutPresentation(group.presentation), flowerText: group.flowerText.trim(), subtitles: group.subtitles.trim() };
    });
  }
  return clone({ kind:'mixcut', projectId:input.projectId, scheduleId:input.scheduleId, nodes,
    scriptId:input.scriptId || '', scriptRevision:input.scriptRevision || 0,
    configRevision:input.configRevision, ...config,
    templateVersion:resolveMixcutTemplate(config.templateId, config.template)?.version,
    template:resolveMixcutTemplate(config.templateId, config.template) });
}

export function inspectMixcut(config) {
  const entry = collectApprovedScripts(config.nodes).find(item => item.scheduleId === config.scheduleId &&
    item.task.contentType === '产品混剪' && item.script.id === config.scriptId);
  const errors = [];
  if (!entry) errors.push('请选择经过当前版本自检并人工确认的产品混剪脚本。');
  else if (entry.script.revision !== config.scriptRevision) errors.push('脚本版本已变化，请重新准备混剪。');
  else if (config.narration && config.narration.trim() !== entry.script.body.trim()) errors.push('旁白与已确认脚本不一致，请返回脚本步骤修改、自检并确认。');
  if (config.nodes.some(node => node.production?.scriptId === config.scriptId && node.locked)) errors.push('当前脚本已锁定。');
  if (JSON.stringify(config.template) !== JSON.stringify(resolveMixcutTemplate(config.templateId, config.template))) errors.push('模板版本已更新，请重新保存配置并检索素材。');
  const entries = [], issues = errors.length ? [{ scriptId:config.scriptId, issues:errors }] : [];
  if (config.scriptGroups) {
    const scripts = productionScriptsForSchedule(config.nodes, config.scheduleId);
    const required = config.nodes.find(node => node.id === config.scheduleId)?.production.rows?.[0]?.quantity;
    if (scripts.length !== required || config.scriptGroups.length !== scripts.length || scripts.some(script => !config.scriptGroups.some(group => group.scriptId === script.id)))
      issues.push({ scriptId: config.scriptId, issues: ['请补齐并确认全部脚本组后再匹配素材。'] });
  }
  for (const group of config.scriptGroups || []) {
    const inspected = inspectMixcut({ ...config, scriptGroups: undefined, scriptId: group.scriptId, scriptRevision: group.scriptRevision, narration: '' });
    issues.push(...inspected.issues);
    if (inspected.entry) entries.push({ ...inspected.entry, copy: group });
  }
  return { entry, entries, issues };
}

/** Match one material group against each script's exact narration and shot requirements. */
export async function planMixcutScriptGroups(entries, config, provider, manualCandidates = {}) {
  const plans = [];
  for (const entry of entries) plans.push(await provider({ script:clone(entry.script),
    config:{ ...clone(config), ...entry.copy, count:1 }, manualCandidates:manualCandidates[entry.script.id] || {} }));
  const variants = plans.map((plan, index) => ({ ...plan.variants?.[0],
    variantId:'variant-' + String(index + 1).padStart(2, '0'), sequence:index + 1, scriptId:entries[index].script.id,
    ready:plan.ready, shots:plan.shots, candidates:plan.candidates, shortages:plan.shortages,
    materials:plan.variants?.[0]?.materials || [] }));
  return { ...plans[0], ready:plans.every(plan => plan.ready), requestedCount:entries.length,
    readyCount:plans.filter(plan => plan.ready).length, variants,
    shortages:plans.flatMap((plan, index) => (plan.shortages || []).map(issue => ({ ...issue, variantId:variants[index].variantId,
      message:'第 ' + (index + 1) + ' 组：' + (issue.message || '') }))) };
}

export const mixcutTerminal = job => job.kind === 'mixcut' && job.rows.length > 0 &&
  job.rows.every(row => ['completed', 'failed'].includes(row.status));

