import React, {useCallback, useEffect, useRef, useState} from 'react';
import { shareRequest, sharedDocumentWriter } from './im-canvas-shared-document.js';
import { setShareMediaContext, uploadShareMedia } from './im-canvas-share-media.js';
import { SharedCanvasReader } from './im-canvas-shared-reader.jsx';

const denied = status => [401,403,404,410].includes(status);
export function OpenCanvasDocument({personalProject, shareId, projectListKey, Editor}) {
  const [page, setPage] = useState(null);
  const [failure, fail] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const writer = useRef(null);
  const shareRef = useRef(null);
  const live = useRef(true);
  const initializing = useRef(null);
  const id = personalProject?.id;
  const handleFailure = useCallback(error => {
    if (!live.current) return;
    if (error && denied(error.status)) fail(error);
    else setSaveError(error);
  }, []);
  const bind = useCallback((share, revision, doc) => {
    setShareMediaContext(share.projectId, share.id, doc);
    // The originating project still supplies the owner's local library and recovery history.
    // Mirror only a server-accepted revision in that same account.
    const onSaved = raw => {
      if (!id || !live.current || shareRef.current?.role !== 'owner' ||
          window.IMCanvasProjectFiles.projectListKey() !== projectListKey) return;
      try {
        const project = {id, title:share.title};
        window.IMCanvasRecovery?.saveDocument(project, raw, [], window.IMCanvasRecovery.epoch(id));
        window.IMCanvasProjectFiles.notifyCanvasChanged(id);
      } catch { /* The shared version is already saved on the server. */ }
    };
    writer.current = sharedDocumentWriter(share, revision, handleFailure, onSaved);
    shareRef.current = share;
  }, [handleFailure, id, projectListKey]);
  useEffect(() => {
    live.current = true;
    let cancelled = false;
    async function open() {
      const share = shareId ? await shareRequest('/' + encodeURIComponent(shareId)) :
        location.protocol === 'file:' ? null : (await shareRequest('?' + new URLSearchParams({projectId:id}))).share;
      if (cancelled) return;
      if (share) {
        const latest = await shareRequest('/' + encodeURIComponent(share.id) + '/document');
        if (cancelled) return;
        const access = {...share, role:latest.role};
        bind(access, latest.revision, latest.document);
        setPage({project:{id:share.projectId,title:latest.title}, doc:latest.document, share:access, generation:0});
        return;
      }
      let warning = '';
      try { await window.IMCanvasRecovery?.syncProject(personalProject); }
      catch (e) { warning = '快照同步失败：' + e.message; }
      if (cancelled) return;
      const raw = localStorage.getItem(window.IMCanvasProjectFiles.documentKey(id));
      setPage({project:personalProject,doc:JSON.parse(raw || '{}'),warning,generation:0});
    }
    open().catch(error => { if (!cancelled) fail(error); });
    return () => {
      cancelled = true;
      live.current = false;
      setShareMediaContext(null, null);
    };
  }, [id,shareId,projectListKey,bind]);

  const updateAccess = useCallback(share => {
    if (!live.current) return;
    if (!share.role) { fail(Error('你已不在此画布的协作者列表中。')); return; }
    shareRef.current = share;
    setPage(current => ({...current, share}));
  }, []);
  async function prepareShare(getSnapshot) {
    if (shareRef.current) return shareRequest('/' + encodeURIComponent(shareRef.current.id)).then(share => {
      updateAccess(share);
      return share;
    });
    if (location.protocol === 'file:') throw Error('请通过 IM Canvas 服务打开画布以使用分享。');
    if (!initializing.current) {
      initializing.current = (async () => {
        const raw = getSnapshot();
        const doc = JSON.parse(raw);
        const share = await shareRequest('', 'POST', {projectId:id,title:page.project.title,document:doc});
        // Another tab may already have published this canvas. Load its head before permitting changes.
        const head = await shareRequest('/' + encodeURIComponent(share.id) + '/document');
        if (JSON.stringify(head.document) !== JSON.stringify(doc)) {
          location.assign('im-canvas-editor.html?' + new URLSearchParams({share:share.id}));
          throw Error('此画布已共享，正在打开最新版本。');
        }
        setShareMediaContext(id, share.id);
        await uploadShareMedia(share.id, id, doc, {initial:true});
        if (!live.current) throw Error('画布已关闭。');
        bind(share, head.revision, doc);
        const latest = getSnapshot();
        if (latest !== raw) writer.current.save(latest);
        updateAccess(share);
        return share;
      })().finally(() => { initializing.current = null; });
    }
    return initializing.current;
  }
  const activeShareId = page?.share?.id;
  useEffect(() => {
    if (!activeShareId || failure) return;
    let stopped = false, checking = false;
    const path = '/' + encodeURIComponent(activeShareId);
    async function refresh() {
      if (document.hidden || checking) return;
      checking = true;
      try {
        const share = await shareRequest(path);
        if (stopped) return;
        const current = writer.current;
        const previousRevision = current.revision;
        const lostEdit = share.role === 'read' && shareRef.current?.role !== 'read';
        if ((share.revision !== current.revision && !current.busy) || lostEdit) {
          const latest = await shareRequest(path + '/document');
          if (stopped || (!lostEdit && (current.busy || current.revision !== previousRevision))) return;
          bind({...share, role:latest.role},latest.revision, latest.document);
          setSaveError(null);
          setPage(p => ({...p,project:{...p.project,title:latest.title},doc:latest.document,
            share:{...share,role:latest.role},generation:p.generation+1}));
        } else if (share.role !== shareRef.current?.role) updateAccess(share);
      } catch (e) { if (!stopped && denied(e.status)) fail(e); }
      finally { checking = false; }
    }
    const timer = setInterval(refresh, 5000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange',refresh);
    return () => { stopped = true; clearInterval(timer); window.removeEventListener('focus',refresh); document.removeEventListener('visibilitychange',refresh); };
  }, [activeShareId, failure, bind, updateAccess]);
  useEffect(() => {
    const beforeUnload = event => {
      if (writer.current?.busy) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, []);
  if (failure || !page) return <main className="canvas-editor-error" role={failure?'alert':'status'}>
    <p>{failure?.message || '正在读取画布…'}</p>{failure && <a href="index.html">返回 IM 画布</a>}</main>;
  const {project, doc, share} = page;
  if (share?.role === 'read') return <SharedCanvasReader project={project} doc={doc} prepareShare={prepareShare} onAccessChange={updateAccess}/>;
  return <>
    <Editor key={page.generation} project={project} initialDocument={doc} projectListKey={projectListKey}
      documentKey={window.IMCanvasProjectFiles.documentKey(project.id)} initialToast={page.warning}
      prepareShare={prepareShare} onAccessChange={updateAccess} sharedWriter={share ? writer.current : null}
      shareId={share?.id || null} shareRole={share?.role || null}
      onBack={() => location.assign('index.html')} />
    {saveError && <div className="canvas-share-save-error" role="alert">
      <span>{saveError.status === 409 ? '另一位协作者已更新画布。请保存本机草稿后打开最新版本。' : '共享画布保存失败：'+saveError.message}</span>
      {saveError.status === 409 ? <button onClick={() => {
        const url = URL.createObjectURL(new Blob([writer.current.draft],{type:'application/json'}));
        const link = document.createElement('a'); link.href=url; link.download=project.title+'-本机草稿.json'; link.click();
        setTimeout(() => URL.revokeObjectURL(url),1000);
        writer.current=null;
        location.reload();
      }}>下载草稿并刷新</button> : <button onClick={() => writer.current.retry()}>重新保存</button>}
    </div>}
  </>;
}
