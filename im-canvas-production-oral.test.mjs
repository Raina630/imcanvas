import { GRAPHIC_TEMPLATES, recommendGraphicTemplate, generateGraphicContent } from './im-canvas-graphic-adapters.js';
import { comparisonDemoWiki, matchComparisonDemoAssets } from './im-canvas-graphic-mock.js';
import { collectGraphicTasks } from './im-canvas-graphic-task-source.js';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { ensureDailyTask, confirmProductionTasks, markScriptRunning, applyScriptGeneration, applyScriptCheck,
  approveProductionScripts, collectApprovedScripts, normalizeScheduleRows } from './im-canvas-production-workflow.js';
import { createProductionAdapters } from './im-canvas-production-adapters.js';
import { productionTypeLabel } from './im-canvas-production-types.js';
import { MIXCUT_CATALOG } from './im-canvas-mixcut-catalog.js';
import { DIGITAL_HUMANS, ORAL_VOICES, createOralRun, reconcileOralRun, setHumanSelection, setOralStrategy, ignoreOralAsset,
  initializeOralHumanSelection, setOralHumanSlot, setOralAudio, approveOralAudio, oralGenerationOutputs } from './im-canvas-production-assets.js';

const directory = await mkdtemp(join(tmpdir(), 'im-oral-ui-'));
const built = await build({ stdin: { contents: `import React from 'react';
  import {renderToStaticMarkup} from 'react-dom/server';
  import {OralProductionWorkbench} from './im-canvas-production-oral.jsx';
  import {PublicHumanCard} from './im-canvas-public-human-card.jsx';
  import {ConnectedMediaPreview} from './im-canvas-connected-previews.jsx';
  import {DailyCreationPage,DailyCreationList} from './im-canvas-daily-creation.jsx';
  export const renderOral=props=>renderToStaticMarkup(React.createElement(OralProductionWorkbench,props));
  export const renderHumanCard=props=>renderToStaticMarkup(React.createElement(PublicHumanCard,props));
  export const renderMediaPreview=props=>renderToStaticMarkup(React.createElement(ConnectedMediaPreview,props));
  export const renderPage=props=>renderToStaticMarkup(React.createElement(DailyCreationPage,props));
  export const renderList=props=>renderToStaticMarkup(React.createElement(DailyCreationList,props));`,
  resolveDir: fileURLToPath(new URL('.', import.meta.url)), loader: 'jsx' }, bundle: true, platform: 'node', format: 'cjs', write: false, outfile: join(directory, 'ui.cjs') });
for (const output of built.outputFiles) await writeFile(output.path, output.contents);
const { renderOral, renderHumanCard, renderMediaPreview, renderPage, renderList } = createRequire(import.meta.url)(join(directory, 'ui.cjs'));
after(() => rm(directory, { recursive: true, force: true }));
const day = '2026-12-10';
test('opening audio and video previews requires an explicit play action at every size', () => {
  for (const type of ['audio', 'video']) for (const fullSize of [false, true]) {
    const html = renderMediaPreview({ item: { type, src: '/preview.' + (type === 'audio' ? 'mp3' : 'mp4'), name: '预览' }, fullSize });
    assert.match(html, new RegExp('<' + type + '\\b[^>]*controls=""'));
    assert.doesNotMatch(html, /\bautoplay(?:=|\s|>)/iu);
  }
});
test('oral confirmation renders shared mixcut videos instead of the former LS9 shot library', async () => {
  const f = await fixture('数字人口播', 1, 1);
  const html = renderOral({ scheduleId: f.scheduleId, nodes: f.nodes, oral: f.oral, stage: 'confirmation' });
  const selected = f.oral.rows[f.entries[0].script.id].assets.brolls;
  assert.equal(selected.length, 3);
  for (const item of selected) {
    assert.ok(MIXCUT_CATALOG.some(shared => shared.assetId === item.id && shared.src === item.src));
    assert.ok(html.includes('src="' + item.src + '"'));
    assert.ok(html.includes('poster="' + item.poster + '"'));
  }
  assert.doesNotMatch(html, /assets\/videos\/ls9-shots\//u);
});
test('oral output shows all five results after only the fifth group is regenerated and reports missing results accurately', async () => {
  const f = await fixture('数字人口播', 5, 5);
  const initial = { id:'initial', strategy:'separate', createdAt:1, rows:f.entries.map(entry => ({
    scriptId:entry.script.id, status:'completed', snapshot:{ ...structuredClone(f.oral.rows[entry.script.id]), task:entry.task },
    result:{ src:'/initial.mp4' } })) };
  const last = f.entries[4].script.id;
  f.oral.rows[last] = { ...f.oral.rows[last], configRevision:f.oral.rows[last].configRevision + 1 };
  const fifth = { id:'fifth', strategy:'separate', createdAt:2, rows:[{ scriptId:last, status:'completed',
    snapshot:{ ...structuredClone(f.oral.rows[last]), task:f.entries[4].task }, result:{ src:'/fifth.mp4' } }] };
  f.oral.jobs = [fifth, initial];
  const props = { scheduleId:f.scheduleId, nodes:f.nodes, oral:f.oral, stage:'output', requiredCount:5 };
  const html = renderOral(props);
  assert.equal((html.match(/aria-label="成片 \d+"/gu) || []).length, 5);
  assert.match(html, /已生成 5 \/ 5，审核通过 0 条/u);
  assert.match(html, /视频编号 5/u);
  assert.doesNotMatch(html, /还有 \d+ 条视频待生成/u);
  const incomplete = renderOral({ ...props, oral:{ ...f.oral, jobs:[fifth] }, actions:{ start:() => {} } });
  assert.match(incomplete, /已生成 1 \/ 5，审核通过 0 条/u);
  assert.match(incomplete, /还有 4 条视频待生成/u);
  assert.match(incomplete, /生成剩余视频/u);
});
test('oral footer reports generated current outputs and approvals without counting history or stale reviews', async () => {
  const f = await fixture('数字人口播', 5, 5);
  const rows = f.entries.map((entry, index) => ({ scriptId:entry.script.id, status:index < 4 ? 'completed' : 'queued',
    snapshot:{ ...structuredClone(f.oral.rows[entry.script.id]), task:entry.task },
    result:index < 4 ? { src:'/current-' + index + '.mp4', assetId:'current-' + index } : undefined,
    review:{ decision:index < 3 ? 'approved' : index === 3 ? 'rejected' : 'pending', resultAssetId:'current-' + index } }));
  const current = { id:'current', strategy:'separate', createdAt:2, rows };
  const history = { ...current, id:'history', createdAt:1, rows:rows.map(row => ({ ...row, status:'completed',
    result:{ src:'/history.mp4' }, review:{ decision:'approved' } })) };
  f.oral.jobs = [current, history];
  const props = { scheduleId:f.scheduleId, nodes:f.nodes, oral:f.oral, stage:'output', requiredCount:5 };
  assert.match(renderOral(props), /已生成 4 \/ 5，审核通过 3 条/u);
  rows[3].review = { decision:'approved', resultAssetId:'current-3' };
  assert.match(renderOral(props), /已生成 4 \/ 5，审核通过 4 条/u);
  rows[0].result = { src:'/replacement.mp4', assetId:'replacement' };
  assert.match(renderOral(props), /已生成 4 \/ 5，审核通过 3 条/u);
});

async function fixture(contentType = '数字人口播', quantity = 2, approvedCount = 1) {
  const row = { id: 'row-1', date: day, contentType, quantity, theme: 'LS8 周末出行', sellingPoints: '座舱空间展示' };
  const initial = ensureDailyTask({}, { row });
  let nodes = confirmProductionTasks(initial.state.nodes, initial.runId);
  const adapter = createProductionAdapters({ delayMs: 0 });
  for (const node of nodes.filter(item => item.production?.role === 'script').slice(0, approvedCount)) {
    const output = await adapter.skills.generate({ task: node.production.task });
    nodes = markScriptRunning(nodes, node.id, 'a');
    nodes = applyScriptGeneration(nodes, node.id, { ...output, attemptId: 'a', inputRevision: 1 });
    const script = nodes.find(item => item.id === node.id);
    const check = await adapter.quality.checkScript({ body: script.content, task: script.production.task, revision: 2 });
    nodes = applyScriptCheck(nodes, node.id, { attemptId: 'a', inputRevision: 2, result: check });
    nodes = approveProductionScripts(nodes, initial.runId, [node.id]);
  }
  const entries = collectApprovedScripts(nodes);
  const oral = reconcileOralRun(createOralRun(), entries);
  return { row, nodes, scheduleId: initial.runId, oral, entries };
}

test('new daily mocks retain project fields and enter their existing production workflows', async () => {
  const api = createProductionAdapters({ now: () => '2026-12-10T12:00:00Z', delayMs: 0 });
  const schedule = await api.schedule.read();
  const { rows, issues } = normalizeScheduleRows(schedule.rows, schedule.date);
  assert.deepEqual(issues, []);
  assert.equal(rows.length, 5);
  assert.deepEqual(rows.map(row => row.quantity), [3, 3, 3, 3, 3]);
  assert.deepEqual(rows.map(row => row.projectName), [
    'LS9预热炒作', 'LS9预热炒作', '新LS8纯电-长尾', 'LS9预热炒作', 'LS9预热炒作',
  ]);
  const themes = [
    'LS9超级增程家族 双十二促销',
    'LS9超级增程家族 双十二促销',
    '竞品对比（理想i6、小鹏 G9L 、腾势N8）',
    'LS9预售-最强底盘 × 最强智驾｜面向L3打造的旗舰大六座SUV',
    'LS9预售-全新LS9 2.0，2026年旗舰定鼎之作｜35万级9系旗舰，50万内最强',
  ];
  assert.deepEqual(rows.map(row => row.theme), themes);
  for (const variant of ['sidebar', 'default']) {
    const html = renderList({ rows, date: schedule.date, variant });
    for (const theme of themes) assert.ok(html.includes(theme), `${variant} list must show ${theme}`);
    for (const project of ['新LS8纯电-长尾', 'LS9预热炒作']) assert.ok(html.includes('所属项目：' + project));
    for (const type of ['数字人口播', '图文讲解', '产品混剪']) assert.ok(html.includes('任务类型：' + productionTypeLabel(type)));
  }

  const workbenchClasses = { 数字人口播: 'oral-workbench', 图文讲解: 'graphic-workbench', 产品混剪: 'mixcut-workbench' };
  const workbenchTitles = { 数字人口播: '请确认口播与空镜', 图文讲解: '请确认图文内容', 产品混剪: '生成脚本' };
  for (const row of rows) {
    const expectedScripts = row.contentType === '产品混剪' ? 1 : 3;
    const initial = ensureDailyTask({}, { row });
    let nodes = confirmProductionTasks(initial.state.nodes, initial.runId);
    const pendingScripts = nodes.filter(node => node.production?.role === 'script');
    assert.equal(pendingScripts.length, expectedScripts, row.theme);
    for (const pending of pendingScripts) {
      assert.equal(pending.production.task.projectName, row.projectName);
      const output = await api.skills.generate({ task: pending.production.task });
      const attemptId = 'mock-integration-' + pending.id;
      nodes = markScriptRunning(nodes, pending.id, attemptId);
      nodes = applyScriptGeneration(nodes, pending.id, { ...output, attemptId, inputRevision: pending.production.revision });
      const generated = nodes.find(node => node.id === pending.id);
      const revision = generated.production.revision;
      const check = await api.quality.checkScript({ task: generated.production.task, body: generated.content, revision });
      assert.equal(check.passed, true, row.theme);
      nodes = applyScriptCheck(nodes, pending.id, { attemptId, inputRevision: revision, result: check });
      nodes = approveProductionScripts(nodes, initial.runId, [pending.id]);
    }
    const entries = collectApprovedScripts(nodes);
    assert.equal(entries.length, expectedScripts, row.theme);
    assert.ok(entries.every(entry => entry.task.projectName === row.projectName));
    const oral = row.contentType === '数字人口播'
      ? { [initial.runId]: reconcileOralRun(createOralRun(), entries) } : {};
    const html = renderPage({ nodes, rows, date: schedule.date,
      entry: { date: schedule.date, rowId: row.id }, oral, graphicActions: { templates: GRAPHIC_TEMPLATES, recommend: recommendGraphicTemplate } });
    assert.match(html, new RegExp('class="' + workbenchClasses[row.contentType] + '(?: [^"]*)?"', 'u'), row.theme);
    assert.match(html, new RegExp('<h1[^>]*>' + workbenchTitles[row.contentType] + '</h1>', 'u'));
    assert.ok(html.includes(productionTypeLabel(row.contentType)));
    assert.doesNotMatch(html, /等待专属流程|等待进入[^<]*专属流程/u);
    if (row.contentType === '产品混剪') {
      assert.match(html, /class="mixcut-flower-badge">花字<\/span><h3>固定文案<\/h3>/u);
      assert.doesNotMatch(html, /<select\b[^>]*id="mixcut-script"|aria-label="脚本数量"/u);
      assert.doesNotMatch(html, /aria-label="素材组数"/u);
    } else if (row.contentType === '图文讲解') {
      assert.doesNotMatch(html, /aria-label="选择一个图文模板"/u);
      assert.equal((html.match(/type="radio"/gu) || []).length, 0);
      assert.equal((html.match(/checked=""/gu) || []).length, 0);
      assert.doesNotMatch(html, /aria-label="脚本确认"|已自检/u);
    }
  }
});

test('task brief precedes the workflow with an inline generate button and no fixed toolbar', async () => {
  const api = createProductionAdapters({ now: () => '2026-12-10T12:00:00Z', delayMs: 0 });
  const schedule = await api.schedule.read();
  const row = { ...normalizeScheduleRows(schedule.rows, schedule.date).rows[0], sellingPoints: '' };
  const initial = ensureDailyTask({}, { row });
  const projectTitle = '不再展示的画布项目标题';
  const html = renderPage({ project: { id: 'project', title: projectTitle }, nodes: initial.state.nodes,
    rows: [row], date: day, entry: { date: day, rowId: row.id } });
  const header = html.match(/<header class="dc-page-header dc-page-header--task">[\s\S]*?<\/header>/u)?.[0];
  assert.ok(header);
  assert.match(header, new RegExp('<span>每日创作｜' + productionTypeLabel(row.contentType) + '</span>', 'u'));
  assert.doesNotMatch(html, /class="dc-action-bar/u);
  assert.match(header, /编辑任务/u);
  assert.doesNotMatch(header, /<time\b|dc-page-mark|>返回</u);
  assert.doesNotMatch(html, /dc-mock/u);
  const summary = html.match(/<header class="dc-task-summary">[\s\S]*?<\/header>/u)?.[0];
  assert.ok(summary);
  assert.match(summary, new RegExp('<h1[^>]*>' + productionTypeLabel(row.contentType) + '</h1>', 'u'));
  assert.ok(!summary.includes(row.theme));
  assert.ok(!html.includes(projectTitle));
  assert.doesNotMatch(html, /dc-page-date|业务日期/u);

  const form = html.match(/<form\b[^>]*class="dc-task-brief"[^>]*>[\s\S]*?<\/form>/u)?.[0];
  assert.ok(form);
  assert.ok(form.includes(row.projectName));
  assert.ok(form.includes(row.theme));
  assert.match(form, /dc-task-name-label[^>]*>任务名称[\s\S]*dc-project-label[^>]*>所属项目/u);
  assert.doesNotMatch(form, /dc-task-type-label/u);
  assert.match(form, /不同视频数量/u);
  const quantityInput = form.match(/<input\b[^>]*aria-label="不同视频数量"[^>]*>/u)?.[0];
  assert.ok(quantityInput);
  assert.match(quantityInput, /\btype="number"/u);
  assert.match(quantityInput, /\bvalue="3"/u);
  assert.match(quantityInput, /\bmin="1"/u);
  assert.match(quantityInput, /\bstep="1"/u);
  const sellingPointInput = form.match(/<textarea\b[^>]*aria-label="Brief"[^>]*>/u)?.[0];
  assert.ok(sellingPointInput);
  assert.match(sellingPointInput, /\brequired(?:=|\s|>)/u);
  assert.doesNotMatch(form, /必填/u);
  assert.match(form, /<button\b[^>]*form="dc-task-brief-form"[^>]*class="dc-primary dc-generate-button"[^>]*>批量生成资产/u);
  assert.doesNotMatch(form, /确认后生成该主题的全部脚本，并自动自检。/u);
});

test('partial oral approval displays all scripts within the merged three-step flow', async () => {
  const f = await fixture();
  const html = renderPage({ nodes: f.nodes, rows: [f.row], date: day, entry: { date: day, rowId: f.row.id }, oral: { [f.scheduleId]: f.oral } });
  const steps = html.match(/<nav class="dc-steps"[\s\S]*?<\/nav>/u)?.[0];
  assert.ok(steps);
  assert.equal((steps.match(/<li\b/gu) || []).length, 3);
  for (const label of ['编辑任务', '口播与空镜确认', '生成视频']) assert.ok(steps.includes(label));
  assert.match(steps, /aria-current="step"><span>2<\/span>口播与空镜确认/u);
  assert.match(html, /aria-label="返回每日创作"/u);
  assert.doesNotMatch(steps, /脚本生成与确认|选择数字人|确认资产/u);
  assert.match(html, /确认并合成口播/u);
  assert.match(html, /aria-label="编辑脚本 2"/u);
  assert.doesNotMatch(html, /口播准备与成片审核/u);
});

test('confirmed graphic tasks keep template selection out of shared content confirmation', async () => {
  const f = await fixture('图文讲解', 1, 1);
  const html = renderPage({ nodes: f.nodes, rows: [f.row], date: day, entry: { date: day, rowId: f.row.id }, graphicActions: { templates: GRAPHIC_TEMPLATES, recommend: recommendGraphicTemplate } });
  assert.equal(f.entries.length, 1, 'the legacy script is already approved');
  assert.match(html, /<h1[^>]*>请确认图文内容<\/h1>/u);
  assert.match(html, /aria-current="step"><span>2<\/span>内容确认/u);
  assert.match(html, /aria-label="图文讲解批量生产工作台"/u);
  assert.doesNotMatch(html, /aria-label="选择一个图文模板"/u);
  assert.equal((html.match(/type="radio"/gu) || []).length, 0);
  assert.equal((html.match(/checked=""/gu) || []).length, 0);
  assert.doesNotMatch(html, /为套图.*添加模板/u);
  assert.match(html, /生成 1 组/u);
  assert.match(html, /<button\b[^>]*disabled=""[^>]*>确认并生成图文/u);
  assert.doesNotMatch(html, /等待进入图文讲解专属流程/u);
  assert.doesNotMatch(html, /选择业务 IP|oral-workbench|匹配数字人|aria-label="脚本确认"|已自检/u);
});

test('partial legacy script approval still opens the single shared confirmation card', async () => {
  const f = await fixture('图文讲解', 2, 1);
  const html = renderPage({ nodes: f.nodes, rows: [f.row], date: day, entry: { date: day, rowId: f.row.id }, graphicActions: { templates: GRAPHIC_TEMPLATES, recommend: recommendGraphicTemplate } });
  assert.equal(f.entries.length, 1, 'only one of the two historical scripts is approved');
  assert.match(html, /<h1[^>]*>请确认图文内容<\/h1>/u);
  assert.match(html, /aria-current="step"><span>2<\/span>内容确认/u);
  assert.match(html, /aria-label="图文讲解批量生产工作台"/u);
  assert.doesNotMatch(html, /aria-label="选择一个图文模板"/u);
  assert.equal((html.match(/type="radio"/gu) || []).length, 0);
  assert.equal((html.match(/checked=""/gu) || []).length, 0);
  assert.doesNotMatch(html, /为套图.*添加模板/u);
  assert.match(html, /生成 2 组/u);
  assert.match(html, /<button\b[^>]*disabled=""[^>]*>确认并生成图文/u);
  assert.doesNotMatch(html, /oral-workbench|匹配数字人|aria-label="脚本确认"|已自检/u);
});

test('missing human keeps start disabled and directs changes to the human matching step', async () => {
  const f = await fixture();
  const html = renderOral({ ...f, stage: 'assets' });
  assert.ok(html.includes('已就绪 0 / ' + f.row.quantity));
  assert.match(html, /<button[^>]*disabled=""[^>]*>[\s\S]*?批量生成视频/u);
  assert.match(html, /请为此脚本添加数字人。/u);
  assert.doesNotMatch(html, /aria-label="(?:添加|更换)数字人"/u);
  assert.match(html, /<button\b[^>]*class="nbr-asset-card"[^>]*aria-label="查看场景 [^"]+"[^>]*aria-haspopup="dialog"/u);
  assert.doesNotMatch(html, /忽略|待完善|必需|道具/u);
});

test('asset confirmation always requires prepared audio, including legacy combined runs', async () => {
  const f = await fixture('数字人口播', 1, 1);
  let oral = setHumanSelection(f.oral, [DIGITAL_HUMANS[0].id], f.entries, 1);
  oral = ignoreOralAsset(oral, f.entries[0].script.id, 'prop');
  for (const run of [oral, setOralStrategy(oral, 'combined')]) {
    const html = renderOral({ ...f, oral: run, stage: 'assets' });
    const audioButton = [...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/gu)]
      .map(match => match[0]).find(button => button.includes('重新生成'));
    assert.ok(audioButton);
    assert.doesNotMatch(audioButton, /\bdisabled(?:=|\s|>)/u);
    assert.ok(html.includes('已就绪 0 / ' + f.row.quantity));
    assert.doesNotMatch(html, /oral-human-picker|生成策略|关键帧审核|随视频一起生成|成片审核时试听与自检/u);
  }
});

test('asset review exposes real previews, one heading, readable scripts and a ready batch', async () => {
  const f = await fixture('数字人口播', 1, 1);
  const scriptId = f.entries[0].script.id;
  let oral = setHumanSelection(f.oral, [DIGITAL_HUMANS[0].id], f.entries, 1);
  oral = ignoreOralAsset(oral, scriptId, 'prop');
  const row = oral.rows[scriptId];
  oral = setOralAudio(oral, scriptId, { src: ORAL_VOICES[0].src, mode: 'mock',
    scriptRevision: row.scriptRevision, humanId: row.humanId, voiceId: row.voiceId, check: { passed: true } });
  oral = approveOralAudio(oral, scriptId);
  oral.humansConfirmedAt = '2026-12-10T12:00:00Z';
  const html = renderPage({ nodes: f.nodes, rows: [f.row], date: day, entry: { date: day, rowId: f.row.id }, oral: { [f.scheduleId]: oral } });
  assert.match(html, /dc-workspace--assets/u);
  assert.equal((html.match(/<h1[^>]*>请确认口播与空镜<\/h1>/gu) || []).length, 1);
  assert.doesNotMatch(html, /oral-overview|oral-stage-count/u);
  assert.match(html, /<h4>场景<span class="oral-collection-hint">至少一个<\/span><\/h4>/u);
  assert.match(html, /<h4>空镜<span class="oral-collection-hint">可选<\/span><\/h4>/u);
  assert.doesNotMatch(html, /至少一个 · \d+|可选 · \d+|aria-label="产品空镜"/u);
  assert.match(html, /<section\b[^>]*class="oral-confirmation-script"/u);
  assert.match(html, /class="oral-script-top oral-confirmation-top"/u);
  assert.doesNotMatch(html, /<summary>查看原脚本|aria-label="更换数字人"/u);
  assert.ok(html.includes(f.entries[0].script.body));
  assert.ok(html.includes(DIGITAL_HUMANS[0].avatar));
  assert.match(html, /<video[^>]*src="assets\/videos\/real-ls8-family.mp4"/u);
  assert.match(html, /<button\b[^>]*aria-label="查看[^"<>]+"/u);
  assert.match(html, /class="canvas-audio-node-player"/u);
  assert.match(html, /aria-label="播放音频"/u);
  assert.match(html, /aria-label="音频播放进度"/u);
  assert.match(html, /<audio\b[^>]*aria-label="脚本 1 音频试听"[^>]*hidden=""/u);
  assert.doesNotMatch(html, /<audio\b[^>]*controls|示例音频，未按脚本合成|dc-task-type-summary/u);
  assert.doesNotMatch(html.match(/<div class="oral-overview">.*?<\/div><\/div>/u)?.[0] || '', /更换数字人/u);
  assert.match(html, /已就绪 1 \/ 1/u);
  const start = [...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/gu)].find(match => match[0].includes('批量生成视频'))?.[0];
  assert.ok(start);
  assert.doesNotMatch(start, /disabled/u);
  assert.match(start, /<svg\b[^>]*fill="currentColor"/u);
  assert.doesNotMatch(html, /aria-label="执行进度和成片审核"|class="oral-result"/u);
  assert.doesNotMatch(html, /<table\b|已匹配|待完善|必需|道具|忽略|oral-script-index|配置 v|脚本 v/u);
});

test('human selection shows only one slot per script and an empty slot blocks continuing', async () => {
  const f = await fixture('数字人口播', 3, 3);
  const matched = initializeOralHumanSelection(f.oral, f.entries, 3);
  const initial = renderOral({ ...f, oral: matched });
  assert.equal((initial.match(/class="oral-human-slot"/gu) || []).length, 3);
  assert.equal((initial.match(/class="oral-slot-portrait"/gu) || []).length, 3);
  const detailButtons = initial.match(/<button\b[^>]*class="oral-slot-(?:detail|name)"[^>]*>/gu) || [];
  assert.equal(detailButtons.length, 6);
  assert.ok(detailButtons.every(button => button.includes('aria-haspopup="dialog"') && /aria-label="查看.+详情"/u.test(button)));
  assert.doesNotMatch(initial, /\bautoplay(?:=|\s|>)/iu);
  assert.doesNotMatch(initial, /已添加|已按脚本自动匹配数字人/u);
  assert.match(initial, /class="dc-action-bar dc-progress-bar"/u);
  assert.match(initial, /已选择 3 \/ 3/u);
  assert.doesNotMatch(initial, /每条脚本已对应|还需选择|脚本全部确认后可继续/u);
  assert.doesNotMatch(initial, /oral-human-picker|imm-public-person|type="checkbox"|匹配素材|<dialog|<table\b/u);

  for (const count of [2, 3]) {
    const oral = count === 3 ? matched : setOralHumanSlot(matched, 1, '', f.entries, 3);
    const html = renderOral({ ...f, oral });
    assert.ok(html.includes(`已选择 ${count} / 3`));
    assert.equal(html.includes('aria-label="为脚本 2 添加数字人"'), count === 2);
    const button = html.match(/<button\b[^>]*>确认数字人[\s\S]*?<\/button>/u)?.[0];
    assert.ok(button);
    assert.equal(/\bdisabled(?:=|\s|>)/u.test(button), count !== 3);
    const assignments = Object.values(oral.rows).map(row => row.humanId).filter(Boolean);
    assert.equal(new Set(assignments).size, assignments.length);
  }
});

test('generated video steps expose enabled view navigation even while their content is read-only', async () => {
  const f = await fixture('数字人口播', 2, 2);
  for (const stage of ['humans', 'assets']) {
    const html = renderOral({ ...f, stage, readOnly: true, viewOnlyNavigation: true,
      onPrevious() {}, onContinue() {}, onViewOutput() {} });
    const previous = html.match(/<button\b[^>]*>(?:(?!<\/button>)[\s\S])*?<\/svg>上一步<\/button>/u)?.[0];
    const next = html.match(/<button\b[^>]*>下一步[\s\S]*?<\/button>/u)?.[0];
    assert.ok(previous);
    assert.match(previous, /lucide-arrow-left/u);
    assert.ok(next);
    assert.doesNotMatch(previous + next, /\bdisabled(?:=|\s|>)/u);
    assert.doesNotMatch(html, />确认数字人|>批量生成视频/u);
  }
  const output = renderOral({ ...f, stage: 'output', onPrevious() {} });
  assert.match(output, /<button\b[^>]*>(?:(?!<\/button>)[\s\S])*?<\/svg>上一步<\/button>/u);
});

test('public human cards separate detail triggers, selection, script order and voice preview states', () => {
  const human = DIGITAL_HUMANS[0], voice = ORAL_VOICES.find(item => item.id === human.voiceId);
  const html = renderHumanCard({ human, voice, checked: true, order: 2, playing: true });
  assert.match(html, /class="imm-card imm-public-person"/u);
  const radio = html.match(/<input\b[^>]*type="radio"[^>]*>/u)?.[0];
  assert.ok(radio?.includes('aria-label="选择' + human.name + '"'));
  assert.match(radio, /\bchecked=""/u);
  assert.match(radio, /name="oral-human-choice"/u);
  assert.match(html, /脚本 2/u);
  assert.match(html, /class="imm-public-voice is-playing"/u);
  assert.match(html, /public-person-pause\.svg/u);
  assert.ok(html.includes('aria-label="暂停试听' + human.name + '的音色"'));
  assert.equal((html.match(/<button\b/gu) || []).length, 3);
  const detailButtons = html.match(new RegExp('<button\\b[^>]*aria-label="查看' + human.name + '详情"[^>]*>', 'gu')) || [];
  assert.equal(detailButtons.length, 2);
  assert.ok(detailButtons.every(button => button.includes('aria-haspopup="dialog"') && !button.includes('aria-pressed')));
});

test('read-only selection and asset stages lock changes while retaining media previews', async () => {
  const f = await fixture('数字人口播', 1, 1);
  const selected = setHumanSelection(f.oral, [DIGITAL_HUMANS[0].id], f.entries, 1);
  const picker = renderOral({ ...f, oral: selected, readOnly: true });
  assert.doesNotMatch(picker, /type="checkbox"|oral-human-picker/u);
  const removal = picker.match(/<button\b[^>]*aria-label="移除脚本 1 的数字人"[^>]*>/u)?.[0];
  assert.match(removal, /\bdisabled=""/u);
  const previewButtons = picker.match(/<button\b[^>]*aria-label="试听[^"]*的音色"[^>]*>/gu) || [];
  assert.equal(previewButtons.length, 1);
  assert.ok(previewButtons.every(button => !/\bdisabled=""/u.test(button)));

  const scriptId = f.entries[0].script.id;
  const oral = { ...selected, rows: { ...selected.rows, [scriptId]: { ...selected.rows[scriptId],
    audio: { src: ORAL_VOICES[0].src } } } };
  const assets = renderOral({ ...f, oral, stage: 'assets', readOnly: true });
  assert.doesNotMatch(assets, /oral-human-picker/u);
  assert.match(assets, /<button type="button" class="dc-primary" disabled=""/u);
  assert.match(assets, /class="canvas-audio-node-player"/u);
});

test('legacy returned output permits manual approval and retains notification retry', async () => {
  const f = await fixture();
  const oral = { ...f.oral, strategy: 'combined', jobs: [{ id: 'job1', strategy: 'combined', rows: [{ id: 'r1', scriptId: f.entries[0].script.id, status: 'completed', snapshot: { scriptRevision: 2, configRevision: 1, task: { sequence: 1 } }, result: { src: '/result.mp4' }, review: { decision: 'returned', reason: '补充产品空镜' }, notification: { status: 'failed' } }] }] };
  const html = renderOral({ ...f, oral, stage: 'output' });
  assert.match(html, /重试通知/u);
  assert.doesNotMatch(html, /补充产品空镜|审核未通过|审核中/u);
  assert.ok(namedControls(html, '通过：脚本 1 成片').length);
  assert.match(html, /已选择 1 条 · 审核通过 0 条/u);
  const list = renderList({ nodes: f.nodes, rows: [f.row], date: day, oralBySchedule: { [f.scheduleId]: oral } });
  assert.doesNotMatch(list, /成片已退回|待审核/u);
});


test('historical completed output does not mark a newly changed configuration as completed', async () => {
  const f = await fixture('数字人口播', 1, 1);
  const id = f.entries[0].script.id;
  const oral = { ...f.oral, rows: { [id]: { ...f.oral.rows[id], configRevision: 4 } }, jobs: [{ id: 'old', strategy: 'separate', rows: [{ id: 'oldrow', scriptId: id, status: 'completed', snapshot: { scriptRevision: 2, configRevision: 1 }, review: { decision: 'approved' } }] }] };
  const html = renderList({ nodes: f.nodes, rows: [f.row], date: day, oralBySchedule: { [f.scheduleId]: oral } });
  assert.match(html, /class="dc-status"[^>]*>编辑中<\/span>/u);
  assert.doesNotMatch(html, />已完成</u);
});

async function outputFixture(statuses) {
  const f = await fixture('数字人口播', statuses.length, statuses.length);
  const selected = setHumanSelection(f.oral, DIGITAL_HUMANS.slice(0, statuses.length).map(human => human.id), f.entries, statuses.length);
  const job = { id: 'current-generation', strategy: 'separate', rows: f.entries.map((entry, index) => {
    const row = selected.rows[entry.script.id];
    const status = statuses[index];
    return { id: 'output-' + index, scriptId: row.scriptId, status, progress: status === 'completed' ? 100 : 10,
      snapshot: { scriptRevision: row.scriptRevision, configRevision: row.configRevision, row, task: entry.task },
      ...(status === 'completed' && { result: { src: '/generated-' + index + '.mp4' } }),
      ...(status === 'failed' && { error: '视频服务暂不可用' }),
      ...(status === 'awaiting-keyframes' && { keyframes: [{ src: '/frame-' + index + '.png' }] }) };
  }) };
  return { ...f, actions: { review() {}, download() {}, regenerate() {} }, oral: { ...selected, humansConfirmedAt: '2026-12-10T12:00:00Z', jobs: [job] } };
}

function renderOutputPage(f) {
  return renderPage({ nodes: f.nodes, rows: [f.row], date: day,
    entry: { date: day, rowId: f.row.id }, oral: { [f.scheduleId]: f.oral }, oralActions: f.actions });
}

function namedControls(html, label) {
  return [...html.matchAll(/<(?:button|a|input)\b[^>]*>/gu)].map(match => match[0])
    .filter(tag => tag.includes('aria-label="' + label + '"'));
}

function outputCards(html) {
  return [...html.matchAll(/<article\b[^>]*class="oral-result(?: [^"]*)?"[^>]*>[\s\S]*?<\/article>/gu)].map(match => match[0]);
}

function buttonWithText(html, text) {
  return [...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/gu)].map(match => match[0])
    .find(button => button.includes(text));
}

test('persisted queued generation resumes in step five with batch progress and one pending message', async () => {
  const f = await outputFixture(['queued', 'rendering']);
  const html = renderOutputPage(f);
  assert.match(html, /aria-current="step"><span>3<\/span>生成视频/u);
  assert.match(html, /aria-label="返回每日创作"/u);
  assert.equal((html.match(/<h1[^>]*>批量生成中\.\.\.<\/h1>/gu) || []).length, 1);
  assert.doesNotMatch(html, /<h2[^>]*>视频生成中|AI 自动生成口播片段并合成视频/u);
  assert.equal((html.match(/生成时间较长，将在任务完成后为您推送飞书通知/gu) || []).length, 1);
  assert.doesNotMatch(html, /oral-asset-list|oral-audio-cell|批量生成视频|历史版本保留|执行与成片审核/u);
  assert.match(html, /aria-label="视频生成与成片预览"/u);
  assert.match(html, /class="oral-generation-status"/u);
  assert.match(html, /<progress\b[^>]*aria-label="视频生成总进度"/u);
  assert.match(namedControls(html, '全选已完成成片')[0], /\bdisabled=""/u);
  assert.match(html, /已选择 0 条 · 审核通过 0 条/u);
  assert.match(buttonWithText(html, '批量下载'), /\bdisabled=""/u);
  assert.doesNotMatch(html, /批量通过/u);
  assert.doesNotMatch(html, /待审核|oral-result-review|示例视频，仅用于流程演示/u);
});

test('generation progress aggregates current rows and counts completed outputs as finished', async () => {
  for (const statuses of [['generating', 'rendering'], ['completed', 'rendering']]) {
    const f = await outputFixture(statuses);
    const rows = f.oral.jobs[0].rows;
    rows[0].progress = statuses[0] === 'completed' ? 0 : 20;
    rows[1].progress = 60;
    const html = renderOutputPage(f);
    const progress = html.match(/<progress\b[^>]*aria-label="视频生成总进度"[^>]*>/u)?.[0];
    assert.ok(progress);
    assert.match(progress, /\bmax="100"/u);
    assert.match(progress, new RegExp('\\bvalue="' + (statuses[0] === 'completed' ? 80 : 40) + '"', 'u'));
  }
});

test('completed generation exposes playable results with overlay regeneration, selection and review actions', async () => {
  const f = await outputFixture(['completed']);
  const html = renderOutputPage(f);
  assert.match(html, /aria-current="step"><span>3<\/span>生成视频/u);
  assert.equal((html.match(/<h1[^>]*>已完成<\/h1>/gu) || []).length, 1);
  assert.doesNotMatch(html, /<h2[^>]*>视频生成完成/u);
  assert.match(html, /<video\b[^>]*src="\/generated-0.mp4"/u);
  assert.match(html, /class="oral-result-body"/u);
  assert.doesNotMatch(html, /<video\b[^>]*\bcontrols(?:=|\s|>)/u);
  assert.match(html, /aria-label="播放脚本 1 视频"/u);
  assert.match(html, /aria-label="全屏播放脚本 1 视频"/u);
  assert.doesNotMatch(html, /class="oral-result-state"/u);
  assert.match(html, /class="oral-generation-details"/u);
  assert.doesNotMatch(html, /oral-video-meta|>MP4|时长/u);
  const [card] = outputCards(html);
  assert.ok(card);
  const [selected] = namedControls(card, '选择脚本 1 成片');
  assert.match(selected, /\btype="checkbox"/u);
  assert.match(selected, /\bchecked=""/u);
  assert.doesNotMatch(selected, /\bdisabled=""/u);
  const [regenerate] = namedControls(card, '重新生成脚本 1 成片');
  assert.ok(regenerate);
  const player = card.slice(0, card.indexOf('<div class="oral-generation-details">'));
  assert.ok(player.includes(regenerate), 'regeneration belongs in the preview, before the card actions');
  const [download] = namedControls(card, '下载脚本 1 成片');
  assert.ok(download);
  assert.doesNotMatch(download, /\bdisabled=""/u);
  assert.ok(namedControls(card, '通过：脚本 1 成片').length);
  assert.match(html, /已选择 1 条 · 审核通过 0 条/u);
  assert.match(html, /批量下载/u);
  assert.doesNotMatch(html, /批量通过/u);
  assert.doesNotMatch(html, /示例视频，仅用于流程演示/u);
  assert.doesNotMatch(html, /视频生成中|生成时间较长|oral-asset-list|批量生成视频|配置 v|脚本 v|历史版本保留/u);
});

test('completed batches provide a preview and download for every script', async () => {
  const f = await outputFixture(['completed', 'completed']);
  const html = renderOutputPage(f);
  assert.equal((html.match(/class="oral-result-body"/gu) || []).length, 2);
  for (const index of [0, 1]) {
    assert.match(html, new RegExp('<video\\b[^>]*src="/generated-' + index + '.mp4"', 'u'));
    assert.equal(namedControls(html, '下载脚本 ' + (index + 1) + ' 成片').length, 1);
    assert.equal(namedControls(html, '通过：脚本 ' + (index + 1) + ' 成片').length, 1);
    assert.equal(namedControls(html, '未通过：脚本 ' + (index + 1) + ' 成片').length, 1);
  }
  assert.match(html, /已选择 2 条 · 审核通过 0 条/u);
  assert.match(namedControls(html, '全选已完成成片')[0], /\bchecked=""/u);
  assert.equal((html.match(/type="checkbox"[^>]*aria-label="选择脚本 [12] 成片"[^>]*checked=""/gu) || []).length, 2);
  assert.doesNotMatch(html, /示例视频，仅用于流程演示/u);
});

test('output review states retain selection and count approvals separately from completed videos', async () => {
  const f = await outputFixture(['completed', 'completed', 'completed']);
  const rows = f.oral.jobs[0].rows;
  rows[0].review = { decision: 'approved' };
  rows[1].review = { decision: 'pending' };
  const html = renderOutputPage(f);
  const cards = outputCards(html);
  assert.equal(cards.length, 3);
  assert.match(cards[0], /审核通过/u);
  assert.doesNotMatch(html, /审核中|审核未通过/u);
  assert.doesNotMatch(namedControls(cards[1], '通过：脚本 2 成片')[0], /\bdisabled=""/u);
  assert.equal(namedControls(cards[0], '通过：脚本 1 成片').length, 0);
  assert.equal(namedControls(cards[1], '通过：脚本 2 成片').length, 1);
  assert.doesNotMatch(namedControls(cards[2], '通过：脚本 3 成片')[0], /\bdisabled=""/u);
  assert.match(html, /已选择 3 条 · 审核通过 1 条/u);
  assert.doesNotMatch(html, /批量通过/u);
  assert.doesNotMatch(buttonWithText(html, '批量下载'), /\bdisabled=""/u);
});

test('approved videos show their status while batch download stays available', async () => {
  const f = await outputFixture(['completed', 'completed']);
  f.oral.jobs[0].rows[0].review = { decision: 'approved' };
  f.oral.jobs[0].rows[1].review = { decision: 'approved' };
  const html = renderOutputPage(f);
  assert.match(html, /已选择 2 条 · 审核通过 2 条/u);
  assert.doesNotMatch(html, /批量通过/u);
  assert.doesNotMatch(buttonWithText(html, '批量下载'), /\bdisabled=""/u);
});

test('generation task completion remains independent of review and incomplete batches remain in editing', async () => {
  const f = await outputFixture(['completed', 'completed']);
  const list = renderList({ nodes: f.nodes, rows: [f.row], date: day, oralBySchedule: { [f.scheduleId]: f.oral } });
  assert.match(list, /class="dc-status"[^>]*data-tone="success"[^>]*>[\s\S]*?已完成<\/span>/u);
  assert.doesNotMatch(list, /已生成，待审核/u);

  const partial = { ...f.oral, jobs: f.oral.jobs.map(job => ({ ...job, rows: job.rows.slice(0, 1) })) };
  const partialList = renderList({ nodes: f.nodes, rows: [f.row], date: day, oralBySchedule: { [f.scheduleId]: partial } });
  assert.match(partialList, /class="dc-status"[^>]*data-tone="active"[^>]*>[\s\S]*?编辑中<\/span>/u);
  assert.doesNotMatch(partialList, />已完成<\/span>/u);
});

test('old generation snapshots do not reopen step five for a changed asset configuration', async () => {
  const f = await outputFixture(['completed']);
  const id = f.entries[0].script.id;
  f.oral = { ...f.oral, rows: { ...f.oral.rows, [id]: { ...f.oral.rows[id], configRevision: f.oral.rows[id].configRevision + 1 } } };
  const html = renderOutputPage(f);
  assert.match(html, /aria-current="step"><span>2<\/span>口播与空镜确认/u);
  assert.match(html, /批量生成视频/u);
  assert.doesNotMatch(html, /视频生成完成|src="\/generated-0.mp4"/u);
});

test('successful and failed output rows both expose regeneration and download controls', async () => {
  const f = await outputFixture(['completed', 'failed']);
  const html = renderOral({ ...f, stage: 'output' });
  assert.equal((html.match(/部分视频生成失败/gu) || []).length, 1);
  assert.match(html, /src="\/generated-0.mp4"/u);
  assert.match(html, /视频服务暂不可用/u);
  assert.equal((html.match(/重新生成<\/button>/gu) || []).length, 2);
  assert.equal(namedControls(html, '下载脚本 1 成片').length, 1);
  const [unavailable] = namedControls(html, '下载脚本 2 成片');
  assert.match(unavailable, /\bdisabled=""/u);
  assert.match(unavailable, /title="暂无可下载成片"/u);
  const [failedSelection] = namedControls(html, '选择脚本 2 成片');
  assert.match(failedSelection, /\bdisabled=""/u);
  assert.doesNotMatch(failedSelection, /\bchecked=""/u);
  assert.match(html, /已选择 1 条 · 审核通过 0 条/u);
  assert.doesNotMatch(html, /视频生成中|生成时间较长|oral-asset-list/u);
});

test('legacy keyframe output retains the review action in step five', async () => {
  const f = await outputFixture(['awaiting-keyframes']);
  const html = renderOral({ ...f, stage: 'output' });
  assert.match(html, /请确认视频关键帧/u);
  assert.match(html, /src="\/frame-0.png"/u);
  assert.match(html, /确认关键帧并继续/u);
  assert.doesNotMatch(html, /oral-asset-list|批量生成视频/u);
});


test('newest matching generation supersedes earlier completed output for the same script', async () => {
  const f = await outputFixture(['completed']);
  const previous = { ...f.oral.jobs[0], createdAt: '2026-12-10T12:00:00Z' };
  const latest = { ...previous, id: 'new-generation', createdAt: '2026-12-10T12:05:00Z',
    rows: previous.rows.map(row => ({ ...row, status: 'queued', result: undefined, progress: 0 })) };
  f.oral = { ...f.oral, jobs: [previous, latest] };
  const outputs = oralGenerationOutputs(f.oral);
  assert.equal(outputs.length, 1);
  assert.equal(outputs[0].job.id, latest.id);
  const page = renderOutputPage(f);
  assert.match(page, /<h1[^>]*>批量生成中\.\.\.<\/h1>/u);
  assert.doesNotMatch(page, /视频生成完成|src="\/generated-0.mp4"/u);
  const list = renderList({ nodes: f.nodes, rows: [f.row], date: day, oralBySchedule: { [f.scheduleId]: f.oral } });
  assert.match(list, /class="dc-status"[^>]*>[\s\S]*?生成中<\/span>/u);
  assert.doesNotMatch(list, />已完成</u);
});

test('video URL aliases retain playable previews and downloads', async () => {
  for (const field of ['videoUrl', 'url']) {
    const f = await outputFixture(['completed']);
    f.oral.jobs[0].rows[0].result = { [field]: '/alias.mp4' };
    const html = renderOutputPage(f);
    assert.match(html, /<video\b[^>]*src="\/alias.mp4"/u);
    const [download] = namedControls(html, '下载脚本 1 成片');
    assert.ok(download);
    assert.doesNotMatch(download, /\bdisabled=""/u);
    assert.match(html, /已选择 1 条 · 审核通过 0 条/u);
    assert.doesNotMatch(html, /oral-generation-progress/u);
  }
});

test('a video URL on an active row does not finish generation or enable review', async () => {
  const f = await outputFixture(['rendering']);
  f.oral.jobs[0].rows[0].result = { videoUrl: '/in-flight.mp4' };
  f.oral.jobs[0].rows[0].progress = 65;
  const html = renderOutputPage(f);
  assert.match(html, /<h1[^>]*>批量生成中/u);
  assert.doesNotMatch(html, /<h1[^>]*>已完成<\/h1>/u);
  assert.match(html, /已完成 0 \/ 1 条视频/u);
  assert.match(html, /<progress\b[^>]*value="65"[^>]*aria-label="视频生成总进度"/u);
  assert.match(html, /已选择 0 条 · 审核通过 0 条/u);
  assert.match(namedControls(html, '选择脚本 1 成片')[0], /\bdisabled=""/u);
  assert.match(namedControls(html, '通过：脚本 1 成片')[0], /\bdisabled=""/u);
  assert.match(namedControls(html, '未通过：脚本 1 成片')[0], /\bdisabled=""/u);
});

test('active batches do not round up to 100 percent before every video is ready', async () => {
  const f = await outputFixture(['completed', 'rendering']);
  f.oral.jobs[0].rows[1].progress = 99;
  const html = renderOutputPage(f);
  assert.match(html, /<progress\b[^>]*value="99"[^>]*aria-label="视频生成总进度"/u);
});

test('failed regenerations retain the last successful video for preview and download', async () => {
  const f = await outputFixture(['failed']);
  f.oral.jobs[0].rows[0].previousResult = { src: '/previous-success.mp4' };
  const html = renderOutputPage(f);
  assert.match(html, /<video\b[^>]*src="\/previous-success.mp4"/u);
  const [download] = namedControls(html, '下载脚本 1 上次成片');
  assert.match(download, /^<a\b[^>]*href="\/previous-success.mp4"/u);
  assert.match(download, /\bdownload=/u);
  assert.match(html, /上次成片/u);
  assert.match(html, /重新生成<\/button>/u);
  assert.doesNotMatch(html, /暂无可下载成片/u);
  const [selection] = namedControls(html, '选择脚本 1 成片');
  assert.match(selection, /\bdisabled=""/u);
  assert.doesNotMatch(selection, /\bchecked=""/u);
  assert.match(html, /已选择 0 条 · 审核通过 0 条/u);
});

test('regenerating a success keeps its download without counting the old result as completed', async () => {
  const f = await outputFixture(['rendering']);
  f.oral.jobs[0].rows[0].previousResult = { src: '/previous-success.mp4' };
  const html = renderOutputPage(f);
  assert.match(html, /<h1[^>]*>批量生成中/u);
  assert.match(html, /已完成 0 \/ 1 条视频/u);
  const [download] = namedControls(html, '下载脚本 1 上次成片');
  assert.match(download, /^<a\b[^>]*href="\/previous-success.mp4"/u);
  assert.match(download, /\bdownload=/u);
  assert.match(html, /<button\b[^>]*disabled=""[^>]*>[\s\S]*?生成中…<\/button>/u);
  assert.match(html, /已选择 0 条 · 审核通过 0 条/u);
});

test('read-only output blocks regeneration while preserving available downloads', async () => {
  const f = await outputFixture(['completed']);
  const html = renderOral({ ...f, stage: 'output', readOnly: true });
  assert.match(namedControls(html, '重新生成脚本 1 成片')[0], /\bdisabled=""/u);
  assert.match(namedControls(html, '通过：脚本 1 成片')[0], /\bdisabled=""/u);
  assert.match(namedControls(html, '未通过：脚本 1 成片')[0], /\bdisabled=""/u);
  assert.doesNotMatch(namedControls(html, '下载脚本 1 成片')[0], /\bdisabled=""/u);
  assert.doesNotMatch(namedControls(html, '选择脚本 1 成片')[0], /\bdisabled=""/u);
  assert.doesNotMatch(html, /批量通过/u);
  assert.doesNotMatch(buttonWithText(html, '批量下载'), /\bdisabled=""/u);
});


test('asset confirmation places a shared match button in each script heading and respects read-only mode', async () => {
  const f = await fixture('数字人口播', 2, 2);
  for (const readOnly of [false, true]) {
    const html = renderOral({ ...f, stage: 'assets', readOnly });
    const headings = [...html.matchAll(/<header class="oral-script-assets-heading">([\s\S]*?)<\/header>/gu)];
    assert.equal(headings.length, 2);
    for (const [index, heading] of headings.entries()) {
      assert.ok(heading[1].includes('aria-label="匹配素材：脚本 ' + (index + 1) + '"'));
      assert.match(heading[1], /im-ref-action/u);
      assert.match(heading[1], /match-assets.svg/u);
      assert.equal(/disabled=""/u.test(heading[1]), readOnly);
    }
  }
});


test('shared graphic confirmation renders only the copy table and inline vehicle images for three outputs', async () => {
  const f = await fixture('图文讲解', 3, 1), entries = collectGraphicTasks(f.nodes);
  const template = GRAPHIC_TEMPLATES[0], wiki = comparisonDemoWiki();
  const shared = { scriptId: entries[0].script.id, scriptRevision: entries[0].script.revision,
    theme: '竞品对比（理想i6、小鹏 G9L、腾势N8）', approvalActive: true, configRevision: 2,
    templateId: template.id, template, wiki, status: 'copy' };
  shared.pages = generateGraphicContent({ row: shared, template, wiki }).pages.map(page => ({ ...page,
    assets: matchComparisonDemoAssets(page, template).assets, matchedAt: 'matched' }));
  const run = { sharedContent: shared, rows: Object.fromEntries(entries.map(entry => [entry.script.id, {
    scriptId: entry.script.id, scriptRevision: entry.script.revision, sequence: entry.task.sequence, approvalActive: true, pages: [],
  }])) };
  for (const readOnly of [false, true]) {
    const html = renderPage({ nodes: f.nodes, rows: [f.row], date: day, entry: { date: day, rowId: f.row.id }, readOnly,
      graphic: { [f.scheduleId]: run }, graphicActions: { templates: GRAPHIC_TEMPLATES, confirmSharedContent() {}, generateImages() {} } });
    assert.equal((html.match(/role="radiogroup"/gu) || []).length, 0);
    assert.equal((html.match(/type="radio"/gu) || []).length, 0);
    assert.equal((html.match(/checked=""/gu) || []).length, 0);
    assert.equal((html.match(/<table\b/gu) || []).length, 1);
    assert.equal((html.match(/aria-label="替换配图：/gu) || []).length, readOnly ? 0 : 4);
    assert.equal((html.match(/<textarea\b/gu) || []).length, 24);
    assert.doesNotMatch(html, /graphic-copy-template|graphic-assets-stage|graphic-template-slot|复用一套素材/u);
    assert.match(html, /生成 3 组 · 每组 1 页 · 内容已就绪/u);
    assert.match(html, readOnly ? /class="dc-primary" disabled=""/u : /class="dc-primary" aria-busy="false"/u);
  }
});

test('video cards show independent pending progress without a total status card', async () => {
  const f = await outputFixture(['queued', 'rendering', 'completed']);
  const rows = f.oral.jobs[0].rows;
  rows[0].progress = 0;
  rows[1].progress = 68;
  const html = renderOutputPage(f), cards = outputCards(html);
  assert.equal(cards.length, 3);
  assert.doesNotMatch(html, /oral-generation-status|视频生成总进度|生成时间较长/u);
  assert.match(cards[0], /data-state="generating"[^>]*aria-busy="true"/u);
  assert.match(cards[0], /排队中/u);
  assert.equal(namedControls(cards[0], '重新生成脚本 1 成片').length, 0);
  assert.equal(namedControls(cards[1], '重新生成脚本 2 成片').length, 0);
  assert.equal(namedControls(cards[2], '重新生成脚本 3 成片').length, 1);
  assert.match(cards[0], /<progress\b[^>]*value="0"[^>]*aria-label="脚本 1 生成进度"/u);
  assert.match(cards[1], /视频生成中/u);
  assert.match(cards[1], /<progress\b[^>]*value="68"[^>]*aria-label="脚本 2 生成进度"/u);
  assert.match(cards[2], /src="\/generated-2.mp4"/u);
  assert.doesNotMatch(cards[2], /oral-video-generation/u);
  rows[1].progress = 100;
  assert.match(outputCards(renderOutputPage(f))[1], /<progress\b[^>]*value="99"/u);
});
