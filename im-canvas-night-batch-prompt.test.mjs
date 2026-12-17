import test from 'node:test';
import assert from 'node:assert/strict';
import { composeBatchPrompts } from './im-canvas-night-batch-prompt.js';
import { buildNightBatchPlan } from './im-canvas-night-batch-plan.js';

const script={style:'写实汽车广告摄影，城市夜景。',assets:[
  {id:'driver',kind:'character',name:'驾驶者',description:'城市通勤者，简洁中性色着装。'},
  {id:'garage',kind:'scene',name:'地下车库',description:'低照度地下停车空间。'},
  {id:'car',kind:'prop',name:'LS8',description:'完整车身，保持比例。'},
  {id:'other',kind:'scene',name:'海边',description:'其他镜头使用的场景。'}
]};
const shot={description:'驾驶者走向 LS8。',duration:3,framing:'全景',camera:'缓慢推进',dialogue:'到家了。',sound:'脚步声',assetIds:['driver','garage','car']};

test('storyboard and motion prompts use only this shot’s references and production fields',()=>{
  const result=composeBatchPrompts(shot,script);
  for(const field of [result.prompt,result.motionPrompt]){
    for(const name of ['驾驶者','地下车库','LS8'])assert.ok(field.includes('@'+name));
    assert.ok(!field.includes('海边'));
  }
  for(const content of ['出场角色','背景场景','关联道具','镜头运动','参考图使用规则','3 秒','到家了。','脚步声'])assert.ok(result.motionPrompt.includes(content));
  assert.ok(result.prompt.includes(script.style));
});
test('smart synthesis and concatenation produce different editable results without changing source material',()=>{
  const before=structuredClone(shot);
  const smart=composeBatchPrompts(shot,script,'smart');
  const concatenated=composeBatchPrompts(shot,script,'concat');
  assert.notEqual(smart.prompt,concatenated.prompt);
  assert.notEqual(smart.motionPrompt,concatenated.motionPrompt);
  assert.deepEqual(shot,before);
});
test('new script plans leave prompt generation pending until explicitly requested',()=>{
  const plan=buildNightBatchPlan({id:'s',name:'城市夜归',text:'镜头1：地下车库里，驾驶者走向 LS8。'});
  assert.equal(plan.shots[0].prompt,'');
  assert.equal(plan.shots[0].motionPrompt,'');
  assert.equal(plan.shots[0].promptModel,'GVLM 3.1');
  assert.equal(plan.shots[0].synthesisMode,'smart');
});
test('bulk synthesis only fills missing prompts and preserves generated or edited results',async()=>{
 const {completeMissingPrompts,hasFinalPrompts}=await import('./im-canvas-night-batch-prompt.js');
 const ready={...shot,id:'ready',prompt:'用户修改的分镜提示词',motionPrompt:'用户修改的运动提示词'};
 const missing={...shot,id:'missing',prompt:'',motionPrompt:''};
 const group={...script,shots:[ready,missing]};
 const result=completeMissingPrompts(group,['ready','missing']);
 assert.equal(result.shots[0],ready);assert.equal(hasFinalPrompts(result.shots[1]),true);assert.equal(missing.prompt,'');
 const again=completeMissingPrompts(result,['ready','missing']);assert.deepEqual(again,result);
});
