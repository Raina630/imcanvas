import test from 'node:test';
import assert from 'node:assert/strict';
import './im-canvas-permissions.js';

const { memberCan, departmentCan } = globalThis.IMCanvasPermissions;
const action = 'library.manage';
const directory = {
  departments: [
    { id: 'division', parentId: null, name: '产品' },
    { id: 'design', parentId: 'division', name: '设计' },
    { id: 'studio', parentId: 'design', name: '工作室' },
    { id: 'team', parentId: 'studio', name: '一组' },
    { id: 'other', parentId: 'division', name: '工作室' }
  ]
};
const person = { id: 'member', departmentIds: ['team'] };
const policy = {
  ownerIds: ['owner'],
  departments: { division: { [action]: true }, other: { [action]: false } },
  members: {}
};

test('four-level inheritance uses department identities and the nearest explicit setting', () => {
  assert.equal(memberCan(action, person, directory, policy), true);
  assert.equal(departmentCan(action, 'studio', directory, policy), true);
  assert.equal(departmentCan(action, 'other', directory, policy), false);
  const custom = structuredClone(policy);
  custom.departments.design = { [action]: false };
  assert.equal(memberCan(action, person, directory, custom), false);
  custom.departments.studio = { [action]: true };
  assert.equal(memberCan(action, person, directory, custom), true);
});

test('an explicit member rule overrides conflicting memberships and owner access is retained', () => {
  const multi = { ...person, departmentIds: ['team', 'other'] };
  assert.equal(memberCan(action, multi, directory, policy), false);
  const custom = structuredClone(policy);
  custom.members.member = { [action]: true };
  assert.equal(memberCan(action, multi, directory, custom), true);
  custom.members.member[action] = false;
  assert.equal(memberCan(action, person, directory, custom), false);
  assert.equal(memberCan(action, { ...person, departmentIds: [] }, directory, policy), false);
  custom.members.owner = { 'admin.access': false };
  assert.equal(memberCan('admin.access', { id: 'owner', departmentIds: [] }, directory, custom), true);
});
