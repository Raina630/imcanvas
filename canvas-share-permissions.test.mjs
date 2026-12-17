import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('share search includes granted members and bulk permission updates preserve ownership and atomicity', async t => {
  const root = await mkdtemp(join(tmpdir(), 'im-share-permissions-'));
  const previous = process.env.IM_CANVAS_SHARE_DIR;
  process.env.IM_CANVAS_SHARE_DIR = root;
  t.after(async () => {
    if (previous === undefined) delete process.env.IM_CANVAS_SHARE_DIR;
    else process.env.IM_CANVAS_SHARE_DIR = previous;
    await rm(root, { recursive:true, force:true });
  });
  const { handleCanvasShare } = await import('./canvas-share-api.mjs');
  const directory = { departments:[], members:['owner', 'alice', 'bob', 'manager', 'reader'].map(id => ({ id, name:id, departmentIds:[] })) };
  const call = (method, path, input, actor = 'owner') => {
    const url = new URL(path, 'http://localhost');
    return handleCanvasShare({ req:{method}, path:url.pathname, query:url.searchParams,
      profile:{id:actor, name:actor}, directory, policy:{}, namespace:'permissions-test', body:async () => input });
  };
  const share = await call('POST', '/api/canvas-shares', { projectId:'qa', title:'QA', document:{nodes:[]} });
  const base = '/api/canvas-shares/' + share.id;
  const grant = (ids, role, updateExisting = false, actor) => call('POST', base + '/members', {ids, role, updateExisting}, actor);
  const current = () => call('GET', base);
  await grant(['alice'], 'edit');
  await grant(['manager'], 'manage');
  await grant(['reader'], 'read');
  const search = await call('GET', base + '/search?q=alice');
  assert.equal(search.members[0].grantedRole, 'edit');
  await grant(['alice'], 'read');
  assert.equal((await current()).members.find(member => member.id === 'alice').role, 'edit');
  let updated = await grant(['alice', 'bob', 'alice'], 'read', true);
  assert.equal(updated.members.filter(member => member.id === 'alice').length, 1);
  assert.equal(updated.members.find(member => member.id === 'alice').role, 'read');
  assert.equal(updated.members.find(member => member.id === 'bob').role, 'read');
  directory.members = directory.members.filter(member => member.id !== 'alice');
  assert.equal((await call('GET', base + '/search?q=alice')).members[0].grantedRole, 'read');
  for (const role of ['manage', 'edit', 'read']) {
    await grant(['alice'], role, true);
    assert.equal((await current()).members.find(member => member.id === 'alice').role, role);
  }
  const before = await current();
  await assert.rejects(grant(['alice', 'owner'], 'edit', true), {statusCode:403});
  await assert.rejects(grant(['alice', 'missing'], 'edit', true), {statusCode:404});
  await assert.rejects(grant(['alice'], 'edit', true, 'reader'), {statusCode:403});
  assert.deepEqual(await current(), before);
  await Promise.all([grant(['alice'], 'edit', true), grant(['bob'], 'manage', true)]);
  updated = await current();
  assert.equal(updated.members.find(member => member.id === 'alice').role, 'edit');
  assert.equal(updated.members.find(member => member.id === 'bob').role, 'manage');
  assert.equal(updated.members.find(member => member.id === 'owner').role, 'owner');
  updated = await grant(['manager'], 'read', true, 'manager');
  assert.equal(updated.role, 'read');
  await assert.rejects(grant(['bob'], 'read', true, 'manager'), {statusCode:403});
});
