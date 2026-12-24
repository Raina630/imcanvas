import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createHumanAssetGroup } from './im-canvas-human-asset.js';

const scripts = ['im-canvas-demo-assets.js','im-canvas-management.js','im-canvas-project-inventory.js'].map(file => readFileSync(new URL(file,import.meta.url),'utf8'));
function fixture() {
  const documents = new Map(), uploads = new Map(), publicItems = [], people = [], myPeople = [], recordings = new Map();
  let owner = 'alice';
  const list = async id => uploads.get(owner + '/' + id) || [];
  const files = { projectListKey:()=>owner, documentKey:id=>owner+'/doc/'+id, list,
    get:async (projectId,id)=>(await list(projectId)).find(file=>file.id===id), samples:[] };
  const window = new EventTarget();
  Object.assign(window,{ IMCanvasProjectFiles:files, IMAccess:{session:{authenticated:true}}, IMLibrary:{getCatalog:async()=>[{samples:publicItems}]},
    IMVoiceFiles:{ get:async id => recordings.get(id) } });
  const scope = vm.createContext({ window, IMAccess:window.IMAccess, localStorage:{
    getItem:key=>documents.get(key), setItem:(key,value)=>documents.set(key,value), removeItem:key=>documents.delete(key)
  }, CustomEvent });
  scripts.forEach(script=>vm.runInContext(script,scope));
  const { personPreview, personViews } = window.IMManagement;
  window.IMManagement = { personPreview, personViews, readPeople:()=>people, readMyPeople:()=>myPeople };
  return { files, uploads, people, myPeople, recordings, publicItems, switchOwner:id=>{owner=id;},
    rawDoc:(id,value)=>documents.set(files.documentKey(id),value),
    doc:(id,doc)=>documents.set(files.documentKey(id),JSON.stringify(doc)) };
}

const demo = id => ({source:'demo', id});
const textNode = (id, content) => ({id, kind:'文本', title:'脚本', content});
const textFile = (name, text) => new File([text],name,{type:'text/plain'});

test('工作台整组添加按账号和画布隔离，画布保存前可重试，保存后不重复导入', async () => {
  const { files, publicItems, switchOwner, doc } = fixture();
  const images = ['c','a','b'].map(id => ({ id, name:id + '.jpg', src:id + '.jpg', type:'image' }));
  publicItems.push(...images);
  files.queuePublicSeries('target', images);
  assert.equal(files.nextPublicSeries('other'), null);
  switchOwner('bob');
  assert.equal(files.nextPublicSeries('target'), null);
  switchOwner('alice');
  const batch = files.nextPublicSeries('target');
  assert.deepEqual(Array.from(batch.images, image => image.id), ['c','a','b']);
  assert.equal((await files.listCanvasAssets('target')).length, 3);
  assert.equal(files.nextPublicSeries('target').id, batch.id);
  doc('target', { nodes:batch.images.map((media, i) => ({ id:batch.id + '-' + i, kind:'图片', media })) });
  assert.equal(files.nextPublicSeries('target'), null);
  assert.equal((await files.listCanvasAssets('target')).length, 3);
  doc('target', { nodes:[] });
  assert.equal(files.nextPublicSeries('target'), null);
});

test('公共数字人不再自动填充，旧画布仍能按原 ID 读取头像和音色', () => {
  const window = {};
  let stored = null;
  vm.runInNewContext(scripts[1], { window, IMAccess:{}, localStorage:{ getItem:() => stored } });
  const { readPeople } = window.IMManagement;
  assert.equal(readPeople().length, 0);
  const referenceId = 'dh-jp-casual';
  const saved = readPeople({ activeOnly:true, referenceId })[0];
  assert.ok(saved.photos.half && saved.voiceSrc);
  stored = JSON.stringify([{ id:'d0' }, saved, { id:'custom', name:'手动添加', enabled:false }]);
  assert.deepEqual(Array.from(readPeople(), item => item.id), ['custom']);
  assert.equal(readPeople({ activeOnly:true }).length, 0);
  assert.equal(readPeople({ activeOnly:true, referenceId })[0].voiceSrc, saved.voiceSrc);
  assert.equal(readPeople({ activeOnly:true, referenceId:'custom' }).length, 0);
});

test('joins raw uploads, all generated pages, earlier conversations and explicit people without duplicating a source', async()=>{
  const { files, uploads, people, doc, publicItems } = fixture();
  uploads.set('alice/board',[{projectId:'board',id:'a',blob:textFile('创意.txt','创意文案')}]);
  publicItems.push({id:'brand',name:'城市.jpg',type:'image',src:'blob:public-image'});
  people.push({id:'p',name:'角色',face:'face.jpg'});
  const upload = {source:'project',projectId:'board',id:'a',name:'创意.txt',type:'text'};
  doc('board',{nodes:[{...textNode('t','创意文案'),media:upload},textNode('script','原始正文'),
    {id:'photo',kind:'图片',generatedPreview:{items:[demo('ls8-hero'),demo('ls8-side')]},references:[upload]}],
    conversationHistory:[{messages:[{references:[{source:'public-person',id:'p'},{source:'public',id:'brand'}]}]}]});
  const rows = await files.listCanvasAssets('board');
  assert.equal(rows.length,6);
  assert.equal(new Set(rows.map(row=>row.key)).size,6);
  assert(rows.some(row=>row.text==='原始正文'));
  assert.equal(rows.find(row=>row.id==='brand').src,'blob:public-image');
  assert.equal(rows.find(row=>row.id==='p').assetType,'person');
  assert.equal(await rows.find(row=>row.id==='a').blob.text(),'创意文案');
  assert.equal(rows.filter(row=>row.ref.source==='demo').length,2);
});

test('resolves each managed person component in its own library after saving the references', async()=>{
  const { files, people, myPeople, recordings, doc } = fixture();
  const id = 'p:1';
  people.push({ id, name:'公共角色', face:'legacy.jpg', photos:{ half:'portrait.png', views:'three-views.png' },
    voice:'公共音色', voiceSrc:'voice.mp3' });
  myPeople.push({ id, name:'个人角色', face:'personal.jpg', voice:'我的录音', voiceFileId:'recording' });
  recordings.set('recording', new File(['voice'], 'sample.wav', {type:'audio/wav'}));
  const shared = await files.resolveCanvasAsset({source:'public-person', id});
  const mine = await files.resolveCanvasAsset({source:'personal-person', id});
  assert.equal(shared.person.faceRef.type, 'image');
  assert.equal(mine.person.viewsRef, null);
  const media = [shared.person.faceRef, shared.person.viewsRef, shared.person.voiceRef, mine.person.faceRef, mine.person.voiceRef];
  doc('reused', { nodes:media.map((ref, i) => ({
    id:'node-' + i, kind:ref.type === 'audio' ? '音频' : '图片', media:ref
  })) });
  const rows = await files.listCanvasAssets('reused');
  assert.equal(rows.length, 5);
  const component = ref => rows.find(row => row.id === ref.id && row.ref.source === ref.source);
  assert.equal(component(shared.person.faceRef).src, 'portrait.png');
  assert.equal(component(shared.person.viewsRef).src, 'three-views.png');
  assert.equal(component(shared.person.voiceRef).src, 'voice.mp3');
  assert.equal(component(mine.person.faceRef).src, 'personal.jpg');
  assert.equal(await component(mine.person.voiceRef).blob.text(), 'voice');
});

test('cross-canvas reuse preserves the underlying identity, resolves virtual text directly and handles cyclic dependencies', async()=>{
  const { files, doc } = fixture();
  doc('a',{nodes:[textNode('a:1','源内容')]});
  const [source] = await files.listCanvasAssets('a');
  doc('b',{nodes:[{...textNode('b1','源内容'),media:source.ref}]});
  const [copy] = await files.listCanvasAssets('b');
  assert.equal(copy.projectId,'b');
  assert.equal(copy.ref.projectId,'a');
  assert.equal(copy.key, source.key);
  assert.equal((await files.resolveCanvasAsset(copy.ref)).text,'源内容');
  doc('b',{nodes:[{...textNode('b1','修改后的副本'),media:source.ref}]});
  const rows = await files.listCanvasAssets('b');
  const edit = rows.find(row=>row.ref.projectId==='b');
  assert.equal(rows.length,2);
  assert.equal(edit.text,'修改后的副本');
  doc('a',{nodes:[{...textNode('a:1','源内容'),references:[edit.ref]}]});
  assert.equal((await files.listCanvasAssets('a')).length,2);
});

test('resolves generated digital humans through their real portrait and reports only completed groups', async()=>{
  const { files, doc } = fixture();
  const nodes = ['portrait','voice','views'].map(role=>({id:'p-'+role, kind:role==='voice'?'音频':'图片',
    title:role, groupId:'p',agentTask:{role},generatedPreview:{items:[demo(role==='voice'?'sample-voice':'ls8-hero')]}}));
  doc('a',{nodes:[...nodes,{id:'q-portrait',groupId:'q',kind:'图片',agentTask:{role:'portrait'}}],groupNames:{byId:{p:'角色一'}}});
  const all = await files.listCanvasAssets('a');
  const persons = all.filter(row=>row.assetType==='person');
  assert.equal(persons.length,1);
  const [person] = persons;
  assert.equal(person.name,'角色一');
  assert.equal(person.ref.source,'project');
  assert.match((await files.resolveCanvasAsset(person.ref)).src,/hero.jpg$/);
  assert.equal(person.person.voiceRef.id,'sample-voice');
  doc('b',{nodes:[{id:'p',kind:'数字人',media:person.ref}]});
  assert.equal((await files.listCanvasAssets('b'))[0].key,person.key);
});

test('an imported human keeps its source identity until either group changes or the source disappears', async()=>{
  const { files, doc } = fixture();
  const original = { id:'original-portrait', groupId:'original', kind:'图片', humanRole:'portrait',
    title:'定妆照', content:'银色短发', generatedPreview:{items:[demo('digital-human-front')]} };
  const storeOriginal = node => doc('a', {nodes:[node], groupNames:{byId:{original:'角色 A'}}});
  storeOriginal(original);
  const people = async id => (await files.listCanvasAssets(id)).filter(row => row.assetType === 'person');
  const [source] = await people('a');
  const {nodes} = createHumanAssetGroup(source, {groupId:'copy', view:{width:850,x:0,y:0}, occupied:[]});
  files.markHumanAssetCopy(source, nodes);
  const save = (members, name = source.name) => doc('b', {nodes:members, groupNames:{byId:{copy:name}}});
  const editedKey = JSON.stringify(['project','b','canvas-person:copy']);
  save(nodes.map(node => ({...node, x:node.x + 120})));
  const [reused] = await people('b');
  assert.equal(reused.key, source.key);
  assert.equal(reused.projectId, 'b');
  save(nodes, '我的角色');
  assert.equal((await people('b'))[0].key, editedKey);
  save(nodes.map(node => node.humanRole === 'views' ? {...node, content:'换一套衣服'} : node));
  assert.equal((await people('b'))[0].key, editedKey);
  save(nodes.map(node => node.humanRole === 'voice' ? {...node, media:demo('sample-voice')} : node));
  assert.equal((await people('b'))[0].key, editedKey);
  save(nodes);
  storeOriginal({...original, content:'黑色卷发'});
  assert.equal((await people('b'))[0].key, editedKey);
  doc('a', {nodes:[]});
  const [independent] = await people('b');
  assert.equal(independent.key, editedKey);
  assert.equal(independent.person.nodesByRole.portrait.content, '银色短发');
});

test('isolates old project documents and rejects asynchronous results after an account switch',async()=>{
  const { files, doc, uploads, switchOwner } = fixture();
  doc('same',{nodes:[textNode('t','Alice')]});
  uploads.set('alice/same',[{id:'a',blob:textFile('alice.txt','私有')}]);
  const alice = await files.listCanvasAssets('same');
  const ref = alice.find(row=>row.text).ref;
  const obsolete = files.listCanvasAssets('same');
  switchOwner('bob');
  await assert.rejects(obsolete,/账号已切换/);
  assert.equal((await files.listCanvasAssets('same')).length,0);
  assert.equal(await files.resolveCanvasAsset(ref),null);
  doc('same',{nodes:[textNode('t','Bob')]});
  assert.equal((await files.listCanvasAssets('same'))[0].text,'Bob');
});

test('a damaged document cannot conceal independently stored uploads',async()=>{
  const { files, rawDoc, uploads } = fixture();
  rawDoc('bad','{"nodes');
  uploads.set('alice/bad',[{id:'a',blob:textFile('文本.txt','仍可打开')}]);
  const [row] = await files.listCanvasAssets('bad');
  assert.equal(await row.blob.text(),'仍可打开');
});

test('batch reference images resolve from durable batch files and bundled images', async () => {
  const {files} = fixture();
  const asset = {source:'night-batch',id:'api/night-batches/12345678-1234-1234-1234-123456789abc/asset-0-1.jpg',name:'参考图',type:'image'};
  assert.equal((await files.resolveCanvasAsset(asset)).src,asset.id);
  const bundled = {...asset,id:'assets/covers-real/ls8-hero.jpg'};
  assert.equal((await files.resolveCanvasAsset(bundled)).src,bundled.id);
  for (const id of ['assets/../private.jpg','https://example.com/photo.jpg','assets/%2e%2e/private.jpg']) {
    assert.equal(await files.resolveCanvasAsset({...asset,id}),null);
  }
});

test('batch video outputs enter the library only after human approval of that output', async () => {
  const { files, uploads, doc } = fixture();
  const id = 'production-job-video';
  uploads.set('alice/board', [id, id + '-human', id + '-broll', 'ordinary'].map(id =>
    ({ id, blob: new File(['video'], id + '.mp4', { type: 'video/mp4' }) })));
  const row = { status: 'completed', result: { assetId: id } };
  const save = () => doc('board', { dailyCreation: { oral: { run: { jobs: [{ rows: [row] }] } } } });
  for (const review of [undefined, { decision: 'rejected' }, { decision: 'approved', resultAssetId: 'older-version' }]) {
    row.review = review; save();
    assert.deepEqual(Array.from(await files.listCanvasAssets('board'), item => item.id), ['ordinary']);
  }
  row.review = { decision: 'approved', resultAssetId: id }; save();
  assert.deepEqual(Array.from(await files.listCanvasAssets('board'), item => item.id), [id, 'ordinary']);
  row.review = { decision: 'rejected', resultAssetId: id }; save();
  assert.equal((await files.listCanvasAssets('board')).length, 1);
});

test('graphic publication follows the approved current version and hides legacy unreviewed files', async () => {
  const { files, uploads, doc } = fixture();
  const ids = ['graphic-asset-old', 'graphic-asset-current', 'graphic-asset-orphan', 'graphic-archive-manifest'];
  uploads.set('alice/board', ids.map(id => ({ id, blob: new File(['image'], id + '.png', { type: 'image/png' }) })));
  const page = { status: 'ready', currentVersionId: 'v2', review: { status: 'approved', versionId: 'v1' },
    versions: [{ id: 'v1', ref: { id: ids[0] } }, { id: 'v2', ref: { id: ids[1] } }] };
  const row = { approvalActive: true, configRevision: 2, copyConfirmedRevision: 2, pages: [page] };
  const save = () => doc('board', { dailyCreation: { graphic: { run: { rows: { script: row } } } } });
  save(); assert.equal((await files.listCanvasAssets('board')).length, 0);
  page.review.versionId = 'v2'; save();
  assert.deepEqual(Array.from(await files.listCanvasAssets('board'), item => item.id), [ids[1]]);
  row.configRevision = 3; save();
  assert.equal((await files.listCanvasAssets('board')).length, 0);
});
