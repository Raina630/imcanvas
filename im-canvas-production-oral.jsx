import { taskDrawCount, drawIndexOf, drawLabel } from './im-canvas-production-draws.js';
import { useCreationOutputGroups, renderCreationOutputGroups, DrawPlaceholder } from './im-canvas-creation-group-tabs.jsx';
import { outputCheckState, videoOutputChecks, currentVideoReview } from './im-canvas-production-output-check.js';
import React, { useEffect, useRef, useState } from 'react';
import { toggleVideoFullscreen } from './im-canvas-video-fullscreen.js';
import { DailyActionBar, DailyProgressBar } from './im-canvas-daily-action-bar.jsx';
import { ArrowLeft, ArrowRight, Check, CircleAlert, Download, LoaderCircle, Maximize, Pause, Play, Plus, RefreshCw, Sparkles, X } from 'lucide-react';
import { CanvasAudioPreview } from './im-canvas-audio-node.jsx';
import { collectApprovedScripts, collectOralPreparationScripts, canApproveScript, isScriptApproved } from './im-canvas-production-workflow.js';
import { createProductionAdapters, checkMockScriptBody, mockOralReviewBody } from './im-canvas-production-adapters.js';
import {
  DIGITAL_HUMANS, ORAL_VOICES, reconcileOralRun, oralHumanSelection, initializeOralHumanSelection, setOralHumanSlot,
  setOralAudio, approveOralAudio, audioMatchesRow, validateOralRow, oralGenerationState,
} from './im-canvas-production-assets.js';
import { PublicHumanCard } from './im-canvas-public-human-card.jsx';
import { ScriptBody } from './im-canvas-script-body.jsx';
import { OralAssetSection } from './im-canvas-oral-asset-section.jsx';
import { useDailyResetConfirmation } from './im-canvas-daily-reset-dialog.jsx';
import { resetProductionRun, oralConfigSignature, commitOralAssetDraft } from './im-canvas-daily-reset.js';
import { MatchAssetsButton } from './im-canvas-node-references.jsx';
import { matchOralAssets, isOralAssetUsable, setOralAssetItems } from './im-canvas-production-assets.js';
import { oralAssetDetailConfig } from './im-canvas-oral-asset-detail.js';
import { oralResultSource } from './im-canvas-oral-demo.js';
import { useDailyStageDraft } from './im-canvas-daily-stage-draft.jsx';
import { OralChoiceDialog } from './im-canvas-oral-choice-dialog.jsx';
import { OralPresentationFields } from './im-canvas-oral-presentation-fields.jsx';
import { ORAL_PRESENTERS, addOralTemplate, setOralPresentation } from './im-canvas-oral-presentation.js';
import { oralDemoBody } from './im-canvas-oral-demo-copy.js';
import { creationGroupAccess, renderCreationGroupTabs } from './im-canvas-creation-group-tabs.jsx';
import { VideoGenerationState } from './im-canvas-video-generation-state.jsx';
import { ProductionReviewActions } from './im-canvas-production-review-actions.jsx';

const finished = status => ['completed', 'succeeded', 'ready', 'approved', 'rejected'].includes(status);
const resultSource = oralResultSource;
const videoSource = row => resultSource(row.result);
const downloadableOutput = row => finished(row.status) && Boolean(videoSource(row));
const keyframeWait = status => ['waiting_keyframes', 'awaiting_keyframes', 'awaiting-keyframes'].includes(status);
const message = error => error?.message || String(error || '操作失败，请重试。');
const configOf = row => row?.snapshot?.config || row?.snapshot?.row || row?.snapshot || row;
const revisionOf = row => row?.scriptRevision ?? row?.snapshot?.script?.revision ?? configOf(row)?.scriptRevision;

function useAsyncActions(scope) {
  const [busy, setBusy] = useState({});
  const [error, setError] = useState('');
  const current = useRef(scope);
  const mounted = useRef(true);
  const inFlight = useRef(new Set());
  current.current = scope;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { setBusy({}); setError(''); inFlight.current.clear(); }, [scope]);
  async function run(key, action, rethrow = false) {
    if (inFlight.current.has(key)) return;
    const scopeAtStart = scope;
    inFlight.current.add(key);
    setError(''); setBusy(value => ({ ...value, [key]: true }));
    try { return await action(); }
    catch (failure) { if (mounted.current && current.current === scopeAtStart) setError(message(failure)); if (rethrow) throw failure; }
    finally { if (mounted.current && current.current === scopeAtStart) { inFlight.current.delete(key); setBusy(value => ({ ...value, [key]: false })); } }
  }
  return { busy, error, run };
}

function AudioCell({ entry, row, disabled, onChange, adapters, busy, run, refresh = 0, stale = false, autoGenerate = true, preparing = false, preparationError, onRegenerate }) {
  const audio = row.audio;
  const [failedSource, setFailedSource] = useState('');
  const attempted = useRef('');
  const configuration = [row.scriptId, row.scriptRevision, row.humanId, row.voiceId, refresh].join(':');
  const latestConfiguration = useRef(configuration);
  latestConfiguration.current = configuration;
  useEffect(() => { latestConfiguration.current = configuration; return () => { latestConfiguration.current = ''; }; }, [configuration]);
  const generate = () => run('audio-' + row.scriptId, async () => {
    setFailedSource('');
    const generated = await adapters.audio.generate({ script: entry.script, row });
    const check = await adapters.quality.checkAudio({ audio: generated, row, script: entry.script });
    if (latestConfiguration.current !== configuration) return;
    if (check?.passed !== true) throw Error(check?.issues?.[0]?.message || '配音自检未通过，请重新生成。');
    onChange(state => {
      const latest = state.rows?.[row.scriptId];
      if (!latest || latest.scriptRevision !== row.scriptRevision || latest.humanId !== row.humanId || latest.voiceId !== row.voiceId) return state;
      return approveOralAudio(setOralAudio(state, row.scriptId, { ...generated, check }), row.scriptId);
    });
  });
  useEffect(() => {
    if (!autoGenerate || disabled || busy || !row.humanId || !row.voiceId || (audio?.src && !refresh) || attempted.current === configuration) return;
    attempted.current = configuration;
    generate();
  }, [configuration, autoGenerate, disabled, busy, audio?.src]);
  return <section className="oral-audio-cell" aria-label="口播音频">
    <div className="oral-audio-heading"><h4>口播音频</h4>
      <button type="button" className="dc-secondary oral-audio-regenerate oral-inline-action" disabled={disabled || busy || preparing || (!audio?.src && !autoGenerate && !preparationError) || !row.humanId || !row.voiceId}
        onClick={() => onRegenerate ? onRegenerate(generate) : generate()}>{busy ? <LoaderCircle className="dc-spinner" size={13} aria-hidden="true" /> : <RefreshCw size={13} aria-hidden="true" />}{busy ? '生成中…' : '重新生成'}</button>
    </div>
    <div className="oral-audio-player">{stale ? <span className="oral-audio-empty" role="status">待确认脚本后合成</span> : audio?.src ? <CanvasAudioPreview key={audio.id || audio.src} src={audio.src}
      name={'脚本 ' + entry.task.sequence + ' 音频试听'} onError={() => setFailedSource(audio.src)} />
      : <span className="oral-audio-empty" role="status">{(busy || preparing) && <LoaderCircle className="dc-spinner" size={18} aria-hidden="true" />}{busy || preparing ? '正在生成配音…' : preparationError || '待确认脚本后合成'}</span>}
    </div>
    {audio?.src && audio.src === failedSource && <span className="dc-error" role="alert">音频无法播放，请重新生成。</span>}
  </section>;
}

function ResultVideo({ src, sequence, children }) {
  const videoRef = useRef(null);
  const previewRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [aspectRatio, setAspectRatio] = useState('9 / 16');
  const [error, setError] = useState('');
  const togglePlayback = async () => {
    const video = videoRef.current;
    if (!video) return;
    setError('');
    if (!video.paused) { video.pause(); return; }
    try { await video.play(); } catch { setError('视频暂时无法播放，请重试。'); }
  };
  const toggleFullscreen = async () => {
    setError('');
    try {
      await toggleVideoFullscreen(videoRef.current);
    } catch { setError('暂时无法进入全屏，请重试。'); }
  };
  return <div ref={previewRef} className={'oral-video-preview oral-result-player' + (playing ? ' is-playing' : '')} style={{ aspectRatio }}>
    <video ref={videoRef} playsInline preload="metadata" src={src} aria-label={'脚本 ' + sequence + ' 口播与产品空镜混剪成片'}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
      onError={() => { setPlaying(false); setError('视频暂时无法播放，请重试。'); }}
      onLoadedMetadata={event => { const video = event.currentTarget;
        if (video.videoWidth && video.videoHeight) setAspectRatio(video.videoWidth + ' / ' + video.videoHeight);
      }} />
    <button type="button" className="oral-video-toggle" aria-label={(playing ? '暂停' : '播放') + '脚本 ' + sequence + ' 视频'} onClick={togglePlayback}>
      {playing ? <Pause size={28} fill="currentColor" stroke="none" aria-hidden="true" /> : <Play size={28} fill="currentColor" stroke="none" aria-hidden="true" />}
    </button>
    <button type="button" className="oral-video-fullscreen" aria-label={'全屏播放脚本 ' + sequence + ' 视频'} onClick={toggleFullscreen}><Maximize size={20} aria-hidden="true" /></button>
    {children}
    {error && <p className="oral-video-error" role="alert">{error}</p>}
  </div>;
}

function ResultCard({ job, row, disabled, actions, run, busy, embedded }) {
  const rowId = row.id || row.scriptId;
  const key = job.id + '-' + rowId;
  const result = row.result || {};
  const src = videoSource(row);
  const previousSrc = resultSource(row.previousResult);
  const previewSrc = src || previousSrc;
  const waiting = keyframeWait(row.status);
  const complete = finished(row.status);
  const ready = downloadableOutput(row);
  const notification = row.notification || {};
  const sequence = row.sequence || row.snapshot?.task?.sequence || row.snapshot?.script?.sequence || rowId.slice(-6);
  const number = Number(row.drawIndex ?? sequence);
  const failed = row.status === 'failed';
  const active = !waiting && !failed && !complete;
  const state = active ? 'generating' : waiting ? 'waiting' : failed ? 'error' : 'complete';
  const title = active ? '视频生成中' : waiting ? '请确认视频关键帧' : failed ? '视频生成失败' : '视频生成完成';
  const description = active ? '正在重新生成，完成后将更新成片。' : waiting ? '确认后将继续生成。' : failed ? '请重新生成此条视频。' : src ? '可播放预览或下载成片。' : '成片暂不可预览。';
  const StatusIcon = active ? LoaderCircle : waiting || failed ? CircleAlert : Check;
  const review = ready ? currentVideoReview(row)?.decision : undefined;
  const reviewing = Boolean(busy[key + ':review']);
  const regenerating = Boolean(busy[key + ':regenerate']);
  const label = '脚本 ' + sequence + (row.drawIndex !== undefined ? ' · ' + drawLabel(row.drawIndex) : '') + ' 成片';
  const { failed: checkFailed, passed: checkPassed, label: checkLabel, tone: checkTone } = outputCheckState(videoOutputChecks(row), active);
  const invoke = (name, ...args) => run(key + ':' + name, async () => {
    if (!actions?.[name]) throw Error('服务暂不可用，请稍后重试。');
    return actions[name](job.id, rowId, ...args);
  });
  const controls = <>
    <span className="oral-output-number" aria-label={'视频编号 ' + number}>{number}</span>
    {!active && <span className="oral-output-check" data-tone={checkTone} aria-label={checkLabel}>
      {checkFailed ? <CircleAlert size={13} aria-hidden="true" /> : checkPassed ? <Check size={13} aria-hidden="true" /> : <LoaderCircle size={13} aria-hidden="true" />}{checkLabel}</span>}
    {!waiting && !active && <button type="button" className="dc-secondary oral-output-regenerate" aria-label={'重新生成' + label} disabled={disabled || regenerating || reviewing || active}
      onClick={() => invoke('regenerate')}>
      {regenerating || active ? <LoaderCircle size={13} className="dc-spinner" aria-hidden="true" /> : <RefreshCw size={13} aria-hidden="true" />}{regenerating ? '正在提交…' : active ? '生成中…' : '重新生成'}</button>}
  </>;
  return <article className="oral-result oral-output-result" data-state={state} aria-busy={active || undefined} aria-label={'成片 ' + sequence}>
    <div className="oral-result-body">
      {active && <VideoGenerationState label={'脚本 ' + sequence + ' '} progress={row.progress} queued={row.status === 'queued'} />}
      {previewSrc ? <ResultVideo key={previewSrc} src={previewSrc} sequence={sequence}>{controls}</ResultVideo>
        : <div className="oral-video-preview">{!active && <div className="oral-preview-placeholder"><StatusIcon size={36} aria-hidden="true" /><span>{waiting ? '等待确认关键帧' : failed ? '生成未完成' : '暂无视频预览'}</span></div>}{controls}</div>}
      <div className="oral-generation-details">
        {!active && (!embedded || !complete) && <><h2>{title}</h2><p>{description}</p></>}

        {!waiting && <div className="oral-result-actions dc-output-actions" data-pending={!ready || undefined} aria-hidden={!ready || undefined}>
          <ProductionReviewActions key={src} label={label} decision={review} reason={row.review?.reason} statusClassName="oral-output-review"
            disabled={disabled || !ready || !actions.review || regenerating} busy={reviewing}
            onReview={(decision, reason) => run(key + ':review', () => actions.review(job.id, rowId, decision, reason), true)} />
          {ready ? <button type="button" className="dc-secondary oral-output-download" aria-label={'下载' + label} title="下载成片" disabled={!actions.download || busy[key + ':download'] || busy['download-approved']}
            onClick={() => run(key + ':download', () => actions.download(job.id, [rowId]))}>{busy[key + ':download'] ? <LoaderCircle size={16} className="dc-spinner" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}</button>
            : previousSrc ? <a className="dc-secondary oral-output-download" href={previousSrc} download={'脚本-' + sequence + '-上次成片.mp4'} aria-label={'下载脚本 ' + sequence + ' 上次成片'} title="下载上次成片"><Download size={16} aria-hidden="true" /></a>
            : <button type="button" className="dc-secondary oral-output-download" aria-label={'下载' + label} disabled title="暂无可下载成片"><Download size={16} aria-hidden="true" /></button>}
        </div>}
        {failed && !previewSrc && <p className="oral-result-note">暂无可下载成片，重新生成完成后可下载。</p>}
        {row.error && <p className="dc-error" role="alert"><CircleAlert size={14} aria-hidden="true" />{message(row.error)}</p>}
        {waiting && <div className="oral-keyframes">
          <p>检查关键帧后继续生成，其他条目会继续执行。</p>
          <div>{(row.keyframes || result.keyframes || (row.keyframe ? [row.keyframe] : [])).map((frame, index) => <img key={frame.src || frame.url || index} src={frame.src || frame.url || frame} alt={'关键帧 ' + (index + 1)} />)}</div>
          <button type="button" className="dc-secondary" disabled={disabled || busy[key + ':keyframes']} onClick={() => invoke('keyframes')}><Check size={13} aria-hidden="true" />确认关键帧并继续</button>
        </div>}
        {complete && notification.status === 'failed' && <p className="oral-result-note">飞书通知发送失败
          <button type="button" className="dc-text-button" disabled={disabled || busy[key + ':notify']} onClick={() => invoke('notify')}>重试通知</button></p>}
      </div>
    </div>
  </article>;
}

function useHumanDetail(scope, catalog = [], onStopVoice, { showAddToCanvas = true } = {}) {
  const detailDialog = useRef(null);
  const request = useRef(0);
  useEffect(() => () => { ++request.current; detailDialog.current?.close(); detailDialog.current = null; }, [scope]);
  return (human, voice) => {
    const detail = window.IMAssetDetail;
    if (!detail) return;
    onStopVoice?.();
    let people = [];
    try { people = window.IMManagement?.readPeople({ activeOnly: true }) || []; } catch { /* Preset media remains available. */ }
    const current = ++request.current;
    detailDialog.current?.close();
    detailDialog.current = detail.open(document.body, {
      ...oralAssetDetailConfig({ kind: 'human', asset: { ...human, src: human.avatar }, catalog, people, voiceId: voice?.id }, detail),
      showAddToCanvas,
      onClose: () => { if (current === request.current) detailDialog.current = null; },
    });
  };
}

function HumanSlotPicker({ onSelect, onClose, preview, previewError, onPreviewVoice, onStopVoice, catalog, selectedId }) {
  const previewHuman = useHumanDetail('picker', catalog, onStopVoice, { showAddToCanvas: false });
  return <OralChoiceDialog title="选择数字人" onClose={onClose}>
    {previewError && <p className="dc-error oral-error" role="alert">{previewError}</p>}
    <div className="oral-human-grid oral-human-picker" role="radiogroup" aria-label="选择数字人">{ORAL_PRESENTERS.map(human => {
      return <PublicHumanCard key={human.id} human={human} checked={human.id === selectedId} voice={ORAL_VOICES.find(voice => voice.id === human.voiceId)}
        playing={preview.id === human.id && !preview.loading} loading={preview.id === human.id && preview.loading}
        onPreview={previewHuman} onPreviewVoice={onPreviewVoice} onToggle={() => onSelect(human.id)} />;
    })}</div>
  </OralChoiceDialog>;
}

export function OralPresenterField({ scope, humanId, disabled, onChange, catalog = [] }) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState({ id: '', loading: false });
  const [previewError, setPreviewError] = useState('');
  const player = useRef(null), request = useRef(0);
  const human = DIGITAL_HUMANS.find(item => item.id === humanId);
  const stop = () => { ++request.current; player.current?.pause(); setPreview({ id: '', loading: false }); };
  const close = () => { stop(); setOpen(false); };
  useEffect(() => {
    setOpen(false); setPreviewError('');
    const audio = player.current;
    return () => { ++request.current; audio?.pause(); };
  }, [scope]);
  const previewVoice = async (person, voice) => {
    if (!player.current || !voice?.src) return;
    if (preview.id === person.id) { stop(); return; }
    const id = ++request.current;
    player.current.pause(); player.current.src = voice.src;
    setPreviewError(''); setPreview({ id: person.id, loading: true });
    try { await player.current.play(); if (id === request.current) setPreview({ id: person.id, loading: false }); }
    catch { if (id === request.current) { setPreview({ id: '', loading: false }); setPreviewError('音色播放失败，请重试。'); } }
  };
  return <div className="dc-brief-presenter">
    <OralAssetSection kind="human" label="选择主播" asset={human ? matchOralAssets(null, human.id, catalog).human : undefined}
      row={{ scriptId: scope, scriptRevision: 0, humanId, voiceId: human?.voiceId }} disabled={disabled} catalog={catalog}
      onRemoveHuman={() => { if (!disabled) onChange(''); }} onAddHuman={() => { if (!disabled) setOpen(true); }} />
    <audio ref={player} hidden onEnded={stop} />
    {open && !disabled && <HumanSlotPicker selectedId={humanId} catalog={catalog} preview={preview} previewError={previewError}
      onPreviewVoice={previewVoice} onStopVoice={stop} onClose={close} onSelect={id => { onChange(id); close(); }} />}
  </div>;
}

export function OralProductionWorkbench({ scheduleId, nodes = [], oral: savedOral = {}, onChange, actions = {}, readOnly = false,
  stage = 'humans', requiredCount, drawCount: configuredDrawCount, onPrepareScript, onGenerateScript, onConfirmScripts, onContinue, onSelectHumans, onGenerate, onGenerateDone, onGenerateError, onPrevious, onViewOutput, viewOnlyNavigation = false, embedded = false, catalog = [], draftStore, headerTarget }) {
  const scope = scheduleId + ':' + stage;
  const savedContext = useRef(null); savedContext.current = { scope, run:savedOral, readOnly };
  const [draft, setDraft] = useDailyStageDraft(scope, draftStore);
  const [pendingStart, setPendingStart] = useState(null);
  const reset = useDailyResetConfirmation(scope);
  const merged = stage === 'confirmation';
  const baseOral = draft?.scope === scope ? draft.run : savedOral;
  const oral = merged ? reconcileOralRun(baseOral, collectOralPreparationScripts(nodes).filter(entry => entry.scheduleId === scheduleId), catalog) : baseOral;
  useEffect(() => {
    if (!merged || readOnly || !Object.values(oral.rows || {}).some(row => row.approvalActive && !savedOral.rows?.[row.scriptId]?.presentation)) return;
    onChange?.(previous => reconcileOralRun(previous, collectOralPreparationScripts(nodes).filter(entry => entry.scheduleId === scheduleId), catalog));
  }, [scheduleId, merged, readOnly, savedOral.rows, nodes]);
  useEffect(() => { setPendingStart(null); }, [scope]);
  const approved = (merged ? collectOralPreparationScripts(nodes) : collectApprovedScripts(nodes)).filter(entry => entry.scheduleId === scheduleId && entry.task.contentType === '数字人口播').sort((a, b) => a.task.sequence - b.task.sequence);
  const adapters = useRef(null);
  if (!adapters.current) adapters.current = createProductionAdapters();
  const { busy, error, run } = useAsyncActions(scheduleId);
  const activeSchedule = useRef(scheduleId);
  activeSchedule.current = scheduleId;
  useEffect(() => () => { activeSchedule.current = null; }, []);
  const rows = approved.map(entry => ({ entry, row: oral.rows?.[entry.script.id] })).filter(item => item.row);
  const [selectedGroup, setSelectedGroup] = useDailyStageDraft('oral-group:' + scheduleId, draftStore);
  const groupTabsId = 'oral-groups-' + scheduleId;
  const groupTabList = useRef(null), groupPanels = useRef(new Map());
  const selectGroup = id => {
    if (id === activeGroupId || hasBusy || pendingStart || !allowedGroups.has(id)) return;
    groupPanels.current.get(activeGroupId)?.querySelectorAll('audio,video').forEach(media => media.pause());
    setSelectedGroup(id);
  };
  const jobs = Array.isArray(oral.jobs) ? oral.jobs : [];
  const strategy = 'separate';
  const required = requiredCount ?? nodes.find(node => node.id === scheduleId)?.production?.rows?.[0]?.quantity ?? approved.length;
  const selection = oralHumanSelection(oral, required);
  const choosing = stage === 'humans';
  const outputStage = stage === 'output';
  const protectedStage = merged ? Boolean(savedOral.jobs?.length) : choosing ? Boolean(savedOral.humansConfirmedAt || savedOral.jobs?.length) : stage === 'assets' && Boolean(savedOral.jobs?.length);
  const change = updater => {
    if (readOnly) return;
    if (protectedStage || draft?.scope === scope) setDraft(current => ({ scope, baseline:current?.scope === scope ? current.baseline || savedOral : savedOral,
      run: typeof updater === 'function' ? updater(current?.scope === scope ? current.run : savedOral) : updater }));
    else onChange?.(updater);
  };
  const [textDrafts, setTextDrafts] = useDailyStageDraft('oral-script-text:' + scheduleId, draftStore);
  const [audioRefresh, setAudioRefresh] = useState({});
  const [toast, setToast] = useState(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => { setToast(null); setAudioRefresh({}); }, [scope]);
  const textFor = entry => textDrafts?.[entry.script.id]?.body ?? entry.script.body ?? '';
  const dirty = entry => textFor(entry) !== (entry.script.body || '');
  const hasGeneratedAudio = entry => {
    const row = oral.rows?.[entry.script.id];
    return !dirty(entry) && audioMatchesRow(row?.audio, row) && row.audio.check?.passed === true && Boolean(row.audio.approvedAt);
  };
  const scriptNode = entry => entry?.script?.id ? nodes.find(node => node.production?.scriptId === entry.script.id || node.id === entry.script.id) : undefined;
  const mockTask = /^mock-\d{4}-\d{2}-\d{2}-/u.test(nodes.find(node => node.id === scheduleId)?.production.dailyRowId || '');
  const seededScope = useRef('');
  const firstScript = approved[0];
  useEffect(() => {
    if (!merged) { seededScope.current = ''; return; }
    if (!mockTask || readOnly || !firstScript || seededScope.current === scope || savedOral.autoPrepare ||
      textDrafts?.[firstScript.script.id] || savedOral.mockScriptReviewResolved?.[firstScript.script.id] ||
      savedOral.jobs?.length || savedOral.rows?.[firstScript.script.id]?.audio?.approvedAt ||
      ['queued', 'generating', 'checking'].includes(scriptNode(firstScript)?.production.status)) return;
    seededScope.current = scope;
    const previewBody = mockOralReviewBody(oralDemoBody(firstScript.task));
    setTextDrafts(previous => ({ ...previous, [firstScript.script.id]: { body: previewBody } }));
  }, [scope, merged, mockTask, readOnly, firstScript?.script.id, firstScript?.script.body, scriptNode(firstScript)?.production.status]);
  const scriptIssues = entry => {
    const node = scriptNode(entry);
    if (node?.production.check?.mode === 'mock' || mockTask) return checkMockScriptBody({ task: entry.task, body: textFor(entry), revision: entry.script.revision }).issues;
    return !dirty(entry) && node?.production.check?.passed === false ? node.production.check.issues || [] : [];
  };
  const scriptReady = entry => canApproveScript(scriptNode(entry)) && !scriptIssues(entry).length;
  const hasPendingText = merged && approved.some(dirty);
  const hasBusy = Object.values(busy).some(Boolean);
  const latestText = useRef(null);
  latestText.current = { scope, bodies: Object.fromEntries(approved.map(entry => [entry.script.id, textFor(entry)])) };
  const resolveMockReview = entry => {
    if (mockTask) onChange?.(previous => ({ ...previous,
      mockScriptReviewResolved: { ...previous.mockScriptReviewResolved, [entry.script.id]: true } }));
  };
  const optimizeScript = (entry, issueIds) => {
    if (readOnly || hasBusy || pendingStart) return;
    const body = textFor(entry);
    const issues = scriptIssues(entry).filter((issue, index) => issueIds.includes(index));
    if (!issues.length) return;
    return run('optimize-' + entry.script.id, async () => {
      const optimized = await adapters.current.skills.optimize({ task: entry.task, body, issues });
      if (latestText.current?.scope !== scope || latestText.current.bodies[entry.script.id] !== body || activeSchedule.current !== scheduleId) return;
      if (!optimized?.body?.trim()) throw Error('脚本优化失败，请重试。');
      resolveMockReview(entry);
      setTextDrafts(previous => ({ ...previous, [entry.script.id]: { body: optimized.body } }));
    });
  };
  const restoreText = entry => setTextDrafts(previous => { const next = { ...previous }; delete next[entry.script.id]; return next; });
  const regenerateScript = entry => {
    const node = scriptNode(entry);
    if (readOnly || hasBusy || pendingStart || !onGenerateScript || !node || node.locked || ['queued', 'generating', 'checking'].includes(node.production.status)) return;
    reset.request(Boolean(savedOral.jobs?.length), '口播稿', '当前组已生成的视频及其审核记录', () => {
      restoreText(entry);
      setAudioRefresh(previous => { const next = { ...previous }; delete next[entry.script.id]; return next; });
      resolveMockReview(entry);
      onGenerateScript(node.id);
    });
  };
  const saveScript = entry => {
    if (readOnly || hasBusy || pendingStart || hasGeneratedAudio(entry)) return;
    if (scriptIssues(entry).length) { setToast({ message: '请根据提示修改脚本后再试' }); return; }
    reset.request(Boolean(savedOral.jobs?.length), '脚本', '当前组已生成的视频及其审核记录', () => {
    void run('save-' + entry.script.id, async () => {
      if (!onPrepareScript) throw Error('脚本保存服务暂不可用。');
      const commit = await onPrepareScript(scriptNode(entry).id, textFor(entry));
      if (activeSchedule.current !== scheduleId) return;
      if (draft?.scope === scope && draft.baseline) {
        const current = savedContext.current;
        if (current.scope !== scope || current.readOnly) return;
        onChange?.(commitOralAssetDraft(current.run, draft.baseline, oral));
        setDraft(null);
      }
      commit(); restoreText(entry);
      setAudioRefresh(previous => ({ ...previous, [entry.script.id]: (previous[entry.script.id] || 0) + 1 }));
    });
    }, () => restoreText(entry));
  };
  const changeMergedAssets = updater => {
    if (!merged) { change(updater); return; }
    change(updater);
  };
  const [addingSlot, setAddingSlot] = useState(null);
  const slotElements = useRef([]);
  const returnFocusSlot = useRef(null);
  useEffect(() => {
    if (returnFocusSlot.current !== null && addingSlot === null) {
      slotElements.current[returnFocusSlot.current]?.querySelector('button')?.focus({ preventScroll: true });
      returnFocusSlot.current = null;
    }
  }, [addingSlot, JSON.stringify(selection.ids)]);
  useEffect(() => {
    if ((choosing || merged) && !readOnly && !oral.humanSelectionInitialized && required > 0)
      onChange?.(state => initializeOralHumanSelection(state, approved, required, catalog));
  }, [scheduleId, choosing, merged, readOnly, required, oral.humanSelectionInitialized]);
  const voicePlayer = useRef(null);
  const voiceRequest = useRef(0);
  const [preview, setPreview] = useState({ id: '', loading: false });
  const [previewError, setPreviewError] = useState('');
  const previewHuman = useHumanDetail(scope, catalog, stopVoicePreview, { showAddToCanvas: false });
  useEffect(() => {
    const player = voicePlayer.current;
    returnFocusSlot.current = null;
    setAddingSlot(null);
    setPreview({ id: '', loading: false }); setPreviewError('');
    const onVisibility = () => { if (document.hidden) stopVoicePreview(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', stopVoicePreview);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', stopVoicePreview);
      ++voiceRequest.current; player?.pause(); player?.removeAttribute('src'); player?.load();
    };
  }, [scheduleId, stage]);
  function stopVoicePreview() {
    ++voiceRequest.current;
    const player = voicePlayer.current;
    player?.pause(); player?.removeAttribute('src'); player?.load();
    setPreview({ id: '', loading: false });
  }
  function closePicker() {
    stopVoicePreview(); setAddingSlot(null);
  }
  async function previewVoice(human, voice) {
    const player = voicePlayer.current;
    if (!player || !voice?.src) return;
    const request = ++voiceRequest.current;
    player.pause(); setPreviewError('');
    if (preview.id === human.id) { stopVoicePreview(); return; }
    setPreview({ id: human.id, loading: true }); player.src = voice.src;
    try {
      await player.play();
      if (request === voiceRequest.current) setPreview({ id: human.id, loading: false });
    } catch {
      if (request === voiceRequest.current) { setPreview({ id: '', loading: false }); setPreviewError('音色播放失败，请重试。'); }
    }
  }
  const prior = (entry, row) => new Set(jobs.filter(job => job.strategy === strategy).flatMap(job => (job.rows || []).filter(item => item.scriptId === row.scriptId && revisionOf(item) === row.scriptRevision && configOf(item)?.configRevision === row.configRevision).map(drawIndexOf))).size >= (configuredDrawCount ?? taskDrawCount(nodes, scheduleId));
  const candidates = rows.filter(({ entry, row }) => !prior(entry, row));
  const ready = selection.valid && approved.length === required && rows.length === required ? candidates.filter(({ row }) => !validateOralRow(row, strategy).length) : [];
  const checkedAssets = rows.filter(({ entry, row }) => (!merged || scriptReady(entry) && !dirty(entry)) && !validateOralRow(row, strategy).length).length;
  const groupReady = ({ entry, row }) => scriptReady(entry) && !dirty(entry) && !validateOralRow(row, strategy).length;
  const allowedGroups = creationGroupAccess(rows, groupReady);
  const requestedGroup = rows.some(({ entry }) => entry.script.id === selectedGroup) ? selectedGroup : rows[0]?.entry.script.id;
  const activeGroupId = allowedGroups.has(requestedGroup) ? requestedGroup : [...allowedGroups].at(-1);
  const groupIndex = rows.findIndex(({ entry }) => entry.script.id === activeGroupId);
  const previousGroup = rows[groupIndex - 1], nextGroup = rows[groupIndex + 1];
  useEffect(() => {
    if (merged) groupTabList.current?.querySelector('[role="tab"][aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    if (activeGroupId && selectedGroup && activeGroupId !== selectedGroup) setSelectedGroup(activeGroupId);
  }, [merged, activeGroupId, selectedGroup]);
  const drawCount = configuredDrawCount ?? taskDrawCount(nodes, scheduleId);
  const resultGroups = rows.map(({ entry }) => ({ id:entry.script.id, sequence:entry.task.sequence }));
  const outputGroups = useCreationOutputGroups(scheduleId, resultGroups);
  const { outputs, completedOutputs, failedOutputs, generating, missingCount } = oralGenerationState(oral, busy.start, required * drawCount);
  const downloadable = outputs.filter(({ row }) => downloadableOutput(row));
  const approvedOutputs = downloadable.filter(({ row }) => currentVideoReview(row)?.decision === 'approved');
  const downloadApproved = () => run('download-approved', async () => {
    const batches = new Map();
    for (const { job, row } of approvedOutputs) batches.set(job.id, [...(batches.get(job.id) || []), row.id || row.scriptId]);
    const failures = [];
    for (const [jobId, ids] of batches) {
      try { await actions.download(jobId, ids); }
      catch (failure) { failures.push(message(failure)); }
    }
    if (failures.length) throw Error(failures.length + ' 组视频下载失败：' + [...new Set(failures)].join('；'));
  });
  const humansChanged = JSON.stringify(selection.ids) !== JSON.stringify(oralHumanSelection(savedOral, required).ids);
  const assetsChanged = oralConfigSignature(oral) !== oralConfigSignature(savedOral);
  const hasMergedEdits = merged && (assetsChanged || hasPendingText);
  const textToSave = merged && approved.find(entry => entry.script.id === activeGroupId && dirty(entry));
  const footerNextGroup = merged && nextGroup && !hasMergedEdits;
  const continueHumans = viewOnlyNavigation || Boolean(savedOral.humansConfirmedAt && !humansChanged);
  const continueAssets = viewOnlyNavigation || Boolean(outputs.length === required * drawCount && !assetsChanged);
  const matchScriptAssets = (entry, row) => {
    if (readOnly || busy.start) return;
    const matchingScope = activeSchedule.current;
    return run('match-' + row.scriptId, async () => {
      await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 150)));
      const matched = matchOralAssets(entry, row.humanId, catalog);
      if (!isOralAssetUsable(matched.scene)) throw Error('未找到匹配场景，请添加或上传素材。');
      if (activeSchedule.current !== matchingScope) return;
      changeMergedAssets(state => {
        const current = state.rows?.[row.scriptId];
        if (!current || current.scriptRevision !== row.scriptRevision || current.configRevision !== row.configRevision) return state;
        let next = setOralAssetItems(state, row.scriptId, 'scene', [matched.scene]);
        return setOralAssetItems(next, row.scriptId, 'broll', isOralAssetUsable(matched.broll) ? [matched.broll] : []);
      });
    });
  };
  function confirmHumans() {
    if (readOnly) return;
    reset.request(protectedStage && humansChanged, '数字人', '后续资产确认、配音及已生成的视频', () => {
      let next = { ...oral, jobs: savedOral.jobs, humansConfirmedAt: new Date().toISOString() };
      if (humansChanged && protectedStage) {
        next = resetProductionRun(savedOral, { ...next, jobs: [], rows: Object.fromEntries(rows.map(({ entry, row }) => [row.scriptId,
          { ...row, assets: matchOralAssets(entry, row.humanId, catalog), audio: undefined,
            configRevision: Math.max(row.configRevision, savedOral.rows?.[row.scriptId]?.configRevision || 0) + 1,
            confirmedRevision: undefined, confirmedAt: undefined }])) });
      }
      onChange?.(next); setDraft(null); onContinue?.();
    }, () => { setDraft(null); closePicker(); });
  }
  const startGeneration = () => run('start', async () => {
    onGenerate?.();
    try {
      if (!actions.start) throw Error('视频生成服务暂不可用，请稍后重试。');
      await actions.start(scheduleId);
      if (activeSchedule.current === scheduleId) onGenerateDone?.();
    } catch (failure) {
      if (activeSchedule.current === scheduleId) onGenerateError?.();
      throw failure;
    }
  });
  // Wait for the committed configuration to reach the editor's service hook.
  useEffect(() => {
    if (pendingStart?.scheduleId !== scheduleId || oralConfigSignature(savedOral) !== pendingStart.signature ||
      pendingStart.confirmScripts && !approved.every(entry => isScriptApproved(scriptNode(entry)))) return;
    setPendingStart(null); setDraft(null); void startGeneration();
  }, [pendingStart, savedOral, scheduleId, nodes]);
  function generateVideos() {
    if (readOnly) return;
    if (merged) {
      if (hasPendingText || hasBusy || checkedAssets !== required || !selection.valid) return;
      reset.request(Boolean(savedOral.jobs?.length) && assetsChanged, '资产', '当前已修改组的视频及其审核记录', () => {
        void run('confirm-assets', () => {
          const current = savedContext.current;
          if (current.scope !== scope || current.readOnly) return;
          const next = { ...commitOralAssetDraft(current.run, draft?.baseline || savedOral, oral),
            humansConfirmedAt: new Date().toISOString() };
          onConfirmScripts?.(); onChange?.(next);
          setPendingStart({ scheduleId, signature: oralConfigSignature(next), confirmScripts: true });
        });
      }, () => { setDraft(null); setPendingStart(null); });
      return;
    }
    reset.request(protectedStage && assetsChanged, '资产', '已生成的视频及其审核记录', () => {
      if (!draft) { void startGeneration(); return; }
      const next = resetProductionRun(savedOral, { ...oral, jobs: [], rows: Object.fromEntries(Object.entries(oral.rows || {}).map(([id, row]) => [id,
        { ...row, configRevision: Math.max(row.configRevision, savedOral.rows?.[id]?.configRevision || 0) + 1, confirmedRevision: undefined, confirmedAt: undefined }])) });
      onChange?.(next);
      setPendingStart({ scheduleId, signature: oralConfigSignature(next) });
    }, () => { setDraft(null); setPendingStart(null); closePicker(); });
  }

  return <section className="oral-workbench" aria-label="数字人口播生产工作台">
    {!embedded && !outputStage && <div className="oral-overview"><div><h2>{merged ? '请确认口播与空镜' : choosing ? '数字人确认' : '资产确认'}</h2>{!choosing && <span className="oral-stage-count">{rows.length} 条脚本</span>}</div></div>}
    {(choosing || merged) && <>      <audio ref={voicePlayer} hidden preload="none" onEnded={() => setPreview({ id: '', loading: false })}
        onError={() => { if (voicePlayer.current?.getAttribute('src')) { setPreview({ id: '', loading: false }); setPreviewError('音色播放失败，请重试。'); } }} />
</>}
    {merged && previewError && <p className="dc-error" role="alert">{previewError}</p>}
    {choosing && <section className="oral-human-stage" aria-label="数字人确认">
      <div className="oral-human-slots">{Array.from({ length: required }, (_, index) => {
        const human = DIGITAL_HUMANS.find(item => item.id === selection.ids[index]);
        const voice = ORAL_VOICES.find(item => item.id === human?.voiceId);
        const playing = human && preview.id === human.id;
        return <article key={index} ref={element => { slotElements.current[index] = element; }} className="oral-human-slot" aria-label={'脚本 ' + (index + 1) + ' 数字人'} data-filled={Boolean(human)}>
          <header><span>脚本 {index + 1}</span>{human && <button type="button" className="oral-slot-remove" disabled={readOnly}
            aria-label={'移除脚本 ' + (index + 1) + ' 的数字人'} onClick={() => {
              returnFocusSlot.current = index;
              if (playing) stopVoicePreview();
              change(state => setOralHumanSlot(state, index, '', approved, required));
            }}><X size={15} aria-hidden="true" /></button>}</header>
          {human ? <><button type="button" className="oral-slot-detail" aria-label={'查看' + human.name + '详情'} aria-haspopup="dialog"
              onClick={() => previewHuman(human, voice)}><img className="oral-slot-portrait" src={human.avatar} alt={human.name} /></button>
            <div className="oral-slot-info"><button type="button" className="oral-slot-name" aria-label={'查看' + human.name + '详情'} aria-haspopup="dialog"
              onClick={() => previewHuman(human, voice)}>{human.name}</button><button type="button" className="dc-text-button" disabled={!voice?.src}
              aria-label={(playing ? '暂停试听' : '试听') + human.name + '的音色'} aria-pressed={Boolean(playing)} aria-busy={Boolean(playing && preview.loading)}
              onClick={() => previewVoice(human, voice)}>{playing && preview.loading ? <LoaderCircle size={12} className="dc-spinner" aria-hidden="true" /> : playing ? <Pause size={12} fill="currentColor" stroke="none" aria-hidden="true" /> : <Play size={12} fill="currentColor" stroke="none" strokeWidth={0} aria-hidden="true" />}{playing ? preview.loading ? '加载中…' : '播放中' : '试听音色'}</button></div>
          </> : <button type="button" className="oral-slot-add" disabled={readOnly} aria-label={'为脚本 ' + (index + 1) + ' 添加数字人'}
            onClick={() => { stopVoicePreview(); setPreviewError(''); setAddingSlot(index); }}>
            <Plus size={24} aria-hidden="true" /><span>添加数字人</span></button>}
        </article>;
      })}</div>
      {addingSlot !== null && !readOnly && <HumanSlotPicker key={scheduleId + ':' + addingSlot}
        catalog={catalog} preview={preview} previewError={previewError} onPreviewVoice={previewVoice} onStopVoice={stopVoicePreview} onClose={closePicker} onSelect={humanId => {
          returnFocusSlot.current = addingSlot;
          change(state => setOralHumanSlot(state, addingSlot, humanId, approved, required)); closePicker();
        }} />}
      {previewError && addingSlot === null && <p className="dc-error oral-error" role="alert">{previewError}</p>}
      {selection.excess > 0 && <p className="dc-error oral-error" role="alert">请保留 {required} 位数字人。</p>}
      <DailyProgressBar label="已选择" count={selection.selected} total={required}>
        <div className="dc-step-actions">{onPrevious && <button type="button" className="dc-secondary" onClick={onPrevious}><ArrowLeft size={16} aria-hidden="true" />上一步</button>}
        <button type="button" className="dc-primary" disabled={!continueHumans && (readOnly || !selection.valid || approved.length !== required || rows.length !== required)} onClick={continueHumans ? onContinue : confirmHumans}>{continueHumans ? '下一步' : '确认数字人'}<ArrowRight size={16} aria-hidden="true" /></button></div></DailyProgressBar>
    </section>}
    {(stage === 'assets' || merged) && <section className="oral-asset-stage nbr-review" aria-label={merged ? "脚本与资产确认" : "资产确认"}>
      {merged && rows.length > 0 && renderCreationGroupTabs({ groups: rows.map(({ entry }) => ({ id: entry.script.id, sequence: entry.task.sequence })),
        selectedId: activeGroupId, onSelect: selectGroup, idPrefix: groupTabsId, tabListRef: groupTabList, disabled: hasBusy || Boolean(pendingStart),
        isGroupDisabled: group => !allowedGroups.has(group.id), label: '口播稿分组', className: 'oral-group-tabs' })}
      {!approved.length ? <p className="oral-empty">先确认一条口播脚本，即可开始匹配与准备。</p> : !rows.length ? <p className="oral-empty" role="status"><LoaderCircle className="dc-spinner" size={16} aria-hidden="true" />正在匹配已确认脚本的素材…</p> : <div className="oral-asset-list">
        {rows.map(({ entry, row }) => { const problems = validateOralRow(row, strategy), issues = scriptIssues(entry);
          return <div className={merged ? 'oral-group-panel' : 'oral-legacy-panel'} key={entry.script.id} aria-label={(merged ? '口播稿 ' : '脚本 ') + entry.task.sequence + ' 资产'} data-ready={!problems.length}
            {...(merged && { role: 'tabpanel', id: groupTabsId + '-panel-' + entry.script.id, 'aria-labelledby': groupTabsId + '-tab-' + entry.script.id,
              hidden: activeGroupId !== entry.script.id, tabIndex: 0, ref: element => { if (element) groupPanels.current.set(entry.script.id, element); else groupPanels.current.delete(entry.script.id); } })}>
            <article className="oral-script-assets">
            <header className="oral-script-assets-heading"><div className="dc-card-heading"><span className="dc-card-number">{merged ? 1 : entry.task.sequence}</span><h3>{merged ? '口播配置' : '脚本'}</h3></div>
              {!merged && <>
              <MatchAssetsButton className="nbr-secondary" ariaLabel={'匹配素材：脚本 ' + entry.task.sequence}
                addIcon={<img src="assets/video-node/match-assets.svg" width="14" height="14" alt="" />}
                matchingAssets={Boolean(busy['match-' + row.scriptId])} disabled={readOnly || busy.start || merged && (hasBusy || Boolean(pendingStart)) || Boolean(busy['match-' + row.scriptId])}
                onMatchAssets={() => matchScriptAssets(entry, row)} />
              </>}
            </header>
            <div className="oral-script-assets-body">
              {merged ? <>
                <div className="oral-confirmation-layout">
                <section className="oral-confirmation-script" aria-label={'脚本 ' + entry.task.sequence + ' 正文'}>
                  <div className="oral-script-edit-heading"><h4>口播稿</h4>
                    {dirty(entry) && <span className="dc-auto-save" role="status">未保存</span>}
                    <div className="oral-script-heading-actions">
                    <button type="button" className="dc-secondary oral-script-regenerate oral-inline-action" data-dc-regenerate="" aria-label={'重新生成口播稿 ' + entry.task.sequence}
                      disabled={readOnly || hasBusy || Boolean(pendingStart) || !onGenerateScript || scriptNode(entry)?.locked || ['queued', 'generating', 'checking'].includes(scriptNode(entry)?.production.status)}
                      onClick={() => regenerateScript(entry)}>{['queued', 'generating', 'checking'].includes(scriptNode(entry)?.production.status) ? <LoaderCircle className="dc-spinner" size={13} aria-hidden="true" /> : <RefreshCw size={13} aria-hidden="true" />}{['queued', 'generating', 'checking'].includes(scriptNode(entry)?.production.status) ? '生成中…' : '重新生成'}</button>
                    <button type="button" className="dc-primary oral-script-confirm oral-inline-action" aria-disabled={Boolean(issues.length) || undefined}
                      disabled={readOnly || hasBusy || Boolean(pendingStart) || hasGeneratedAudio(entry) || !textFor(entry).trim() || ['queued', 'generating', 'checking'].includes(scriptNode(entry)?.production.status)}
                      onClick={() => saveScript(entry)}>{busy['save-' + entry.script.id] || busy['audio-' + row.scriptId] ? '合成中...' : hasGeneratedAudio(entry) ? '已生成口播' : '确认并合成口播'}</button>
                    </div>
                  </div>
                  {(() => { const node = scriptNode(entry);
                    return <div className="oral-script-review">
                      <ScriptBody node={{ id: entry.script.id, content: textFor(entry), production: { task: { sequence: entry.task.sequence } } }} issues={issues}
                        readOnly={readOnly || hasBusy || Boolean(pendingStart)} active={['queued', 'generating', 'checking'].includes(node?.production.status)}
                        onEdit={(id, body) => setTextDrafts(previous => ({ ...previous, [entry.script.id]: { body } }))}
                        onOptimize={(id, issueIds) => optimizeScript(entry, issueIds)} />
                    </div>; })()}
                  {scriptNode(entry)?.production.error && <p className="dc-error" role="alert">{scriptNode(entry).production.error}</p>}

                </section>
                <div className="oral-confirmation-sidebar">
                  <AudioCell entry={entry} row={row} stale={dirty(entry) || Boolean(issues.length)} refresh={audioRefresh[entry.script.id] || 0} autoGenerate={!oral.autoPrepare && Boolean(audioRefresh[entry.script.id])}
                    preparing={oral.audioPreparation?.[entry.script.id]?.status === 'generating'}
                    preparationError={oral.audioPreparation?.[entry.script.id]?.status === 'failed' ? oral.audioPreparation[entry.script.id].error : undefined}
                    disabled={readOnly || dirty(entry) || !scriptReady(entry) || !entry.script.body?.trim() || ['queued', 'generating', 'checking'].includes(scriptNode(entry)?.production.status) || Boolean(busy['save-' + entry.script.id]) || Boolean(pendingStart)}
                    onChange={change} adapters={adapters.current} busy={busy['audio-' + row.scriptId]} run={run}
                    onRegenerate={generate => reset.request(Boolean(savedOral.jobs?.length), '配音', '当前组已生成的视频及其审核记录', () => { void generate(); })} />
                  <div className="oral-confirmation-presentation">
                  <OralPresentationFields row={row} uploadedTemplates={oral.uploadedTemplates}
                    disabled={readOnly || hasBusy || Boolean(pendingStart)}
                    onChange={patch => change(state => setOralPresentation(reconcileOralRun(state, approved, catalog), row.scriptId, patch))}
                    onUpload={template => change(state => addOralTemplate(reconcileOralRun(state, approved, catalog), row.scriptId, template))} />
                  </div>
                </div>
                </div>
              </> : <div className="oral-script-top">
                <section className="oral-script-excerpt" aria-label={'脚本 ' + entry.task.sequence + ' 正文'}><h4>脚本</h4><p tabIndex={0}>{entry.script.body}</p></section>
                <OralAssetSection kind="human" asset={row.assets?.human} row={row} entry={entry} disabled onChange={change} catalog={catalog} />
                <AudioCell entry={entry} row={row} disabled={readOnly} onChange={change} adapters={adapters.current} busy={busy['audio-' + row.scriptId]} run={run} />
              </div>}
              {!merged && <div className="oral-script-materials">{['scene', 'broll'].map(kind => <OralAssetSection key={kind + ':' + row.scriptRevision} kind={kind} row={row} entry={entry} disabled={readOnly || merged && (hasBusy || Boolean(pendingStart))} onChange={changeMergedAssets} catalog={catalog} />)}</div>}
            </div>
          </article>
          {merged && <article className="oral-script-assets oral-broll-card" aria-label="空镜素材">
            <OralAssetSection kind="broll" label="空镜素材" headingNumber={2} row={row} entry={entry}
              disabled={readOnly || hasBusy || Boolean(pendingStart)} onChange={changeMergedAssets} catalog={catalog} />
          </article>}
          </div>; })}</div>}
      {(error || oral.serviceError) && <p className="dc-error oral-error" role="alert"><CircleAlert size={14} aria-hidden="true" />{error || message(oral.serviceError)}</p>}
      <DailyProgressBar label="已就绪" count={checkedAssets} total={required}>
        <div className="dc-step-actions">{(onPrevious || merged && previousGroup) && <button type="button" className="dc-secondary" disabled={hasBusy || Boolean(pendingStart)} onClick={() => merged && previousGroup ? selectGroup(previousGroup.entry.script.id) : onPrevious?.()}><ArrowLeft size={16} aria-hidden="true" />上一步</button>}
        <button type="button" className="dc-primary" disabled={textToSave ? readOnly || hasBusy || Boolean(pendingStart) || !textFor(textToSave).trim() : footerNextGroup ? hasBusy || Boolean(pendingStart) || !allowedGroups.has(nextGroup.entry.script.id) : merged ? (readOnly ? !outputs.length : checkedAssets !== required || !selection.valid || hasPendingText || hasBusy || Boolean(pendingStart)) : !continueAssets && (readOnly || !ready.length || busy.start || Boolean(pendingStart))}
          onClick={() => textToSave ? saveScript(textToSave) : footerNextGroup ? selectGroup(nextGroup.entry.script.id) : continueAssets && !hasMergedEdits && (!merged || readOnly || !hasBusy) ? onViewOutput?.() : generateVideos()}>
          {textToSave ? <>确认并合成口播<ArrowRight size={16} aria-hidden="true" /></> : footerNextGroup ? <>查看下一组<ArrowRight size={16} aria-hidden="true" /></> : continueAssets && !hasMergedEdits ? <>下一步<ArrowRight size={16} aria-hidden="true" /></> : <>批量生成视频<ArrowRight size={16} aria-hidden="true" /></>}</button></div></DailyProgressBar>
    </section>}
    {outputStage && <section className="oral-output-stage" aria-label="视频生成与成片预览">
      {!generating && missingCount > 0 && <div className="oral-output-alert" role="status">还有 {missingCount} 条视频待生成。
        {!readOnly && actions.start && <button type="button" className="dc-secondary" disabled={hasBusy} onClick={startGeneration}>生成剩余视频</button>}</div>}
      {!generating && failedOutputs.length > 0 && completedOutputs.length > 0 && <p className="dc-error oral-output-alert" role="status">部分视频生成失败，已完成的视频可继续预览与下载。</p>}
      {(error || oral.serviceError) && <p className="dc-error oral-error" role="alert">{error || message(oral.serviceError)}</p>}
      {oral.archiveError && <p className="dc-error oral-error" role="alert">视频归档失败：{message(oral.archiveError)}</p>}
      {renderCreationOutputGroups({ ...outputGroups, groups: resultGroups, renderGroup: group => <div className="oral-result-grid">
        {Array.from({ length:drawCount }, (_, index) => {
          const number = index + 1;
          const output = outputs.find(({ row }) => row.scriptId === group.id && drawIndexOf(row) === number);
          return output ? <ResultCard key={output.job.id + '-' + (output.row.id || output.row.scriptId)} job={output.job} row={output.row} embedded={embedded} disabled={readOnly} actions={actions} busy={busy} run={run} />
            : <DrawPlaceholder key={index} number={number} label={drawLabel(number)} />;
        })}</div> })}
    </section>}
    {outputStage && <DailyActionBar className="dc-progress-bar"><span className="dc-progress-count" aria-live="polite">已生成 {completedOutputs.length} / {required * drawCount}，审核通过 {approvedOutputs.length} 条</span>
      <div className="dc-step-actions">{(outputGroups.previousGroup || onPrevious) && <button type="button" className="dc-secondary" onClick={outputGroups.previousGroup ? outputGroups.onPreviousGroup : onPrevious}><ArrowLeft size={18} aria-hidden="true" />{outputGroups.previousGroup ? '上一组' : '上一步'}</button>}
        {outputGroups.nextGroup && <button type="button" className="dc-secondary" onClick={outputGroups.onNextGroup}>下一组<ArrowRight size={18} aria-hidden="true" /></button>}
        <button type="button" className="dc-primary" disabled={!actions.download || !approvedOutputs.length || busy['download-approved']} onClick={downloadApproved}>
          {busy['download-approved'] ? <LoaderCircle size={15} className="dc-spinner" aria-hidden="true" /> : <Download size={15} aria-hidden="true" />}{busy['download-approved'] ? '正在下载…' : '下载已通过视频'}</button></div>
    </DailyActionBar>}
    {reset.dialog}
    {toast && <div className="av-toast" role="status">{toast.message}</div>}
  </section>;
}
