import { graphicId } from './im-canvas-graphic-workflow.js';
import { repaintAdoptions } from './im-canvas-repaint-adoption.js';
export function imageNodeVersion(node, previewPage) {
  const preview = node.generatedPreview;
  const index = preview && previewPage?.revision === preview.revision ? previewPage.index || 0 : 0;
  const media = preview?.items?.[index] || node.media;
  if (!preview && node.imageRevision?.currentRef?.id === media?.id) return node.imageRevision.currentVersionId;
  return JSON.stringify([node.id, preview?.revision || null, media?.source, media?.projectId, media?.id, index]);
}
export function adoptNodeRepaint(node, payload, previewPage) {
  if (node.locked || imageNodeVersion(node, previewPage) !== payload.baseVersionId) throw Error('源图版本已变化或节点已锁定，请基于最新图片重新修改。');
  const versions = repaintAdoptions(payload).map(item => ({ id: graphicId('image-version'), ref: item.candidate.ref, baseVersionId: payload.baseVersionId,
    instruction: item.instruction, mode: item.mode, rect: item.rect, regions: item.regions, candidateId: item.candidate.id,
    createdAt: new Date().toISOString(), candidateBatch: node.repaintDraft }));
  const version = versions[0];
  const preview = node.generatedPreview;
  const index = preview && previewPage?.revision === preview.revision ? previewPage.index || 0 : 0;
  const previous = preview?.items?.[index] || node.media;
  return { ...node, media: version.ref, generatedPreview: undefined, repaintDraft: undefined,
    imageRevision: { currentVersionId: version.id, currentRef: version.ref,
      history: [...(node.imageRevision?.history || []), { id: payload.baseVersionId, ref: previous, preview }, ...versions] } };
}
