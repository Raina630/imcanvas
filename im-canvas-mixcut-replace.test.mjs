import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { mixcutConfig } from './im-canvas-mixcut-jobs.js';
import { visibleMixcutPlan } from './im-canvas-mixcut-material-state.js';

// Call the real action callbacks with effects disabled so polling does not
// obscure which HTTP request commits a material swap or starts a frozen plan.
const require = createRequire(import.meta.url), reactPath = require.resolve('react');
const directory = await mkdtemp(join(tmpdir(), 'mixcut-replace-')), output = join(directory, 'hook.cjs');
const built = await build({ stdin: { contents: `export {useMixcutProduction} from './im-canvas-mixcut-jobs.js';`,
  resolveDir: fileURLToPath(new URL('.', import.meta.url)) }, bundle: true, platform: 'node', format: 'cjs', write: false, outfile: output,
  plugins: [{ name: 'action-hooks', setup(builder) {
    builder.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'action-hooks' }));
    builder.onLoad({ filter: /.*/, namespace: 'action-hooks' }, () => ({ loader: 'js', resolveDir: fileURLToPath(new URL('.', import.meta.url)), contents: `
      export const useRef = value => ({ current: value });
      export const useCallback = callback => callback;
      export const useEffect = () => {};
    ` }));
  } }] });
await writeFile(output, built.outputFiles[0].contents);
const { useMixcutProduction } = require(output);
after(() => rm(directory, { recursive: true, force: true }));

const scheduleId = 'daily-task';
const response = (value, ok = true) => ({ ok, json: async () => value });
function fixture() {
  const shots = [1, 2, 3, 4].map(index => ({ shotId: 'shot-' + index, label: '镜头 ' + index, duration: 5 }));
  const materials = shots.map((shot, index) => ({ shotId: shot.shotId, assetId: 'clip-' + (index + 1), duration: 10,
    src: 'assets/clip-' + (index + 1) + '.mp4', shotDuration: 5 }));
  const plan = { ready: true, planToken: 'original-token', configToken: 'registered-config', shots,
    variants: [{ variantId: 'group-1', materials }], candidates: shots.map(shot => ({ shotId: shot.shotId, assets: materials })) };
  const materialCollections = { 'group-1': Object.fromEntries(materials.map(material => [material.shotId, [material.assetId]])) };
  const run = { scriptId: 'script', scriptRevision: 1, configRevision: 1, count: 1, plan, materialCollections,
    materialOrders: { 'group-1': { 1: ['clip-3', 'clip-2'] } },
    materialOverrides: [{ variantId: 'group-2', shotId: 'shot-1', assetId: 'untouched' }], requestId: 'original-request' };
  const nodes = [{ id: scheduleId, production: { role: 'schedule', rows: [], tasksConfirmedAt: 'confirmed' } }];
  run.planSignature = JSON.stringify(mixcutConfig('project', scheduleId, nodes, run));
  const dailyCreation = { nodes, mixcut: { [scheduleId]: run } };
  const actions = useMixcutProduction({ projectId: 'project', scopeKey: 'project-scope', dailyCreation,
    onChange: (id, update) => { dailyCreation.mixcut[id] = update(dailyCreation.mixcut[id]); } });
  return { actions, plan, run, get saved() { return dailyCreation.mixcut[scheduleId]; } };
}
function replacedPlan(plan, replacements) {
  return { ...plan, planToken: 'reordered-token', variants: plan.variants.map(variant => ({ ...variant,
    materials: variant.materials.map(material => {
      const replacement = replacements.find(item => item.variantId === variant.variantId && item.shotId === material.shotId);
      return replacement ? { ...material, assetId: replacement.assetId, src: 'assets/' + replacement.assetId + '.mp4' } : material;
    }),
  })) };
}
const swap = [
  { variantId: 'group-1', shotId: 'shot-2', assetId: 'clip-3' },
  { variantId: 'group-1', shotId: 'shot-3', assetId: 'clip-2' },
];

test('atomic replacement forwards the batch and persists flat replay assignments and visible selections', async () => {
  const originalFetch = globalThis.fetch, f = fixture(), requests = [];
  globalThis.fetch = async (path, options) => {
    const body = JSON.parse(options.body); requests.push({ path, body });
    return response(replacedPlan(f.plan, body.replacements));
  };
  try {
    const result = await f.actions.replace(scheduleId, { replacements: swap });
    assert.match(requests[0].path, /\/mixcut-plan\/replace$/u);
    assert.deepEqual(requests[0].body.replacements, swap);
    assert.equal(requests[0].body.planToken, 'original-token');
    assert.equal(f.saved.plan, result);
    assert.deepEqual(f.saved.materialOverrides, [f.run.materialOverrides[0], ...swap]);
    assert.ok(f.saved.materialOverrides.every(item => !Object.hasOwn(item, 'replacements')));
    assert.deepEqual(f.saved.materialCollections['group-1']['shot-2'], ['clip-2', 'clip-3']);
    assert.deepEqual(f.saved.materialCollections['group-1']['shot-3'], ['clip-3', 'clip-2']);
    assert.equal(visibleMixcutPlan(f.saved.plan, f.saved.materialCollections).ready, true);
    assert.equal(f.saved.materialOrders, f.run.materialOrders, 'the gallery order is not rewritten by a replacement');
  } finally { globalThis.fetch = originalFetch; }
});

test('single material replacement remains compatible and adds a new asset to its visible collection', async () => {
  const originalFetch = globalThis.fetch, f = fixture();
  const replacement = { variantId: 'group-1', shotId: 'shot-2', assetId: 'uploaded-clip' };
  globalThis.fetch = async (_path, options) => {
    const body = JSON.parse(options.body);
    assert.equal(Object.hasOwn(body, 'replacements'), false);
    assert.equal(body.assetId, replacement.assetId);
    return response(replacedPlan(f.plan, [replacement]));
  };
  try {
    await f.actions.replace(scheduleId, replacement);
    assert.deepEqual(f.saved.materialOverrides, [f.run.materialOverrides[0], replacement]);
    assert.deepEqual(f.saved.materialCollections['group-1']['shot-2'], ['clip-2', 'uploaded-clip']);
    assert.equal(visibleMixcutPlan(f.saved.plan, f.saved.materialCollections).ready, true);
  } finally { globalThis.fetch = originalFetch; }
});

test('a rejected reorder retains the original plan, token, overrides, collection and order', async () => {
  const originalFetch = globalThis.fetch, f = fixture();
  globalThis.fetch = async () => response({ message: '素材时长不足，无法调整顺序。' }, false);
  try {
    await assert.rejects(f.actions.replace(scheduleId, { replacements: swap }), /素材时长不足/u);
    for (const key of ['plan', 'requestId', 'planSignature', 'materialOverrides', 'materialCollections', 'materialOrders']) {
      assert.equal(f.saved[key], f.run[key], key + ' must stay unchanged after failure');
    }
    assert.match(f.saved.serviceError, /素材时长不足/u);
  } finally { globalThis.fetch = originalFetch; }
});

test('start commits a saved gallery order to the frozen plan before posting its new token', async () => {
  const originalFetch = globalThis.fetch, f = fixture(), requests = [];
  globalThis.fetch = async (path, options) => {
    const body = JSON.parse(options.body); requests.push({ path, body });
    if (path.endsWith('/mixcut-plan/replace')) return response(replacedPlan(f.plan, body.replacements));
    assert.equal(body.planToken, 'reordered-token');
    return response({ id: 'new-job', kind: 'mixcut', scheduleId, createdAt: '2026-12-11T12:00:00Z', rows: [] });
  };
  try {
    const job = await f.actions.start(scheduleId);
    assert.equal(requests.length, 2);
    assert.deepEqual(requests[0].body.replacements, swap);
    assert.equal(requests[1].body.planToken, 'reordered-token');
    assert.equal(requests[1].body.configToken, 'registered-config');
    assert.equal(job.id, 'new-job');
    assert.deepEqual(f.saved.plan.variants[0].materials.map(item => item.assetId), ['clip-1', 'clip-3', 'clip-2', 'clip-4']);
    assert.deepEqual(f.saved.materialOverrides, [f.run.materialOverrides[0], ...swap]);
    assert.equal(visibleMixcutPlan(f.saved.plan, f.saved.materialCollections).ready, true);
  } finally { globalThis.fetch = originalFetch; }
});

test('start does not create a batch when the saved gallery order cannot be frozen', async () => {
  const originalFetch = globalThis.fetch, f = fixture(), paths = [];
  globalThis.fetch = async path => { paths.push(path); return response({ message: '素材重合率超限。' }, false); };
  try {
    await assert.rejects(f.actions.start(scheduleId), /素材重合率超限/u);
    assert.equal(paths.length, 1);
    assert.match(paths[0], /\/mixcut-plan\/replace$/u);
    assert.equal(f.saved.plan, f.plan);
    assert.equal(f.saved.materialOverrides, f.run.materialOverrides);
    assert.equal(f.saved.materialOrders, f.run.materialOrders);
    assert.equal(f.saved.jobs, undefined);
  } finally { globalThis.fetch = originalFetch; }
});

test('draft replacement uses an isolated preview plan without persisting config, selections, tokens or errors', async () => {
  const originalFetch = globalThis.fetch, f = fixture(), requests = [], snapshot = JSON.stringify(f.saved);
  globalThis.fetch = async (path, options) => {
    const body = JSON.parse(options.body); requests.push({ path, body });
    if (path.endsWith('/config')) return response({ configToken:'baseline-config' });
    if (path.endsWith('/mixcut-plan')) return response({ ...f.plan, planToken:'preview-plan' });
    return response(replacedPlan(f.plan, body.replacements || [body]));
  };
  try {
    const replacement = { variantId:'group-1', shotId:'shot-2', assetId:'new-clip' };
    const result = await f.actions.preview(scheduleId, { ...f.run, presentation:{ bgmId:'warm' }, configRevision:8 }, 'replace', replacement);
    assert.equal(requests[0].body.configRevision, f.run.configRevision, 'register only the saved baseline');
    assert.equal(requests[1].body.preview, true);
    assert.equal(requests[1].body.configRevision, 8);
    assert.equal(requests[1].body.configToken, 'baseline-config');
    assert.equal(requests[2].body.planToken, 'preview-plan', 'never consume the saved executable token');
    assert.equal(result.plan.planToken, 'reordered-token');
    assert.equal(JSON.stringify(f.saved), snapshot);
    globalThis.fetch = async () => response({ message:'预览失败' }, false);
    await assert.rejects(f.actions.preview(scheduleId, f.run, 'replace', replacement), /预览失败/);
    assert.equal(JSON.stringify(f.saved), snapshot);
  } finally { globalThis.fetch = originalFetch; }
});
