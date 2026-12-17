import assert from 'node:assert/strict';
import test from 'node:test';
import { buildStoryboard, resolveStoryboardForm, storyboardDurations } from './im-canvas-storyboard.js';
import { nodeBounds, nodeSize } from './im-canvas-human-nodes.js';
import { matchesStoryboardExamplePreview, storyboardExampleScript } from './im-canvas-storyboard-example.js';
import { expandStoryboardShots, storyboardIsExpanded } from './im-canvas-storyboard-expansion.js';

test('the automatic preview uses the selected scale, the full story and the creative brief', () => {
  const form = {
    idea: '清早，茶农走进山中。傍晚，他带着新茶回家。',
    genre: '生活记录', tone: '温暖', characters: '茶农和竹筐', requirements: '保留鸟鸣', model: 'GVLM 3.1'
  };
  for (const { seconds, shots, segments } of storyboardDurations) {
    const plan = buildStoryboard({ ...form, duration: seconds });
    assert.equal(plan.shots.length, shots);
    assert.equal(plan.segmentCount, segments);
    assert.equal(plan.model, form.model);
    assert.equal(plan.shots[0].start, 0);
    assert.equal(plan.shots.at(-1).end, seconds);
    assert.equal(new Set(plan.shots.map(shot => shot.title)).size, shots);
    const descriptions = plan.shots.map(shot => shot.description).join('\n');
    for (const keyword of ['清早，茶农走进山中。', '傍晚，他带着新茶回家。', form.genre, form.tone, form.characters, form.requirements]) {
      assert.ok(descriptions.includes(keyword), keyword);
    }
    plan.shots.forEach((shot, i) => {
      assert.equal(shot.number, i + 1);
      assert.equal(shot.segment, Math.floor(i / 8) + 1);
      assert.ok(shot.duration > 0);
      if (i > 0) assert.equal(shot.start, plan.shots[i - 1].end);
    });
  }
});

test('script mode groups numbered shots, preserving preamble, dialogue and continuation lines', () => {
  const script = '片名《日出》\r\n镜头一：车窗\r\n  旁白：“出发。”\r\n\r\nShot 02｜山路\r\n远景，车停在树下。镜头3：车门打开。';
  const plan = buildStoryboard({ mode: 'script', duration: '30', script });
  assert.deepEqual(plan.shots.map(({ title, description }) => [title, description]), [
    ['镜头一', '片名《日出》\n车窗\n  旁白：“出发。”'],
    ['Shot 02', '山路\n远景，车停在树下。'],
    ['镜头3', '车门打开。']
  ]);
  assert.deepEqual(plan.shots.map(shot => shot.duration), [10, 10, 10]);
  assert.equal(plan.segmentCount, 1);
});

test('an unnumbered script gets one shot per nonempty line; times and decimals are content', () => {
  const script = '12:30 他走到天台。\n\n3.5 秒后风声停了。';
  const plan = buildStoryboard({ mode: 'script', script });
  assert.deepEqual(plan.shots.map(shot => shot.description), ['12:30 他走到天台。', '3.5 秒后风声停了。']);
  const numbered = buildStoryboard({ mode: 'script', script: '1. 第一段\n2、第二段\n  原文细节' });
  assert.deepEqual(numbered.shots.map(shot => shot.description), ['第一段', '第二段\n  原文细节']);
});

test('missing input in the active mode never generates shots from the other mode', () => {
  assert.equal(buildStoryboard(), null);
  assert.equal(buildStoryboard({ mode: 'auto', script: '镜头1：未启用的脚本' }), null);
  assert.equal(buildStoryboard({ mode: 'script', idea: '未启用的创意', script: '\n镜头1：\n' }), null);
  assert.equal(resolveStoryboardForm({ duration: 0, model: null }).duration, 15);
  assert.equal(resolveStoryboardForm(null).mode, 'auto');
});

test('expansion lays out the script, linked reference images and one landscape composite as a group', () => {
  const storyboardForm = { mode: 'script', script: storyboardExampleScript };
  const plan = buildStoryboard(storyboardForm);
  assert.equal(plan.assets.length, 3);
  const media = { source: 'project', projectId: 'project1', id: 'upload1', name: '女孩定妆.jpg' };
  const assets = plan.assets.map((asset, index) => index === 0 ? { ...asset, source: 'upload', media } : asset);
  const board = { id: 'board', kind: '分镜', x: 80, y: 88, storyboardForm, storyboardPlan: { ...plan, assets } };
  const { groupId, additions, edges } = expandStoryboardShots(board, [board]);
  assert.deepEqual(additions.map(node => node.kind), ['文本', '图片', '图片', '图片', '图片']);
  assert.ok(additions.every(node => node.groupId === groupId && node.id !== board.id));
  const [script, ...images] = additions;
  const refs = images.slice(0, -1), composite = images.at(-1);
  assert.equal(composite.storyboardRole, 'composite');
  assert.equal(composite.creationSettings.aspectRatio, '16:9');
  assert.deepEqual(nodeSize(composite), { width: 300, height: 169 });
  for (const [index, ref] of refs.entries()) {
    assert.equal(ref.storyboardRole, 'asset');
    assert.equal(ref.content, assets[index].prompt);
    assert.deepEqual(ref.media, index === 0 ? media : undefined);
    assert.equal(ref.creationSettings.aspectRatio, assets[index].type === 'scene' ? '16:9' : '3:2');
    assert.deepEqual(nodeSize(ref), { width: 300, height: assets[index].type === 'scene' ? 169 : 200 });
    assert.ok(ref.x > script.x + nodeSize(script).width && ref.x + nodeSize(ref).width < composite.x);
    assert.ok(!index || ref.y > refs[index - 1].y + nodeSize(refs[index - 1]).height);
  }
  assert.deepEqual(edges.filter(edge => !edge.storyboardStructure).map(edge => [edge.from, edge.to]), refs.map(ref => [ref.id, composite.id]));
  assert.deepEqual(edges.filter(edge => edge.storyboardStructure).map(edge => [edge.from, edge.to]),
    [...refs.map(ref => [script.id, ref.id]), [board.id, script.id]]);
  assert.deepEqual(composite.promptMentions.filter(mark => mark.source === 'canvas-node').map(mark => mark.id), refs.map(ref => ref.id));
  for (const mark of composite.promptMentions) assert.equal(composite.content.slice(mark.start, mark.end), '@' + mark.name);
  const authoredPrompt = storyboardExampleScript.split('#故事版#')[1].trim();
  assert.ok(composite.content.startsWith(authoredPrompt));
  for (const shot of plan.shots) assert.ok(script.content.includes(shot.description));
  assert.equal(refs[0].storyboardExamplePreviewId, undefined);
  assert.equal(composite.storyboardExamplePreviewId, undefined);
});

test('only matching example prompts receive their supplied previews, and expansion leaves image cards empty', () => {
  const previewIds = ['story-orange-girl', 'story-orange-grandma', 'story-orange-alley', 'story-orange-board'];
  function imageNodes(script) {
    const board = { id: 'board', kind: '分镜', x: 0, y: 0, storyboardPlan: buildStoryboard({ mode: 'script', script }) };
    return expandStoryboardShots(board, [board]).additions.filter(node => node.kind === '图片');
  }
  for (const script of [storyboardExampleScript, storyboardExampleScript.replace('片名：《巷口糖香》\n', '')]) {
    const images = imageNodes(script);
    assert.deepEqual(images.map(node => node.storyboardExamplePreviewId), previewIds);
    for (const node of images) {
      assert.equal(node.media, undefined);
      assert.equal(node.generatedPreview, undefined);
      assert.equal(matchesStoryboardExamplePreview(node.storyboardExamplePreviewId, node.content), true);
      assert.equal(matchesStoryboardExamplePreview(node.storyboardExamplePreviewId, node.content + '\n更换构图'), false);
    }
  }
  const changedAsset = imageNodes(storyboardExampleScript.replace('浅鹅黄色棉质连帽卫衣', '蓝色丝绸外套'));
  assert.deepEqual(changedAsset.map(node => node.storyboardExamplePreviewId), [undefined, ...previewIds.slice(1, 3), undefined]);
  const changedShot = imageNodes(storyboardExampleScript.replace('阿柚剥开糖塞进嘴里', '阿柚收好糖慢慢回家'));
  assert.deepEqual(changedShot.map(node => node.storyboardExamplePreviewId), [...previewIds.slice(0, 3), undefined]);
  const otherStory = imageNodes('主角：阿柚、陈婆\n镜头1：车站，阿柚拎起行李。');
  assert.ok(otherStory.every(node => !node.storyboardExamplePreviewId));
});

test('re-expanding after deletion restores only missing cards, preserving moved groups and handwritten edits', () => {
  const board = { id: 'board1', kind: '分镜', x: 80, y: 108,
    storyboardPlan: { ...buildStoryboard({ mode: 'script', script: '远景，山上的日出。\n特写，车窗上的雨滴。' }), revision: 1 } };
  const first = expandStoryboardShots(board, [board]);
  board.storyboardLastExpansion = { version: first.version, revision: first.revision };
  const moved = first.additions.map(node => ({ ...node, x: node.x + 512, y: node.y + 186, content: '画布上的手工修改' }));
  const existing = [board, ...moved];
  assert.ok(storyboardIsExpanded(board, new Set(existing.map(node => node.id))));
  assert.equal(expandStoryboardShots(board, existing), null);
  const removed = moved.at(-1);
  const partial = existing.filter(node => node !== removed);
  assert.equal(storyboardIsExpanded(board, new Set(partial.map(node => node.id))), false);
  const restored = expandStoryboardShots(board, partial);
  assert.deepEqual(restored.additions.map(({ id, x, y }) => [id, x, y]), [[removed.id, removed.x, removed.y]]);
  assert.equal(restored.groupId, first.groupId);
  assert.equal(restored.version, first.version);
  assert.deepEqual(restored.edges, first.edges.filter(edge => edge.to === removed.id));
  const revised = { ...board, storyboardPlan: { ...board.storyboardPlan, revision: 2 } };
  const next = expandStoryboardShots(revised, existing);
  assert.equal(next.version, 2);
  assert.notEqual(next.groupId, first.groupId);
  assert.ok(next.additions.every(node => !existing.some(item => item.id === node.id)));
  for (const node of moved) assert.equal(node.content, '画布上的手工修改');
});

test('the script and composites preserve exact references at beat boundaries, with only the shots of their section', () => {
  const name = '夜。景图', idea = '  看@夜。景图。\n再看@夜。景图！  ';
  const mentions = ['first', 'second'].map((id, index) => {
    const start = index ? idea.lastIndexOf('@') : idea.indexOf('@');
    return { source: 'public', type: 'image', id, name, start, end: start + name.length + 1 };
  });
  const plan = buildStoryboard({ idea, ideaMentions: mentions, duration: 30 });
  assert.deepEqual(new Set(plan.shots.flatMap(shot => shot.descriptionMentions.map(ref => ref.id))), new Set(['first', 'second']));
  const board = { id: 'board', kind: '分镜', x: 0, y: 0, storyboardPlan: plan };
  const blocker = { id: 'occupied', kind: '图片', x: 450, y: 10 };
  const { additions } = expandStoryboardShots(board, [board, blocker]);
  assert.ok(additions.every(node => nodeBounds(node).y > nodeBounds(blocker).y + nodeBounds(blocker).height));
  for (const node of additions) {
    for (const ref of node.promptMentions) assert.equal(node.content.slice(ref.start, ref.end), '@' + ref.name);
  }
  const composites = additions.filter(node => node.storyboardRole === 'composite');
  assert.equal(composites.length, 2);
  for (const [index, composite] of composites.entries()) {
    assert.match(composite.content, /2列4行共8格/);
    assert.deepEqual(new Set(composite.promptMentions.filter(ref => ref.source === 'public').map(ref => ref.id)),
      new Set([index === 0 ? 'first' : 'second']));
    assert.ok(composite.content.includes(index === 0 ? '镜头08' : '镜头16'));
    assert.ok(!composite.content.includes(index === 0 ? '镜头09' : '镜头08'));
  }
});
