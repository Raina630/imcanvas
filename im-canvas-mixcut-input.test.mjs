import test from 'node:test';
import assert from 'node:assert/strict';
import { mixcutSectionGroups, replaceMixcutSection, mixcutSubtitles, mixcutPresentation, mixcutNarrationDuration } from './im-canvas-mixcut-input.js';
import { MIXCUT_VOICES } from './im-canvas-mixcut-voices.js';
import { ORAL_VOICES } from './im-canvas-production-assets.js';

const body = '主题：LS8 空间体验\n\n镜头1｜主题引入\n画面：产品全貌\n旁白：一起了解产品。\n\n镜头2｜座舱\n画面：座舱实拍\n字幕：舒适座舱\n旁白：看清座舱细节。\n\n镜头3｜储物\n画面：后备厢特写\n旁白：装下出行物品。\n\n镜头4｜收束\n画面：门店空镜\n字幕：欢迎到店体验。';

test('structured scripts fill opening, every middle shot and ending with subtitle fallback', () => {
  const groups = mixcutSectionGroups(body);
  assert.deepEqual(groups.map(group => group.shots.map(shot => shot.shotId)), [['shot-1'], ['shot-2', 'shot-3'], ['shot-4']]);
  assert.equal(groups[1].text, '看清座舱细节。\n\n装下出行物品。');
  assert.equal(groups[2].text, '欢迎到店体验。');
  assert.equal(mixcutSubtitles(body), '一起了解产品。\n舒适座舱\n装下出行物品。\n欢迎到店体验。');
});

test('editing grouped narration preserves task metadata, visual directions and source subtitles', () => {
  const updated = replaceMixcutSection(body, 1, '新的座舱旁白。\n\n新的储物旁白。');
  assert.match(updated, /^主题：LS8 空间体验/u);
  assert.match(updated, /画面：座舱实拍\n字幕：舒适座舱\n旁白：新的座舱旁白。/u);
  assert.match(updated, /画面：后备厢特写\n旁白：新的储物旁白。/u);
  assert.equal(mixcutSectionGroups(updated)[1].text, '新的座舱旁白。\n\n新的储物旁白。');
});

test('a missing section in short imported scripts can be filled into stable positions', () => {
  const one = '镜头1｜开场\n画面：产品\n旁白：开场白。';
  const middle = replaceMixcutSection(one, 1, '中段内容。');
  assert.equal(mixcutSectionGroups(middle)[1].text, '中段内容。');
  const ending = replaceMixcutSection(middle, 2, '欢迎到店。');
  assert.deepEqual(mixcutSectionGroups(ending).map(group => group.text), ['开场白。', '中段内容。', '欢迎到店。']);
});

test('one-paragraph imports support filling all three sections without losing metadata', () => {
  const plain = '主题：LS8出行\n任务序号：1\n\n从空间细节了解产品。';
  const middle = replaceMixcutSection(plain, 1, '带上全家出行的物品。');
  const ending = replaceMixcutSection(middle, 2, '欢迎到店体验。');
  const opening = replaceMixcutSection(ending, 0, '一起看看LS8。');
  assert.match(opening, /^主题：LS8出行\n任务序号：1\n/u);
  assert.deepEqual(mixcutSectionGroups(opening).map(group => group.text), ['一起看看LS8。', '带上全家出行的物品。', '欢迎到店体验。']);
  assert.deepEqual(opening.match(/^镜头\d+/gmu), ['镜头1', '镜头2', '镜头3']);
});

test('inserting a middle shot renumbers headers and preserves the original ending', () => {
  const two = '主题：LS8\n\n镜头1｜开场\n画面：车身\n旁白：开场白。\n\n镜头2｜结尾\n画面：门店\n字幕：欢迎到店。';
  const inserted = replaceMixcutSection(two, 1, '新的中段内容。');
  assert.deepEqual(inserted.match(/^镜头\d+/gmu), ['镜头1', '镜头2', '镜头3']);
  assert.deepEqual(mixcutSectionGroups(inserted).map(group => group.text), ['开场白。', '新的中段内容。', '欢迎到店。']);
  assert.match(inserted, /镜头3｜结尾\n画面：门店\n字幕：欢迎到店。/u);
});

test('presentation defaults derive from task facts and preserve explicitly saved input', () => {
  const defaults = mixcutPresentation({ theme: 'LS8', sellingPoints: '空间；续航；座舱' });
  assert.equal(defaults.voiceId, 'oral-caige-voice');
  assert.equal(mixcutPresentation({}, {voiceId:'mixcut-narrator'}).voiceId, 'oral-caige-voice');
  const caige = ORAL_VOICES.find(voice => voice.id === defaults.voiceId);
  assert.equal(MIXCUT_VOICES[0], caige);
  assert.equal(caige.name, '财哥');
  assert.equal(caige.src, 'assets/oral-presenters/财哥/直男财经.mp3');
  assert.equal(MIXCUT_VOICES.filter(voice => voice.id === caige.id).length, 1);
  assert.deepEqual(defaults.titles, ['LS8', '空间', '续航']);
  assert.deepEqual(mixcutPresentation({ theme: 'LS8', sellingPoints: '空间宽敞，续航持久、座舱舒适' }).titles, ['LS8', '空间宽敞', '续航持久']);
  const saved = mixcutPresentation({ theme: '新主题' }, { titles: ['我的标题'], notes: { left: '自有说明' }, voiceId: 'sport-voice' });
  assert.deepEqual(saved.titles, ['我的标题']);
  assert.deepEqual(saved.notes, { left: '自有说明', right: '' });
  assert.equal(saved.voiceId, 'sport-voice');
  assert.equal(mixcutNarrationDuration('短脚本。'), 3);
});
