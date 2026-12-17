import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureDailyTask, confirmProductionTasks, markScriptRunning, applyScriptGeneration, applyScriptCheck,
  approveProductionScripts, collectApprovedScripts, productionScriptsForSchedule, productionSummary } from './im-canvas-production-workflow.js';
import { resetDailyDownstream, resetProductionRun, commitDailyScriptDraft, commitOralAssetDraft, resetDailyProgress } from './im-canvas-daily-reset.js';
import { mergeProductionJob } from './im-canvas-production-jobs.js';
import { reconcileOralRun } from './im-canvas-production-assets.js';

function fixture() {
  const row = { id: 'talk', date: '2026-12-10', contentType: '数字人口播', quantity: 1, theme: '家庭出行', sellingPoints: '' };
  const task = ensureDailyTask(undefined, { row });
  let nodes = confirmProductionTasks(task.state.nodes, task.runId);
  const id = productionScriptsForSchedule(nodes, task.runId)[0].id;
  nodes = markScriptRunning(nodes, id, 'test');
  nodes = applyScriptGeneration(nodes, id, { attemptId: 'test', inputRevision: 1, body: '已确认脚本' });
  nodes = applyScriptCheck(nodes, id, { attemptId: 'test', inputRevision: 2, result: { passed: true } });
  nodes = approveProductionScripts(nodes, task.runId);
  return { nodes, id, scheduleId: task.runId };
}

test('legacy type aliases retain script membership, approvals and canonical handoff', () => {
  const { nodes, id, scheduleId } = fixture();
  for (const legacyIn of ['script', 'schedule']) {
    const legacy = nodes.map(node => node.production.role === legacyIn ? { ...node, production: { ...node.production,
      ...(legacyIn === 'script' ? { task: { ...node.production.task, contentType: '数字人讲车' } }
        : { rows: node.production.rows.map(row => ({ ...row, contentType: '数字人讲车' })) }) } } : node);
    assert.equal(productionScriptsForSchedule(legacy, scheduleId)[0].id, id);
    assert.equal(productionSummary(legacy, scheduleId).byType['数字人口播'].approved, 1);
    assert.equal(collectApprovedScripts(legacy)[0].task.contentType, '数字人口播');
    assert.equal(collectApprovedScripts(legacy)[0].script.body, '已确认脚本');
  }
  const changed = nodes.map(node => node.id === id ? { ...node, production: { ...node.production,
    task: { ...node.production.task, theme: '其他主题' } } } : node);
  assert.equal(productionScriptsForSchedule(changed, scheduleId).length, 0);
});

test('reset rejects recovered old jobs and accepts newly submitted jobs', () => {
  const old = { id: 'old', createdAt: '2026-12-10T12:00:00Z' };
  const run = resetProductionRun({ jobs: [old], ignoredJobIds: ['older'] }, {}, Date.parse('2026-12-10T13:00:00Z'));
  assert.equal(mergeProductionJob(run, old), run);
  assert.equal(mergeProductionJob(run, { ...old, id: 'late-poll' }), run);
  assert.equal(mergeProductionJob(run, { ...old, id: 'new', createdAt: '2026-12-10T14:00:00Z' }).jobs[0].id, 'new');
  assert.deepEqual(resetProductionRun(run).ignoredJobIds, ['older', 'old']);
});

test('reset preserves other tasks and monotonic configuration versions', () => {
  const { nodes, scheduleId } = fixture();
  const entries = collectApprovedScripts(nodes);
  let run = reconcileOralRun(undefined, entries);
  run = { ...run, humansConfirmedAt: 'confirmed', jobs: [{ id: 'old' }],
    rows: Object.fromEntries(Object.entries(run.rows).map(([id, row]) => [id, { ...row, configRevision: 25, audio: { src: 'old' } }])) };
  const daily = { nodes, oral: { [scheduleId]: run, other: { preserve: true } }, mixcut: { [scheduleId]: { configRevision: 20 } } };
  const reset = resetDailyDownstream(daily, scheduleId);
  assert.equal(reset.oral.other, daily.oral.other);
  assert.equal(daily.oral[scheduleId], run);
  assert.equal(reset.oral[scheduleId].humansConfirmedAt, undefined);
  assert.equal(reset.oral[scheduleId].jobs, undefined);
  const reconciled = reconcileOralRun(reset.oral[scheduleId], entries);
  assert.ok(Object.values(reconciled.rows)[0].configRevision > 25);
  assert.equal(Object.values(reconciled.rows)[0].audio, undefined);
  assert.equal(reset.mixcut[scheduleId].configRevision, 21);
});

test('script draft remains isolated until commit and resets only the target downstream', () => {
  const { nodes, id, scheduleId } = fixture();
  const daily = { nodes, oral: { [scheduleId]: { jobs: [{ id: 'result' }] }, other: { jobs: [{ id: 'keep' }] } } };
  let draft = markScriptRunning(nodes, id, 'new');
  draft = applyScriptGeneration(draft, id, { attemptId: 'new', inputRevision: 2, body: '修改后的脚本' });
  draft = applyScriptCheck(draft, id, { attemptId: 'new', inputRevision: 3, result: { passed: true } });
  assert.equal(collectApprovedScripts(daily.nodes)[0].script.body, '已确认脚本');
  assert.equal(daily.oral[scheduleId].jobs.length, 1);
  const committed = commitDailyScriptDraft(daily, scheduleId, draft, [id], true);
  assert.equal(collectApprovedScripts(committed.nodes)[0].script.body, '修改后的脚本');
  assert.equal(committed.oral[scheduleId].jobs, undefined);
  assert.equal(committed.oral.other, daily.oral.other);
  const locked = { ...daily, nodes: nodes.map(node => node.id === scheduleId ? { ...node, locked: true } : node) };
  assert.equal(commitDailyScriptDraft(locked, scheduleId, draft, [id], true), locked);
});

test('confirmed oral drafts preserve background jobs and unchanged group inputs', () => {
  const makeRow = id => ({ scriptId:id,scriptRevision:1,configRevision:1,humanId:'person',voiceId:'voice',assets:{ scene:{ id:'old' } } });
  const baseline={ rows:{ one:makeRow('one'),two:makeRow('two') },jobs:[{ id:'job',status:'running' }] };
  const draft=structuredClone(baseline); draft.rows.one.configRevision=2; draft.rows.one.assets.scene.id='new';
  const latest=structuredClone(baseline); latest.jobs[0].status='completed'; latest.rows.two.audio={ id:'background-audio',src:'/audio.mp3' };
  latest.archived={ video:{ id:'archived' } };
  const committed=commitOralAssetDraft(latest,baseline,draft);
  assert.equal(committed.jobs,latest.jobs); assert.equal(committed.jobs[0].status,'completed');
  assert.equal(committed.rows.two,latest.rows.two); assert.equal(committed.archived,latest.archived);
  assert.equal(committed.rows.one.assets.scene.id,'new'); assert.equal(baseline.rows.one.assets.scene.id,'old');
  latest.rows.one.configRevision++;
  assert.throws(()=>commitOralAssetDraft(latest,baseline,draft),/资产配置已更新/);
});

test('refresh resets all three daily workflows, ignores old jobs and preserves task inputs and unrelated nodes', () => {
  const ids=['oral','graphic','mixcut'];
  const controls=ids.map((id,index)=>({ id,production:{ role:'schedule',dailyRowId:id,revision:4,generation:2,tasksConfirmedAt:'confirmed',
    rows:[{ id,date:'2026-12-13',quantity:5,drawCount:4,theme:'主题',sellingPoints:'卖点',contentType:['数字人口播','图文讲解','产品混剪'][index] }],selectedRowIds:[id] } }));
  const other={ id:'unrelated',content:'保留' };
  const source={ version:1,nodes:[...controls,...ids.map(id=>({ id:id+'-script',production:{ role:'script',scheduleId:id,status:'checking' } })),other],
    oral:{ oral:{ rows:{ old:{ scriptId:'old',configRevision:3 } },jobs:[{ id:'old-oral' }],presenterId:'person',uploadedTemplates:[{ id:'template' }] } },
    graphic:{ graphic:{ rows:{ old:{ pages:[{ status:'generating' }] } },exports:[{ id:'archived' }] } },
    mixcut:{ mixcut:{ stage:3,configRevision:8,jobs:[{ id:'old-mixcut' }] } } };
  const before=structuredClone(source),reset=resetDailyProgress(source,100);
  assert.deepEqual(source,before);
  assert.equal(reset.nodes.length,4);assert.equal(reset.nodes.at(-1),other);
  for (const control of reset.nodes.slice(0,3)) {
    assert.equal(control.production.tasksConfirmedAt,undefined);assert.ok(control.production.generation>2);
    assert.deepEqual(control.production.rows,source.nodes.find(node=>node.id===control.id).production.rows);
  }
  assert.deepEqual(reset.oral.oral.rows,{});assert.equal(reset.oral.oral.presenterId,'person');
  assert.deepEqual(reset.oral.oral.uploadedTemplates,[{ id:'template' }]);
  assert.equal(mergeProductionJob(reset.oral.oral,{ id:'old-oral',kind:'oral',rows:[] }),reset.oral.oral);
  assert.equal(mergeProductionJob(reset.mixcut.mixcut,{ id:'old-mixcut',kind:'mixcut',rows:[] }),reset.mixcut.mixcut);
  assert.equal(reset.mixcut.mixcut.stage,undefined);assert.equal(reset.mixcut.mixcut.plan,undefined);
  assert.ok(reset.mixcut.mixcut.configRevision>8);
});

test('refresh and initial task confirmation allocate fresh identities without reusing a previous server configuration', () => {
  const first=fixture();
  let state={ version:1,nodes:first.nodes };
  const oldId=first.id;
  const initial=resetDailyProgress(state,100);
  const secondNodes=confirmProductionTasks(initial.nodes,first.scheduleId);
  const secondId=productionScriptsForSchedule(secondNodes,first.scheduleId)[0].id;
  assert.notEqual(secondId,oldId);assert.ok(secondId.endsWith('-generation-100'));
  state=resetDailyProgress({ ...initial,nodes:secondNodes },101);
  const thirdNodes=confirmProductionTasks(state.nodes,first.scheduleId);
  assert.notEqual(productionScriptsForSchedule(thirdNodes,first.scheduleId)[0].id,secondId);
  const opened=ensureDailyTask(state,{ row:{ id:'new-task',date:'2026-12-13',contentType:'数字人口播',quantity:1,theme:'新任务',sellingPoints:'' } });
  const confirmed=confirmProductionTasks(opened.state.nodes,opened.runId);
  assert.ok(productionScriptsForSchedule(confirmed,opened.runId)[0].id.endsWith('-generation-101'));
});
