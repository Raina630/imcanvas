import { useEffect, useRef } from 'react';
import { DEMO_GENERATION_MS } from './im-canvas-demo-timing.js';
import { agentTaskActive, withHumanImageRole } from './im-canvas-generation-draft.js';
import { createSimulatedPreview } from './im-canvas-media-preview.js';
import { completedPreview, saveCompletedPreview, newPreviewId } from './im-canvas-usage-record.js';

const generationKinds = new Set(['文本', '图片', '视频', '音频', '剪辑']);

function textPreview(draft, previous) {
  const revision = (previous?.revision || 0) + 1;
  const english = /^[a-z]/i.test(draft.prompt) && !/\p{Script=Han}/u.test(draft.prompt);
  const samples = english ? [
    'The last light in the station went out. Across the tracks, someone waved a small blue lantern.',
    'A paper map slipped from the envelope. In the margin, a stranger had written the exact time the rain would stop.'
  ] : [
    '末班车刚刚驶离，站台对面忽然亮起一盏蓝色的小灯。她收起车票，朝那束光挥了挥手。',
    '信封里滑出一张手绘地图。街角的面包店旁，有人用铅笔写下了雨停的时刻。'
  ];
  return { revision, text: samples[(revision - 1) % samples.length] };
}

function finishGeneration(node, now) {
  const { draft } = node.pendingGeneration;
  const generatedPreview = draft.kind === '文本'
    ? textPreview(draft, node.generatedPreview) : createSimulatedPreview(withHumanImageRole(draft, node), node.generatedPreview);
  if (draft.kind === '图片' && node.pendingGeneration.startedAt) generatedPreview.elapsedMs = now - node.pendingGeneration.startedAt;
  const result = { ...node, pendingGeneration: undefined, generatedPreview,
    usageRecord: completedPreview(node, Boolean(generatedPreview)) };
  if (draft.kind === '文本' && (!node.content || node.content === node.generatedPreview?.text)) {
    result.content = generatedPreview.text;
  }
  return result;
}

export function finishReadyGenerations(nodes, now) {
  if (!nodes.some(node => node.pendingGeneration?.readyAt <= now)) return nodes;
  return nodes.map(node => node.pendingGeneration?.readyAt <= now ? finishGeneration(node, now) : node);
}

export function useCanvasExecution({ nodes, setNodes, settleNodes, setToast }) {
  const reported = useRef(new Set());
  useEffect(() => {
    const records = nodes.map(node => node.usageRecord).filter(Boolean);
    const save = () => {
      for (const record of records) {
        if (reported.current.has(record.id) || record.userId !== window.IMAccess?.session?.profile?.id) continue;
        reported.current.add(record.id);
        saveCompletedPreview(record, window.IMAccess.session).catch(() => {
          reported.current.delete(record.id);
          setToast('预览已生成，用量记录暂未保存');
        });
      }
    };
    save();
    window.addEventListener('online', save);
    return () => window.removeEventListener('online', save);
  }, [nodes, setToast]);
  const nextCompletion = nodes.reduce((next, node) =>
    Math.min(next, node.pendingGeneration?.readyAt ?? Infinity), Infinity);

  useEffect(() => {
    if (!Number.isFinite(nextCompletion)) return;
    const timer = setTimeout(() => {
      const now = Math.max(nextCompletion, Date.now());
      settleNodes(items => finishReadyGenerations(items, now));
    }, Math.max(0, nextCompletion - Date.now()));
    return () => clearTimeout(timer);
  }, [nextCompletion, settleNodes]);

  function generateNode(id, draft) {
    if (draft?.nodeId !== id || !generationKinds.has(draft.kind)) return;
    const startedAt = Date.now();
    const readyAt = startedAt + DEMO_GENERATION_MS;
    const actor = window.IMAccess.session.profile?.id;
    const project = new URLSearchParams(location.search).get('project') || '';
    const eventId = newPreviewId();
    setNodes(items => items.map(node => node.id === id && !node.pendingGeneration && !agentTaskActive(node)
      ? { ...node, pendingGeneration: { draft, startedAt, readyAt, eventId, actor, project } } : node));
  }

  return { generateNode };
}
