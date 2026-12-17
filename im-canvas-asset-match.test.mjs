import test from 'node:test';
import assert from 'node:assert/strict';
import { matchNodeAssets } from './im-canvas-asset-match.js';
import { removeAssetMentions, validMentions } from './im-canvas-asset-mentions.js';
import { draftFromNode, withConnectedInputs } from './im-canvas-generation-draft.js';

const file = (id, name, type, extra) => ({ source:'public', id, name, type, ...extra });
const road = file('road-img', '城市道路.png', 'image');
const roadVideo = file('road-video', '城市道路.mp4', 'video');
const person = file('host', '王小花', 'person', {source:'public-person'});
const song = file('music', '希望.mp3', 'audio');
const brief = file('copy', '创意广告文案.md', 'text');

test('inserts five distinct media types in prompt order and submits each reference once', () => {
  const node = { id:'text', kind:'文本', content:'节点正文',
    textPrompt:'为LS8撰写一段城市道路通勤广告文案。以王小花为主角，背景音希望，参考文本创意广告文案和视频城市道路。' };
  const assets = [roadVideo, road, person, song, brief, file('ls8', '智己 LS8 外观.jpg', 'image')];
  const types = ['image', 'video', 'audio', 'text'];
  const result = matchNodeAssets(node, assets, types, {modelCodes:['LS8']});
  assert.equal(result.status, 'matched');
  assert.deepEqual(result.patch.promptMentions.map(ref => ref.id), ['road-img', 'host', 'music', 'copy', 'road-video']);
  assert.equal(result.patch.textPrompt, '为LS8撰写一段@城市道路.png通勤广告文案。以@王小花为主角，背景音@希望.mp3，参考文本@创意广告文案.md和视频@城市道路.mp4。');
  const next = { ...node, ...result.patch };
  assert.equal(next.content, '节点正文');
  assert.equal(validMentions(next.textPrompt, next.promptMentions).length, 5);
  assert.equal(draftFromNode(next, {}).references.length, 5);
  assert.equal(matchNodeAssets(next, assets, types, {modelCodes:['LS8']}).status, 'existing');
  const removed = removeAssetMentions(next.textPrompt, next.promptMentions, person);
  assert.equal(validMentions(removed.prompt, removed.mentions).length, 4);
  assert.ok(removed.prompt.includes('以为主角，背景音@希望.mp3'));
});

test('preserves existing references and free text when a vehicle hint finds a relevant asset', () => {
  const text = '参考@王小花，制作LS8广告。';
  const node = { id:'image', kind:'图片', content:text,
    promptMentions:[{ ...person, start:2, end:6 }] };
  const visual = file('ls8', '智己 LS8 外观.jpg', 'image', {sourceGroup:'public'});
  const result = matchNodeAssets(node, [person, song, visual], ['image'], {modelCodes:['LS8']});
  assert.equal(result.patch.content, '参考@王小花，制作LS8@智己 LS8 外观.jpg广告。');
  assert.deepEqual(result.patch.promptMentions.map(ref => ref.id), ['host', 'ls8']);
  assert.equal(matchNodeAssets({ ...node, ...result.patch }, [person, song, visual], ['image'], {modelCodes:['LS8']}).status, 'existing');
});

test('anchors scene and keyword tags to their phrases and preserves other inline tags across repeated matches', () => {
  const music = file('water', '环境录音.wav', 'audio', { keywords:['流水声'] });
  const skyline = file('sunset', '车窗光影.jpg', 'image', { scene:'傍晚江边' });
  const other = file('other', '晚归.jpg', 'image', { scene:'傍晚江边' });
  const textPrompt = '🌇在傍晚江边取景。\n背景音流水声，最后由@王小花收尾。';
  const start = textPrompt.indexOf('@');
  const node = { kind:'文本', textPrompt, promptMentions:[{ ...person, start, end:start + 4 }] };
  const assets = [music, skyline, other, person];
  const result = matchNodeAssets(node, assets, ['audio', 'image']);
  assert.equal(result.patch.textPrompt, '🌇在傍晚江边@车窗光影.jpg取景。\n背景音流水声@环境录音.wav，最后由@王小花收尾。');
  assert.deepEqual(validMentions(result.patch.textPrompt, result.patch.promptMentions).map(ref => ref.id), ['sunset', 'water', 'host']);
  assert.equal(matchNodeAssets({ ...node, ...result.patch }, assets, ['audio','image']).status, 'existing');
});

test('moves old trailing tags to their descriptions while leaving an unanchored reference in place', () => {
  const photo = file('photo', '风景图.jpg', 'image', { keywords:['江边夜景'] });
  const visual = file('car', '智己 LS8 外观.jpg', 'image');
  const textPrompt = 'LS8经过江边夜景。\n@希望.mp3\n@风景图.jpg\n@智己 LS8 外观.jpg';
  const refs = [song, photo, visual].map(asset => {
    const start = textPrompt.indexOf('@' + asset.name);
    return { ...asset, start, end:start + asset.name.length + 1 };
  });
  const node = { kind:'文本', textPrompt, promptMentions:refs };
  const result = matchNodeAssets(node, [song, photo, visual], ['image','audio'], {modelCodes:['LS8']});
  assert.equal(result.patch.textPrompt, 'LS8@智己 LS8 外观.jpg经过江边夜景@风景图.jpg。\n@希望.mp3');
  assert.deepEqual(validMentions(result.patch.textPrompt, result.patch.promptMentions).map(ref => ref.id), ['car','photo','music']);
  assert.equal(matchNodeAssets({ ...node, ...result.patch }, [song, photo, visual], ['image','audio'], {modelCodes:['LS8']}).status, 'existing');
});

test('prefers a connected or current-project match and keeps video generation compatible', () => {
  const connected = { id:'upstream', source:'canvas-node', name:'城市道路', type:'image', available:true, media:road };
  const local = file('local', '城市道路.png', 'image', {source:'project', projectId:'current'});
  const node = { id:'video', kind:'视频', content:'图片城市道路.png 转场', creationSettings:{referenceMode:'文生视频'} };
  const result = matchNodeAssets(node, [road, local], ['image', 'video'], {projectId:'current'});
  assert.equal(result.patch.promptMentions[0].id, 'local');
  assert.equal(result.patch.creationSettings.referenceMode, '图生视频');
  const linked = matchNodeAssets({ ...node, content:'图片城市道路 转场' }, [road, connected], ['image', 'video']);
  assert.equal(linked.patch.promptMentions[0].id, 'upstream');
  const inputNode = withConnectedInputs({ ...node, ...linked.patch }, [connected]);
  assert.equal(draftFromNode(inputNode, linked.patch.creationSettings).references[0].id, 'road-img');
});

test('keeps empty, unrelated and over-limit prompts unchanged', () => {
  assert.equal(matchNodeAssets({kind:'图片', content:'新建图片节点'}, [road], ['image']).status, 'empty');
  assert.equal(matchNodeAssets({kind:'音频', content:'我要城市道路'}, [road], ['audio']).status, 'no-match');
  assert.equal(matchNodeAssets({kind:'音频', content:'响'.repeat(1992) + '背景音希望'}, [song], ['audio']).status, 'too-long');
});
