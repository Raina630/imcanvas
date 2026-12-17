import test from 'node:test';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { ORAL_PRESENTERS, ORAL_TEMPLATES, defaultOralPresentation, setOralPresentation, addOralTemplate } from './im-canvas-oral-presentation.js';
import { setOralPresenter, reconcileOralRun } from './im-canvas-production-assets.js';
import { resetDailyDownstream, oralConfigSignature } from './im-canvas-daily-reset.js';
import { oralDemoBody, ORAL_DEMO_COPY } from './im-canvas-oral-demo-copy.js';
import { checkMockScriptBody, MOCK_SCRIPT_REVIEW_EXAMPLES } from './im-canvas-production-adapters.js';

const entries = [1, 2].map(sequence => ({ scheduleId: 'schedule', task: { id: 'task-' + sequence, sequence,
  theme: '全新LS9', contentType: '数字人口播', sellingPoints: '科技座舱' }, script: { id: 'script-' + sequence, revision: 2 } }));
function fixture() {
  const run = setOralPresenter(undefined, ORAL_PRESENTERS[0].id, entries, 2);
  return { ...run, jobs: [{ id: 'existing-job', rows: [{ status: 'completed', review: { decision: 'approved' } }] }], rows: Object.fromEntries(Object.entries(run.rows).map(([id, row]) => [id,
    { ...row, audio: { id: 'existing-audio', src: 'assets/voice.mp3' }, confirmedRevision: row.configRevision, confirmedAt: 'confirmed' }])) };
}
test('all four presenters, their voices and outfits, and six templates resolve to bundled media', async () => {
  assert.deepEqual(ORAL_PRESENTERS.map(item => item.name), ['财哥', '菲菲', '阳哥', '珊珊']);
  for (const person of ORAL_PRESENTERS) {
    assert.ok(person.outfits.length);
    for (const src of [person.avatar, person.views, person.voiceSrc, ...person.outfits.map(item => item.src)]) await access(new URL(src, import.meta.url));
    assert.equal(defaultOralPresentation(person.id).outfitId, person.outfits[0].id);
  }
  assert.equal(ORAL_TEMPLATES.length, 6);
  for (const item of ORAL_TEMPLATES) await access(new URL(item.src, import.meta.url));
});
test('presentation edits remain local to a script and preserve render identity, audio and completed reviews', () => {
  const run = fixture(), signature = oralConfigSignature(run);
  const next = setOralPresentation(run, 'script-1', { outfitId: ORAL_PRESENTERS[0].outfits[1].id, template: ORAL_TEMPLATES[2] });
  assert.equal(next.rows['script-2'], run.rows['script-2']);
  assert.equal(next.rows['script-1'].audio, run.rows['script-1'].audio);
  assert.equal(next.rows['script-1'].configRevision, run.rows['script-1'].configRevision);
  assert.equal(next.rows['script-1'].confirmedRevision, run.rows['script-1'].confirmedRevision);
  assert.equal(next.jobs, run.jobs);
  assert.equal(oralConfigSignature(next), signature);
  assert.equal(setOralPresentation(next, 'script-1', { outfitId: ORAL_PRESENTERS[1].outfits[0].id }), next);
});
test('explicit template removal and uploaded choices survive reload, script revision and task reset', () => {
  const uploaded = { ...ORAL_TEMPLATES[0], id: 'upload', src: '/IM_Canvas/api/production-jobs/assets/upload/file.png', status: 'uploaded', ref: { id: 'upload', type: 'image' } };
  let run = addOralTemplate(fixture(), 'script-2', uploaded);
  run = setOralPresentation(run, 'script-1', { template: null, outfitId: ORAL_PRESENTERS[0].outfits[2].id });
  run = reconcileOralRun(JSON.parse(JSON.stringify(run)), entries);
  assert.equal(run.rows['script-1'].presentation.template, null);
  assert.equal(run.rows['script-2'].presentation.template.id, 'upload');
  assert.equal(run.uploadedTemplates.length, 1);
  const revised = reconcileOralRun(run, entries.map(item => ({ ...item, script: { ...item.script, revision: 3 } })));
  assert.equal(revised.rows['script-1'].presentation.template, null);
  assert.equal(revised.rows['script-1'].presentation.outfitId, ORAL_PRESENTERS[0].outfits[2].id);
  const reset = resetDailyDownstream({ oral: { schedule: revised } }, 'schedule').oral.schedule;
  assert.equal(reset.uploadedTemplates[0].id, 'upload');
  assert.equal(reconcileOralRun(reset, entries).rows['script-1'].presentation.template, null);
  const switched = setOralPresenter(run, ORAL_PRESENTERS[1].id, entries, 2);
  assert.equal(switched.rows['script-1'].presentation.outfitId, ORAL_PRESENTERS[1].outfits[0].id);
  assert.equal(switched.rows['script-1'].presentation.template, null);
});
test('removed outfits stay empty after reload and can be selected again', () => {
  const run = fixture();
  const removed = setOralPresentation(run, 'script-1', { outfitId: null });
  const restored = reconcileOralRun(JSON.parse(JSON.stringify(removed)), entries);
  assert.equal(defaultOralPresentation(restored.rows['script-1'].humanId, restored.rows['script-1'].presentation).outfitId, null);
  assert.deepEqual(restored.rows['script-2'].presentation, run.rows['script-2'].presentation);
  const selected = setOralPresentation(restored, 'script-1', { outfitId: ORAL_PRESENTERS[0].outfits[1].id });
  assert.equal(selected.rows['script-1'].presentation.outfitId, ORAL_PRESENTERS[0].outfits[1].id);
});
test('LS9 demo keeps the provided source text and the existing actionable review issues', () => {
  const body = oralDemoBody(entries[0].task);
  for (const paragraph of ORAL_DEMO_COPY.split('\n\n')) assert.ok(body.includes(paragraph));
  assert.equal(checkMockScriptBody({ body, task: entries[0].task, revision: 2 }).passed, true);
  const flawed = body.replace('【开场】', '【开场】\n' + MOCK_SCRIPT_REVIEW_EXAMPLES.map(item => item.quote).join('\n'));
  assert.deepEqual(checkMockScriptBody({ body: flawed, task: entries[0].task, revision: 2 }).issues.map(issue => issue.code), ['mock_fluency', 'mock_brand_claim']);
});

test('car-exterior outfit and the pictured second video template become defaults without reassigning saved option IDs', () => {
  const caige = ORAL_PRESENTERS.find(person => person.id === 'oral-caige');
  const exterior = caige.outfits.find(outfit => outfit.name === '车外');
  assert.equal(exterior.id, 'oral-caige-outfit-4');
  assert.equal(exterior.src, 'assets/oral-presenters/财哥/造型场景_车外.png');
  assert.equal(caige.outfits.find(outfit => outfit.id === 'oral-caige-outfit-1').name, '室内');
  assert.equal(caige.outfits.find(outfit => outfit.id === 'oral-caige-outfit-2').name, '户外');
  assert.equal(caige.outfits.find(outfit => outfit.id === 'oral-caige-outfit-3').name, '车内');
  for (const previous of [undefined, {outfitId:'oral-caige-outfit-1',template:ORAL_TEMPLATES[0]}]) {
    const presentation = defaultOralPresentation(caige.id, previous);
    assert.equal(presentation.outfitId, exterior.id);
    assert.equal(presentation.template.id, 'oral-template-02');
    assert.equal(presentation.template.src, 'assets/oral-templates/截图-02.png');
  }
  const chosen = setOralPresentation(fixture(), 'script-1', {outfitId:'oral-caige-outfit-1',template:ORAL_TEMPLATES[0]});
  const restored = reconcileOralRun(JSON.parse(JSON.stringify(chosen)), entries);
  const explicit = defaultOralPresentation(caige.id, restored.rows['script-1'].presentation);
  assert.equal(explicit.outfitId, 'oral-caige-outfit-1');
  assert.equal(explicit.template.id, 'oral-template-01');
  assert.equal(defaultOralPresentation(caige.id, {outfitId:null,template:null}).template, null);
  assert.equal(defaultOralPresentation(caige.id, {outfitId:null,template:null}).outfitId, null);
});
