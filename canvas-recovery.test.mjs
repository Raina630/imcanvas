import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import './im-canvas-recovery-history.js';

const h = globalThis.IMCanvasRecoveryHistory;
const make = ids => JSON.stringify({nodes:ids.map(id => ({id,kind:'文本',content:id}))});
const save = (s, ids, at, removed = []) => h.capture(s,{title:'活动方案',raw:make(ids),removed,epoch:s.epoch},at);
test('explicit removals are accounted for, unexplained losses preserve both snapshots', () => {
  const s = h.empty('m','p');
  save(s,['a','b','c'],1);
  save(s,['a','b'],2,['c']);
  assert.equal(s.alerts.length,0);
  save(s,['b'],3);
  assert.equal(s.alerts.length,1);
  assert.deepEqual(s.alerts[0].missing,['a']);
  assert.equal(s.versions.filter(v=>v.pinned).length,2);
  const {currentNodes,nodes} = h.detail(s,s.alerts[0].peakId,s.alerts[0].currentId);
  assert.equal(nodes.length,3);
  assert.equal(currentNodes.length,1);
});

test('restore backs up the live head, rejects a stale confirmation and archives old editor saves', () => {
  const s = h.empty('m','p');
  save(s,['a','b'],1);
  const wanted = s.currentId;
  save(s,['a'],2);
  const before = s.currentId, revision = s.revision;
  assert.throws(()=>h.restore(s,{versionId:wanted,revision:0}),e=>e.statusCode===409);
  const result = h.restore(s,{versionId:wanted,revision,alertId:s.alerts[0].id},3);
  assert.equal(result.restored,make(['a','b']));
  assert.equal(s.alerts[0].handled,true);
  assert.ok(s.versions.find(v=>v.id===before).beforeRestore);
  const stale = {epoch:'',raw:make(['unsynced']),title:'活动方案'};
  assert.equal(h.capture(s,stale,4).restored,result.restored);
  assert.equal(h.head(s).raw,make(['a','b']));
  assert.equal(s.versions.filter(v=>v.kind==='离线编辑备份').length,1);
  h.capture(s,stale,5);
  assert.equal(s.versions.filter(v=>v.kind==='离线编辑备份').length,1);
});

const dir = await mkdtemp(join(tmpdir(),'im-canvas-recovery-'));
process.env.IM_CANVAS_RECOVERY_DIR = dir;
after(()=>rm(dir,{recursive:true,force:true}));
const {handleRecoveryApi} = await import('./canvas-recovery-api.mjs');
test('cloud history scope, parallel saves and administrator restore',async () => {
  const member = {id:'m',name:'成员'}, admin = {id:'a',name:'管理员'};
  const call = (profile, action, method, data) => handleRecoveryApi({
    path:'/api/recovery/'+action,query:new URLSearchParams(data),method,
    profile,directory:{members:[member,admin]},requireAny:() => { if (profile!==admin) throw Error('forbidden'); },
    body:async () => data,
  });
  await Promise.all([['a','b'],['a']].map(ids=>call(member,'save','POST',{projectId:'p',title:'活动方案',raw:make(ids),owner:'a'})));
  assert.deepEqual(await call(admin,'versions','GET',{owner:'a'}),[]);
  await assert.rejects(call(member,'versions','GET',{owner:'m'}),/forbidden/);
  const [s] = await call(admin,'alerts','GET',{});
  assert.equal(s.versions.length,2);
  const selection = {owner:'m',projectId:'p',versionId:s.alerts[0].peakId,revision:s.revision};
  const result = await call(admin,'restore','POST',selection);
  assert.equal(result.restored,make(['a','b']));
  const update = await call(member,'head','GET',{projectId:'p',epoch:''});
  assert.equal(update.restored,make(['a','b']));
  const [pendingUpdate] = await call(member,'updates','GET',{});
  assert.equal(pendingUpdate.epoch,update.epoch);
});

test('an unreadable current document can be backed up and recovered from a valid snapshot', () => {
  const s = h.empty('m','p');
  save(s,['a','b'],1);
  const known = s.currentId;
  h.capture(s,{title:'活动方案',raw:'{"nodes":',epoch:''},2);
  const bad = s.currentId;
  assert.equal(h.head(s).damaged,true);
  assert.equal(s.alerts.length,1);
  assert.deepEqual(h.detail(s,bad).nodes,[]);
  assert.throws(()=>h.restore(s,{versionId:bad,revision:s.revision},3),/损坏/);
  assert.equal(h.restore(s,{versionId:known,revision:s.revision},3).restored,make(['a','b']));
  assert.ok(s.versions.find(v=>v.id===bad).beforeRestore);
});

test('an intentional project deletion keeps its final version restorable without a loss alert', () => {
  const s = h.empty('m','p');
  save(s,['a','b'],1);
  const last = s.currentId;
  h.removeProject(s,{epoch:'', revision:s.revision},2);
  assert.equal(h.headInfo(s,'').deleted,true);
  assert.equal(s.alerts.length,0);
  assert.ok(s.versions.find(v=>v.id===last).pinned);
  const fromOldTab = h.capture(s,{title:'活动方案',raw:make(['c']),epoch:''},3);
  assert.equal(fromOldTab.deleted,true);
  assert.ok(h.head(s).deleted);
  const result = h.restore(s,{versionId:last,revision:s.revision},4);
  assert.equal(result.restored,make(['a','b']));
  assert.equal(h.headInfo(s,'').deleted,false);
});

test('an empty archive accepts a surviving document from an older restore generation', () => {
  const s = h.empty('m','p');
  const input = {title:'活动方案',raw:make(['survived']),epoch:'previous-archive-epoch'};
  const saved = h.capture(s,input,1);
  assert.equal(saved.restored,input.raw);
  assert.equal(saved.epoch,'');
  assert.equal(h.head(s).raw,input.raw);
  assert.equal(s.alerts.length,0);
  assert.deepEqual(h.capture(s,{...input,epoch:saved.epoch},2),{epoch:saved.epoch});
  assert.equal(s.versions.length,1);
});
