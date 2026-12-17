import test from 'node:test';
import assert from 'node:assert/strict';
import {readBatchDrafts,writeBatchDraft,removeBatchDraft,mergeBatchDrafts} from './im-canvas-night-batch-drafts.js';
test('editing tasks preserve their full snapshot and stay isolated by project',()=>{
 const map=new Map();const storage={getItem:key=>map.get(key),setItem:(key,value)=>map.set(key,value)};
 const draft={id:'d',status:'draft',updatedAt:2,createdAt:1,snapshot:{screen:'review',inputs:[{name:'夜归',text:'镜头1'}],scripts:[{shots:[{prompt:'参考图',motionPrompt:'缓慢推进'}]}],reservation:null,reviewStart:{index:0,stage:1},editingJob:null}};
 writeBatchDraft('p',draft,storage);assert.deepEqual(readBatchDrafts('p',storage),[draft]);assert.deepEqual(readBatchDrafts('other',storage),[]);
 writeBatchDraft('p',{...draft,updatedAt:3},storage);assert.equal(readBatchDrafts('p',storage).length,1);
 const merged=mergeBatchDrafts([{id:'d',status:'boards'},{id:'finished',status:'done',createdAt:1}],readBatchDrafts('p',storage));assert.deepEqual(merged.map(x=>x.status),['draft','done']);
 removeBatchDraft('p','d',storage);assert.deepEqual(readBatchDrafts('p',storage),[]);
});
