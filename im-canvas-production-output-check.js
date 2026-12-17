// AI checks and human review are separate, and both belong to the current output.
export function outputCheckState(checks = [], generating = false) {
  const values = checks.filter(Boolean);
  const failed = values.some(check => check.passed === false || check.status === 'failed' ||
    check.issues?.some(issue => ['blocking', 'error'].includes(issue.severity)));
  const passed = !failed && values.length > 0 && values.every(check => check.passed === true || check.status === 'passed');
  return { failed, passed, tone: generating ? 'quiet' : failed ? 'error' : passed ? 'success' : 'quiet',
    label: generating ? '生成中' : failed ? 'AI自检未通过' : passed ? 'AI自检通过' : 'AI自检待完成' };
}

export const videoOutputChecks = row => [row.result?.check, row.check, row.snapshot?.script?.check, row.snapshot?.audio?.check];

export function currentVideoReview(row) {
  const review = row.review;
  return review?.resultAssetId && review.resultAssetId !== row.result?.assetId ? undefined : review;
}
