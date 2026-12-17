// Bounded work survives task navigation; disposing the editor cancels the scope.
// Keep a batch pending until every queued sibling has settled, even if one fails.
export async function settleGraphicJobs(jobs) {
  const results = await Promise.allSettled(jobs);
  const failed = results.find(result => result.status === 'rejected');
  if (failed) throw failed.reason;
  return results.map(result => result.value);
}

export function createGraphicQueue(concurrency = 2) {
  const jobs = new Map(), waiting = []; let running = 0, alive = true;
  function pump() {
    while (alive && running < concurrency && waiting.length) {
      const job = waiting.shift(); running++;
      const finish = (settle, value) => {
        running--; if (jobs.get(job.key) === job) jobs.delete(job.key);
        settle(value); pump();
      };
      Promise.resolve().then(() => { job.controller.signal.throwIfAborted(); return job.work(job.controller.signal); })
        .then(value => finish(job.resolve, value), error => finish(job.reject, error));
    }
  }
  return {
    enqueue(key, work) {
      if (!alive) return Promise.reject(new DOMException('编辑器已关闭', 'AbortError'));
      if (jobs.has(key)) return jobs.get(key).promise;
      const job = { key, work, controller: new AbortController() };
      job.promise = new Promise((resolve, reject) => { job.resolve = resolve; job.reject = reject; });
      jobs.set(key, job); waiting.push(job); pump(); return job.promise;
    },
    dispose() { alive = false; for (const job of jobs.values()) { job.controller.abort(); job.reject(new DOMException('项目已切换', 'AbortError')); } waiting.length = 0; jobs.clear(); },
    get size() { return jobs.size; },
  };
}
