import assert from 'node:assert/strict';
import test from 'node:test';
import { createHumanNodePrompts } from './im-canvas-human-brief.js';
import { getHumanCompletionCopy, getHumanResultDescription } from './im-canvas-human-result.js';

test('describes the character and style in a single passage', () => {
  const subject = '30 岁左右的东亚女性，中长黑色卷发，米白色针织衫，亲和微笑';
  const { portrait } = createHumanNodePrompts(subject, { name: '真人写实' });
  const text = getHumanResultDescription({ steps: [{ role: 'portrait', prompt: portrait }] });
  assert.match(text, /30 岁左右的东亚女性，留着中长黑色卷发，穿着米白色针织衫，带着亲和的微笑。整体采用真人写实风格。/u);
  assert.doesNotMatch(text, /正面照|三视图|音色|女声|文件/u);
});

test('preserves explicit voice and style details from an older multiline brief', () => {
  const text = getHumanResultDescription({ brief: '生成数字人：一位嗓音低沉的银发园丁\n服装参考 @墨绿色亚麻围裙.png，语速偏慢，画风为水彩',
    mentions: [{ name: '墨绿色亚麻围裙.png' }], steps: [] });
  assert.match(text, /一位嗓音低沉的银发园丁.*语速偏慢。整体采用水彩风格。/u);
  assert.doesNotMatch(text, /\.png|生成数字人|画风为/u);
  assert.equal(getHumanResultDescription({}), '');
});

test('keeps voice and style details when the appearance exceeds the summary length', () => {
  const { portrait } = createHumanNodePrompts('穿着' + '定制刺绣的'.repeat(80) + '外套，语速舒缓', { name: '水彩' });
  const text = getHumanResultDescription({ steps: [{ role: 'portrait', prompt: portrait }] });
  assert.ok(Array.from(text).length < 100);
  assert.match(text, /语速舒缓。整体采用水彩风格。/u);
});

test('completion copy guides the next action using the previews actually present', () => {
  const entries = ['portrait', 'voice', 'views'].map(role => ({ step: { role }, node: {} }));
  const draft = getHumanCompletionCopy(entries);
  assert.match(draft.opening, /^好的，已为您生成数字人正视图的提示词/);
  assert.match(draft.nextStep, /调整.*满意后.*生成.*音色和三视图/u);

  const preview = { items: [{ id: 'preview' }] };
  entries[0].node.generatedPreview = preview;
  entries[1].node.generatedPreview = preview;
  const partial = getHumanCompletionCopy(entries);
  assert.match(partial.opening, /^好的，已为您生成数字人正视图的本地预览/);
  assert.match(partial.nextStep, /试听配套音色.*生成这位数字人的三视图/);

  entries[2].node.generatedPreview = preview;
  assert.match(getHumanCompletionCopy(entries).nextStep, /调整.*满意后.*试听.*查看三视图/);
  assert.match(getHumanCompletionCopy(entries.slice(1)).opening, /节点已移除/);
  assert.equal(getHumanCompletionCopy([]).nextStep, '');
});

test('describes the local portrait and guides the user to the two prepared nodes', () => {
  const entries = [
    { step: { role: 'portrait' }, node: { generatedPreview: { items: [{ source: 'demo', id: 'digital-human-front' }] } } },
    { step: { role: 'views' }, node: {} },
    { step: { role: 'voice' }, node: {} }
  ];
  const { opening, nextStep } = getHumanCompletionCopy(entries);
  assert.match(opening, /^好的，已为您生成数字人正视图（本地演示图片）/u);
  assert.match(opening, /音色和三视图节点的提示词/u);
  assert.match(nextStep, /调整形象.*满意后.*生成.*音色和三视图/u);
});
