export function batchReviewIssue(script, stage = 2) {
  if (!script.shots.length) return {stage:0,message:'请至少添加一个镜头。'};
  const invalid = script.shots.findIndex(shot => !shot.description?.trim() || !Number.isFinite(Number(shot.duration)) || Number(shot.duration)<1/24 || Number(shot.duration)>3600);
  if (invalid>=0) return {stage:0,message:'请检查镜头 '+String(invalid+1).padStart(2,'0')+' 的画面描述与时长（1 帧至 3600 秒）。'};
  if (stage>=1 && script.assets.some(asset=>!asset.src)) return {stage:1,message:'请先补齐资产参考图。'};
  const missing=script.shots.findIndex(shot=>!shot.prompt?.trim() || !shot.motionPrompt?.trim());
  if (stage>=2 && missing>=0) return {stage:2,message:'请填写镜头 '+String(missing+1).padStart(2,'0')+' 的最终提示词。'};
  return null;
}
export function canOpenBatchStage(script,stage) {
  if (stage===0) return true;
  if (!(script.shotsConfirmed || script.reviewed) || batchReviewIssue(script,0)) return false;
  return stage===1 || Boolean((script.assetsConfirmed || script.reviewed) && !batchReviewIssue(script,1));
}
export function invalidateBatchReview(script,stage) {
  return {...script,reviewed:false,...(stage===0 ? {shotsConfirmed:false,assetsConfirmed:false} : stage===1 ? {assetsConfirmed:false} : {})};
}
