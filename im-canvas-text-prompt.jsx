import { promptExamples } from './im-canvas-prompt-examples.js';
import React, { useRef } from 'react';
import { draftFromNode, withConnectedInputs } from './im-canvas-generation-draft.js';
import { AssetMentionInput, validMentions } from './im-canvas-asset-mentions.jsx';
import { assetMentionKey, removeAssetMentions } from './im-canvas-asset-mentions.js';
import { NodeReferenceChips, NodeReferences } from './im-canvas-node-references.jsx';
import { ConnectedPreviews } from './im-canvas-connected-previews.jsx';
import { NodeSendButton, PromptTools } from './im-canvas-node-prompt.jsx';
import { resolveNodeSettings, textSettings } from './im-canvas-node-settings.jsx';
import CanvasSelect from './im-canvas-select.jsx';

const placeholder = '写下你想讲的故事、场景或角色设定，输入@引用素材';
const [defaultModel, ...otherModels] = textSettings.model.options;
const modelOptions = [...otherModels.filter(model => model.startsWith('Seedance')), defaultModel,
  ...otherModels.filter(model => !model.startsWith('Seedance'))].map(value => ({
  value, label: value, triggerLabel: value.replace(/^Seedance /, 'Seedance-'),
}));
const iconDirectory = 'assets/text-node/';

export function TextPromptEditor({ node, onPatch, onGenerate, generating, assets, connections, onOpenLibrary, activeLibrary, onMatchAssets, matchingAssets, onNotify }) {
  const field = useRef(null);
  const prompt = node.textPrompt || '';
  const settings = resolveNodeSettings('文本', node.creationSettings);
  const inputNode = withConnectedInputs(node, connections.items);
  const draft = draftFromNode(inputNode, settings);
  const mentions = validMentions(prompt, node.promptMentions);

  function editPrompt(textPrompt, promptMentions = node.promptMentions) {
    onPatch(node.id, { textPrompt, promptMentions });
  }
  function removeMention(item) {
    onPatch(node.id, current => {
      const next = removeAssetMentions(current.textPrompt || '', current.promptMentions, item);
      return { textPrompt:next.prompt, promptMentions:next.mentions,
        references:current.references?.filter(ref => assetMentionKey(ref) !== assetMentionKey(item)) };
    });
  }
  function generate() {
    if (draft) onGenerate(node.id, draft);
  }
  function optimizePrompt() {
    if (!prompt.trim()) {
      onNotify?.('先写下创意，再补充画面表达要点');
      field.current?.focus();
      return;
    }
    const note = '请保留原意，并补足主体细节、动作与情绪、场景氛围、镜头构图和光线风格。';
    if (prompt.includes(note)) {
      onNotify?.('提示词已包含画面表达要点，可继续编辑');
      return;
    }
    editPrompt(prompt.trimEnd() + '\n\n' + note);
    onNotify?.('已补充画面表达要点，可继续编辑');
  }
  return <section className="canvas-node-prompt canvas-generation-panel canvas-text-prompt" aria-label="文本创作面板" data-camera-ignore=""
    onKeyDown={event => event.stopPropagation()}>
    <div className="canvas-text-prompt-tools">
      <div className="canvas-text-prompt-quick-tools">
        <PromptTools onLibrary={onOpenLibrary} active={activeLibrary === 'prompt-library'} optimize={optimizePrompt}
          libraryIcon={iconDirectory + 'prompt-library.svg'} optimizeIcon={iconDirectory + 'optimize-prompt.svg'} />
      </div>
      <NodeReferences node={node} connectedItems={connections.items} previewItems={assets}
        onMatchAssets={onMatchAssets} matchingAssets={matchingAssets}
        addLabel="匹配素材" addIcon={<img src={iconDirectory + 'match-assets.svg'} width="14" height="14" alt="" />}
        className="canvas-text-refs" showChips={false}
        onChange={references => onPatch(node.id, { references })} />
    </div>
    <div className="canvas-prompt-thumbnails">
      <NodeReferenceChips node={node} connectedItems={connections.items} previewItems={assets}
        thumbnailOnly mentions={mentions} onRemoveMention={removeMention} onChange={references => onPatch(node.id, { references })} />
      <ConnectedPreviews {...connections} inputRef={field} referenceTiles />
    </div>
    <AssetMentionInput inputRef={field} assets={assets} mentions={node.promptMentions} rows={3} aria-label="文本提示词" value={prompt} placeholder={placeholder} referenceThumbnails
      clickExample={!node.locked && promptExamples.文本} onChange={editPrompt} />
    <div className="canvas-text-prompt-row">
      <CanvasSelect ariaLabel="文本模型" className="canvas-text-model" menuClassName="canvas-text-model-menu" menuWidth={231} menuMaxHeight={136} placement="above" align="center"
        options={modelOptions} value={settings.model} onChange={model => onPatch(node.id, { creationSettings: { ...settings, model } })}
        icon={<>
          <img src={iconDirectory + 'model.svg'} width="15" height="15" alt="" />
          <img className="is-open" src={iconDirectory + 'model-active.svg'} width="15" height="15" alt="" />
        </>}
        chevron={<>
          <img src={iconDirectory + 'model-down.svg'} width="12" height="12" alt="" />
          <img className="is-open canvas-text-model-chevron" src={iconDirectory + 'model-up.svg'} width="12" height="12" alt="" />
        </>}
        checkIcon={<img src={iconDirectory + 'model-check.svg'} width="14" height="14" alt="" />} />
      <div className="canvas-text-prompt-actions">
        <NodeSendButton kind={node.kind} canGenerate={Boolean(draft?.estimatedCredits)} generating={generating}
          onClick={generate} iconOnly className="canvas-text-generate" icon={<img src={iconDirectory + 'generate.svg'} width="17" height="17" alt="" />} />
      </div>
    </div>
  </section>;
}
