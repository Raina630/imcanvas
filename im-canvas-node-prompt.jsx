import { promptExamples } from './im-canvas-prompt-examples.js';
import React, { useRef } from 'react';
import { ArrowUp, BookOpen, LoaderCircle, Maximize2, Sparkles, X, Zap } from 'lucide-react';
import { NodeReferenceChips, NodeReferences } from './im-canvas-node-references.jsx';
import { ConnectedPreviews } from './im-canvas-connected-previews.jsx';
import { AssetMentionInput } from './im-canvas-asset-mentions.jsx';
import { assetMentionKey, removeAssetMentions, validMentions } from './im-canvas-asset-mentions.js';
import { NodeSettings, resolveNodeSettings } from './im-canvas-node-settings.jsx';
import { AudioNodeIcon } from './im-canvas-audio-node.jsx';
import { audioPromptLimit, draftFromNode, generationQuantity, nodePromptMentions, promptValue, videoInputHint, withConnectedInputs } from './im-canvas-generation-draft.js';

const placeholders = {
  图片: '描述图片内容，输入@引用素材',
  视频: '描述视频内容，输入@引用素材',
  音频: '描述音频内容，输入@引用素材'
};
const stopEvent = event => event.stopPropagation();

export function PromptTools({ onLibrary, active, optimize, libraryIcon = 'assets/asset-picker/4582c.svg', optimizeIcon = 'assets/asset-picker/a1bd7.svg' }) {
  return <>
    <button type="button" className="canvas-text-tool" aria-label="打开提示词库" title="提示词库" aria-expanded={active}
      data-canvas-panel-trigger="prompt-library" onClick={event => onLibrary?.('prompt-library', event.currentTarget)}><img src={libraryIcon} alt="" width="14" height="14" />提示词库</button>
    <button type="button" className="canvas-text-tool" onClick={optimize}><img src={optimizeIcon} alt="" width="14" height="14" />优化提示词</button>
  </>;
}

export function NodeSendButton({ kind, canGenerate, generating, onClick, disabledHint, iconOnly = true, className = '', icon }) {
  const hint = generating ? '正在生成预览' : disabledHint || (canGenerate ? '模拟生成预览' : '请先添加创作内容');
  return <button type="button" className={'canvas-compose-submit' + (iconOnly ? ' is-icon-only' : '') + (className ? ' ' + className : '')} aria-label={generating ? '生成中' : '生成' + kind}
    aria-busy={generating} aria-description={hint} title={hint} disabled={generating || !canGenerate} onClick={onClick}>
    {generating ? <LoaderCircle className="canvas-compose-spinner" size={iconOnly ? 17 : 15} aria-hidden="true" />
      : icon ?? <Zap size={iconOnly ? 17 : 15} fill="currentColor" aria-hidden="true" />}
    {!iconOnly && <span>{generating ? '生成中' : '生成'}</span>}
    {kind === '音频' && !iconOnly && !generating && <ArrowUp size={14} aria-hidden="true" />}
  </button>;
}

export function ConnectedNodePrompt({ node, assets, connections, onPatch }) {
  const field = useRef(null);
  return <section className="canvas-node-prompt" aria-label={node.kind + '创作面板'} onKeyDown={stopEvent}>
    <div className="canvas-node-prompt-input">
    <ConnectedPreviews {...connections} inputRef={field} />
    <AssetMentionInput inputRef={field} assets={assets} rows={3} aria-label={node.kind + '提示词'} placeholder="输入提示词…"
      value={promptValue(node)} mentions={node.promptMentions} onChange={(content, promptMentions) => onPatch(node.id, { content, promptMentions })} />
    </div>
  </section>;
}

export function NodePromptEditor({ node, projectId, projects, publicFiles, assets, connections, onUpload, onAttachMedia, onPatch, onGenerate, generating, onOpenLibrary, activeLibrary, onMatchAssets, matchingAssets }) {
  const expanded = useRef(null);
  const field = useRef(null);
  const expandedField = useRef(null);
  const audio = node.kind === '音频';
  const image = node.kind === '图片';
  const storyboardImage = image && Boolean(node.storyboardRole);
  const video = node.kind === '视频';
  const human = Boolean(node.humanRole);
  const label = node.kind + '提示词';
  const prompt = promptValue(node);
  const quantity = generationQuantity(node);
  const inputNode = withConnectedInputs(node, connections.items);
  const settings = resolveNodeSettings(node.kind, node.creationSettings, inputNode);
  const draft = draftFromNode(inputNode, settings);
  const mentions = validMentions(prompt, nodePromptMentions(node));
  const length = audio ? Array.from(prompt).length : 0;
  const tooLong = audio && length > audioPromptLimit;
  const hint = tooLong ? '请将音频提示词缩短至 2000 字以内' : node.kind === '视频' ? videoInputHint(settings.referenceMode, prompt, [...(inputNode.references || []), ...mentions.filter(ref => ref.source !== 'canvas-node')], node.media) : '';
  const updateSettings = changes => onPatch(node.id, {
    creationSettings: resolveNodeSettings(node.kind, changes, node)
  });
  function optimizePrompt() {
    if (!prompt.trim()) { field.current?.focus(); return; }
    const instruction = audio ? '保持咬字清晰，标明语气、停顿和语速。' : node.kind === '视频'
      ? '明确主体动作、镜头运动、节奏以及场景光线。' : '保持主体辨识度，明确构图、环境光线与材质细节。';
    if (!prompt.endsWith(instruction)) onPatch(node.id, { content:prompt.trimEnd() + '\n\n' + instruction });
    field.current?.focus();
  }
  const fieldProps = { clickExample: node.locked ? undefined : promptExamples[node.kind], assets, mentions, value: prompt, placeholder: placeholders[node.kind], referenceThumbnails:true,
    onChange: (content, promptMentions) => onPatch(node.id, { content, promptMentions }) };

  function removeMention(item) {
    onPatch(node.id, current => {
      const next = removeAssetMentions(promptValue(current), nodePromptMentions(current), item);
      return { content:next.prompt, promptMentions:next.mentions,
        references:current.references?.filter(ref => assetMentionKey(ref) !== assetMentionKey(item)) };
    });
  }

  function chooseVoice() {
    window.IMCanvasVoiceLibrary.open(additions => onPatch(node.id, current => ({
      content: [promptValue(current).trimEnd(), additions].filter(Boolean).join('。')
    })));
  }
  // Image references enter the generation draft as soon as their upstream image is available.
  const previewItems = storyboardImage ? connections.items.filter(item => item.available) : connections.items;
  return <section className={'canvas-node-prompt canvas-generation-panel' + (image ? ' canvas-image-prompt' : video ? ' canvas-video-prompt' : audio ? ' im-audio-prompt' : '')} aria-label={node.kind + '创作面板'} data-camera-ignore="" data-human-prompt={human || undefined}
    onPointerDown={stopEvent} onDoubleClick={stopEvent} onKeyDown={stopEvent}>
    <div className="canvas-compose-top">
      <NodeReferences node={node} connectedItems={connections.items} projectId={projectId} projects={projects} publicFiles={publicFiles}
        previewItems={assets} onUpload={onUpload} onOpenLibrary={onOpenLibrary} activeLibrary={activeLibrary}
        onMatchAssets={onMatchAssets} matchingAssets={matchingAssets}
        {...(image && { addLabel:'匹配素材', addIcon:<img src="assets/image-node/match.svg" alt="" /> })}
        {...(video && { addLabel:'匹配素材', addIcon:<img src="assets/video-node/match-assets.svg" alt="" /> })}
        {...(audio && { addLabel:'匹配素材', addIcon:<AudioNodeIcon name="match-assets" /> })}
        onChange={references => onPatch(node.id, { references })} showChips={false}>
        {!audio && <NodeSettings kind={node.kind} value={settings} styleOnly imageLayout={image} onChange={updateSettings} />}
        {image && <label className="canvas-text-tool canvas-template-select">
          <img src="assets/image-node/template.svg" alt="" />模板
          <select aria-label="图片模板" value="" onChange={event => {
            const template = globalThis.IMPromptCatalog?.find(item => item.id === event.target.value);
            if (template) onPatch(node.id, { content:template.text, promptMentions:[] });
          }}><option value="">选择模板</option>{(globalThis.IMPromptCatalog || []).filter(item => item.image).map(item =>
            <option key={item.id} value={item.id}>{item.title}</option>)}</select>
        </label>}
        <PromptTools onLibrary={onOpenLibrary} active={activeLibrary === 'prompt-library'} optimize={optimizePrompt}
          {...(image && { libraryIcon:'assets/image-node/prompt-library.svg', optimizeIcon:'assets/image-node/optimize-prompt.svg' })}
          {...(video && { libraryIcon:'assets/video-node/prompt-library.svg', optimizeIcon:'assets/video-node/optimize-prompt.svg' })}
          {...(audio && { libraryIcon:'assets/audio-node/prompt-library.svg', optimizeIcon:'assets/audio-node/optimize-prompt.svg' })} />
      </NodeReferences>
      {storyboardImage && <button type="button" className="canvas-compose-icon canvas-compose-expand" aria-label={'展开' + label} title="展开编辑" onClick={() => {
        expanded.current.showModal();
        expandedField.current.focus();
      }}><Maximize2 size={15} /></button>}
    </div>
    <div className="canvas-prompt-thumbnails">
      <ConnectedPreviews {...connections} items={previewItems} inputRef={field} referenceTiles />
      <NodeReferenceChips node={node} connectedItems={connections.items} previewItems={assets} publicFiles={publicFiles}
        thumbnailOnly mentions={mentions} onRemoveMention={removeMention}
        onChange={references => onPatch(node.id, { references })} />
    </div>
    <AssetMentionInput {...fieldProps} inputRef={field} aria-invalid={tooLong || undefined} aria-label={node.title ? node.title + ' · ' + label : label} rows={3} />
    <div className="canvas-compose-footer">
      <NodeSettings kind={node.kind} value={settings} onChange={updateSettings} onChooseVoice={chooseVoice} quantity={quantity} imageLayout={image}
        onQuantityChange={generationQuantity => onPatch(node.id, { generationQuantity })} />
      <div className="canvas-compose-actions">
        <NodeSendButton kind={node.kind} canGenerate={Boolean(draft?.estimatedCredits)} generating={generating} disabledHint={hint}
          icon={audio ? <AudioNodeIcon name="generate" /> : video ? <img src="assets/video-node/generate.svg" alt="" /> : image ? <img src="assets/text-node/generate.svg" alt="" /> : undefined}
          onClick={() => { if (draft) onGenerate(node.id, draft); }} />
      </div>
    </div>
    {hint && (tooLong || (node.kind === '视频' && settings.referenceMode !== '文生视频')) && <p className="im-setting-note" role="status">{hint}</p>}
    {storyboardImage && <dialog ref={expanded} className="canvas-audio-prompt-dialog im-story-image-dialog" aria-label={'编辑' + label}>
      <div className="canvas-node-prompt-heading"><strong>{node.title || label}</strong>
        <button type="button" className="canvas-compose-icon" aria-label={'关闭' + label + '编辑'} onClick={() => expanded.current.close()}><X size={17} /></button>
      </div>
      <div className="canvas-node-prompt-input">
      <ConnectedPreviews {...connections} items={previewItems} inputRef={expandedField} showNames />
      <NodeReferenceChips node={node} connectedItems={connections.items} previewItems={assets} publicFiles={publicFiles}
        mentions={mentions} onRemoveMention={removeMention}
        onChange={references => onPatch(node.id, { references })} />
      <AssetMentionInput {...fieldProps} inputRef={expandedField} rows={8} aria-label={'完整' + label} aria-invalid={tooLong || undefined} />
      </div>
    </dialog>}
  </section>;
}
