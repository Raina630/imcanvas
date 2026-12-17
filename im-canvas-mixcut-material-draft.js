import { mixcutConfig, mergeMixcutMaterialOverrides, updateMixcutConfig } from './im-canvas-mixcut-jobs.js';
import { mixcutCollectionIds } from './im-canvas-mixcut-material-state.js';

// Preview services never publish draft configuration or replace saved output locally.
export async function previewMixcutMaterials({ projectId, scheduleId, nodes, run, savedRun = run }, command, data, request, check) {
  let next = run;
  const call = async (path, payload) => { check(); const result = await request(path, payload); check(); return result; };
  let replacement = command === 'replace' ? data : null;
  let uploadedAsset;
  if (command === 'upload') {
    uploadedAsset = await call('/assets', { kind: 'broll', name: data.name, src: data.src });
    if (data.variantId && next.plan?.ready) replacement = { variantId: data.variantId, shotId: data.shotId, assetId: uploadedAsset.id };
    else next = updateMixcutConfig(next, { uploadedMaterials: { ...next.uploadedMaterials,
      [data.shotId]: [...new Set([...(next.uploadedMaterials?.[data.shotId] || []), uploadedAsset.id])] } });
  }
  const payload = mixcutConfig(projectId, scheduleId, nodes, next);
  const signature = JSON.stringify(payload);
  let plan = next.plan;
  if (command === 'plan' || !next.previewPlan || !plan?.ready || next.planSignature !== signature) {
    const registration = await call('/config', mixcutConfig(projectId, scheduleId, nodes, savedRun));
    plan = await call('/mixcut-plan', { ...payload, preview: true, configToken: registration.configToken });
    if (plan.ready && next.materialOverrides?.length) plan = await call('/mixcut-plan/replace', {
      projectId, scheduleId, planToken: plan.planToken, replacements: next.materialOverrides });
  }
  if (replacement) {
    if (!plan?.ready) throw Error('素材匹配尚未完成。');
    const previousPlan = plan;
    plan = await call('/mixcut-plan/replace', { projectId, scheduleId, planToken: plan.planToken, ...replacement });
    const materialCollections = { ...next.materialCollections };
    for (const { variantId, shotId, assetId } of mergeMixcutMaterialOverrides([], replacement)) {
      const variant = previousPlan.variants?.find(item => item.variantId === variantId);
      const ids = mixcutCollectionIds(previousPlan, variant, shotId, materialCollections);
      materialCollections[variantId] = { ...materialCollections[variantId], [shotId]: [...new Set([...ids, assetId])] };
    }
    next = { ...next, materialCollections, materialOverrides: mergeMixcutMaterialOverrides(next.materialOverrides, replacement) };
  }
  return { ...next, plan, planSignature: signature, previewPlan: true, requestId: undefined, serviceError: undefined,
    ...(uploadedAsset && { uploadedAsset }) };
}
