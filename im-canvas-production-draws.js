// Draw slots belong to a source group; retries replace a slot, never its siblings.
export const DEFAULT_DRAW_COUNT = 4;
export const validDrawCount = value => Number.isSafeInteger(value) && value > 0;
export const drawIndexOf = row => row.drawIndex ?? row.snapshot?.drawIndex ?? 1;
export const drawKey = row => JSON.stringify([row.scriptId || row.variantId || row.sequence, drawIndexOf(row)]);
export function taskDrawCount(nodes = [], scheduleId) {
  const value = nodes.find(node => node.id === scheduleId)?.production?.rows?.[0]?.drawCount;
  if (value === undefined) return 1; // Confirmed legacy jobs are never silently multiplied.
  if (!validDrawCount(value)) throw Error('每组抽卡份数须为大于 0 的整数。');
  return value;
}
export const drawLabel = index => '第 ' + String(index).padStart(2, '0') + ' 份';
export function expandDraws(rows, count) {
  if (!validDrawCount(count)) throw Error('每组抽卡份数须为大于 0 的整数。');
  return rows.flatMap(row => Array.from({ length: count }, (_, index) => ({ ...row, drawIndex: index + 1 })));
}

export function latestMixcutOutputs(run = {}) {
  const jobs = run.jobs || [];
  const matches = job => (!run.plan?.planToken || job.planToken === run.plan.planToken) && (!run.plan?.configToken || job.configToken === run.plan.configToken);
  const scope = jobs.some(matches) ? run.plan : jobs[0];
  const superseded = new Set(jobs.flatMap(job => job.regeneratedFrom ? [job.regeneratedFrom.jobId + ':' + job.regeneratedFrom.rowId] : []));
  const time = value => typeof value === 'number' ? value : Date.parse(value) || 0;
  const latest = new Map();
  for (const job of [...jobs].sort((a,b) => time(b.createdAt) - time(a.createdAt))) {
    if (scope?.planToken && job.planToken && scope.planToken !== job.planToken || scope?.configToken && job.configToken && scope.configToken !== job.configToken) continue;
    for (const row of job.rows || []) {
      if (superseded.has(job.id + ':' + row.id)) continue;
      const key = JSON.stringify([row.variantId || row.sequence || row.id, drawIndexOf(row)]);
      if (!latest.has(key)) latest.set(key, { job, row });
    }
  }
  return [...latest.values()];
}
