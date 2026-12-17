import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateMixcutCopy } from './im-canvas-mixcut-copy-migration.js';
import { LS9_MIXCUT_THEME, LS9_MIXCUT_PARAGRAPHS, LS9_MIXCUT_BRIEF } from './im-canvas-mixcut-brief.js';
import { ensureDailyTask, confirmProductionTasks } from './im-canvas-production-workflow.js';
import { mixcutSectionGroups, mixcutMockCopy, ls9MixcutScriptBody } from './im-canvas-mixcut-input.js';

test('existing LS9 demo titles retain only two lines and the remaining copy moves into narration', () => {
  const initial = ensureDailyTask({}, { row:{ id:'ls9', date:'2026-12-12', contentType:'产品混剪', quantity:2, theme:LS9_MIXCUT_THEME, sellingPoints:'LS9' } });
  const nodes = confirmProductionTasks(initial.state.nodes, initial.runId).map(node => node.production.role !== 'script' ? node : { ...node,
    content: '主题：' + LS9_MIXCUT_THEME + '\n\n' + LS9_MIXCUT_PARAGRAPHS.map((text, index) => `镜头${index + 1}｜${index ? '驾驶及空间' : '旗舰车型全貌与预售信息'}\n画面：LS9 驾驶\n旁白：${text.replace(/\n/gu, ' ')}`).join('\n\n') });
  const scripts = nodes.filter(node => node.production.role === 'script');
  const old = { titles:['一级', '二级', LS9_MIXCUT_PARAGRAPHS.join('\n\n')], notes:{ left:'自定义备注' } };
  const daily = { nodes, mixcut:{ [initial.runId]:{ presentation:old, configRevision:3, plan:{ ready:true }, jobs:[],
    scriptCopies:{ [scripts[0].id]:{ presentation:old }, [scripts[1].id]:{ presentation:{ ...old, titles:['一级','二级','用户改写的第三行'] } } } } } };
  const next = migrateMixcutCopy(daily), run = next.mixcut[initial.runId];
  assert.equal(run.presentation.titles[2], LS9_MIXCUT_PARAGRAPHS[0]);
  assert.equal(run.scriptCopies[scripts[0].id].presentation.notes.left, '自定义备注');
  assert.equal(run.scriptCopies[scripts[1].id].presentation.titles[2], '用户改写的第三行');
  assert.equal(run.plan, undefined);
  assert.equal(run.configRevision, 4);
  const copy = mixcutSectionGroups(next.nodes.find(node => node.id === scripts[0].id).content);
  assert.equal(copy[0].text, LS9_MIXCUT_PARAGRAPHS[1].replace(/\n/gu, ' '));
  assert.equal(copy[1].text, LS9_MIXCUT_PARAGRAPHS.slice(2,-1).map(text => text.replace(/\n/gu, ' ')).join('\n\n'));
  assert.equal(copy[2].text, LS9_MIXCUT_PARAGRAPHS.at(-1).replace(/\n/gu, ' '));
  assert.equal(migrateMixcutCopy(next), next, 'the repair runs only once');
});


test('the second saved LS9 task adopts the first task brief and all copy while retaining independent IDs', () => {
  const sourceRow = { id:'mock-2026-12-12-ls9-presale-chassis-driving', date:'2026-12-12', contentType:'视频混剪', quantity:2,
    theme:LS9_MIXCUT_THEME, sellingPoints:LS9_MIXCUT_BRIEF, projectName:'LS9预热炒作' };
  const targetRow = { ...sourceRow, id:'mock-2026-12-12-ls9-presale-flagship',
    theme:'LS9预售-全新LS9 2.0，2026年旗舰定鼎之作｜35万级9系旗舰，50万内最强', sellingPoints:'旧版旗舰文案' };
  const source = ensureDailyTask({}, { row:sourceRow });
  const target = ensureDailyTask({ nodes:confirmProductionTasks(source.state.nodes, source.runId) }, { row:targetRow });
  const nodes = confirmProductionTasks(target.state.nodes, target.runId).map(node => node.production.role !== 'script' ? node : { ...node,
    content:node.production.scheduleId === source.runId ? ls9MixcutScriptBody(node.production.task) : '镜头1｜旧版旗舰\n旁白：原来的旗舰卖点' });
  const sourceScripts = nodes.filter(node => node.production?.scheduleId === source.runId);
  const targetScripts = nodes.filter(node => node.production?.scheduleId === target.runId);
  const copy = mixcutMockCopy(sourceRow);
  const sourceRun = { presentation:{ titles:copy.titles, notes:copy.notes, voiceId:'warm-female', bgmId:'warm' },
    templateId:'tech', plan:{ ready:true }, jobs:[{ id:'source-job' }],
    scriptCopies:Object.fromEntries(sourceScripts.map(script => [script.id, { presentation:{ titles:copy.titles, notes:copy.notes, voiceId:'warm-female' } }])) };
  const daily = { nodes, mixcut:{ [source.runId]:sourceRun, [target.runId]:{ plan:{ ready:true }, jobs:[], configRevision:4 } } };
  const next = migrateMixcutCopy(daily), run = next.mixcut[target.runId];
  assert.equal(next.mixcut[source.runId], sourceRun, 'the completed source task remains intact');
  for (const original of sourceScripts) assert.equal(next.nodes.find(node => node.id === original.id), original);
  const control = next.nodes.find(node => node.id === target.runId);
  assert.equal(control.title, LS9_MIXCUT_THEME);
  assert.equal(control.production.rows[0].sellingPoints, LS9_MIXCUT_BRIEF);
  assert.equal(control.production.rows[0].id, targetRow.id);
  assert.deepEqual(run.presentation, sourceRun.presentation);
  assert.equal(run.templateId, sourceRun.templateId);
  assert.equal(run.targetModel, 'LS9');
  assert.equal(run.plan, undefined);
  assert.equal(run.stage, 1);
  assert.equal(run.configRevision, 5);
  for (let index = 0; index < targetScripts.length; index++) {
    const script = next.nodes.find(node => node.id === targetScripts[index].id);
    assert.equal(script.production.task.theme, LS9_MIXCUT_THEME);
    assert.equal(script.production.task.sellingPoints, LS9_MIXCUT_BRIEF);
    assert.equal(script.production.task.sourceRowId, targetRow.id);
    assert.equal(script.content, sourceScripts[index].content);
    assert.deepEqual(run.scriptCopies[script.id].presentation, { ...sourceRun.presentation, ...sourceRun.scriptCopies[sourceScripts[index].id].presentation });
    assert.equal(run.scriptCopies[script.id].flowerConfirmedFor, undefined);
  }
  assert.equal(migrateMixcutCopy(next), next, 'the alignment is idempotent');
});

test('saved second tasks also get full LS9 copy when the first task has not been opened', () => {
  const initial = ensureDailyTask({}, { row:{ id:'mock-2026-12-12-ls9-presale-flagship', date:'2026-12-12', contentType:'视频混剪', quantity:1,
    theme:'LS9预售-全新LS9 2.0，2026年旗舰定鼎之作｜35万级9系旗舰，50万内最强', sellingPoints:'旧文案' } });
  const daily = { nodes:confirmProductionTasks(initial.state.nodes, initial.runId), mixcut:{} };
  const next = migrateMixcutCopy(daily), run = next.mixcut[initial.runId];
  const script = next.nodes.find(node => node.production.role === 'script');
  assert.deepEqual(run.presentation.titles, mixcutMockCopy({ theme:LS9_MIXCUT_THEME }).titles);
  assert.equal(mixcutSectionGroups(script.content)[0].text, LS9_MIXCUT_PARAGRAPHS[1].replace(/\n/gu, ' '));
  assert.equal(script.production.status, 'needs-check');
  const running = { ...daily, mixcut:{ [initial.runId]:{ jobs:[{ rows:[{ status:'rendering' }] }] } } };
  assert.equal(migrateMixcutCopy(running), running);
});
