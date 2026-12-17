import test from 'node:test';
import assert from 'node:assert/strict';
import { fillExample, promptExamples } from './im-canvas-prompt-examples.js';

test('each empty prompt receives its own example once, including after clearing', () => {
  for (const example of Object.values(promptExamples)) {
    const event = { currentTarget: {} };
    const changes = [];
    for (const value of ['', example, '']) fillExample(event, value, example, text => changes.push(text));
    assert.deepEqual(changes, [example]);
  }
});

test('existing text and non-editable fields are preserved', () => {
  for (const [currentTarget, value] of [[{}, '我的内容'], [{ readOnly: true }, ''], [{ disabled: true }, '']]) {
    fillExample({ currentTarget }, value, promptExamples.文本, assert.fail);
  }
});

test('storyboard idea and script can share a field', () => {
  const event = { currentTarget: {} };
  const changes = [];
  for (const key of ['idea', 'script', 'idea']) fillExample(event, '', promptExamples[key], text => changes.push(text));
  assert.deepEqual(changes, [promptExamples.idea, promptExamples.script]);
});
