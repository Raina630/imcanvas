import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, CalendarClock, Check, ChevronRight, CircleCheck, Clock3, Download, FileText, Files, Layers, LoaderCircle, Moon, Pencil, Save, Trash2, X, CircleX } from 'lucide-react';
import { ScheduleDateTimePicker, localScheduleValue, scheduleTimestamp } from './im-canvas-schedule-date-time-picker.jsx';
import { BatchScriptInput, newBatchId, newEmptyBatchScript } from './im-canvas-night-batch-input.jsx';
import { batchReviewIssue, NightBatchReview } from './im-canvas-night-batch-review.jsx';
import { NightBatchStep } from './im-canvas-night-batch-step.jsx';
import { NightBatchTaskList } from './im-canvas-night-batch-task-list.jsx';
import { canEditNightBatch } from './im-canvas-night-batch-status.js';
import { buildNightBatchPlan, getBatchCandidates, prepareNightBatchScripts } from './im-canvas-night-batch-plan.js';
import { batchApi, batchRequest, isBatchRunning } from './im-canvas-night-batch-jobs.js';

import { readBatchDrafts, writeBatchDraft, removeBatchDraft } from './im-canvas-night-batch-drafts.js';

const when = time => new Date(time).toLocaleString('zh-CN', {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
const steps = ['添加脚本', '确认分镜', '预约跑批'];
const editSteps = ['编辑脚本', '编辑分镜', '执行时间'];
const newScreens = ['scripts', 'review', 'schedule'];
function statusText(job) {
  if (isBatchRunning(job) && job.runAt > Date.now()) return '已预约';
  return { boards:'正在生成镜头画面', review:'待确认分镜图', videos:'正在合成视频', done:'已完成', failed:'任务中断', cancelled:'已取消' }[job.status] || '等待更新';
}
const quickTimes = [[22, '晚上 22:00'], [24, '午夜 24:00'], [2, '凌晨 2:00']];
function nextRunTime(hour = 22) {
  const now = new Date();
  const time = new Date(now);
  time.setHours(hour, 0, 0, 0);
  while (time <= now || time.getHours() !== hour % 24) {
    time.setDate(time.getDate() + 1);
    time.setHours(hour % 24, 0, 0, 0);
  }
  return localScheduleValue(time);
}
function BatchTimePicker({ value, onChange, disabled }) {
  return <div className="nb-picker">
    <div role="group" aria-label="快捷时间"><span className="im-schedule-label">快捷时间</span>
      <div className="im-schedule-examples">{quickTimes.map(([hour, label]) => {
        const selected = value === nextRunTime(hour);
        return <button key={hour} type="button" aria-pressed={selected} disabled={disabled} onClick={() => onChange(nextRunTime(hour))}>
          {selected && <Check size={13} aria-hidden="true"/>}{label}</button>;
      })}</div>
    </div>
    <div><span className="im-schedule-label">执行时间</span>
      <ScheduleDateTimePicker label="跑批时间" value={value} onChange={onChange} disabled={disabled}/>
    </div>
  </div>;
}
// 选择「立即开始」时平滑折叠定时选项，并保留上一次的时间以便再次展开。
function CollapsibleTimePicker({ value, onChange, disabled }) {
  const last = useRef(value);
  if (value !== null) last.current = value;
  const open = value !== null;
  return <div className="nb-picker-collapse" data-open={open} aria-hidden={!open} inert={!open}>
    <div>{last.current !== null && <BatchTimePicker value={last.current} onChange={onChange} disabled={disabled}/>}</div>
  </div>;
}
function BatchSteps({ screen, onNavigate, busy }) {
  const active = newScreens.indexOf(screen);
  if (onNavigate) return <nav className="nb-edit-steps" aria-label="编辑任务步骤">
    {editSteps.map((label, i) => <button key={label} type="button" aria-current={i === active ? 'step' : undefined}
      aria-label={'转到' + label} disabled={busy} onClick={() => onNavigate(newScreens[i])}>{label}</button>)}
  </nav>;
  return <ol className="nb-steps" aria-label="夜间跑批流程">{steps.map((step, i) =>
    <li key={step} aria-current={active === i ? 'step' : undefined} data-done={i < active}>
      <span>{i < active ? <Check size={12}/> : i + 1}</span>{step}</li>)}</ol>;
}
function ScheduleRun({ scripts, value, onChange, onBack, onSubmit, busy, notices, editing }) {
  const shots = scripts.reduce((n, s) => n + s.shots.length, 0);
  const [mode, setMode] = useState(null);
  const [modeError, setModeError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    batchRequest(batchApi + '/capabilities', null, controller.signal).then(({ boardMode }) => {
      setMode(boardMode); setModeError('');
    }).catch(e => { if (!controller.signal.aborted) setModeError(e.message); });
    return () => controller.abort();
  }, [reload]);
  return <NightBatchStep contentClass="nb-schedule-page" label="预约跑批" notices={notices} actions={<>
    <button type="button" className="nb-secondary" disabled={busy} onClick={onBack}><ArrowLeft size={15}/>返回分镜</button>
    <span>{shots} 个镜头 · {scripts.length} 条成片</span>
    <button type="button" className="nb-primary" disabled={busy || !mode} onClick={() => onSubmit(mode)}><Clock3 size={16}/>{busy ? '正在保存…' : '确认执行'}</button>
  </>}>
    <div className="nb-page-heading"><h2>预约跑批</h2></div>
    <div className="nb-schedule-grid">
      <section className="nb-card nb-time-card"><header><h3><CalendarClock size={17}/>时间设定</h3></header>
        <div className="nb-time-fields">
          <label><input type="radio" name="batch-run-mode" checked={value !== null} disabled={busy}
            onChange={() => onChange(nextRunTime())}/>定时开始</label>
          <CollapsibleTimePicker value={value} onChange={onChange} disabled={busy}/>
          <label><input type="radio" name="batch-run-mode" checked={value === null} disabled={busy} onChange={() => onChange(null)}/>立即开始</label>
        </div>
      </section>
    </div>
    {modeError && <p className="nb-error" role="alert">{modeError} <button className="nb-quiet" onClick={() => setReload(n => n + 1)}>重新读取生成方式</button></p>}
  </NightBatchStep>;
}

function TaskActionDialog({ action, busy, error, onClose, onConfirm }) {
  const dialog = useRef(null);
  const titleId = React.useId();
  const deleting = action === 'delete';
  const verb = deleting ? '删除' : '取消';
  useEffect(() => { const panel=dialog.current; panel.showModal(); return () => panel.close(); }, []);
  return <dialog ref={dialog} className="nb-confirm-dialog" aria-labelledby={titleId} data-camera-ignore=""
    onKeyDown={event => event.stopPropagation()} onCancel={event => { event.preventDefault(); event.stopPropagation(); if(!busy) onClose(); }}>
    <header><h3 id={titleId}>确定{verb}任务？</h3><button className="nb-icon" aria-label="关闭确认弹窗" disabled={busy} onClick={onClose}><X size={18}/></button></header>
    <p>{deleting ? '删除后，任务及其预约信息将被移除，且无法恢复' : '取消后，该任务将不再执行'}</p>
    {error && <p className="nb-error" role="alert">{error}</p>}
    <footer><button className="nb-secondary" disabled={busy} onClick={onClose}>暂不{verb}</button><button className={deleting ? 'nb-primary nb-danger-fill' : 'nb-primary'} disabled={busy} onClick={onConfirm}>{busy ? '处理中…' : '确认'+verb}</button></footer>
  </dialog>;
}

function BatchDetail({ job, onView, onUpdate, onEdit, onReview, onDelete, notices }) {
  const [runAt, setRunAt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmation,setConfirmation] = useState(null);
  const waiting = isBatchRunning(job) && job.runAt > Date.now();
  const running = isBatchRunning(job) && !waiting;
  const completed = job.status === 'done';
  const shots = job.scripts.reduce((count,script) => count + script.shotCount,0);
  const headerTools = typeof document !== 'undefined' ? document.querySelector('.nb-header-tools') : null;
  async function action(name) {
    setBusy(true); setError('');
    try {
      const time = runAt === null ? null : scheduleTimestamp(runAt);
      const result = await batchRequest(batchApi + '/' + job.id + '/' + name, { runAt: time });
      setConfirmation(null);
      if(name === 'delete') onDelete(job.id); else onUpdate(result);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  const headline = waiting ? <>将于 <strong>{when(job.runAt)}</strong> 开始</>
    : completed ? <>已生成 {job.videoCount} 条成片</>
      : running ? <>已生成 {job.videoCount}/{job.count} 条成片</> : null;
  const footer = <>
    <button className="nb-secondary" disabled={busy} onClick={onReview}><ArrowLeft size={15}/>返回分镜</button>
    <span>{shots} 个镜头 · {job.count} 条成片</span>
  </>;
  return <NightBatchStep contentClass="nb-detail" label="跑批任务详情" notices={notices} actions={footer} resetKey={job.id}>
    {headerTools && !running && createPortal(<button className="nb-secondary nb-danger" disabled={busy} onClick={() => {setError('');setConfirmation('delete');}}><Trash2 size={15}/>删除</button>, headerTools)}
    <div className="nb-page-heading"><h2>{job.status==='failed' ? <span className="nb-failure-heading"><CircleX size={26} aria-hidden="true"/>服务异常，请重试</span> : waiting ? '已预约' : completed ? <>已完成 <small>{job.videoCount}/{job.count}</small></> : running ? '批量生成中' : statusText(job)}</h2></div>
    {headline && <div className="nb-result-bar nb-job-status" data-status={waiting ? 'scheduled' : job.status} role="status">
      <span>{completed ? <CircleCheck size={24}/> : running ? <LoaderCircle className="nbr-spin" size={24}/> : <Clock3 size={24}/>}<span className="nb-job-copy"><span>{headline}</span>{waiting && <small>任务完成后，将为您推送飞书通知</small>}</span></span>
      {!['cancelled','failed'].includes(job.status) && <button type="button" className="nb-secondary" disabled={busy} onClick={() => {setError('');setConfirmation('cancel');}}><X size={16}/>取消任务</button>}
      <button type="button" className="nb-primary" onClick={() => onView(job)}>在画布中展开</button>
    </div>}
    <div className="nb-detail-list nb-card">{job.scripts.map((script,i) => <details key={script.id || i} open={i === 0 || job.status === 'review' ? true : undefined}>
      <summary><FileText size={17}/><strong>{script.name}</strong><small>{script.shotCount} 个镜头</small><ChevronRight size={16}/></summary>
      <div className="nb-detail-body">
        {job.status === 'review' && script.shots.length>0 && <div className="nb-preview-shots">{script.shots.map((shot,j) => <figure key={shot.id || j}>
          {shot.image && <img src={shot.image} alt={'镜头 '+(j+1)+' 画面'} loading="lazy"/>}
          <figcaption><strong>镜头 {String(j+1).padStart(2,'0')}</strong><small>{shot.start}–{shot.end} 秒</small><p>{shot.description}</p></figcaption></figure>)}</div>}
        {script.video && !running && <div className="nb-video-result"><div className="nb-video-player">
          <video controls playsInline preload="metadata" src={script.video} poster={script.shots[0]?.image} aria-label={script.name+' 合成视频'}/>
          <a className="nb-video-download" href={script.video} download={script.name.replace(/\.(?:txt|md)$/i,'')+'.mp4'} aria-label={'下载成片 '+script.name} title="下载成片"><Download size={17}/></a></div>
          <div><button className="nb-secondary" onClick={() => onView(job,i)}><Layers size={15}/>在画布中查看</button></div></div>}
        {script.text && <p className="nb-script-summary">{script.text}</p>}
        {!script.text && !script.shots.length && <p>等待生成分镜图。</p>}
      </div></details>)}</div>
    {job.status === 'review' && <div className="nb-legacy-actions">
      <label><input type="checkbox" checked={runAt !== null} onChange={event => setRunAt(event.target.checked ? nextRunTime() : null)}/>预约生成视频</label>
      {runAt !== null && <BatchTimePicker value={runAt} onChange={setRunAt} disabled={busy}/>}
      <button className="nb-primary" disabled={busy} onClick={() => action('approve')}>确认分镜并生成视频</button></div>}
    {error && !confirmation && <p className="nb-error" role="alert">{error}</p>}
    {confirmation && <TaskActionDialog action={confirmation} busy={busy} error={error} onClose={() => setConfirmation(null)} onConfirm={() => action(confirmation)}/>}
  </NightBatchStep>;
}

export function NightBatchPage({ projectId, catalog, queue, onBack, entry, onView, expandedIds }) {
  const restored = useMemo(() => {const drafts=readBatchDrafts(projectId);return entry.fresh ? undefined : entry.id ? drafts.find(item=>item.id===entry.id) : drafts[0];},[projectId]);
  const draftId = useRef(restored?.id || entry.id || newBatchId());
  const pageTitle = useRef(null);
  const [screen, setScreen] = useState(restored?.snapshot.screen || (entry.id ? 'loading' : 'scripts'));
  const [target, setTarget] = useState(entry);
  const [previous, setPrevious] = useState('scripts');
  const [inputs, setInputs] = useState(() => restored?.snapshot.inputs || [newEmptyBatchScript()]);
  const [scripts, setScripts] = useState(restored?.snapshot.scripts || []);
  const [reservation, setReservation] = useState(() => restored ? restored.snapshot.reservation : nextRunTime());
  const [active, setActive] = useState(null);
  const [editingJob, setEditingJob] = useState(restored?.snapshot.editingJob || null);
  const [viewingReview, setViewingReview] = useState(false);
  const [reviewStart, setReviewStart] = useState(restored?.snapshot.reviewStart || { index: 0, stage: 0, visit: 0 });
  const editingId = editingJob?.id;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice,setSavedNotice] = useState(0);
  useEffect(()=>{if(!savedNotice)return;const timer=setTimeout(()=>setSavedNotice(0),2200);return()=>clearTimeout(timer);},[savedNotice]);
  const id = useRef(null);
  const candidates = useMemo(() => getBatchCandidates(catalog.items), [catalog.items]);

  useLayoutEffect(() => { pageTitle.current.focus({ preventScroll: true }); }, []);
  const hasDraft = inputs.some(input => input.text.trim()) || scripts.length > 0;
  function persistDraft(manual=false) {
    if (!newScreens.includes(screen) || viewingReview) return;
    const updatedAt=Date.now();
    try {writeBatchDraft(projectId,{id:draftId.current,status:'draft',project:projectId,name:inputs[0]?.name || scripts[0]?.name || '未命名任务',count:inputs.length || scripts.length,createdAt:restored?.createdAt || updatedAt,updatedAt,runAt:updatedAt,
      snapshot:{screen,inputs,scripts,reservation,editingJob,reviewStart}});
      if(location.hash==='#night-batch') window.history.replaceState({...window.history.state,nightBatchEntry:{mode:'edit',id:draftId.current}},'');
      if(manual) setSavedNotice(Date.now());} catch {setError('编辑内容未能保存，请检查浏览器存储空间。');}
  }
  useEffect(() => {
    if(hasDraft) persistDraft();
  },[screen,inputs,scripts,reservation,editingJob,reviewStart,viewingReview,projectId]);
  useEffect(() => {
    if (screen !== 'loading') return;
    const draft=readBatchDrafts(projectId).find(item=>item.id===target.id);
    if(draft) {const snap=draft.snapshot;draftId.current=draft.id;setInputs(snap.inputs);setScripts(snap.scripts);setReservation(snap.reservation);setEditingJob(snap.editingJob);setReviewStart(snap.reviewStart);setScreen(snap.screen);return;}
    draftId.current=target.id;
    const controller = new AbortController();
    batchRequest(batchApi + '/' + target.id, null, controller.signal).then(job => {
      if (controller.signal.aborted) return;
      setActive(job); setViewingReview(false);
      if (target.mode === 'edit' && canEditNightBatch(job)) {
        setEditingJob(job); id.current = null;
        setScripts(job.scripts.map(script => ({ ...script, reviewed: true })));
        setInputs(job.scripts.map(({ id, name, text }) => ({ id, name, text })));
        setReservation(job.runAt > Date.now() ? localScheduleValue(new Date(job.runAt)) : nextRunTime());
        setPrevious('scripts');
        if(target.start === 'review') { setReviewStart(start => ({index:0,stage:0,visit:start.visit+1})); setScreen('review'); } else setScreen('scripts');
      } else {
        setEditingJob(null);
        if (target.mode === 'edit') setError('任务状态已更新，请查看当前进度。');
        setScreen('detail');
      }
    }).catch(e => {
      if (!controller.signal.aborted) { setError(e.message); setScreen('history'); }
    });
    return () => controller.abort();
  }, [screen, target]);
  const live = queue.jobs?.find(j => j.id === active?.id);
  useEffect(() => {
    if (screen !== 'detail' || !live || !active || ['status','boardCount','videoCount','runAt','name','error'].every(key => live[key] === active[key])) return;
    const controller = new AbortController();
    batchRequest(batchApi + '/' + live.id, null, controller.signal).then(job => { setActive(job); setError(''); })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [screen, live, active]);
  function go(next) { setScreen(next); setError(''); }
  function plansFromInputs() {
    return inputs.map((input, index) => {
      if (!input.name.trim() || !input.text.trim()) throw Error('请填写第 ' + (index + 1) + ' 份脚本的名称和正文。');
      const plan = scripts.find(script => script.id === input.id);
      if (!plan || (plan.text !== input.text && (!editingId || input.rebuildShots))) {
        return buildNightBatchPlan(input, candidates);
      }
      return { ...plan, name: input.name, text: input.text };
    });
  }
  function openReview(index = 0, stage = 0) {
    setReviewStart(start => ({ index, stage, visit: start.visit + 1 }));
    go('review');
  }
  function navigateStep(next) {
    if (busy || next === screen) return;
    if (next === 'scripts') { go(next); return; }
    try {
      const plans = screen === 'scripts' ? plansFromInputs() : scripts;
      if (screen === 'scripts') {
        setScripts(plans); id.current = null;
        if (inputs.some(input => input.rebuildShots)) setInputs(inputs.map(input => ({ ...input, rebuildShots: false })));
      }
      if (next === 'review') { openReview(); return; }
      for (const [index, script] of plans.entries()) {
        const issue = batchReviewIssue(script);
        if (!script.reviewed && !issue) { openReview(index,0); setError('请先逐组确认分镜。'); return; }
        if (issue) { openReview(index, issue.stage); setError(script.name + '：' + issue.message); return; }
      }
      go('schedule');
    } catch (err) { setError(err.message); }
  }
  function synced(job) { setActive(job); queue.update(job); }
  async function save(boardMode) {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const runAt = reservation === null ? null : scheduleTimestamp(reservation);
      const timeOnly = editingJob && isBatchRunning(editingJob) && scripts.length === editingJob.scripts.length &&
        scripts.every((script, i) => {
          const saved = editingJob.scripts[i];
          return script.id === saved.id && script.name === saved.name && script.text === saved.text &&
            script.style === saved.style && script.assets === saved.assets && script.shots === saved.shots;
        });
      const path = editingId ? batchApi + '/' + editingId + '/edit' : batchApi;
      const request = { project: projectId, runAt };
      if (!timeOnly) {
        request.scripts = await prepareNightBatchScripts(scripts, editingId);
        request.boardMode = boardMode;
        if (!editingId) { id.current ||= newBatchId(); request.id = id.current; }
      }
      const job = await batchRequest(path, request);
      removeBatchDraft(projectId,draftId.current); synced(job); setInputs([]); setScripts([]); setEditingJob(null); setPrevious('scripts'); id.current = null; go('detail');
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  function openJob(mode, job, start) {
    setViewingReview(false);
    setTarget({ mode, id: job.id, start }); go('loading');
  }
  function createJob() {
    draftId.current=newBatchId();
    setEditingJob(null); setViewingReview(false); id.current = null; setActive(null);
    setInputs([newEmptyBatchScript()]); setScripts([]); setPrevious('scripts');
    setReservation(nextRunTime()); go('scripts');
  }
  function reviewJob() {
    if(canEditNightBatch(active)) { openJob('edit',active,'review'); return; }
    setViewingReview(true); setScripts(active.scripts.map(script => ({...script,reviewed:true}))); openReview();
  }
  function editCompletedJob() {
    setEditingJob(null); setViewingReview(false); id.current=null;
    setInputs(active.scripts.map(({id,name,text}) => ({id,name,text})));
    setScripts(active.scripts.map(script => ({...script,reviewed:true})));
    setReservation(nextRunTime()); go('scripts');
  }
  const notices = <>
    {error && <p role="alert" className="nb-error nb-banner">{error}</p>}
    {screen !== 'history' && queue.error && <p role="alert" className="nb-error nb-banner">{queue.error} <button className="nb-quiet" type="button" onClick={queue.refresh}>重新连接</button></p>}
  </>;
  return <main className="nb-workspace" aria-labelledby="nb-title">
    {savedNotice>0 && <div className="av-toast nb-save-toast" role="status"><CircleCheck size={17} aria-hidden="true"/>保存成功</div>}
    <header className="nb-header"><button type="button" className="nb-quiet nb-page-back" disabled={busy} onClick={onBack}><ArrowLeft size={16}/>返回画布</button>
      <span className="nb-mark"><Moon size={18}/></span><h1 ref={pageTitle} tabIndex={-1} id="nb-title">{editingId && newScreens.includes(screen) ? '编辑夜间跑批' : '夜间跑批'}</h1>
      {(newScreens.includes(screen) || screen==='detail') && <BatchSteps screen={screen==='detail' ? 'schedule' : screen} onNavigate={editingId && !viewingReview ? navigateStep : undefined} busy={busy}/>}
      <div className="nb-header-tools">
        {newScreens.includes(screen) && !viewingReview && <><button type="button" className="nb-secondary" disabled={busy} onClick={() => persistDraft(true)}><Save size={15}/>保存</button></>}
        {screen==='detail' && active && isBatchRunning(active) && active.runAt>Date.now() && <button className="nb-secondary" onClick={() => openJob('edit',active)}><Pencil size={15}/>编辑任务</button>}
        {screen === 'history' && hasDraft && <button className="nb-quiet" type="button" onClick={() => go(previous)}><ArrowLeft size={16}/>继续编辑当前任务</button>}
      </div></header>
    {screen === 'scripts' && <BatchScriptInput notices={notices} editing={!!editingId} scripts={inputs} plans={scripts} onChange={setInputs}
      catalogLoading={catalog.loading} onNext={() => navigateStep('review')}/>}
    {screen === 'review' && <NightBatchReview key={reviewStart.visit} notices={notices} editing={!!editingId} readOnly={viewingReview}
      onPositionChange={(index,stage) => setReviewStart(current => current.index===index && current.stage===stage ? current : {...current,index,stage})} initialIndex={reviewStart.index} initialStage={reviewStart.stage} scripts={scripts} candidates={candidates} onChange={setScripts}
      onBack={() => go(viewingReview ? 'detail' : 'scripts')} onConfirm={() => go('schedule')}/>}
    {screen === 'schedule' && <ScheduleRun notices={notices} scripts={scripts} value={reservation} onChange={value => { id.current = null; setError(''); setReservation(value); }}
      onBack={() => openReview()} onSubmit={save} busy={busy} editing={!!editingId}/>}
    {screen === 'detail' && active && <BatchDetail key={active.id} job={active} notices={notices} onView={onView} onUpdate={synced}
      onReview={reviewJob} onDelete={deletedId => {queue.remove(deletedId); setActive(null); go('history');}}
      onEdit={canEditNightBatch(active) ? () => openJob('edit',active) : active.status==='done' ? editCompletedJob : undefined}/>}
    {!newScreens.includes(screen) && screen!=='detail' && <div className="nb-scroll" key={screen}>
      {notices}
      {screen === 'loading' && <p className="nb-loading nb-banner" role="status">正在读取任务…</p>}
      {screen === 'history' && <div className="nb-task-page"><NightBatchTaskList queue={queue} busy={busy} expandedIds={expandedIds}
        onCreate={createJob} onDetail={job => openJob('detail', job)} onEdit={job => openJob('edit', job)} onView={onView}/></div>}
    </div>}
  </main>;
}
