import assert from 'node:assert/strict';
import test from 'node:test';
import { createHumanNodePrompts, hasHumanDescription, isStandaloneHumanDescription } from './im-canvas-human-brief.js';

test('recognizes a supplied character with or without a style or an imperative', () => {
  for (const request of [
    '帮我生成数字人：30 岁左右的东亚女性，中长黑色卷发，米白色针织衫，亲和微笑，风格为真人写实感。',
    '想要一位戴飞行帽的虚拟代言人',
    '退休的女教师，留着银发，声音沙哑。',
    '职业：古籍修复员，瞳色：琥珀色',
    '可以帮我设计一位短发主持人吗？',
  ]) assert.equal(hasHumanDescription(request), true, request);
});

test('leaves broad briefs, style-only replies and questions on the exploratory path', () => {
  for (const request of [
    '', '请帮我创建一个数字人形象', '希望是照片级写实风格', '一个擅长介绍产品的虚拟主播',
    '我想了解如何制作一个短发女性数字人', '生成数字人时需要提供什么服装信息？',
    '帮我设计一个中年男性数字人，先给我三种方案', '身份：待定',
  ]) assert.equal(hasHumanDescription(request), false, request);
});

test('preserves the character brief in three distinct prompts and applies style to images', () => {
  const subject = '银发维修师，穿蓝色工装，冷色逆光，嗓音低沉，说话较慢';
  const { portrait, views, voice } = createHumanNodePrompts(subject, { name: '水彩' });
  for (const prompt of [portrait, views, voice]) assert.ok(prompt.includes(subject));
  assert.match(portrait, /水彩.*正面半身照/);
  assert.match(views, /水彩.*以正面照为人物参考.*一张完整的角色三视图.*从左到右并排.*正面、侧面和背面/);
  assert.match(voice, /说话音色/);
  assert.doesNotMatch(voice, /水彩/);
  assert.doesNotMatch(createHumanNodePrompts(subject).portrait, /风格|undefined/);
});

test('recognizes standalone character sketches without taking over other creative tasks', () => {
  assert.equal(isStandaloneHumanDescription('30 岁东亚女性，黑色卷发，穿米白色针织衫'), true);
  assert.equal(isStandaloneHumanDescription('戴飞行帽的宇航员，声音低沉'), true);
  assert.equal(isStandaloneHumanDescription('短发女性，照片级写实风格'), true);
  for (const text of [
    '短发', '给短发女主持人写一段汽车广告文案', '一位年轻的短发女性站在车旁，做成车型海报',
    '退休老师带着一名穿卫衣的学生拍营销短片', '一个短发男孩应该看什么书？',
    '一名工程师，戴眼镜，帮我把他画成一张图', '适合周末露营的路书，供年轻女性和运动员使用',
  ]) assert.equal(isStandaloneHumanDescription(text), false, text);
});
