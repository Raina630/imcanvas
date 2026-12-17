import { buildStoryboard } from './im-canvas-storyboard.js';

// Settling a pending request only publishes the plan. The explicit expand action owns canvas changes.
export function finishStoryboardWorkflows(state, now) {
  if (!state.nodes.some(node => node.storyboardPending?.readyAt <= now)) return state;
  return { ...state, nodes: state.nodes.map(node => {
    if (!node.storyboardPending || node.storyboardPending.readyAt > now) return node;
    const plan = buildStoryboard(node.storyboardPending.form);
    if (!plan) return { ...node, storyboardPending: undefined };
    const uploads = (node.storyboardPlan?.assets || []).filter(asset => asset.source === 'upload' && asset.media);
    const assets = plan.assets.map(asset => {
      const previous = uploads.find(saved => saved.type === asset.type && saved.name === asset.name && saved.prompt === asset.prompt);
      return previous ? { ...asset, source: 'upload', media: previous.media } : asset;
    });
    return { ...node, storyboardPending: undefined,
      storyboardPlan: { ...plan, assets, revision: (node.storyboardPlan?.revision || 0) + 1 } };
  }) };
}
