import { taskDrawCount, drawIndexOf, drawLabel, latestMixcutOutputs } from './im-canvas-production-draws.js';
import { DrawPlaceholder } from './im-canvas-creation-group-tabs.jsx';
import { outputCheckState, videoOutputChecks, currentVideoReview } from './im-canvas-production-output-check.js';
import { createPortal } from 'react-dom';
import { useDailyResetConfirmation } from './im-canvas-daily-reset-dialog.jsx';
import { useDailyStageDraft } from './im-canvas-daily-stage-draft.jsx';
import { mixcutEditSignature, commitMixcutDraft } from './im-canvas-mixcut-edit-draft.js';
import React, { useEffect, useId, useRef, useState } from 'react';
import { toggleVideoFullscreen } from './im-canvas-video-fullscreen.js';
import { DailyActionBar, DailyProgressBar } from './im-canvas-daily-action-bar.jsx';
import { VideoGenerationState } from './im-canvas-video-generation-state.jsx';
import { ProductionReviewActions } from './im-canvas-production-review-actions.jsx';
import { ArrowLeft, ArrowRight, Bell, Check, ChevronRight, CircleAlert, Download, Film, Image, LoaderCircle, Maximize, Mic, Pause, Pencil, Play, Plus, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import { MIXCUT_DEFAULTS } from './im-canvas-mixcut-plan.js';
import { mixcutConfig, updateMixcutConfig, mixcutJobSummary } from './im-canvas-mixcut-jobs.js';
import { productionScriptsForSchedule } from './im-canvas-production-workflow.js';
import { MIXCUT_VOICES as voices } from './im-canvas-mixcut-voices.js';
import { mixcutSectionGroups, replaceMixcutSection, mixcutSubtitles, mixcutPresentation, mixcutNarrationDuration, mixcutScriptCopyState } from './im-canvas-mixcut-input.js';
import { MixcutMaterialCard, MixcutSequencePreview, materialSection } from './im-canvas-mixcut-materials.jsx';
import { mixcutCollectionAssets, mixcutCollectionIds, mixcutSectionAvailableAssets, matchMixcutSection, mixcutMaterialKey, visibleMixcutPlan, mixcutSectionGallery, moveMixcutMaterial, mixcutMaterialDropTarget, mixcutSectionReplacements } from './im-canvas-mixcut-material-state.js';
import { MixcutAssetPicker } from './im-canvas-mixcut-asset-picker.jsx';
import { MatchAssetsButton } from './im-canvas-node-references.jsx';

const music = [{ id: 'auto', name: 'AI 智能推荐' }, { id: 'energetic', name: '节奏轻快' }, { id: 'tech', name: '科技感' }, { id: 'warm', name: '温暖治愈' }, { id: 'epic', name: '史诗大气' }, { id: 'electronic', name: '潮流电音' }];
const complete = row => Boolean(row.result?.src) && ['completed', 'succeeded', 'ready', 'approved', 'rejected'].includes(row.status);
const issueText = issue => typeof issue === 'string' ? issue : issue?.message || issue?.issues?.join('；') || '';
const labels = { queued: '排队中', preparing: '素材预处理', rendering: 'AI 正在混剪', failed: '生成失败', cancelled: '已取消', completed: '已完成' };
import { creationGroupLabel as materialGroupLabel, creationGroupAccess, renderCreationGroupTabs } from './im-canvas-creation-group-tabs.jsx';

function useActions(scope) {
  const [busy, setBusy] = useState({}), [error, setError] = useState('');
  const active = useRef(scope), mounted = useRef(true), pending = useRef(new Set());
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { active.current = scope; setBusy({}); setError(''); }, [scope]);
  const run = async (key, action, rethrow = false) => {
    const token = scope + ':' + key;
    if (pending.current.has(token)) return;
    pending.current.add(token); setBusy(value => ({ ...value, [key]: true })); setError('');
    try { return await action(); }
    catch (failure) { if (mounted.current && active.current === scope) setError(failure.message || '操作失败，请重试。'); if (rethrow) throw failure; }
    finally { pending.current.delete(token); if (mounted.current && active.current === scope) setBusy(value => ({ ...value, [key]: false })); }
  };
  return { busy, error, run };
}

function Modal({ title, children, onClose, className = '' }) {
  const ref = useRef(null), titleId = useId();
  useEffect(() => { const dialog = ref.current; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} className={'mixcut-dialog ' + className} aria-labelledby={titleId} data-camera-ignore=""
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === ref.current) onClose(); }}>
    <header><h2 id={titleId}>{title}</h2><button type="button" className="mixcut-icon-button" aria-label="关闭" onClick={onClose}><X size={18} /></button></header>
    {children}
  </dialog>;
}

function useVoicePreview() {
  const audio = useRef(null);
  const [preview, setPreview] = useState({ id: '', loading: false, error: '' });
  const stop = () => {
    const player = audio.current;
    audio.current = null;
    player?.pause();
    setPreview({ id: '', loading: false, error: '' });
  };
  useEffect(() => () => { audio.current?.pause(); audio.current = null; }, []);
  const play = async voice => {
    if (audio.current?.voiceId === voice.id) { stop(); return; }
    stop();
    const player = new Audio(voice.src);
    player.voiceId = voice.id;
    audio.current = player;
    setPreview({ id: voice.id, loading: true, error: '' });
    const fail = () => {
      if (audio.current !== player) return;
      stop();
      setPreview({ id: '', loading: false, error: `${voice.name}试听失败，请重试。` });
    };
    player.onended = () => { if (audio.current === player) stop(); };
    player.onerror = fail;
    try {
      await player.play();
      if (audio.current === player) setPreview({ id: voice.id, loading: false, error: '' });
    } catch { fail(); }
  };
  return { ...preview, play, stop };
}

function VoicePicker({ selectedId, disabled, onSelect, onClose }) {
  const preview = useVoicePreview();
  const descriptionId = useId();
  return <Modal title="选择旁白音色" className="mixcut-voice-dialog" onClose={onClose}>
    <div className="mixcut-voice-options" role="list" aria-label="旁白音色">
      {voices.map((voice, index) => {
        const selected = selectedId === voice.id, playing = preview.id === voice.id;
        return <div key={voice.id} role="listitem" className="mixcut-voice-option" data-selected={selected}>
          <button type="button" className="mixcut-voice-select" aria-label={'选择' + voice.name} aria-pressed={selected} aria-describedby={descriptionId + index} disabled={disabled}
            onClick={() => { preview.stop(); onSelect(voice.id); }}>
            <span className="mixcut-voice-icon" aria-hidden="true"><Mic size={24} /></span>
            <span className="mixcut-voice-text"><strong>{voice.name}</strong><span id={descriptionId + index}>{voice.description}</span></span>
          </button>
          <button type="button" className="mixcut-voice-preview" aria-label={(playing ? '停止试听' : '试听') + voice.name} aria-pressed={playing} aria-busy={playing && preview.loading} onClick={() => preview.play(voice)}>
            {playing && preview.loading ? <LoaderCircle size={18} className="dc-spinner" /> : playing ? <Pause size={18} fill="currentColor" stroke="none" /> : <Play size={18} fill="currentColor" stroke="none" />}
          </button>
          {selected && <span className="mixcut-voice-selected" aria-hidden="true"><Check size={18} /></span>}
        </div>;
      })}
    </div>
    {preview.error && <p className="mixcut-voice-error dc-error" role="alert">{preview.error}</p>}
  </Modal>;
}

function VideoPlayer({ src, label, className = '', children, onMetadata }) {
  const video = useRef(null), preview = useRef(null);
  const [playing, setPlaying] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => { setPlaying(false); setFailed(false); }, [src]);
  const play = async () => {
    if (!video.current) return;
    try { if (video.current.paused) await video.current.play(); else video.current.pause(); }
    catch { setFailed(true); }
  };
  const fullscreen = async () => {
    try {
      await toggleVideoFullscreen(video.current);
    } catch { setFailed(true); }
  };
  return <div ref={preview} className={'oral-video-preview oral-result-player mixcut-player ' + (playing ? 'is-playing ' : '') + className}>
    <video ref={video} src={src} preload="metadata" playsInline aria-label={label} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onLoadedMetadata={onMetadata} onError={() => setFailed(true)} />
    {children}
    <button type="button" className="oral-video-toggle" aria-label={(playing ? '暂停' : '播放') + label} onClick={play}>{playing ? <Pause size={28} fill="currentColor" stroke="none" /> : <Play size={28} fill="currentColor" stroke="none" />}</button>
    <button type="button" className="oral-video-fullscreen" aria-label={'全屏' + label} onClick={fullscreen}><Maximize size={18} /></button>
    {failed && <button type="button" className="mixcut-video-retry" onClick={() => { setFailed(false); video.current?.load(); }} aria-label="重新加载视频"><RefreshCw size={20} /></button>}
  </div>;
}

function Panel({ title, badge, description, children, className = '', action }) {
  return <section className={'mixcut-panel ' + className}><header className="mixcut-panel-heading"><div>{badge}<h3>{title}</h3></div>{action || (description && <span>{description}</span>)}</header>{children}</section>;
}

function CopyPage({ headerTarget, selected, task, config, presentation, mixcut, change, setPresentation, onEditScript, onGenerateScript, onNext, onPrevious, nextScript, canContinue, copyState, completedGroups, totalGroups, readOnly, busy, run, error }) {
  const [modal, setModal] = useState('');
  const voicePreview = useVoicePreview();
  const groups = mixcutSectionGroups(selected?.content || '');
  const titleSignature = JSON.stringify(presentation.titles);
  const locked = mixcut.flowerConfirmedFor === titleSignature;
  const duration = mixcutNarrationDuration(selected?.content || '');
  const validCount = Number.isSafeInteger(config.count) && config.count >= 1 && config.count <= 50;
  const voice = voices.find(item => item.id === presentation.voiceId) || voices[0];
  const generating = ['queued', 'generating', 'checking'].includes(selected?.production?.status);
  const regenerating = busy.regenerate || generating && !busy.next;
  const submitKey = 'submitCopy:' + selected?.id;
  const submitting = Boolean(busy[submitKey]);
  const [submittedTitle, setSubmittedTitle] = useState(null);
  const showSubmitToast = locked && !submitting && submittedTitle === titleSignature;
  useEffect(() => {
    if (!showSubmitToast) return;
    const timer = setTimeout(() => setSubmittedTitle(null), 3200);
    return () => clearTimeout(timer);
  }, [showSubmitToast]);
  const disabled = readOnly || busy.next || busy.regenerate || generating || submitting;
  useEffect(() => { voicePreview.stop(); }, [voice.id, locked]);
  const changeTitle = (index, value) => {
    if (disabled || locked) return;
    const titles = [...presentation.titles]; titles[index] = value;
    setPresentation({ titles });
  };
  const changeNarration = (index, value) => {
    if (disabled || !selected) return;
    const body = replaceMixcutSection(selected.content || '', index, value);
    onEditScript?.(selected.id, body);
    change({ subtitles: mixcutSubtitles(body), subtitlesSource: 'script' });
  };
  const next = () => {
    if (disabled || !validCount || !copyState.ready) return;
    onNext();
  };
  return <>
    {showSubmitToast && <div className="av-toast" role="status">提交成功，正在制作文案花字</div>}
    {headerTarget && createPortal(<button type="button" className="dc-secondary" aria-busy={regenerating || undefined} disabled={disabled || !selected} onClick={() => run('regenerate', () => onGenerateScript?.(selected.id))}>{regenerating ? <LoaderCircle size={15} className="dc-spinner" aria-hidden="true" /> : <RefreshCw size={15} aria-hidden="true" />}{regenerating ? '脚本生成中…' : '重新生成'}</button>, headerTarget)}
    <Panel title="固定文案" badge={<span className="mixcut-flower-badge">花字</span>} description="压在视频上的花字内容">
      <div className="mixcut-fixed-copy">{[0, 1, 2].map(index => <div className="mixcut-title-row" key={index}><label htmlFor={'mixcut-title-' + index}>{['一级内容', '二级内容', '三级内容'][index]}</label>
        {index === 0 || presentation.titles.length > index ? <div className="mixcut-title-input"><textarea id={'mixcut-title-' + index} className={locked ? 'dc-brief-input dc-brief-static' : undefined} value={presentation.titles[index] || ''} rows={Math.min(24, Math.max(2, (presentation.titles[index] || '').split('\n').length))} readOnly={locked} disabled={disabled || locked} placeholder={index === 0 ? '输入一级内容（必填）...' : ''} onChange={event => changeTitle(index, event.target.value)} />{index > 0 && !locked && <button type="button" className="mixcut-icon-button" aria-label={'移除' + ['一级内容', '二级内容', '三级内容'][index]} disabled={disabled} onClick={() => setPresentation({ titles: presentation.titles.slice(0, index) })}><X size={14} /></button>}</div>
          : <button type="button" className="mixcut-add-title" aria-label={'添加' + ['一级内容', '二级内容', '三级内容'][index]} disabled={disabled || locked || (index === 2 && presentation.titles.length < 2)} onClick={() => changeTitle(index, '')}><Plus size={19} /></button>}</div>)}
        <div className="mixcut-confirm-copy">
          {!presentation.titles[0]?.trim() && <span>请先填写一级内容后再提交</span>}
          <button type="button" className={locked && !submitting ? 'dc-secondary' : 'dc-primary'}
            aria-busy={submitting} disabled={disabled || (!locked && !presentation.titles[0]?.trim())}
            onClick={() => {
              setSubmittedTitle(null);
              if (locked) return change({ flowerConfirmedFor: '' }, false);
              return run(submitKey, async () => {
                change({ flowerConfirmedFor: titleSignature }, false);
                // Local confirmation is synchronous. Keep feedback visible briefly.
                await new Promise(resolve => setTimeout(resolve, 600));
                setSubmittedTitle(titleSignature);
              });
            }}>
            {submitting ? <LoaderCircle size={15} className="dc-spinner" aria-hidden="true" /> : locked ? <Pencil size={15} /> : <Check size={15} />}
            {submitting ? '提交中...' : locked ? '重新编辑' : '提交文案'}
          </button>
        </div>
      </div>
    </Panel>
    {groups.map((group, index) => <Panel key={group.name} title={group.name} badge={<span className="dc-card-number" data-section={index}>{index + 1}</span>} description={['吸引用户停留', '详细介绍政策及车辆产品点', '引导用户转化'][index]}>
      <div className="mixcut-narration-field"><label htmlFor={'mixcut-narration-' + index}><Mic size={16} />文案内容（旁白）<span>*</span></label><textarea id={'mixcut-narration-' + index} rows={index === 1 ? 5 : 3} value={group.text} disabled={disabled || !selected} placeholder={['开头钩子，吸引用户停留（必填）...', '详细介绍产品卖点、政策福利（必填）...', 'CTA引导，促进用户转化（必填）...'][index]}
        onChange={event => changeNarration(index, event.target.value)} /></div>
    </Panel>)}
    <>
    <Panel title="画面小字备注" description="压在视频画面角落的小字"><div className="mixcut-notes">{[['left', '左下角小字'], ['right', '右下角小字']].map(([side, label]) => <label key={side}>{label}<textarea rows={4} value={presentation.notes[side]} disabled={disabled} placeholder={'选填，压在画面' + (side === 'left' ? '左' : '右') + '下角的小字...'} onChange={event => setPresentation({ notes: { ...presentation.notes, [side]: event.target.value } })} /></label>)}</div></Panel>
    <Panel title="旁白音色"><div className="mixcut-voice-row"><strong>{voice.name}</strong><div><button type="button" className="dc-secondary" onClick={() => voicePreview.play(voice)}>{voicePreview.id ? <Pause size={14} fill="currentColor" stroke="none" /> : <Play size={14} fill="currentColor" stroke="none" />}{voicePreview.id ? '暂停' : '试听'}</button><button type="button" className="dc-secondary" disabled={disabled} onClick={() => { voicePreview.stop(); setModal('voices'); }}>选择更多<ChevronRight size={14} /></button></div></div></Panel>
    {voicePreview.error && <p className="dc-error" role="alert">{voicePreview.error}</p>}
    </>
    {error && <p className="dc-error" role="alert"><CircleAlert size={14} />{error}</p>}
    {!busy.next && copyState.reason && <p className="mixcut-script-status" role="status">{copyState.reason}</p>}
    <DailyActionBar className="mixcut-action-bar"><div className="mixcut-video-settings"><label>目标车型<select aria-label="目标车型" disabled={disabled} value={mixcut.targetModel || (String(task.theme || task.projectName || '').match(/(?:LS|L)\d+/iu)?.[0] || 'LS8')} onChange={event => change({ targetModel: event.target.value })}>{['LS9', 'LS8', 'LS6', 'LS7', 'L6', 'L7'].map(model => <option key={model}>{model}</option>)}</select></label><span>画幅比例 <strong>竖屏</strong></span><span>视频时长 <strong>约 {duration} 秒</strong></span></div><div className="dc-step-actions"><button type="button" className="dc-secondary" onClick={onPrevious}><ArrowLeft size={18} aria-hidden="true" />上一步</button><button type="button" className="dc-primary" aria-busy={Boolean(busy.next)} aria-live="polite" disabled={disabled || !validCount || !copyState.ready || (!nextScript && completedGroups !== totalGroups)} onClick={next}>{busy.next && <LoaderCircle size={14} className="dc-spinner" />}{busy.next ? '正在匹配素材…' : nextScript ? '下一组' : canContinue ? '下一步' : '下一步：匹配素材'}<ArrowRight size={15} /></button></div></DailyActionBar>
    {modal === 'voices' && <VoicePicker selectedId={voice.id} disabled={disabled} onSelect={voiceId => setPresentation({ voiceId })} onClose={() => setModal('')} />}

  </>;
}

function MaterialPage({ plan: fullPlan, scripts = [], scriptBody: fallbackBody = '', presentation: fallbackPresentation, config, mixcut, change, setPresentation, actions, scheduleId, readOnly, run, busy, error, onPrevious, onStart, canContinue }) {
  const [variantId, setVariantId] = useState(''), [shotId, setShotId] = useState(''), [modal, setModal] = useState('');
  const groupTabsId = useId(), groupTabList = useRef(null);
  const rawVariant = fullPlan?.variants?.find(variant => variant.variantId === variantId)
    || fullPlan?.variants?.[0];
  const groupIndex = fullPlan?.variants?.indexOf(rawVariant) ?? -1;
  const previousGroup = fullPlan?.variants?.[groupIndex - 1], nextGroup = fullPlan?.variants?.[groupIndex + 1];
  const plan = fullPlan && { ...fullPlan, shots:rawVariant?.shots || fullPlan.shots, candidates:rawVariant?.candidates || fullPlan.candidates };
  const visiblePlan = visibleMixcutPlan(fullPlan, mixcut.materialCollections);
  const variant = visiblePlan?.variants?.find(item => item.variantId === rawVariant?.variantId);
  const script = scripts.find(script => script.id === rawVariant?.scriptId) || scripts.find(script => script.production?.task?.sequence === rawVariant?.sequence);
  const scriptBody = script?.content || fallbackBody;
  const presentation = { ...fallbackPresentation, ...mixcut.scriptCopies?.[script?.id]?.presentation };
  const changePresentation = patch => setPresentation(patch, script?.id);
  const sectionCopy = mixcutSectionGroups(scriptBody);
  const groups = [[], [], []];
  (plan?.shots || []).forEach((shot, index, shots) => groups[materialSection(index, shots.length)].push(shot));
  const pickerTrigger = useRef(null), refreshed = useRef(false);
  const [addingShotId, setAddingShotId] = useState('');
  const [pickerAutoMatch, setPickerAutoMatch] = useState(false);
  const [matchingSection, setMatchingSection] = useState(null);
  const [previewOverride, setPreviewOverride] = useState(null), [sortMessage, setSortMessage] = useState('');
  const [materialDrag, setMaterialDrag] = useState(null), [materialDrop, setMaterialDrop] = useState(null);
  const pickerTarget = useRef(null), draggedMaterial = useRef(null);
  const disabled = Boolean(readOnly || busy.start || busy.replace || busy.upload || busy.match || busy.reorder);
  const groupSwitchDisabled = Boolean(busy.start || busy.replace || busy.upload || busy.match || busy.reorder || addingShotId || materialDrag);
  const clearMaterialDrag = () => {
    draggedMaterial.current = null; setMaterialDrag(null); setMaterialDrop(null);
  };
  useEffect(() => { clearMaterialDrag(); }, [rawVariant?.variantId, disabled]);
  const selectGroup = id => {
    if (groupSwitchDisabled || draggedMaterial.current || id === rawVariant?.variantId) return;
    const group = fullPlan?.variants?.find(variant => variant.variantId === id);
    if (!group) return;
    setVariantId(id); setShotId(''); setAddingShotId(''); setPreviewOverride(null); setSortMessage('');
    change({ previewVariantId:id, ...(group.scriptId && { previewScriptId:group.scriptId }) }, false);
  };
  useEffect(() => {
    // Older saved plans predate the uploaded presets. Refresh their candidates
    // once without changing the user's explicitly saved material collections.
    if (refreshed.current || readOnly || !plan || plan.variants?.length || plan.candidates?.some(item => item.assets?.length) || !actions.plan) return;
    refreshed.current = true;
    run('match', () => actions.plan(scheduleId));
  }, [plan, readOnly, scheduleId]);
  const activeShotId = shotId || variant?.materials?.[0]?.shotId;
  const override = previewOverride?.variantId === rawVariant?.variantId ? previewOverride : null;
  const previewMaterials = override ? [...(variant?.materials || []).filter(item => item.shotId !== override.shotId), override.asset] : variant?.materials;
  const activeAssetId = previewMaterials?.find(item => item.shotId === activeShotId)?.assetId;
  const targetShot = (shots, asset, allowedIds) => {
    const compatible = shots.filter(shot => !asset || ((!allowedIds || allowedIds.includes(shot.shotId || shot.id)) && asset.duration >= shot.duration));
    return compatible.find(shot => !variant?.materials?.some(item => item.shotId === (shot.shotId || shot.id)))
      || compatible.find(shot => (shot.shotId || shot.id) === activeShotId) || compatible[0];
  };
  const choose = (shots, entry) => {
    if (busy.start || busy.replace || busy.upload || busy.match || busy.reorder) return;
    const existing = entry.selectedShotIds[0];
    const shot = targetShot(shots, entry.asset, entry.shotIds);
    const id = existing || shot?.shotId || shot?.id;
    if (!id) return;
    if (existing) { setPreviewOverride(null); setShotId(id); return; }
    if (readOnly) {
      setPreviewOverride({ variantId: rawVariant.variantId, shotId: id, asset: { ...entry.asset, shotId: id, shotDuration: shot.duration } });
      setShotId(id); return;
    }
    return run('replace', async () => {
      await actions.replace?.(scheduleId, { variantId: variant.variantId, shotId: id, assetId: entry.asset.assetId });
      setPreviewOverride(null); setShotId(id);
    });
  };
  const remove = (shots, assetId) => {
    if (override?.asset.assetId === assetId) setPreviewOverride(null);
    change(state => {
      const versionId = rawVariant?.variantId || 'pending';
      const collections = { ...state.materialCollections?.[versionId] };
      for (const shot of shots) {
        const id = shot.shotId || shot.id;
        collections[id] = mixcutCollectionIds(plan, rawVariant, id, state.materialCollections).filter(value => value !== assetId);
      }
      return { materialCollections: { ...state.materialCollections, [versionId]: collections } };
    }, false);
  };
  const reorder = (section, entries, assetId, targetId, placement) => {
    if (disabled) return;
    const ids = entries.map(entry => entry.asset.assetId), next = moveMixcutMaterial(ids, assetId, targetId, placement);
    if (next === ids) return;
    return run('reorder', async () => {
      const replacements = visiblePlan?.ready ? mixcutSectionReplacements(plan, rawVariant.variantId, groups[section], next) : [];
      if (replacements.length) {
        if (!actions.replace) throw Error('素材排序服务暂不可用，请稍后重试。');
        const result = await actions.replace(scheduleId, { replacements });
        if (!result) throw Error('素材排序未保存，请重试。');
        const current = result.variants?.find(item => item.variantId === rawVariant.variantId)?.materials?.find(item => item.assetId === activeAssetId);
        if (current) setShotId(current.shotId);
      }
      change(state => ({ materialOrders: { ...state.materialOrders, [rawVariant.variantId]: {
        ...state.materialOrders?.[rawVariant.variantId], [section]: next,
      } } }), false);
      setSortMessage(`${entries.find(entry => entry.asset.assetId === assetId)?.asset.name || '视频'}已移至第 ${next.indexOf(assetId) + 1} 位`);
    });
  };
  const materialDragSource = section => {
    const source = draggedMaterial.current;
    return !disabled && source && source.variantId === rawVariant?.variantId && source.section === section ? source : null;
  };
  const cardDropTarget = (event, entries, index) => {
    const rect = event.currentTarget?.getBoundingClientRect?.();
    const placement = rect && Number.isFinite(event.clientX)
      ? event.clientX < (rect.left + rect.right) / 2 ? 'before' : 'after'
      : entries.findIndex(entry => entry.asset.assetId === draggedMaterial.current?.assetId) > index ? 'before' : 'after';
    return { assetId: entries[index].asset.assetId, placement };
  };
  const gridDropTarget = event => mixcutMaterialDropTarget(
    [...event.currentTarget.querySelectorAll('[data-material-id]')].map(card => {
      const { left, top, right, bottom } = card.getBoundingClientRect();
      return { assetId: card.dataset.materialId, left, top, right, bottom };
    }), event.clientX, event.clientY);
  const hoverMaterial = (event, section, entries, target) => {
    const source = materialDragSource(section);
    if (!source || !target) {
      if (draggedMaterial.current) event.dataTransfer.dropEffect = 'none';
      setMaterialDrop(null); return;
    }
    event.preventDefault(); event.stopPropagation?.(); event.dataTransfer.dropEffect = 'move';
    const ids = entries.map(entry => entry.asset.assetId);
    const next = moveMixcutMaterial(ids, source.assetId, target.assetId, target.placement);
    const drop = next === ids ? null : { ...target, section, variantId: source.variantId };
    setMaterialDrop(previous => previous?.assetId === drop?.assetId && previous?.placement === drop?.placement &&
      previous?.section === drop?.section && previous?.variantId === drop?.variantId ? previous : drop);
  };
  const dropMaterial = (event, section, entries, target) => {
    const source = materialDragSource(section);
    if (source) { event.preventDefault(); event.stopPropagation?.(); }
    clearMaterialDrag();
    if (source && target) return reorder(section, entries, source.assetId, target.assetId, target.placement);
  };
  const addingShot = plan?.shots?.find(shot => (shot.shotId || shot.id) === addingShotId);
  const openMaterialPicker = (shots, section, trigger, autoMatch = false) => {
    if (disabled || draggedMaterial.current) return;
    const selectedIds = new Set(autoMatch ? mixcutSectionGallery(plan, rawVariant, shots, mixcut.materialCollections).map(entry => entry.asset.assetId) : []);
    const matchableShots = autoMatch ? shots.filter(shot => mixcutSectionAvailableAssets(plan, rawVariant, shot.shotId || shot.id, mixcut.materialCollections)
      .some(asset => asset.src && asset.duration >= shot.duration && !selectedIds.has(asset.assetId))) : shots;
    const shot = targetShot(matchableShots.length ? matchableShots : shots), id = shot?.shotId || shot?.id;
    if (!id) return;
    pickerTrigger.current = trigger; pickerTarget.current = { variantId: rawVariant?.variantId, shotId: id, section };
    setPickerAutoMatch(autoMatch); setAddingShotId(id);
  };
  const matchSection = (shots, section) => {
    if (disabled || draggedMaterial.current || !rawVariant) return;
    return run('match', async () => {
      setMatchingSection(section);
      try {
        // Yield to paint the pending state before matching the local catalog.
        await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 150)));
        const replacements = matchMixcutSection(plan, rawVariant, shots, mixcut.materialCollections);
        const used = new Set(replacements.map(item => item.assetId));
        if (!actions.replace) throw Error('素材匹配服务暂不可用，请稍后重试。');
        const result = await actions.replace(scheduleId, { replacements });
        if (!result) throw Error('素材匹配未保存，请重试。');
        change(state => ({
          materialCollections: { ...state.materialCollections, [rawVariant.variantId]: {
            ...state.materialCollections?.[rawVariant.variantId],
            ...Object.fromEntries(replacements.map(item => [item.shotId, [item.assetId]])),
          } },
          materialOrders: { ...state.materialOrders, [rawVariant.variantId]: {
            ...state.materialOrders?.[rawVariant.variantId], [section]: [...used],
          } },
        }), false);
        setPreviewOverride(null); setShotId(replacements[0]?.shotId || '');
        setSortMessage(['开头', '中段', '结尾'][section] + '素材匹配完成');
      } finally { setMatchingSection(null); }
    });
  };
  const closePicker = () => { setAddingShotId(''); setPickerAutoMatch(false); pickerTarget.current = null; pickerTrigger.current?.focus({ preventScroll: true }); };
  const add = async (draft) => {
    if (readOnly) return;
    const target = pickerTarget.current;
    if (!target) return;
    let asset = draft, versionId = target.variantId;
    if (!draft.file && !mixcutSectionAvailableAssets(plan, rawVariant, target.shotId, mixcut.materialCollections)
      .some(candidate => mixcutMaterialKey(candidate) === mixcutMaterialKey(draft)))
      throw Error('该视频已用于其他分区，请选择不重复的视频。');
    if (draft.file) {
      const result = await actions.upload?.(scheduleId, { variantId: versionId, shotId: target.shotId, file: draft.file });
      if (!result) throw Error('素材保存失败，请重试。');
      const updatedVariant = result.variants?.find(item => item.variantId === versionId) || (!versionId && result.variants?.[0]);
      asset = result.uploadedAsset || updatedVariant?.materials?.find(item => item.shotId === target.shotId);
      versionId = updatedVariant?.variantId;
      if (!asset) throw Error('视频已上传，请重新匹配当前片段。');
      setShotId(target.shotId);
    } else {
      if (!variant) throw Error('素材组合尚未匹配完成，请先上传视频补充当前片段。');
      if (!variant.materials?.some(item => item.shotId === target.shotId)) {
        const result = await actions.replace?.(scheduleId, { variantId: versionId, shotId: target.shotId, assetId: asset.assetId });
        if (!result) throw Error('素材保存失败，请重试。');
        setShotId(target.shotId);
      }
    }
    change(state => {
      const latestPlan = state.plan || plan, latestVariant = latestPlan?.variants?.find(item => item.variantId === versionId) || rawVariant;
      const ids = mixcutCollectionIds(latestPlan, latestVariant, target.shotId, state.materialCollections);
      const key = versionId || 'pending';
      return { materialCollections: { ...state.materialCollections, [key]: {
        ...state.materialCollections?.[key], [target.shotId]: [...new Set([...ids, asset.assetId])],
      } } };
    }, false);
    closePicker();
  };
  return <>
    {Boolean(fullPlan?.variants?.length) && renderCreationGroupTabs({ groups:fullPlan.variants, selectedId:rawVariant?.variantId,
      onSelect:selectGroup, idPrefix:groupTabsId, tabListRef:groupTabList, label:'素材组', disabled:groupSwitchDisabled })}
    {(fullPlan?.variants || []).filter(group => group.variantId !== rawVariant?.variantId).map(group => <div key={group.variantId} role="tabpanel" hidden
      id={groupTabsId + '-panel-' + group.variantId} aria-labelledby={groupTabsId + '-tab-' + group.variantId} />)}
    <span id={groupTabsId + '-sort-keys'} className="dc-sr-only">可在同一分区内拖动视频排序；也可聚焦视频，按 Alt 加左右方向键调整顺序。点击视频可在右侧预览。</span>
    <span className="dc-sr-only" role="status" aria-live="polite">{sortMessage}</span>
    <div className="mixcut-material-group-panel" {...(rawVariant && { role:'tabpanel', id:groupTabsId + '-panel-' + rawVariant.variantId,
      'aria-labelledby':groupTabsId + '-tab-' + rawVariant.variantId, 'data-variant-id':rawVariant.variantId, tabIndex:0 })}>
    <div className="mixcut-material-layout"><div className="mixcut-material-groups">{groups.map((shots, section) => {
      const entries = mixcutSectionGallery(plan, rawVariant, shots, mixcut.materialCollections, mixcut.materialOrders?.[rawVariant?.variantId]?.[section]);
      const sectionLabel = ['开头', '中段', '结尾'][section];
      return <section className="mixcut-panel mixcut-material-section" key={section} data-active={shots.some(shot => (shot.shotId || shot.id) === activeShotId)}>
        <header className="mixcut-panel-heading"><div className="mixcut-material-section-title"><span className="dc-card-number">{section + 1}</span><h3>{sectionLabel}</h3><span className="mixcut-material-sort-hint">拖动视频以调整混剪顺序</span></div>
          <MatchAssetsButton className="mixcut-material-match" ariaLabel={'匹配素材：' + sectionLabel} matchingAssets={busy.match && matchingSection === section}
            addIcon={<img src="assets/video-node/match-assets.svg" width="14" height="14" alt="" />}
            disabled={disabled || !variant || !shots.length || Boolean(materialDrag)}
            onMatchAssets={() => matchSection(shots, section)} />
        </header>
        {Boolean(shots.length) && <div className="mixcut-shot-candidates mixcut-section-gallery" data-section={section}>
          <p className="mixcut-section-copy">{sectionCopy[section]?.text || shots.map(shot => shot.narration || shot.subtitle || '').filter(Boolean).join('\n\n') || '暂无对应文案'}</p>
          <div className="mixcut-material-cards nbr-asset-grid"
            onDragEnter={event => hoverMaterial(event, section, entries, gridDropTarget(event))}
            onDragOver={event => hoverMaterial(event, section, entries, gridDropTarget(event))}
            onDrop={event => dropMaterial(event, section, entries, gridDropTarget(event))}
            onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setMaterialDrop(null); }}>
            {entries.map((entry, index) => <MixcutMaterialCard key={entry.asset.assetId} asset={entry.asset} index={index}
            selected={activeAssetId === entry.asset.assetId && entry.shotIds.includes(activeShotId)} disabled={Boolean(busy.start || busy.replace || busy.upload || busy.match || busy.reorder)} draggableDisabled={readOnly || !variant || entries.length < 2}
            dragging={materialDrag?.variantId === rawVariant?.variantId && materialDrag?.section === section && materialDrag?.assetId === entry.asset.assetId}
            dropPosition={materialDrop?.variantId === rawVariant?.variantId && materialDrop?.section === section && materialDrop?.assetId === entry.asset.assetId ? materialDrop.placement : undefined}
            reorderHintId={groupTabsId + '-sort-keys'} onSelect={() => choose(shots, entry)} onRemove={readOnly ? undefined : () => remove(shots, entry.asset.assetId)}
            onDragStart={event => {
              if (disabled || !variant || event.target?.closest?.('.oral-asset-remove')) { event.preventDefault(); return; }
              const source = { variantId: rawVariant.variantId, section, assetId: entry.asset.assetId };
              draggedMaterial.current = source; setMaterialDrag(source); setMaterialDrop(null); setSortMessage('');
              event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', entry.asset.assetId);
              const thumbnail = event.currentTarget?.querySelector?.('.nbr-thumbnail');
              if (thumbnail && event.dataTransfer.setDragImage) {
                const rect = thumbnail.getBoundingClientRect();
                event.dataTransfer.setDragImage(thumbnail,
                  Math.max(0, Math.min(rect.width, event.clientX - rect.left)),
                  Math.max(0, Math.min(rect.height, event.clientY - rect.top)));
              }
            }} onDragOver={event => hoverMaterial(event, section, entries, cardDropTarget(event, entries, index))}
            onDrop={event => dropMaterial(event, section, entries, cardDropTarget(event, entries, index))}
            onDragEnd={clearMaterialDrag}
            onMove={readOnly || !variant ? undefined : delta => {
              const target = entries[index + delta];
              if (target) return reorder(section, entries, entry.asset.assetId, target.asset.assetId);
            }} />)}
            {!readOnly && <button type="button" className="nbr-add-asset oral-add-asset mixcut-add-asset" disabled={disabled} aria-label={'添加视频素材：' + sectionLabel} aria-haspopup="dialog"
              onClick={event => openMaterialPicker(shots, section, event.currentTarget)}><Plus size={22} aria-hidden="true" /><span>添加素材</span></button>}
          </div>
        </div>}
        {!shots.length && <div className="mixcut-material-empty"><Film size={26} aria-hidden="true" /><span>此段暂无脚本片段</span></div>}
      </section>;
    })}</div><aside className="mixcut-preview-column"><MixcutSequencePreview key={variant?.variantId || 'empty'} shots={plan?.shots} materials={previewMaterials}
      activeShotId={activeShotId} onActiveShotChange={setShotId} presentation={presentation} templateId={config.templateId} template={config.template} />
      <section className="mixcut-panel"><div className="mixcut-bgm"><h3>背景音乐</h3><div><span>{music.find(item => item.id === presentation.bgmId)?.name || 'AI 智能推荐'}</span><button type="button" className="dc-secondary" disabled={disabled} onClick={() => setModal('music')}>选择更多<ChevronRight size={14} /></button></div></div></section></aside></div>
    </div>
    {plan?.shortages?.map((issue, index) => <p key={index} className="dc-error" role="alert"><CircleAlert size={14} />{issueText(issue)}</p>)}
    {visiblePlan?.missing?.map(issue => {
      const index = plan.variants.findIndex(item => item.variantId === issue.variantId);
      const group = plan.variants[index];
      return <p key={issue.variantId + ':' + issue.shotId} className="dc-error" role="alert"><CircleAlert size={14} />{materialGroupLabel(group?.sequence || index + 1)} · {issue.label || issue.shotId}：缺少视频素材，请切换到此素材组补充。</p>;
    })}
    {error && <p className="dc-error" role="alert"><CircleAlert size={14} />{error}</p>}
    <DailyActionBar className="mixcut-action-bar"><span className="mixcut-selection-summary">{visiblePlan?.missing?.length ? <><CircleAlert size={15} />还有 {visiblePlan.missing.length} 个片段待补充视频</> : variant ? <><Check size={15} />{materialGroupLabel(rawVariant.sequence)}：已选 {variant.materials?.length || 0} 段视频</> : '补齐视频素材后即可混剪出片'}</span><div className="dc-step-actions">
      <button type="button" className="dc-secondary" disabled={groupSwitchDisabled} onClick={() => previousGroup ? selectGroup(previousGroup.variantId) : onPrevious()}><ArrowLeft size={18} aria-hidden="true" />上一步</button>
      <button type="button" className="dc-primary" disabled={groupSwitchDisabled || (!nextGroup && !canContinue && (disabled || !visiblePlan?.ready))} onClick={() => canContinue ? onStart() : nextGroup ? selectGroup(nextGroup.variantId) : !disabled && visiblePlan?.ready && onStart()}>
        {!nextGroup && !canContinue && busy.start && <LoaderCircle size={14} className="dc-spinner" />}{canContinue ? '下一步' : nextGroup ? '查看下一组' : mixcut.count > 1 ? '批量混剪出片' : '混剪出片'}<ArrowRight size={15} />
      </button>
    </div></DailyActionBar>
    {addingShot && <MixcutAssetPicker key={addingShotId} shot={addingShot} assets={mixcutSectionAvailableAssets(plan, rawVariant, addingShotId, mixcut.materialCollections)} autoMatch={pickerAutoMatch}
      selectedIds={mixcutSectionGallery(plan, rawVariant, groups[pickerTarget.current.section], mixcut.materialCollections).map(entry => entry.asset.assetId)} onSave={add} onClose={closePicker} />}
    {modal === 'music' && <Modal title="背景音乐" onClose={() => setModal('')}><div className="mixcut-option-list">{music.map(item => <button type="button" key={item.id} aria-pressed={item.id === presentation.bgmId} onClick={() => { changePresentation({ bgmId: item.id }); setModal(''); }}>{item.name}{item.id === presentation.bgmId && <Check size={15} />}</button>)}</div></Modal>}
  </>;
}

function OutputPage({ headerTarget, jobs, mixcut, drawCount = 1, presentation, change, readOnly, actions, run, busy, error, onPrevious, submitting }) {
  const [metadata, setMetadata] = useState({});
  const [coverDialog, setCoverDialog] = useState(null);
  const coverOperations = useRef(new Set());
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const activeJob = jobs[0], summary = mixcutJobSummary(activeJob);
  const total = summary.total || mixcut.count || MIXCUT_DEFAULTS.count;
  const active = submitting || summary.active > 0;
  const batches = jobs.map(job => {
    const downloadable = (job.rows || []).filter(complete);
    return { job, stats: mixcutJobSummary(job), downloadable,
      approved: downloadable.filter(row => currentVideoReview(row)?.decision === 'approved') };
  });
  const latest = latestMixcutOutputs({ ...mixcut, jobs });
  const latestOutputs = new Map(latest.map(({ row }) => [JSON.stringify([row.variantId || row.sequence || row.id, drawIndexOf(row)]), row]));
  const currentOutputs = [...latestOutputs.values()].filter(complete);
  const completedCount = currentOutputs.length;
  const groupCount = mixcut.count || mixcut.plan?.variants?.length || Math.max(1, ...[...latestOutputs.values()].map(row => row.sequence || 1));
  const expectedCount = groupCount * drawCount;
  const resultGroups = Array.from({ length:groupCount }, (_, index) => ({ id:'group-' + (index + 1), sequence:index + 1 }));
  const currentApprovedCount = currentOutputs.filter(row => currentVideoReview(row)?.decision === 'approved').length;
  const approvedCount = currentApprovedCount;
  const downloadApproved = () => run('download-approved', async () => {
    for (const { job, approved } of batches) if (approved.some(row => [...latestOutputs.values()].includes(row))) await actions.download?.(job.id, approved.filter(row => [...latestOutputs.values()].includes(row)).map(row => row.id));
  });
  const invoke = async (name, ...args) => {
    if (!actions[name]) throw Error('服务暂不可用，请稍后重试。');
    const result = await actions[name](...args);
    if (!result) throw Error('操作未提交，请重试。');
    return result;
  };
  const generateCover = (jobId, rowId, groupLabel, regenerate = false) => {
    const key = jobId + ':' + rowId;
    if (readOnly || coverOperations.current.has(key)) return;
    coverOperations.current.add(key);
    setCoverDialog({ jobId, rowId, groupLabel, generating: true, error: '' });
    return run(jobId + ':' + rowId + ':cover', async () => {
      try {
        const updated = await invoke('cover', jobId, rowId, ...(regenerate ? [{ regenerate: true }] : []));
        const cover = updated.rows?.find(row => row.id === rowId)?.cover;
        if (!cover?.src) throw Error('封面生成失败，请重试。');
        if (mounted.current) setCoverDialog(previous => previous?.jobId === jobId && previous?.rowId === rowId ? { ...previous, generating: false, cover } : previous);
      } catch (failure) {
        if (mounted.current) setCoverDialog(previous => previous?.jobId === jobId && previous?.rowId === rowId ? { ...previous, generating: false, error: failure.message || '封面生成失败，请重试。' } : previous);
      } finally {
        coverOperations.current.delete(key);
      }
    });
  };
  const coverRow = coverDialog && jobs.find(job => job.id === coverDialog.jobId)?.rows?.find(row => row.id === coverDialog.rowId);
  const currentCover = coverDialog && (Object.hasOwn(coverDialog, 'cover') ? coverDialog.cover : coverRow?.cover);
  const coverBusy = coverDialog?.generating || coverDialog?.deleting;
  const deleteCover = () => {
    const { jobId, rowId } = coverDialog, key = jobId + ':' + rowId;
    if (readOnly || coverOperations.current.has(key)) return;
    coverOperations.current.add(key);
    setCoverDialog(previous => ({ ...previous, deleting: true, error: '' }));
    return run(key + ':cover', async () => {
      try {
        await invoke('deleteCover', jobId, rowId);
        if (mounted.current) setCoverDialog(previous => previous?.jobId === jobId && previous?.rowId === rowId ? { ...previous, deleting: false, cover: null } : previous);
      } catch (failure) {
        if (mounted.current) setCoverDialog(previous => previous?.jobId === jobId && previous?.rowId === rowId ? { ...previous, deleting: false, error: failure.message || '封面删除失败，请重试。' } : previous);
      } finally { coverOperations.current.delete(key); }
    });
  };
  const renderResult = (job, row, number) => {
          const index = job.rows.indexOf(row);
          const groupLabel = materialGroupLabel(row.sequence || index + 1) + (row.drawIndex !== undefined ? ' · ' + drawLabel(row.drawIndex) : '');
          const ready = complete(row), key = job.id + ':' + row.id, videoMetadata = metadata[row.result?.src] || row.result || {};
          const generating = !ready && !['failed', 'cancelled'].includes(row.status);
          const review = currentVideoReview(row)?.decision;
          const reviewing = busy[key + ':review'];
          const regenerating = busy[key + ':regenerate'];
          const generatingCover = busy[key + ':cover'];
          const downloading = busy[key + ':download'];
          const downloadLabel = row.cover?.src ? '下载视频及封面' : '下载视频';
          const duration = Number(videoMetadata.duration);
          const hasDuration = Number.isFinite(duration) && duration > 0;
          const { failed, passed, label: checkLabel, tone } = outputCheckState(videoOutputChecks(row), generating);
          const badges = <>
            <span className="oral-output-number" aria-label={'视频编号 ' + number}>{number}</span>
            {!generating && <span className="oral-output-check" data-tone={tone} aria-label={checkLabel}>
              {failed ? <CircleAlert size={13} aria-hidden="true" /> : passed ? <Check size={13} aria-hidden="true" /> : <LoaderCircle size={13} aria-hidden="true" />}{checkLabel}</span>}
          </>;
          return <article className="oral-result mixcut-result" key={row.id} data-state={ready ? 'complete' : generating ? 'generating' : 'error'} aria-busy={generating || undefined} data-variant-id={row.variantId} aria-label={groupLabel + '成片'}>
            <div className="oral-result-body">{generating && <VideoGenerationState label={groupLabel} progress={row.progress} queued={row.status === 'queued'} />}{ready ? <VideoPlayer src={row.result.src} label={groupLabel + '成片'} onMetadata={event => {
              const video = event.currentTarget;
              setMetadata(previous => ({ ...previous, [row.result.src]: { duration: video.duration, width: video.videoWidth, height: video.videoHeight } }));
            }}>{badges}<div className="mixcut-preview-actions"><button type="button" className="dc-secondary mixcut-result-regenerate" aria-label={'重新生成' + groupLabel + '成片'} disabled={readOnly || regenerating || reviewing || generatingCover}
              onClick={() => run(key + ':regenerate', () => invoke('regenerate', job.id, row.id))}>
              {regenerating ? <LoaderCircle size={13} className="dc-spinner" aria-hidden="true" /> : <RefreshCw size={13} aria-hidden="true" />}{regenerating ? '正在提交…' : '重新生成'}</button>
              </div></VideoPlayer> : <div className="oral-video-preview">{badges}{!generating && <div className="oral-preview-placeholder"><CircleAlert size={36} aria-hidden="true" /><span>{row.status === 'cancelled' ? '已取消生成' : '生成未完成'}</span></div>}</div>}
            <div className="oral-generation-details">
              {!ready && !generating && <span className="mixcut-result-status" data-tone="error"><CircleAlert size={13} aria-hidden="true" />{labels[row.status]}</span>}
              {(ready || generating) && <div className="mixcut-result-info" aria-hidden={!ready || undefined}>
                <p className="mixcut-result-meta" data-pending={!ready || undefined}>
                  {hasDuration && <strong>{Math.round(duration)} 秒</strong>}
                  <span>{hasDuration && ' · '}9:16</span>
                  {videoMetadata.width > 0 && videoMetadata.height > 0 && <span> · {videoMetadata.width} × {videoMetadata.height}</span>}
                </p>
                {ready && <div className="mixcut-result-tools">
                  {row.cover?.src ? <button type="button" aria-label={'查看' + groupLabel + '封面'} aria-haspopup="dialog"
                    onClick={() => setCoverDialog({ jobId:job.id, rowId:row.id, groupLabel, generating:false, error:'' })}>
                    <span className="mixcut-cover-frame"><img src={row.cover.src} width="48" height="64" alt="" loading="lazy" /></span>
                    <Maximize size={14} aria-hidden="true" />查看封面
                  </button> : <button type="button" aria-label={'生成' + groupLabel + '封面'} aria-haspopup="dialog" disabled={generatingCover || readOnly || regenerating}
                    onClick={() => generateCover(job.id, row.id, groupLabel)}>
                    <span className="mixcut-cover-frame"><Image size={19} aria-hidden="true" /></span>
                    {generatingCover ? <LoaderCircle size={14} className="dc-spinner" aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />}{generatingCover ? '生成中…' : '生成封面'}
                  </button>}
                  <button type="button" className="mixcut-result-download" aria-label={downloadLabel + '：' + groupLabel} title={downloadLabel} disabled={downloading || busy['download-approved']}
                    onClick={() => run(key + ':download', () => actions.download?.(job.id, [row.id]))}>
                    {downloading ? <LoaderCircle size={14} className="dc-spinner" aria-hidden="true" /> : <Download size={14} aria-hidden="true" />}{downloadLabel}
                  </button>
                </div>}
              </div>}
              {!ready && !generating && <p>{row.status === 'failed' ? '请重新生成此条视频。' : '可返回匹配素材重新发起生成。'}</p>}
              <div className="oral-result-actions dc-output-actions">{ready &&
                <ProductionReviewActions key={row.result.src} label={groupLabel + '成片'} decision={review} reason={row.review?.reason}
                  statusClassName="mixcut-review-status" disabled={readOnly || !actions.review || regenerating} busy={Boolean(reviewing)}
                  onReview={(decision, reason) => run(key + ':review', () => invoke('review', job.id, row.id, decision, reason), true)} />}
                {row.status === 'failed' && <button type="button" className="dc-secondary" aria-label={'重新生成' + groupLabel + '成片'} disabled={readOnly || busy[key]} onClick={() => run(key, () => actions.retry?.(job.id, row.id))}>{busy[key] ? <LoaderCircle size={15} className="dc-spinner" aria-hidden="true" /> : <RefreshCw size={15} aria-hidden="true" />}{busy[key] ? '正在提交…' : '重新生成'}</button>}</div>
              {row.error && <p className="dc-error" role="alert">{issueText(row.error)}</p>}
            </div></div>
          </article>;
  };
  return <>
    <section className="mixcut-output-stage" aria-label="混剪生成与成片预览">
    <div className="oral-result-grid mixcut-result-grid">
        {resultGroups.map((group, groupIndex) => Array.from({ length:drawCount }, (_, index) => {
          const number = groupIndex * drawCount + index + 1;
        const output = latest.find(({ row }) => (row.sequence || 1) === group.sequence && drawIndexOf(row) === index + 1);
        if (output) return renderResult(output.job, output.row, number);
        if (active) {
          const row = { id:'pending-' + group.sequence + '-' + index, sequence:group.sequence, drawIndex:index + 1, status:'queued', progress:0 };
          return renderResult({ id:'pending', rows:[row] }, row, number);
        }
        return <DrawPlaceholder key={'pending-' + index} number={number} metadata label={drawLabel(index + 1)} />;
      }))}
      </div>
    {batches.map(({job,stats}) => <React.Fragment key={job.id}>
      {!stats.active && stats.completed > 0 && stats.completed < stats.total && <p className="dc-error" role="status">部分视频未生成成功，已完成的视频可继续预览与下载。</p>}
      {job.notification?.status === 'failed' && <div className="mixcut-notification"><Bell size={14} /><span>飞书通知发送失败</span><button type="button" className="dc-text-button" disabled={readOnly || busy[job.id + ':notify']} onClick={() => run(job.id + ':notify', () => actions.notify?.(job.id))}>重试通知</button></div>}
    </React.Fragment>)}
    {!active && !jobs.length && <div className="dc-empty" role="status"><Film size={28} aria-hidden="true" /><strong>暂无混剪成片</strong><p>返回匹配素材，确认后开始混剪。</p></div>}
    {error && <p className="dc-error" role="alert"><CircleAlert size={14} />{error}</p>}
    </section>
    {coverDialog && <Modal title="AI 生成封面" className="mixcut-cover-dialog" onClose={() => setCoverDialog(null)}>
      <div className="mixcut-cover-content">
        <div className="mixcut-cover-preview" data-portrait={currentCover?.file === 'cover.png' || undefined} aria-busy={coverDialog.generating || undefined}>
          {coverDialog.generating ? <div className="mixcut-cover-placeholder" role="status" aria-live="polite"><span className="mixcut-cover-state-icon"><LoaderCircle size={28} className="dc-spinner" aria-hidden="true" /></span><strong>AI 自动生成封面中…</strong><span>正在为视频生成封面，请稍候</span></div>
            : currentCover?.src ? <img key={currentCover.src} src={currentCover.src} alt={coverDialog.groupLabel + '视频封面'} />
            : <div className="mixcut-cover-placeholder" role={coverDialog.error ? 'alert' : 'status'}><span className="mixcut-cover-state-icon">{coverDialog.error ? <CircleAlert size={28} aria-hidden="true" /> : <Image size={28} aria-hidden="true" />}</span><strong>{coverDialog.error ? '封面生成失败' : '暂无封面'}</strong><span>{coverDialog.error || '点击右下角按钮，生成新封面'}</span></div>}
          {!coverDialog.generating && currentCover?.src && <button type="button" className="mixcut-cover-delete" aria-label="删除封面" title="删除封面" disabled={readOnly || coverBusy} onClick={deleteCover}>
            {coverDialog.deleting ? <LoaderCircle size={16} className="dc-spinner" aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}</button>}
          <button type="button" className="dc-secondary mixcut-cover-regenerate" disabled={readOnly || coverBusy} onClick={() => generateCover(coverDialog.jobId, coverDialog.rowId, coverDialog.groupLabel, true)}>
            {coverDialog.generating ? <LoaderCircle size={14} className="dc-spinner" aria-hidden="true" /> : <RefreshCw size={14} aria-hidden="true" />}{coverDialog.generating ? '生成中…' : '重新生成'}</button>
        </div>
        {coverDialog.error && currentCover?.src && <p className="dc-error" role="alert">{coverDialog.error}</p>}
      </div>
      <footer className="mixcut-cover-footer">
        <button type="button" className="dc-secondary" onClick={() => setCoverDialog(null)}>取消</button>
        <button type="button" className="dc-primary" disabled={readOnly || coverBusy || !currentCover?.src} onClick={() => setCoverDialog(null)}>确认封面</button>
      </footer>
    </Modal>}
    <DailyActionBar className="dc-progress-bar"><span className="dc-progress-count" aria-live="polite">已生成 {completedCount} / {expectedCount}，审核通过 {currentApprovedCount} 条</span><div className="dc-step-actions"><button type="button" className="dc-secondary" onClick={onPrevious}><ArrowLeft size={18} aria-hidden="true" />上一步</button>
      <button type="button" className="dc-primary" disabled={!approvedCount || !actions.download || busy['download-approved']} onClick={downloadApproved}>{busy['download-approved'] ? <LoaderCircle size={15} className="dc-spinner" aria-hidden="true" /> : <Download size={15} aria-hidden="true" />}{busy['download-approved'] ? '正在打包…' : '下载已通过视频及封面'}</button>
      </div></DailyActionBar>
  </>;
}

export function MixcutProductionWorkbench({ headerTarget, scheduleId, projectId, nodes = [], scripts = [], task = {}, stage = 1, mixcut: savedMixcut = {}, onChange, actions = {}, onEditScript, onGenerateScript, onConfirmScript, onRestoreScript, scriptChanged = false, onStageChange, onScriptNavigationBlocked, readOnly = false, draftStore }) {
  const scope = projectId + ':' + scheduleId + ':' + stage;
  const active = useRef(scope); active.current = scope;
  useEffect(() => { active.current = scope; return () => { active.current = null; }; }, [scope]);
  const [draft, setDraft] = useDailyStageDraft(scope, draftStore);
  const [pendingStart, setPendingStart] = useState(null);
  const [pendingMatch, setPendingMatch] = useState(null);
  const matchCommit = useRef(null);
  useEffect(() => () => { matchCommit.current?.(false); matchCommit.current = null; }, [scope]);
  const draftRef = useRef(draft); draftRef.current = draft;
  const current = useRef(null); current.current = { savedMixcut, nodes, readOnly };
  const reset = useDailyResetConfirmation(scope);
  const mixcut = draft?.scope === scope ? draft.run : savedMixcut;
  const baseline = draft?.scope === scope ? draft.baseline : savedMixcut;
  const changed = mixcutEditSignature(mixcut) !== mixcutEditSignature(baseline) || (stage === 1 && scriptChanged);
  const protectedStage = Boolean(savedMixcut.jobs?.length || (stage === 1 && savedMixcut.plan));
  const running = (savedMixcut.jobs || []).some(job => mixcutJobSummary(job).active > 0);
  const disabled = readOnly || (stage === 3 && running);
  useEffect(() => { setPendingStart(null); }, [scope]);
  const restore = () => { setDraft(null); draftRef.current = null; if (stage === 1) onRestoreScript?.(); };
  const publish = update => { if (!current.current.readOnly) onChange?.(update); };
  const edit = update => {
    if (disabled) return;
    const previous = draftRef.current?.scope === scope ? draftRef.current : { scope, baseline: savedMixcut, run: savedMixcut };
    const next = { ...previous, run: update(previous.run) };
    draftRef.current = next; setDraft(next);
  };
  const candidates = [...(scripts.length ? scripts : productionScriptsForSchedule(nodes, scheduleId))]
    .sort((a, b) => a.production.task.sequence - b.production.task.sequence);
  const primaryScript = candidates.find(script => script.id === mixcut.scriptId) || candidates[0];
  const { busy, error, run } = useActions(projectId + ':' + scheduleId);
  useEffect(() => {
    if (!pendingMatch || pendingMatch.scope !== scope || mixcutEditSignature(savedMixcut) !== pendingMatch.signature) return;
    const savedScripts = new Map(nodes.map(node => [node.id, node]));
    if (!pendingMatch.scripts.every(script => {
      const saved = savedScripts.get(script.id);
      return saved?.content === script.content && saved.production?.revision === script.production.revision &&
        saved.production?.approvedRevision === script.production.approvedRevision;
    })) return;
    const committed = matchCommit.current;
    matchCommit.current = null; setPendingMatch(null); committed?.(true);
  }, [pendingMatch, savedMixcut, nodes, scope]);
  const [viewScript, setViewScript] = useState(null);
  const scriptScope = projectId + ':' + scheduleId;
  const previewScriptId = viewScript?.scope === scriptScope ? viewScript.id : mixcut.previewScriptId;
  useEffect(() => { setViewScript(null); }, [stage, scriptScope]);
  const config = mixcutConfig(projectId, scheduleId, nodes, mixcut);
  const presentation = mixcutPresentation(task, mixcut.presentation, mixcut.flowerText);
  const stateForScript = script => mixcutScriptCopyState(script, mixcut.scriptCopies?.[script?.id], presentation);
  const allowedScripts = creationGroupAccess(candidates, script => stateForScript(script).ready);
  const requestedScript = candidates.find(script => script.id === previewScriptId) || primaryScript;
  const selected = stage === 1 && !readOnly && !busy.next && !allowedScripts.has(requestedScript?.id)
    ? candidates.find(script => script.id === [...allowedScripts].at(-1)) : stage === 1 ? requestedScript : primaryScript;
  const selectedIndex = candidates.indexOf(selected);
  const nextScript = candidates[selectedIndex + 1];
  const scriptTabsId = useId();
  const scriptCopy = mixcut.scriptCopies?.[selected?.id] || {};
  const copyPresentation = mixcutPresentation(task, scriptCopy.presentation || presentation);
  const copyState = stateForScript(selected);
  const completedGroups = candidates.filter(script => stateForScript(script).ready).length;
  const [submitting, setSubmitting] = useState(false);
  const change = (patch, business = true) => {
    if (disabled) return;
    const update = state => {
      const values = typeof patch === 'function' ? patch(state) : patch;
      return business ? updateMixcutConfig(state, values) : { ...state, ...values };
    };
    if (stage < 3 && protectedStage) edit(update); else publish(update);
  };
  const setPresentation = (patch, scriptId) => {
    if (scriptId) {
      change(state => ({ scriptCopies:{ ...state.scriptCopies, [scriptId]:{ ...state.scriptCopies?.[scriptId],
        presentation:{ ...mixcutPresentation(task, state.scriptCopies?.[scriptId]?.presentation || presentation), ...patch } } } }));
      return;
    }
    const next = { ...presentation, ...patch };
    change({ presentation: next, ...(patch.titles && { flowerText: next.titles.filter(Boolean).join('\n') }) });
  };
  const selectScript = id => {
    if (busy.next || busy.regenerate || (!readOnly && !allowedScripts.has(id))) return;
    setViewScript({ scope: scriptScope, id });
    // Switching groups is navigation and must not invalidate a signed material plan.
    publish(state => ({ ...state, previewScriptId: id }));
  };
  const changeCopy = (patch, business = true) => {
    if (!selected) return;
    if (Object.hasOwn(patch, 'targetModel')) { change(patch, business); return; }
    change(state => ({ scriptCopies: { ...state.scriptCopies, [selected.id]: {
      ...state.scriptCopies?.[selected.id], ...(typeof patch === 'function' ? patch(state.scriptCopies?.[selected.id] || {}) : patch),
    } } }), business);
  };
  const setCopyPresentation = patch => changeCopy({ presentation: { ...copyPresentation, ...patch } });
  useEffect(() => {
    if (disabled || !primaryScript || (mixcut.scriptId === primaryScript.id && mixcut.presentation)) return;
    change({ scriptId: primaryScript.id, scriptRevision: primaryScript.production?.revision || 1, presentation,
      flowerText: presentation.titles.filter(Boolean).join('\n'), subtitles: mixcutSubtitles(primaryScript.content || ''), subtitlesSource: 'script' });
  }, [primaryScript?.id, mixcut.scriptId, Boolean(mixcut.presentation), disabled]);
  const requestChange = action => reset.request(protectedStage && changed, stage === 1 ? '文案' : '资产',
    stage === 1 ? '后续素材匹配及已生成的视频' : '已生成的视频及其审核记录', action, restore);
  const matchingOutput = savedMixcut.jobs?.some(job => !savedMixcut.plan?.planToken ||
    job.planToken === savedMixcut.plan.planToken && job.configToken === savedMixcut.plan.configToken);
  const canContinue = !changed && Boolean(stage === 1 ? savedMixcut.plan : matchingOutput);
  const scriptNavigationBlocked = changed || !candidates.length || completedGroups !== candidates.length || Boolean(task.quantity && candidates.length !== Number(task.quantity));
  useEffect(() => {
    if (stage === 1) onScriptNavigationBlocked?.(scriptNavigationBlocked && !(canContinue && savedMixcut.jobs?.length));
  }, [scope, scriptNavigationBlocked, canContinue, Boolean(savedMixcut.jobs?.length), onScriptNavigationBlocked]);
  const next = () => {
    if (disabled || busy.next || busy.regenerate || !copyState.ready || !Number.isSafeInteger(config.count) || config.count < 1 || config.count > 50) return;
    if (nextScript) { selectScript(nextScript.id); return; }
    if (!candidates.length || completedGroups !== candidates.length || (task.quantity && candidates.length !== Number(task.quantity))) return;
    if (canContinue) { onStageChange?.(2); return; }
    requestChange(() => run('next', async () => {
      const operationScope = scope;
      for (const script of candidates) {
        const state = stateForScript(script);
        if (!state.ready) throw Error(materialGroupLabel(script.production.task.sequence) + '：' + state.reason);
      }
      const prepared = await onConfirmScript?.(candidates.length === 1 ? selected.id : candidates.map(script => script.id), { deferCommit: true });
      if (!prepared || active.current !== operationScope || current.current.readOnly) return;
      const local = draftRef.current?.scope === scope ? draftRef.current.run : mixcut;
      const nextRun = draftRef.current?.scope === scope || scriptChanged ? commitMixcutDraft(current.current.savedMixcut, baseline, local, Boolean(savedMixcut.jobs?.length)) : local;
      prepared.commit?.();
      const committed = { ...nextRun, scriptGroupsEnabled: true, sharedMaterials: undefined, count: candidates.length, scriptId: prepared.scriptId || selected.id,
        scriptRevision: prepared.scriptRevision || selected.production?.revision || 1 };
      // Dispatching the confirmation/configuration does not synchronously update
      // the editor-scoped service hook. Wait for its rendered inputs, otherwise
      // plan() compares the result against the old script/config and discards it.
      const rendered = new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          if (matchCommit.current !== settle) return;
          matchCommit.current = null; setPendingMatch(null);
          reject(Error('脚本确认状态尚未保存，请重试匹配素材。'));
        }, 5000);
        const settle = accepted => { clearTimeout(timeout); resolve(accepted); };
        matchCommit.current = settle;
        setPendingMatch({ scope:operationScope, signature:mixcutEditSignature(committed),
          scripts:(prepared.nodes || []).filter(node => node.production?.role === 'script' && candidates.some(script => script.id === node.id)) });
      });
      publish(() => committed);
      setDraft(null); draftRef.current = null;
      if (!await rendered || active.current !== operationScope || current.current.readOnly) return;
      const plan = await actions.plan?.(scheduleId, { ...prepared, nodes:current.current.nodes, run:current.current.savedMixcut, restoreVersions:true });
      if (plan && active.current === operationScope && !current.current.readOnly) onStageChange?.(2);
    }));
  };
  const generate = () => run('start', async () => {
    const operationScope = scope;
    setSubmitting(true); onStageChange?.(3);
    try { const job = await actions.start?.(scheduleId); if (!job && (active.current === operationScope || active.current === projectId + ':' + scheduleId + ':3')) onStageChange?.(2); }
    catch (failure) { if (active.current === operationScope || active.current === projectId + ':' + scheduleId + ':3') onStageChange?.(2); throw failure; }
    finally { setSubmitting(false); }
  });
  // Let the service hook observe the committed configuration before generating.
  useEffect(() => {
    if (!pendingStart || pendingStart.scope !== scope || pendingStart.signature !== mixcutEditSignature(savedMixcut)) return;
    setPendingStart(null); setDraft(null); draftRef.current = null; void generate();
  }, [pendingStart, savedMixcut, scope]);
  const start = () => {
    if (busy.start || pendingStart) return;
    if (canContinue) { onStageChange?.(3); return; }
    if (disabled) return;
    requestChange(() => {
      const local = draftRef.current?.scope === scope ? draftRef.current.run : mixcut;
      if (draftRef.current?.scope !== scope) { void generate(); return; }
      try {
        const nextRun = commitMixcutDraft(current.current.savedMixcut, baseline, local, Boolean(savedMixcut.jobs?.length));
        publish(() => nextRun);
        setPendingStart({ scope, signature: mixcutEditSignature(nextRun) });
      } catch (failure) { void run('start', () => { throw failure; }); }
    });
  };
  const preview = async (command, data) => {
    if (disabled) return;
    const local = draftRef.current?.scope === scope ? draftRef.current.run : mixcut;
    const result = await actions.preview?.(scheduleId, local, command, data);
    if (active.current !== scope || current.current.readOnly) return;
    if (!result) throw Error('素材预览服务暂不可用，请稍后重试。');
    edit(() => result);
    return { ...result.plan, ...(result.uploadedAsset && { uploadedAsset: { ...result.uploadedAsset, assetId: result.uploadedAsset.id } }) };
  };
  const materialActions = stage === 2 && protectedStage ? { ...actions,
    plan: () => preview('plan'), replace: (_id, data) => preview('replace', data), upload: (_id, data) => preview('upload', data),
  } : actions;
  const warning = error || mixcut.serviceError || mixcut.archiveError;
  return <section className={'mixcut-workbench mixcut-stage-' + stage} aria-label="视频混剪工作台" aria-busy={busy.next || busy.start || undefined}>
    {stage === 1 && <>
      {candidates.length > 1 && renderCreationGroupTabs({ groups: candidates.map(script => ({ id: script.id, sequence: script.production.task.sequence })),
        selectedId: selected?.id, onSelect: selectScript, idPrefix: scriptTabsId, label: '脚本组', disabled: busy.next || busy.regenerate, isGroupDisabled: group => !readOnly && !allowedScripts.has(group.id) })}
      {candidates.filter(script => script.id !== selected?.id).map(script => <div key={script.id} role="tabpanel" hidden id={scriptTabsId + '-panel-' + script.id} aria-labelledby={scriptTabsId + '-tab-' + script.id} />)}
      <div className="mixcut-script-group-panel" {...(candidates.length > 1 && { role: 'tabpanel', id: scriptTabsId + '-panel-' + selected?.id, 'aria-labelledby': scriptTabsId + '-tab-' + selected?.id, tabIndex: 0 })}>
      <CopyPage key={selected?.id} headerTarget={headerTarget} selected={selected} task={task} config={config} presentation={copyPresentation} mixcut={{ ...mixcut, ...scriptCopy, flowerConfirmedFor:scriptCopy.flowerConfirmedFor }} change={changeCopy} setPresentation={setCopyPresentation} onEditScript={onEditScript} onGenerateScript={id => { changeCopy({ flowerConfirmedFor:'' }, false); return onGenerateScript?.(id); }} nextScript={nextScript} onNext={next} onPrevious={() => onStageChange?.(0)} canContinue={canContinue} copyState={copyState} completedGroups={completedGroups} totalGroups={task.quantity || candidates.length} readOnly={disabled} busy={busy} run={run} error={warning} /></div></>}
    {stage === 2 && <MaterialPage plan={mixcut.plan} scripts={candidates} scriptBody={selected?.content || ''} presentation={presentation} config={config} mixcut={mixcut} change={change} setPresentation={setPresentation} actions={materialActions} scheduleId={scheduleId} readOnly={disabled} run={run} busy={{ ...busy, start: busy.start || Boolean(pendingStart) }} error={warning} onPrevious={() => onStageChange?.(1)} onStart={start} canContinue={canContinue} />}
    {stage === 3 && <OutputPage drawCount={taskDrawCount(nodes, scheduleId)} headerTarget={headerTarget} jobs={mixcut.jobs || []} mixcut={mixcut} presentation={presentation} change={change} readOnly={readOnly} actions={actions} run={run} busy={busy} error={warning} onPrevious={() => onStageChange?.(2)} submitting={submitting} />}
    {reset.dialog}
  </section>;
}
