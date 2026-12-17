import { graphicImageSlots } from './im-canvas-graphic-comparison.js';
import { currentGraphicVersion, graphicCopyConfirmed, graphicCopyIssues } from './im-canvas-graphic-workflow.js';
import { graphicSharedContent as sharedFromRun, graphicSharedAssetIssues } from './im-canvas-graphic-shared-content.js';

const imageStatuses = new Set(['queued', 'matching', 'generating', 'rendering']);
const usableAssetStatuses = new Set(['matched', 'uploaded', 'generated']);

export function graphicPageAssetsReady(page, row) {
  if (!page.matchedAt) return false;
  const slots = graphicImageSlots(page, row.template);
  return slots.every(slot => (page.assets || []).some(asset => asset.slotId === slot.id &&
    usableAssetStatuses.has(asset.status) && Boolean(asset.src || asset.ref?.id || asset.ref?.src)));
}

// The header owns the visible workflow. Persisted rows remain the source of
// truth, including when a task is reopened after a partial generation failure.
export function graphicStageState({ confirmed = false, requiredCount = 0, rows = [], sharedContent } = {}) {
  const active = rows.filter(row => row && row.approvalActive !== false);
  const required = Number(requiredCount);
  const rowsReady = Number.isSafeInteger(required) && required > 0 && active.length === required;
  const pages = active.flatMap(row => row.pages || []);
  const shared = sharedFromRun({ rows: Object.fromEntries(active.map(row => [row.scriptId, row])), sharedContent });
  const contentBusy = Boolean(shared?.contentAttempt || ['generating', 'matching', 'queued'].includes(shared?.status));
  const imageBusy = active.some(row => ['matching', 'rendering'].includes(row.status) || graphicCopyConfirmed(row) && row.pages.some(page => page.status === 'draft')) || pages.some(page => imageStatuses.has(page.status));
  const configuredCount = shared?.templateId && shared.template && !shared.templateRemoved ? 1 : 0;
  const validCopy = row => Boolean(row.pages?.length) && !graphicCopyIssues(row).length;
  const confirmedCount = active.filter(row => validCopy(row) && graphicCopyConfirmed(row) && !row.contentAttempt && row.status !== 'generating').length;
  const templatesReady = rowsReady && configuredCount === 1;
  const contentReady = templatesReady && !contentBusy && validCopy(shared);
  const copyConfirmed = rowsReady && confirmedCount === required;
  const matchedCount = (shared?.pages || []).filter(page => graphicPageAssetsReady(page, shared)).length;
  const assetsReady = contentReady && !graphicSharedAssetIssues(shared).length;
  const generatedCount = pages.filter(page => page.status === 'ready' && currentGraphicVersion(page)?.ref).length;
  const hasOutput = pages.some(page => currentGraphicVersion(page)?.ref || page.attemptId || imageStatuses.has(page.status)
    || ['failed', 'interrupted'].includes(page.status) || page.error);
  const snapshotsReady = sharedContent && graphicCopyConfirmed(sharedContent) && active.every(row => row.sharedRevision === sharedContent.configRevision);
  const outputAvailable = rowsReady && copyConfirmed && Boolean(snapshotsReady || hasOutput && (!sharedContent || graphicCopyConfirmed(sharedContent)));
  let availableStep = 0, defaultStep = 0;
  if (confirmed) {
    availableStep = outputAvailable ? 2 : 1;
    defaultStep = outputAvailable ? 2 : 1;
  }
  return { availableStep, defaultStep, rowsReady, templatesReady, contentReady, copyConfirmed, assetsReady, outputAvailable,
    busy: contentBusy || imageBusy, contentBusy, imageBusy, configuredCount, confirmedCount, matchedCount,
    sharedPageCount: shared?.pages?.length || 0, totalPages: pages.length, generatedCount };
}
