import { useCallback, useEffect, useRef } from 'react';
import {
  markScriptRunning, markScriptChecking, applyScriptGeneration, applyScriptCheck,
  failProductionScript, recoverOrphanProductionNodes,
} from './im-canvas-production-workflow.js';
import { pendingMockScriptReviews } from './im-canvas-production-adapters.js';
import { isDailyGraphicScript } from './im-canvas-graphic-task-source.js';

const attemptId = () => globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random();
const allowScript = () => true;

// The executor owns requests, while the caller owns the persisted document. Every
// write is a transform of the latest document, never a replacement snapshot.
export function createProductionExecution({ getNodes, onEdit, onSettle, isCurrent = () => true,
  isEligible = allowScript, adapters, newAttemptId = attemptId }) {
  const requests = new Map();
  let alive = true;
  let renderedNodes = getNodes();
  let optimisticNodes = renderedNodes;
  const current = () => alive && isCurrent();
  const eligible = (nodes, node) => Boolean(node?.production?.role === 'script' && !node.locked &&
    !isDailyGraphicScript(nodes, node) && isEligible(nodes, node));

  function latestNodes() {
    const rendered = getNodes();
    if (rendered !== renderedNodes) {
      renderedNodes = rendered;
      optimisticNodes = rendered;
    }
    return optimisticNodes;
  }

  function commit(update, record = false) {
    if (!current()) return latestNodes();
    optimisticNodes = update(latestNodes());
    // A project/account switch can also happen after dispatch but before React
    // applies its updater. Guard the actual write as well as the request result.
    const guarded = nodes => current() ? update(nodes) : nodes;
    (record ? onEdit : onSettle)(guarded);
    return optimisticNodes;
  }

  // Recheck when React applies a deferred update, as the current input may have
  // changed since a provider resolved or the update was dispatched.
  function commitScript(id, update, record = false) {
    return commit(nodes => eligible(nodes, nodes.find(node => node.id === id)) ? update(nodes) : nodes, record);
  }

  async function run(id, { checkOnly = false, automatic = false, optimizeIssueIds } = {}) {
    if (!current() || requests.has(id)) return;
    const source = latestNodes().find(node => node.id === id && node.production?.role === 'script');
    if (!eligible(latestNodes(), source)) return;
    const selectedIssues = optimizeIssueIds && source.production.check?.inputRevision === source.production.revision
      ? source.production.check.issues.filter((issue, index) => optimizeIssueIds.includes(index)) : [];
    if (optimizeIssueIds && !selectedIssues.length) return;
    const controller = new AbortController();
    const request = { controller, attemptId: newAttemptId() };
    requests.set(id, request);
    const requestCurrent = () => current() && !controller.signal.aborted &&
      eligible(latestNodes(), latestNodes().find(node => node.id === id));
    let requestRevision;
    try {
      const started = commitScript(id, nodes => checkOnly ? markScriptChecking(nodes, id, request.attemptId)
        : markScriptRunning(nodes, id, request.attemptId), !automatic).find(node => node.id === id);
      if (started?.production.attemptId !== request.attemptId) return;
      requestRevision = started.production.revision;
      let checking = started;
      if (!checkOnly) {
        const input = { task: started.production.task, attemptId: request.attemptId, signal: controller.signal };
        const output = optimizeIssueIds ? await adapters.skills.optimize({ ...input, body: source.content, issues: selectedIssues })
          : await adapters.skills.generate(input);
        if (!requestCurrent()) return;
        // Each reducer payload captures a fixed revision. The next stage must
        // not change what a deferred generation updater sees.
        const payload = { ...output, attemptId: request.attemptId, inputRevision: requestRevision };
        checking = commitScript(id, nodes => applyScriptGeneration(nodes, id, payload)).find(node => node.id === id);
        if (checking?.production.attemptId !== request.attemptId || checking.production.status !== 'checking') return;
        requestRevision = checking.production.revision;
      }
      const checkRevision = requestRevision;
      const result = await adapters.quality.checkScript({ task: checking.production.task,
        body: checking.content, revision: checkRevision, signal: controller.signal });
      if (!requestCurrent()) return;
      const payload = { attemptId: request.attemptId, inputRevision: checkRevision, result };
      commitScript(id, nodes => applyScriptCheck(nodes, id, payload));
    } catch (error) {
      if (error.name !== 'AbortError' && requestCurrent()) {
        const payload = { attemptId: request.attemptId, inputRevision: requestRevision,
          error: error.message || '请求失败，请重试。' };
        commitScript(id, nodes => {
          const failed = failProductionScript(nodes, id, payload);
          return optimizeIssueIds ? failed.map(node => node.id === id && node.production.status === 'failed' &&
            node.production.revision === source.production.revision && node.content === source.content
            ? { ...node, production: { ...node.production, check: source.production.check, status: 'needs-check' } } : node) : failed;
        });
      }
    } finally {
      if (requests.get(id) === request) requests.delete(id);
    }
  }

  function syncNodes() {
    const nodes = latestNodes();
    if (!current()) {
      requests.forEach(request => request.controller.abort());
      requests.clear();
      return;
    }
    for (const [id, request] of requests) {
      const node = nodes.find(item => item.id === id);
      if (!eligible(nodes, node) || node.production?.attemptId !== request.attemptId) {
        request.controller.abort();
        requests.delete(id);
      }
    }
    const liveAttempts = new Map([...requests].map(([id, request]) => [id, request.attemptId]));
    const recovered = recoverOrphanProductionNodes(nodes, liveAttempts);
    if (recovered !== nodes) {
      commit(currentNodes => recoverOrphanProductionNodes(currentNodes, liveAttempts));
      return;
    }
    for (const example of pendingMockScriptReviews(nodes)) {
      if (!eligible(nodes, nodes.find(node => node.id === example.id))) continue;
      if (requests.has(example.id)) continue;
      const attempt = newAttemptId();
      const started = commitScript(example.id, currentNodes => markScriptRunning(currentNodes, example.id, attempt)).find(node => node.id === example.id);
      if (started?.production.attemptId !== attempt) continue;
      const generated = commitScript(example.id, currentNodes => applyScriptGeneration(currentNodes, example.id, {
        attemptId: attempt, inputRevision: started.production.revision, body: example.body, skillKey: started.production.skillKey,
      })).find(node => node.id === example.id);
      commitScript(example.id, currentNodes => applyScriptCheck(currentNodes, example.id, {
        attemptId: attempt, inputRevision: generated.production.revision, result: example.result,
      }).map(node => node.id === example.scheduleId ? { ...node,
        production: { ...node.production, mockScriptReviewSeeded: true } } : node));
    }
    nodes.filter(node => eligible(nodes, node) && node.production.status === 'queued')
      .forEach(node => { void run(node.id, { automatic: true }); });
  }

  function dispose() {
    alive = false;
    requests.forEach(request => request.controller.abort());
    requests.clear();
  }

  return { generate: id => run(id), check: id => run(id, { checkOnly: true }),
    optimize: (id, issueIds) => run(id, { optimizeIssueIds: issueIds }), syncNodes, dispose };
}

/** Keep this hook mounted while switching task pages so accepted work continues. */
export function useProductionExecution({ nodes, onEdit, onSettle, scopeKey, readOnly = false,
  isCurrent = () => true, isEligible = allowScript, adapters }) {
  const context = useRef(null);
  context.current = { nodes, onEdit, onSettle, scopeKey, readOnly, isCurrent, isEligible, adapters };
  const execution = useRef(null);

  useEffect(() => {
    const scope = scopeKey;
    const executor = createProductionExecution({
      getNodes: () => context.current.nodes,
      onEdit: update => context.current.onEdit(update),
      onSettle: update => context.current.onSettle(update),
      isCurrent: () => context.current.scopeKey === scope && !context.current.readOnly && context.current.isCurrent(),
      isEligible: (currentNodes, node) => context.current.isEligible(currentNodes, node),
      adapters: {
        skills: { generate: input => context.current.adapters.skills.generate(input),
          optimize: input => context.current.adapters.skills.optimize(input) },
        quality: { checkScript: input => context.current.adapters.quality.checkScript(input) },
      },
    });
    execution.current = executor;
    return () => {
      executor.dispose();
      if (execution.current === executor) execution.current = null;
    };
  }, [scopeKey]);

  useEffect(() => { execution.current?.syncNodes(); }, [nodes, scopeKey, readOnly, isEligible]);
  const generate = useCallback(id => execution.current?.generate(id), []);
  const check = useCallback(id => execution.current?.check(id), []);
  const optimize = useCallback((id, issueIds) => execution.current?.optimize(id, issueIds), []);
  return { generate, check, optimize };
}
