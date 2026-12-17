export function canEditNightBatch(job, now = Date.now()) {
  if (['failed','cancelled'].includes(job.status)) return true;
  const legacy = job.workflowVersion !== 2;
  if (legacy && job.status === 'review') return true;
  return job.runAt > now && (job.status === 'boards' || (legacy && job.status === 'videos'));
}
