import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureDailyTask, updateDailyTaskBrief, regenerateDailyTask, normalizeScheduleRows, productionScriptsForSchedule } from './im-canvas-production-workflow.js';
import { taskDrawCount, latestMixcutOutputs } from './im-canvas-production-draws.js';
import { generateGraphicContent, GRAPHIC_TEMPLATES } from './im-canvas-graphic-adapters.js';

test('draw counts persist across task opening, brief confirmation and group expansion', () => {
  const row = { id:'draw-test', date:'2026-12-13',contentType:'数字人口播',quantity:5,theme:'LS9 体验',sellingPoints:'座舱' };
  const opened = ensureDailyTask({}, { row });
  assert.equal(taskDrawCount(opened.state.nodes,opened.runId),1,'legacy omission remains one output');
  const nodes = updateDailyTaskBrief(opened.state.nodes,opened.runId,{ quantity:5,drawCount:4,sellingPoints:'座舱' });
  const restored = ensureDailyTask({ version:1,nodes },{ row });
  assert.equal(taskDrawCount(restored.state.nodes,opened.runId),4);
  const confirmed = regenerateDailyTask(restored.state.nodes,opened.runId,{ quantity:5,drawCount:4,sellingPoints:'座舱' });
  assert.equal(productionScriptsForSchedule(confirmed,opened.runId).length,5);
  assert.ok(productionScriptsForSchedule(confirmed,opened.runId).every(node => node.production.task.drawCount === 4));
  for (const drawCount of [0,-1,1.5,'4',null]) assert.equal(normalizeScheduleRows([{ ...row,drawCount }],row.date).rows.length,0);
});

test('new graphic content consolidates a multi-point brief into one complete poster', () => {
  const input = { row:{ theme:'周末出行',sellingPoints:'空间；储物；座舱',drawCount:4 },template:GRAPHIC_TEMPLATES.find(item => item.id === 'graphic-selling'),wiki:{ records:[],missingFacts:[] } };
  const result = generateGraphicContent(input);
  assert.equal(result.pages.length,1);
  for (const point of ['空间','储物','座舱']) assert.ok(result.pages[0].copy.body.includes(point));
  assert.ok(generateGraphicContent({ ...input,row:{ ...input.row,drawCount:undefined } }).pages.length > 1,'legacy multipage input remains readable');
});

test('mixcut latest results merge regenerated slots and ignore outdated material plans', () => {
  const original = { id:'initial',createdAt:1,planToken:'current',configToken:'config',rows:[1,2,3,4].map(drawIndex => ({ id:'draw-' + drawIndex,variantId:'group-1',drawIndex,status:'completed' })) };
  const replacement = { id:'new',createdAt:2,planToken:'current',configToken:'config',regeneratedFrom:{ jobId:'initial',rowId:'draw-2' },rows:[{ id:'new-2',variantId:'group-1',drawIndex:2,status:'queued' }] };
  const stale = { id:'old-plan',createdAt:3,planToken:'old',configToken:'old',rows:[{ id:'old',variantId:'group-1',drawIndex:1 }] };
  const outputs = latestMixcutOutputs({ plan:{ planToken:'current',configToken:'config' },jobs:[replacement,original,stale] });
  assert.equal(outputs.length,4);
  assert.equal(outputs.filter(item => item.row.status === 'queued').length,1);
  assert.ok(outputs.every(item => item.job.id !== stale.id));
});
