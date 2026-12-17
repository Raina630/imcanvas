import { fillExample, promptExamples } from './im-canvas-prompt-examples.js';
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LoaderCircle, Pencil, X } from 'lucide-react';
import { AssetMentionInput, AssetMentionText } from './im-canvas-asset-mentions.jsx';
import { ConnectedPreviews, ConnectedThumbnail } from './im-canvas-connected-previews.jsx';
import { NodeReferenceChips } from './im-canvas-node-references.jsx';
import CanvasSelect from './im-canvas-select.jsx';
import { buildStoryboard, resolveStoryboardForm, resolveStoryboardPlan, storyboardDurations } from './im-canvas-storyboard.js';

const modes = [
  { value: 'auto', label: 'AI 生成', icon: 'ai' },
  { value: 'script', label: '我的脚本', icon: 'script' }
];
const modelOptions = [
  { value: '', label: '跟随全局默认' },
  { value: 'doubao-seed-2-1-pro', label: 'doubao-seed-2-1-pro' },
  { value: 'GVLM 3.1', label: 'GVLM 3.1' }
];
const assetTypes = { character: '人物', scene: '场景', prop: '道具' };
const stopEvent = event => event.stopPropagation();

const storyIcons = 'assets/storyboard-node/';
const sharedIcons = 'assets/video-node/';

function ExpandButton({ disabled, expanded, hasPreviousExpansion, onExpand }) {
  return <button type="button" className="im-story-button im-story-expand" disabled={disabled || expanded} onClick={onExpand}>
    <img src={storyIcons + 'expand-group.svg'} alt="" />{expanded ? '已展开到画布' : hasPreviousExpansion ? '展开新版本' : '展开到画布'}
  </button>;
}

export function StoryboardCard({ node }) {
  const plan = useMemo(() => resolveStoryboardPlan(node), [node.storyboardPlan, node.storyboardForm]);
  if (!plan || node.storyboardPending) return <div className="im-story-card is-empty">
    <img src={storyIcons + 'placeholder.svg'} alt="" />
    {node.storyboardPending && <p className="im-story-card-status" role="status"><LoaderCircle size={12} className="canvas-compose-spinner" />解析中…</p>}
  </div>;
  return <div className="im-story-card">
    <h3>《{plan.title}》</h3>
    <p className="im-story-card-style">{plan.style}</p>
    {plan.assets.length > 0 && <section>
      <h4>资产配置</h4>
      <ul className="im-story-card-assets">{plan.assets.map(asset => <li key={asset.id}>
        <span className="im-story-asset-badge" data-type={asset.type}>{assetTypes[asset.type] || '参考'}</span>{asset.name}
      </li>)}</ul>
    </section>}
    {plan.sections.map(section => {
      const shots = plan.shots.filter(shot => shot.segment === section.number);
      return <section key={section.number}>
        <h4>第{section.number}段 · {section.title}<small>{shots.length}镜</small></h4>
        {section.summary && <p>{section.summary}</p>}
        {shots.map(shot => <p key={shot.number}>镜头 {shot.number}：{shot.description}</p>)}
      </section>;
    })}
  </div>;
}

function StoryDialog({ title, onClose, children, floating = false, anchor }) {
  const dialog = useRef(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    element.showModal();
    if (floating && anchor) {
      const position = () => {
        const anchorRect = anchor.getBoundingClientRect();
        const width = element.offsetWidth;
        const height = element.offsetHeight;
        const gap = 8;
        const left = Math.max(12, Math.min(anchorRect.right - width, window.innerWidth - width - 12));
        const above = anchorRect.top - height - gap;
        const below = anchorRect.bottom + gap;
        const top = above >= 12 || below + height > window.innerHeight - 12 ? Math.max(12, above) : below;
        element.style.left = `${left}px`;
        element.style.top = `${Math.min(top, window.innerHeight - height - 12)}px`;
        element.style.bottom = 'auto';
      };
      position();
      window.addEventListener('resize', position);
      window.addEventListener('scroll', position, true);
      const observer = new ResizeObserver(position);
      observer.observe(element);
      return () => { observer.disconnect(); window.removeEventListener('resize', position); window.removeEventListener('scroll', position, true); element.close(); };
    }
    return () => element.close();
  }, [floating, anchor]);
  return <dialog ref={dialog} className={'im-story-dialog' + (floating ? ' im-story-settings-dialog' : '')} aria-label={title} data-camera-ignore=""
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (floating && event.target === event.currentTarget) onClose(); }}
    onPointerDown={event => { if (!(floating && event.target === event.currentTarget)) stopEvent(event); }} onKeyDown={stopEvent}>
    <header className="im-story-bar"><h2>{title}</h2><button type="button" className="im-story-close" aria-label={'关闭' + title}
      onClick={onClose}><X size={16} aria-hidden="true" /></button></header>
    <div className="im-story-content">{children}</div>
  </dialog>;
}

function StoryField({ label, optional, children }) {
  return <label className="im-story-field">
    <span>{label}{optional && <small>（可选）</small>}</span>{children}
  </label>;
}

function AssetRow({ asset, uploading, onSource, onFile }) {
  const fileInput = useRef(null);
  const uploaded = asset.source === 'upload' && asset.media;
  return <li className="im-story-asset-row">
    <span className="im-story-asset-badge" data-type={asset.type}>{assetTypes[asset.type] || '参考'}</span>
    <div className="im-story-asset-name"><strong>{asset.name}</strong>
      {uploaded && <small title={asset.media.name}>{asset.media.name}</small>}
    </div>
    {uploaded && <ConnectedThumbnail compact item={{ type: 'image', media: asset.media, name: asset.media.name }} />}
    <div className="im-story-asset-source im-story-switch" role="group" aria-label={asset.name + '的参考图来源'}>
      <button type="button" aria-pressed={!uploaded} disabled={Boolean(uploading)} onClick={() => {
        if (uploaded) onSource(asset.id, { source: 'ai' });
      }}>AI 生成</button>
      <button type="button" aria-pressed={Boolean(uploaded)} disabled={Boolean(uploading)}
        title={uploaded ? '更换参考图' : asset.media ? '使用已上传的参考图' : '上传参考图'}
        onClick={() => {
          if (asset.media && !uploaded) onSource(asset.id, { source: 'upload' });
          else fileInput.current?.click();
        }}>{uploading === asset.id ? '上传中…' : '我上传'}</button>
    </div>
    <input ref={fileInput} type="file" accept="image/*" hidden aria-label={'上传' + asset.name + '的参考图'}
      onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onFile(asset.id, file); }} />
  </li>;
}

function ShotRow({ shot, assets, modelCodes, editing, onEdit, onChange }) {
  if (editing) return <li className="im-story-shot-edit">
    <div><strong>镜头 {shot.number}</strong><small>{shot.start}–{shot.end} 秒</small>
      <button type="button" className="im-story-text-button" onClick={() => onEdit(null)}>完成</button></div>
    <input type="text" aria-label={'镜头' + shot.number + '标题'} value={shot.title || ''} onChange={event => onChange(shot.number, { title: event.target.value })} />
    <AssetMentionInput autoFocus aria-label={'镜头' + shot.number + '画面描述'} value={shot.description} mentions={shot.descriptionMentions}
      assets={assets} modelCodes={modelCodes} rows={2} onChange={(description, descriptionMentions) => onChange(shot.number, { description, descriptionMentions })} />
  </li>;
  return <li><button type="button" className="im-story-shot" aria-label={'编辑镜头' + shot.number} title={'编辑镜头' + shot.number}
    onClick={() => onEdit(shot.number)}><span>镜头{shot.number}：</span><span><AssetMentionText value={shot.description} mentions={shot.descriptionMentions} assets={assets} /></span>
    <Pencil size={11} aria-hidden="true" /></button></li>;
}

function PlanPreview({ plan, assets, modelCodes, uploading, onSource, onFile, onShotChange }) {
  const [editing, setEditing] = useState(null);
  return <div className="im-story-plan" aria-label="分镜方案">
    <header className="im-story-plan-heading"><h3>《{plan.title}》</h3><p>{plan.style}</p></header>
    {plan.assets.length > 0 && <section className="im-story-plan-block">
      <h4>资产配置 <small>为每项资产生成提示词或上传参考图</small></h4>
      <ul className="im-story-assets">{plan.assets.map(asset => <AssetRow key={asset.id} {...{ asset, uploading, onSource, onFile }} />)}</ul>
    </section>}
    {plan.sections.map(section => {
      const shots = plan.shots.filter(shot => shot.segment === section.number);
      return <section className="im-story-plan-block" key={section.number}>
        <header className="im-story-section-heading"><h4>第{section.number}段 · {section.title}</h4>
          <span>{shots.length} 镜</span>{section.summary && <p>{section.summary}</p>}</header>
        <ol className="im-story-shots">{shots.map(shot => <ShotRow key={shot.number} {...{ shot, assets, modelCodes }}
          editing={editing === shot.number} onEdit={setEditing} onChange={onShotChange} />)}</ol>
      </section>;
    })}
  </div>;
}

export function StoryboardEditor({ node, onPatch, onClose, onExpand, expanded, hasPreviousExpansion, modelCodes,
  assets, connections, projectId, onUpload, onStartStoryboard, onMatchAssets, matchingAssets, publicFiles, showDetails, onCloseDetails, generating: agentGenerating }) {
  const form = resolveStoryboardForm(node.storyboardForm);
  const plan = useMemo(() => resolveStoryboardPlan(node), [node.storyboardPlan, node.storyboardForm]);
  const visiblePlan = plan?.mode === form.mode ? plan : null;
  const scriptMode = form.mode === 'script';
  const generating = agentGenerating || Boolean(node.storyboardPending);
  const [error, setError] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(null);
  const promptField = useRef(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsTrigger = useRef(null);
  const textKey = scriptMode ? 'script' : 'idea';
  const mentionKey = scriptMode ? 'scriptMentions' : 'ideaMentions';
  const duration = storyboardDurations.find(item => item.seconds === form.duration);
  const planLength = visiblePlan?.duration === form.duration ? visiblePlan : null;
  const canGenerate = Boolean(form[textKey].trim()) && !generating && !uploading;

  function updateField(key, value, mentions) {
    setError('');
    onPatch(node.id, current => {
      const previous = resolveStoryboardForm(current.storyboardForm);
      const mentionsKey = key === 'idea' ? 'ideaMentions' : key === 'script' ? 'scriptMentions' : null;
      return { storyboardForm: { ...previous, [key]: value, ...(mentionsKey && { [mentionsKey]: mentions || [] }) } };
    });
  }
  function textFieldProps(key) {
    return { value: form[key],
      onClick: event => !node.locked && fillExample(event, form[key], promptExamples[key], value => updateField(key, value)),
      onChange: event => updateField(key, event.target.value) };
  }
  function generatePlan() {
    if (generating || uploading) return;
    if (!buildStoryboard(form)) {
      setError(scriptMode ? '请填写至少一个镜头的画面描述。' : '请填写故事创意。');
      promptField.current?.focus();
      return;
    }
    setError('');
    setUploadError('');
    onStartStoryboard(node.id, form);
  }
  function updatePlan(update) {
    onPatch(node.id, current => {
      const latest = resolveStoryboardPlan(current);
      if (!latest) return {};
      const next = update(latest);
      return next ? { storyboardPlan: resolveStoryboardPlan({ ...current, storyboardPlan: next }) } : {};
    });
  }
  function updateShot(number, patch) {
    updatePlan(latest => ({ ...latest, shots: latest.shots.map(shot => shot.number === number ? { ...shot, ...patch } : shot) }));
  }
  function updateAsset(id, patch, original) {
    updatePlan(latest => {
      const asset = latest.assets.find(asset => asset.id === id);
      if (!asset || (original && (asset.name !== original.name || asset.prompt !== original.prompt))) return null;
      return { ...latest, assets: latest.assets.map(item => item.id === id ? { ...item, ...patch } : item) };
    });
  }
  async function uploadAsset(id, file) {
    if (!file.type.startsWith('image/')) { setUploadError('请选择图片文件。'); return; }
    const original = plan.assets.find(asset => asset.id === id);
    setUploading(id);
    setUploadError('');
    try {
      const ids = await onUpload([file]);
      if (!ids?.[0]) { setUploadError('参考图保存失败，请重试。'); return; }
      updateAsset(id, { source: 'upload', media: { source: 'project', projectId, id: ids[0], name: file.name } }, original);
    } catch {
      setUploadError('参考图保存失败，请重试。');
    } finally { setUploading(null); }
  }

  return <section className={'canvas-node-prompt im-story-editor' + (scriptMode ? ' is-script' : '')}
    aria-label="分镜故事板编辑面板" data-camera-ignore="" onPointerDown={stopEvent} onDoubleClick={stopEvent} onKeyDown={event => {
      event.stopPropagation();
      if (event.key === 'Escape' && !event.defaultPrevented && !event.nativeEvent.isComposing) onClose();
    }}>
    <div className="im-story-composer-top">
      <div className="im-story-modes im-story-switch" role="group" aria-label="分镜模式">
        {modes.map(({ value, label, icon }) => <button type="button" key={value} aria-pressed={form.mode === value}
          onClick={() => updateField('mode', value)}><img src={storyIcons + icon + (form.mode === value ? '-active.svg' : '-idle.svg')} alt="" />{label}</button>)}
      </div>
      <button type="button" className="canvas-text-tool im-story-match" aria-busy={matchingAssets} disabled={matchingAssets} onClick={onMatchAssets}>
        {matchingAssets ? <LoaderCircle className="canvas-compose-spinner" size={14} aria-hidden="true" /> : <img src={sharedIcons + 'match-assets.svg'} alt="" />}
        {matchingAssets ? '匹配中…' : '匹配素材'}
      </button>
    </div>
    <div className="im-story-composer-input">
      <div className="canvas-prompt-thumbnails">
        <ConnectedPreviews {...connections} inputRef={promptField} />
        <NodeReferenceChips node={node} connectedItems={connections.items} previewItems={assets} publicFiles={publicFiles}
          thumbnailOnly mentions={form[mentionKey]} />
      </div>
      <AssetMentionInput inputRef={promptField} className="im-story-prompt" required aria-label={scriptMode ? '分镜脚本' : '故事创意'}
        placeholder={scriptMode
          ? '必填，请粘贴分镜脚本，一镜一段，可包含景别、运镜、画面内容和对白。例如：\n镜头1 中景 推进 少女站在霓虹街口回头，神情警觉\n镜头2 特写 固定 她手中的数据卡闪烁红光'
          : '必填，请描述故事的主角、场景和事件，例如：数字少女图零零在霓虹城市的地下数据市场，第一次发现自己的身份代码被人篡改'}
        clickExample={!node.locked && promptExamples[textKey]} value={form[textKey]} mentions={form[mentionKey]} assets={assets} modelCodes={modelCodes}
        onChange={(value, mentions) => updateField(textKey, value, mentions)} />
    </div>
    <div className="im-story-fields">
      {!scriptMode && <input aria-label="题材类型" {...textFieldProps('genre')} placeholder="题材类型，赛博朋克/古风武侠/都市现实…" />}
      <input aria-label="风格基调" {...textFieldProps('tone')} placeholder={scriptMode
        ? '风格基调，例如：赛博朋克霓虹/王家卫色调/古风水墨…' : '风格基调，轻松/严肃/独立电影感…'} />
    </div>
    <div className="im-story-actions">
      <CanvasSelect ariaLabel="解析用文本模型" className="im-story-model" placement="above" menuWidth={220}
        icon={<img src={sharedIcons + 'model.svg'} alt="" />} chevron={<img src={sharedIcons + 'chevron.svg'} alt="" />}
        options={modelOptions} value={form.model} onChange={value => updateField('model', value)} />
      {!scriptMode && <button ref={settingsTrigger} type="button" className="im-story-settings-trigger" aria-haspopup="dialog" aria-expanded={settingsOpen}
        aria-label="分镜设置" onClick={() => setSettingsOpen(true)}>
          <img src={sharedIcons + 'sliders.svg'} alt="" />
          {form.duration}s · {planLength?.shots.length ?? duration.shots}镜 · {planLength?.segmentCount ?? duration.segments}段
        </button>}
      <div className="im-story-action-buttons">
        <button type="button" className="im-story-button im-story-generate" aria-busy={generating} disabled={!canGenerate}
          onClick={generatePlan}>{generating ? <LoaderCircle size={17} className="canvas-compose-spinner" aria-hidden="true" /> : <img src={sharedIcons + 'generate.svg'} alt="" />}
          {generating ? '解析中…' : visiblePlan ? '重新解析' : scriptMode ? '解析镜头与资产' : '生成分镜方案'}</button>
        {visiblePlan && <ExpandButton disabled={generating || Boolean(uploading)} {...{ expanded, hasPreviousExpansion, onExpand }} />}
      </div>
    </div>
    {error && <p className="im-story-error" role="alert">{error}</p>}
    {generating && <span className="im-story-sr-only" role="status">正在拆解镜头与参考图提示词。</span>}
    {settingsOpen && <StoryDialog floating anchor={settingsTrigger.current} title="分镜设置" onClose={() => setSettingsOpen(false)}>
      <fieldset className="im-story-duration"><legend>目标时长</legend>
        <div className="im-story-switch">{storyboardDurations.map(({ seconds, shots, segments }) =>
          <button type="button" key={seconds} aria-pressed={form.duration === seconds} onClick={() => updateField('duration', seconds)}>
            {seconds === 120 ? '2分钟' : seconds + '秒'} · {shots}镜 · {segments}段
          </button>)}</div>
      </fieldset>
      {!scriptMode && <>
        <StoryField label="核心人物" optional><textarea rows={2} {...textFieldProps('characters')} placeholder="主角、关键道具或标志性服装" /></StoryField>
        <StoryField label="补充要求" optional><input {...textFieldProps('requirements')} placeholder="例如：结尾留悬念 / 不出现对白" /></StoryField>
      </>}
    </StoryDialog>}
    {showDetails && plan && <StoryDialog title="分镜方案与资产配置" onClose={onCloseDetails}>
      {uploadError && <p className="im-story-error" role="alert">{uploadError}</p>}
      <PlanPreview plan={plan} {...{ assets, modelCodes, uploading }} onSource={updateAsset} onFile={uploadAsset} onShotChange={updateShot} />
    </StoryDialog>}
  </section>;
}
