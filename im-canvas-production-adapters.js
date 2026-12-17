import { DEMO_GENERATION_MS } from './im-canvas-demo-timing.js';
import { LS9_ORAL_BRIEF, LS6_ORAL_BRIEF } from './im-canvas-oral-brief.js';
import { LS9_MIXCUT_THEME, LS9_MIXCUT_BRIEF, isLS9MixcutTask } from './im-canvas-mixcut-brief.js';
import { graphicBriefText } from './im-canvas-graphic-brief.js';
import { DIGITAL_HUMANS, ORAL_VOICES, matchOralAssets, generateOralAsset, estimateOralRun, audioMatchesRow } from './im-canvas-production-assets.js';
import { normalizeProductionType, productionTypeLabel } from './im-canvas-production-types.js';
import { mixcutMockCopy, ls9MixcutScriptBody } from './im-canvas-mixcut-input.js';
import { oralDemoBody, ORAL_DEMO_COPY, isOralDemoTask } from './im-canvas-oral-demo-copy.js';
import { oralDemoAudio } from './im-canvas-oral-demo-audio.js';

// Replace these providers with same-origin API clients when the real services are ready.
// The default providers never read the linked sheet or call a model/media service.
export const DEFAULT_PRODUCTION_SOURCE = 'https://my.feishu.cn/sheets/CXnis5Q3GhWqcttOKCbc41H9nAf?sheet=PujGQ3';
export const DEFAULT_PRODUCTION_TIME_ZONE = 'Asia/Shanghai';

export const productionSkillKeys = Object.freeze({
  数字人口播: 'marketing.digital-human.script',
  图文讲解: 'marketing.graphic-explanation.script',
  产品混剪: 'marketing.product-montage.script',
});

function abortError(signal) {
  if (signal?.reason instanceof Error) return signal.reason;
  const error = new Error('操作已取消');
  error.name = 'AbortError';
  return error;
}

function checkAbort(signal) {
  if (signal?.aborted) throw abortError(signal);
}

function abortable(promise, signal) {
  if (!signal) return promise;
  checkAbort(signal);
  return new Promise((resolve, reject) => {
    const cancel = () => reject(abortError(signal));
    signal.addEventListener('abort', cancel, { once: true });
    Promise.resolve(promise).then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel));
  });
}

function delay(milliseconds, signal) {
  checkAbort(signal);
  if (!milliseconds) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cancel = () => { clearTimeout(timer); reject(abortError(signal)); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', cancel); resolve(); }, milliseconds);
    signal?.addEventListener('abort', cancel, { once: true });
  });
}

function dateInZone(value, timeZone) {
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) throw new Error('无法读取当前业务日期。');
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(instant).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/u.test(value) &&
    Number.isFinite(Date.parse(value + 'T12:00:00Z')) &&
    new Date(value + 'T12:00:00Z').toISOString().slice(0, 10) === value;
}

function relativeDate(value, offset) {
  const date = new Date(value + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function sellingPoints(value) {
  return (Array.isArray(value) ? value : String(value || '').split(/[；;\n、]/u))
    .map(point => String(point).trim()).filter(Boolean);
}

function taskFields(task = {}) {
  return {
    contentType: normalizeProductionType(task.contentType || task.type || task['内容类型']),
    theme: String(task.theme || task['主题'] || '').trim(),
    points: sellingPoints(task.sellingPoints || task['卖点']),
    sequence: Number.isSafeInteger(task.sequence) && task.sequence > 0 ? task.sequence : 1,
  };
}



function mockRows(date) {
  const comparisonTheme = '竞品对比（理想i6、小鹏 G9L 、腾势N8）';
  const row = (day, key, contentType, quantity, theme, points, projectName) => ({
    id: `mock-${day}-${key}`, date: day, contentType, quantity, theme, sellingPoints: points,
    ...(projectName && { projectName }),
  });
  return [
    row(date, 'ls8-neo-pure-electric', '数字人口播', 5, 'LS9超级增程家族 双十二促销',
      LS9_ORAL_BRIEF, 'LS9预热炒作'),
    row(date, 'electric-family-double12', '数字人口播', 5, 'LS6纯电 双十二促销',
      LS6_ORAL_BRIEF, 'LS6纯电预热炒作'),
    row(date, 'competitor-comparison', '图文讲解', 5, comparisonTheme,
      graphicBriefText({ theme: comparisonTheme }), '新LS8纯电-长尾'),
    row(date, 'ls9-presale-chassis-driving', '视频混剪', 5, LS9_MIXCUT_THEME,
      LS9_MIXCUT_BRIEF, 'LS9预热炒作'),
    row(date, 'ls9-presale-flagship', '视频混剪', 5, LS9_MIXCUT_THEME,
      LS9_MIXCUT_BRIEF, 'LS9预热炒作'),
    row(relativeDate(date, -1), 'yesterday', '数字人口播', 1, '昨日排期示例', '昨日内容，不应进入今日任务'),
    row(relativeDate(date, 1), 'tomorrow', '图文讲解', 1, '明日排期示例', '明日内容，不应进入今日任务'),
  ];
}

function makeBody(task) {
  const { contentType, theme, points: suppliedPoints, sequence } = taskFields(task);
  if (!productionSkillKeys[contentType]) throw new Error('暂不支持此内容类型：' + (contentType || '未填写'));
  if (!theme) throw new Error('生成脚本前，请补齐任务主题。');
  const points = suppliedPoints.length ? suppliedPoints : [theme];
  const header = `主题：${theme}\n内容类型：${productionTypeLabel(contentType)}\n任务序号：${sequence}`;
  if (contentType === '数字人口播') {
    return oralDemoBody(task);
  }
  if (contentType === '图文讲解') {
    return `${header}\n\n第1页｜封面\n主标题：${theme}\n配图说明：使用产品全貌或与主题相关的实拍画面。\n\n${points.map((point, index) => `第${index + 2}页｜卖点讲解\n小标题：${point}\n正文：通过对应细节图说明实际使用方式，产品信息以业务提供的资料为准。\n配图说明：匹配能直接说明「${point}」的产品素材。`).join('\n\n')}\n\n第${points.length + 2}页｜总结与引导\n正文：回顾体验重点，欢迎到店了解适合自己的使用方式。`;
  }
  const copy = mixcutMockCopy(task);
  if (isLS9MixcutTask(task)) return ls9MixcutScriptBody(task);
  return `${header}\n\n镜头1｜主题引入\n画面：产品全貌与使用环境交替出现，建立「${theme}」的观看场景。\n旁白：${copy.narration[0]}\n\n${points.map((point, index) => `镜头${index + 2}｜${point}\n画面：选用能体现「${point}」的产品空镜与细节特写，按动作衔接镜头。\n字幕：${point}\n旁白：${copy.narration[1]}`).join('\n\n')}\n\n镜头${points.length + 2}｜收束\n画面：以产品空镜结束，保留清楚的产品识别。\n旁白：${copy.narration[2]}`;
}

const compact = value => String(value).normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu, '').toLocaleLowerCase('zh-CN');

// Deliberately flawed demo phrases, seeded once per sample task. Regeneration
// uses makeBody, so replacing or optimizing the text clears these findings.
export const MOCK_SCRIPT_REVIEW_EXAMPLES = Object.freeze([
  { quote: '这款车的空间很空间，开起来也很开。', code: 'mock_fluency', type: '文本不通顺',
    replacement: '从真实使用场景出发，一起看清产品细节。',
    message: '“空间很空间”“开起来也很开”表述重复且语义不完整，建议改为清晰、自然的体验描述。' },
  { quote: '全系车型均享五折优惠，所有配置免费升级。', code: 'mock_brand_claim', type: '不符合品牌卖点',
    replacement: '活动信息以已确认的品牌政策和门店公示为准。',
    message: '当前任务未提供“五折优惠”和“所有配置免费升级”的活动依据，请依据已确认的品牌卖点和促销政策描述。' },
]);

export function mockOralReviewBody(body = ORAL_DEMO_COPY) {
  return body.split('\n\n').flatMap((paragraph, index) => [paragraph,
    ...(index === 1 ? [MOCK_SCRIPT_REVIEW_EXAMPLES[0].quote] : []),
    ...(index === 3 ? [MOCK_SCRIPT_REVIEW_EXAMPLES[1].quote] : []),
  ]).join('\n\n');
}

export function checkMockScriptBody({ task, body = '', revision }) {
  const { contentType, theme, points } = taskFields(task);
  const source = String(body || '');
  const text = source.trim();
  const issues = [];
  const lines = [...source.matchAll(/[^\r\n]+/gu)].map(match => ({ text: match[0], start: match.index, end: match.index + match[0].length }));
  const sections = (heading, nextLine = false) => lines.flatMap((line, index) => heading.test(line.text.trimStart())
    ? [nextLine && lines[index + 1] && !/^[【]/u.test(lines[index + 1].text) ? lines[index + 1] : line] : []);
  const rangeOf = candidates => candidates.map(({ start, end }) => ({ start, end }));
  const issue = (code, message, type = '内容有误', candidates = []) => issues.push({ code, message, type,
    severity: 'blocking', ranges: rangeOf(candidates) });
  if (!text) issue('empty_script', '脚本内容为空，请生成或填写脚本。');
  if (!productionSkillKeys[contentType]) issue('unsupported_type', '内容类型不受支持，无法按对应 Skill 自检。');
  if (!theme) issue('missing_theme', '任务缺少主题，请先修正排期。');
  if (text) {
    for (const example of MOCK_SCRIPT_REVIEW_EXAMPLES) {
      const start = source.indexOf(example.quote);
      if (start !== -1) issues.push({ ...example, severity: 'blocking', ranges: [{ start, end: start + example.quote.length }] });
    }
    const normalized = compact(text);
    // Daily mock narration is editable prose; only its explicit local demo
    // findings apply, even after an individual sentence has been corrected.
    const approvedOralCopy = contentType === '数字人口播' && isOralDemoTask(task);
    if (!approvedOralCopy && theme && !normalized.includes(compact(theme))) issue('theme_not_covered', '脚本未覆盖排期主题，请检查或补充相关内容。',
      '内容有误', [...sections(/^主题[：:]/u), ...sections(/【开场|【开头|【引入/u, true)]);
    for (const [index, point] of points.entries()) {
      if (!approvedOralCopy && !normalized.includes(compact(point))) {
        const numbered = lines.filter(line => new RegExp('^' + (index + 1) + '[.、．]').test(line.text.trim()));
        const coverage = sections(/^本次重点[：:]/u);
        issue('selling_point_not_covered', '脚本未覆盖卖点：' + point, '不符合品牌卖点',
          numbered.length ? numbered : coverage.length ? coverage : sections(/卖点|正文|讲解/u, true));
      }
    }
    const structureIssue = message => issue('invalid_structure', message, '文本不通顺',
      lines.filter(line => !/^(主题|内容类型|任务序号)[：:]/u.test(line.text)));
    if (contentType === '数字人口播' && !approvedOralCopy && ![
      /开场|开头|引入/u, /卖点|正文|讲解/u, /收尾|结尾|引导/u,
    ].every(pattern => pattern.test(text))) structureIssue('口播脚本需包含开场、卖点讲解和收尾。');
    if (contentType === '图文讲解' && ((text.match(/第\s*[0-9一二三四五六七八九十]+\s*页|图文卡片\s*[0-9]+/gu) || []).length < 2 ||
      !/配图|画面/u.test(text))) structureIssue('图文脚本需包含至少两页内容及配图说明。');
    // Prose is valid narration; explicit storyboards retain their structure check.
    if (contentType === '产品混剪' && /镜头\s*[0-9一二三四五六七八九十]+/u.test(text) && ((text.match(/镜头\s*[0-9一二三四五六七八九十]+/gu) || []).length < 2 ||
      !/画面/u.test(text) || !/旁白|字幕/u.test(text))) structureIssue('混剪脚本需包含至少两个镜头、画面及旁白或字幕说明。');
  }
  const passed = !issues.some(item => item.severity === 'blocking');
  return { status: passed ? 'passed' : 'failed', passed, issues, revision,
    provider: 'mock', mode: 'mock', label: 'mock/规则自检' };
}

/** Backfill untouched mock tasks without changing edited or confirmed scripts. */
export function pendingMockScriptReviews(nodes = []) {
  const examples = [];
  for (const control of nodes) {
    const p = control.production;
    if (p?.role !== 'schedule' || control.locked || p.mockScriptReviewSeeded || !/^mock-\d{4}-\d{2}-\d{2}-/u.test(p.dailyRowId || '')) continue;
    if (p.rows?.some(row => normalizeProductionType(row.contentType) === '产品混剪')) continue;
    const scripts = nodes.filter(node => node.production?.role === 'script' && node.production.scheduleId === control.id);
    if (scripts.some(node => node.locked || node.production.approvedAt || node.production.approvedRevision)) continue;
    const candidate = scripts.find(node => {
      const script = node.production;
      return script.revision === 2 && script.status === 'ready' && script.check?.passed === true &&
        script.check?.mode === 'mock' && script.skillKey === productionSkillKeys[taskFields(script.task).contentType] &&
        node.content === makeBody(script.task);
    });
    if (!candidate) continue;
    const body = taskFields(candidate.production.task).contentType === '数字人口播'
      ? mockOralReviewBody(candidate.content)
      : candidate.content + '\n\n' + MOCK_SCRIPT_REVIEW_EXAMPLES.map(example => example.quote).join('\n');
    examples.push({ id: candidate.id, scheduleId: control.id, body,
      result: checkMockScriptBody({ task: candidate.production.task, body, revision: candidate.production.revision + 1 }) });
  }
  return examples;
}

/**
 * @param {{now?:()=>Date|number|string, delayMs?:number, providers?:object}} options
 * Provider overrides implement the same async I/O contract; credentials belong in
 * the eventual same-origin backend, not in this browser module.
 */
export function createProductionAdapters(options = {}) {
  const { now = () => new Date(), delayMs, providers = {} } = options;
  if (delayMs !== undefined && (!Number.isFinite(delayMs) || delayMs < 0)) throw new Error('适配器延迟必须是非负数。');
  const defaults = {
    schedule: {
      async read({ date, timeZone = DEFAULT_PRODUCTION_TIME_ZONE, sourceUrl = DEFAULT_PRODUCTION_SOURCE } = {}) {
        const day = date || dateInZone(now(), timeZone);
        if (!validDate(day)) throw new Error('排期日期格式应为有效的 YYYY-MM-DD。');
        return { rows: mockRows(day), date: day, timeZone, sourceUrl, mode: 'mock', label: '排期 mock',
          readAt: new Date(now()).toISOString() };
      },
    },
    skills: {
      async generate({ task }) {
        const { contentType } = taskFields(task);
        return { body: makeBody(task), skillKey: productionSkillKeys[contentType], mode: 'mock', label: 'Skill mock' };
      },
      async optimize({ task, body, issues = [] }) {
        if (!issues.length) throw new Error('未找到需要优化的问题。');
        const edits = new Map();
        for (const issue of issues) {
          const example = MOCK_SCRIPT_REVIEW_EXAMPLES.find(item => item.code === issue.code);
          const quote = issue.quote || example?.quote;
          const replacement = issue.replacement ?? example?.replacement;
          if (!quote || typeof replacement !== 'string') throw new Error('此问题暂未提供优化建议，可编辑原文或重新生成。');
          const ranges = issue.ranges?.length ? issue.ranges : issue.range ? [issue.range]
            : Number.isInteger(issue.start) ? [issue] : [{ start: body.indexOf(quote), end: body.indexOf(quote) + quote.length }];
          for (const { start, end } of ranges) {
            if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > body.length || body.slice(start, end) !== quote)
              throw new Error('问题文本已变化，请使用最新自检结果。');
            const key = start + ':' + end;
            if (edits.has(key) && edits.get(key).replacement !== replacement) throw new Error('问题文本范围重叠，请分别优化。');
            edits.set(key, { start, end, replacement });
          }
        }
        let optimized = body, boundary = body.length;
        for (const { start, end, replacement } of [...edits.values()].sort((a, b) => b.start - a.start)) {
          if (end > boundary) throw new Error('问题文本范围重叠，请分别优化。');
          optimized = optimized.slice(0, start) + replacement + optimized.slice(end);
          boundary = start;
        }
        return { body: optimized, skillKey: productionSkillKeys[taskFields(task).contentType], mode: 'mock', label: 'Skill mock' };
      },
    },
    quality: {
      async checkScript(input) { return checkMockScriptBody(input); },
      async checkAudio({ audio, row }) {
        const issues = [];
        if (!audioMatchesRow(audio, row)) issues.push({ code: 'stale_audio', message: '音频与当前脚本、数字人或音色不一致。' });
        if (!(audio?.duration > 0)) issues.push({ code: 'empty_audio', message: '音频时长无效。' });
        return { passed: !issues.length, status: issues.length ? 'failed' : 'passed', issues,
          inputRevision: row?.scriptRevision, mode: 'mock', label: 'mock / 规则自检',
          limitations: '仅校验配置版本与示例音频信息；真实语音质量、口型和音色还原需真实接口验证。' };
      },
    },
    digitalHumans: { async list() { return { items: DIGITAL_HUMANS, voices: ORAL_VOICES, mode: 'mock' }; } },
    assets: {
      async match({ entry, humanId }) { return { assets: matchOralAssets(entry, humanId), mode: 'mock' }; },
      async generate({ kind, row }) { return generateOralAsset(kind, row); },
    },
    audio: {
      async generate({ script, row }) {
        if (!script?.body?.trim() || script.revision !== row?.scriptRevision) throw Error('脚本版本已变化，请重新准备音频。');
        const voice = ORAL_VOICES.find(item => item.id === row.voiceId);
        if (!voice || !DIGITAL_HUMANS.some(item => item.id === row.humanId)) throw Error('请先分配数字人和音色。');
        const rendered = oralDemoAudio(script, row);
        return { id: 'audio-' + (globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random()),
          src: rendered?.src || voice.src, scriptRevision: script.revision, humanId: row.humanId, voiceId: row.voiceId,
          duration: rendered?.duration || Math.max(6, Math.min(60, Math.ceil(script.body.length / 7))),
          ...(rendered && { synthesis: { version: rendered.version, provider: 'local-qwen3-tts', body: script.body } }),
          generatedAt: new Date(now()).toISOString(), mode: 'mock', label: rendered
            ? '音频 mock（按口播稿预生成 · 财哥音色）' : '音频 mock（目录示例试听，未按正文合成）' };
      },
    },
    estimates: { async calculate({ run, approved }) { return estimateOralRun(run, approved); } },
  };
  const wrap = (group, method) => async (input = {}) => {
    checkAbort(input.signal);
    const provider = options[group]?.[method] || providers[group]?.[method] || defaults[group][method];
    const simulated = provider === defaults[group][method] && (method === 'generate' || method === 'optimize');
    await delay(delayMs ?? (simulated ? DEMO_GENERATION_MS : 0), input.signal);
    if (typeof provider !== 'function') throw new Error('适配器接口不可用：' + group + '.' + method);
    return abortable(Promise.resolve().then(() => { checkAbort(input.signal); return provider(input); }), input.signal);
  };
  return Object.fromEntries(Object.entries(defaults).map(([group, methods]) => [group,
    Object.fromEntries(Object.keys(methods).map(method => [method, wrap(group, method)]))]));
}
