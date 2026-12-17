import { useCallback, useEffect, useRef, useState } from 'react';

import {readBatchDrafts,mergeBatchDrafts} from './im-canvas-night-batch-drafts.js';

export const batchApi = 'api/night-batches';
export const isBatchRunning = job => job?.status === 'boards' || job?.status === 'videos';
export async function batchRequest(path, data, signal) {
  const response = await fetch(path, { cache: 'no-store', signal, ...(data && { method: 'POST',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }) });
  const value = await response.json().catch(() => null);
  if (!response.ok || !value) throw Error(value?.message || '无法连接夜间跑批服务，请稍后重试。');
  return value;
}

// Keep the project queue alive independently of the batch panel. On return, fetch
// just the completed manifests that this canvas has not received.
export function useNightBatchJobs(projectId, importedIds, onCompleted) {
  const [jobs, setJobs] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  const loadExamples = useCallback(async () => {
    const list = await batchRequest(batchApi + '/examples', { project: projectId });
    setJobs(mergeBatchDrafts(list,readBatchDrafts(projectId)));
    refresh();
  }, [projectId, refresh]);
  const update = useCallback(job => {
    setJobs(items => [job, ...(items || []).filter(item => item.id !== job.id)].sort((a, b) => b.createdAt - a.createdAt));
    refresh();
  }, [refresh]);
  const loadFailureExample=useCallback(async()=>{const job=await batchRequest(batchApi+'/failure-example',{project:projectId});update(job);},[projectId,update]);
  const completed = useRef(onCompleted);
  const remove = useCallback(id => {
    setJobs(items => (items || []).filter(item => item.id !== id));
    refresh();
  }, [refresh]);
  completed.current = onCompleted;
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function sync() {
      let delay = 0;
      try {
        const list = await batchRequest(batchApi + '?' + new URLSearchParams({ project: projectId }), null, controller.signal);
        if (controller.signal.aborted) return;
        setJobs(mergeBatchDrafts(list,readBatchDrafts(projectId)));
        for (const item of [...list].reverse()) {
          if (item.status === 'done' && !importedIds.current.has(item.id)) {
            const detail = await batchRequest(batchApi + '/' + item.id, null, controller.signal);
            if (controller.signal.aborted) return;
            completed.current(detail);
          }
        }
        setError('');
        const next = list.filter(item => isBatchRunning(item) && !item.progressSnapshot).map(item => item.runAt - Date.now());
        if (next.length) delay = Math.max(1700, Math.min(60000, ...next));
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err.message);
        delay = 10000;
      }
      if (delay) timer = setTimeout(sync, delay);
    }
    if (location.protocol !== 'file:') sync();
    else setError('请通过 IM 画布服务打开项目，以保存和执行夜间跑批。');
    const visible = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', visible);
    const draftsChanged = () => {
      const drafts = readBatchDrafts(projectId);
      setJobs(items => items || drafts.length
        ? mergeBatchDrafts((items || []).filter(item => item.status !== 'draft'), drafts)
        : null);
    };
    draftsChanged(); window.addEventListener('im-night-drafts',draftsChanged); window.addEventListener('storage',draftsChanged);
    return () => { clearTimeout(timer); controller.abort(); document.removeEventListener('visibilitychange', visible); window.removeEventListener('im-night-drafts',draftsChanged); window.removeEventListener('storage',draftsChanged); };
  }, [projectId, revision, importedIds, refresh]);
  return { jobs, error, refresh, update, remove, loadExamples, loadFailureExample };
}
