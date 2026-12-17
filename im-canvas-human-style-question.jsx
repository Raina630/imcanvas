import React, { useId, useRef } from 'react';
import { AssetMentionInput, focusMentionEnd } from './im-canvas-asset-mentions.jsx';

const choices = [
  { name:'写实真人感', description:'像真人主播，适合讲解、口播类内容', detail:'保留自然肤质与衣料纹理，光影接近真实摄影' },
  { name:'二次元 / 动漫', description:'卡通或动漫脸，适合轻松、有个性的内容', detail:'以清晰轮廓与分层色彩表现动漫角色' },
  { name:'3D 游戏角色', description:'立体建模感，适合游戏或虚拟角色', detail:'用立体建模、材质和体积光塑造游戏角色' },
  { name:'融入现有剧本', description:'延续画布上剧本的角色设定和世界观', detail:'沿用剧本设定的场景、人物与视觉风格' },
];

export const humanStyleQuestion = '请选择数字人风格';

export function humanStyleAnswer(message) {
  if (message.styleChoice !== 'other') return choices.find(choice => choice.name === message.styleChoice);
  const custom = message.customStyle || '';
  const name = custom.trim();
  if (!name) return undefined;
  const offset = custom.length - custom.trimStart().length;
  return { name, mentions: (message.customStyleMentions || [])
    .map(mention => ({ ...mention, start: mention.start - offset, end: mention.end - offset })) };
}

export function HumanStyleQuestion({ message, onUpdate, onSubmit, assets, floating = false }) {
  const id = useId();
  const customRef = useRef(null);
  const selection = message.styleChoice || '';
  const answer = humanStyleAnswer(message);
  function selectCustom() {
    onUpdate({ styleChoice:'other' });
    requestAnimationFrame(() => focusMentionEnd(customRef.current));
  }
  function submit(event) {
    if (event.nativeEvent.isComposing || event.repeat) return;
    event.preventDefault();
    if (answer) onSubmit(answer);
  }
  if (message.styleDismissed) return <button type="button" className="im-human-style-reopen"
    aria-expanded="false" onClick={() => onUpdate({ styleDismissed:false })}>
    {humanStyleQuestion}<img src="assets/human-creation/disclosure.svg" alt="" />
  </button>;

  return <section className={'im-human-style-picker' + (floating ? ' is-floating' : '')} aria-labelledby={id + '-title'}
    onKeyDown={event => {
      event.stopPropagation();
      if (event.key === 'Escape' && !event.defaultPrevented && !event.nativeEvent.isComposing) {
        event.preventDefault();
        onUpdate({ styleDismissed:true });
      }
    }}>
    <div className="im-human-style-heading">
      <h2 id={id + '-title'}>{humanStyleQuestion}</h2>
      <button type="button" className="im-human-style-close" aria-label="关闭风格选择"
        onClick={() => onUpdate({ styleDismissed:true })}>
        <img src="assets/project-editor/confirm-close.svg" alt="" />
      </button>
    </div>
    <div className="im-human-styles" role="radiogroup" aria-labelledby={id + '-title'}>
      {choices.map((choice, index) => <label key={choice.name}
        className={'im-human-style-option' + (selection === choice.name ? ' selected' : '')}>
        <input type="radio" name={id} value={choice.name} checked={selection === choice.name}
          onChange={() => onUpdate({styleChoice:choice.name})}
          onKeyDown={event => { if (event.key === 'Enter') submit(event); }} />
        <span className="im-human-style-number" aria-hidden="true">{index + 1}</span>
        <span className="im-human-style-option-copy"><strong>{choice.name}</strong><small>{choice.description}</small></span>
      </label>)}
      <div className={'im-human-style-option im-human-style-other' + (selection === 'other' ? ' selected' : '')}>
        <label className="im-human-style-other-label">
          <input type="radio" name={id} value="other" aria-label="自定义数字人风格" checked={selection === 'other'}
            onClick={() => { if (selection === 'other') focusMentionEnd(customRef.current); }} onChange={selectCustom}
            onKeyDown={event => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              selectCustom();
            }} />
          <span className="im-human-style-number" aria-hidden="true">5</span>
          {selection !== 'other' && <strong>写下你的想法…</strong>}
        </label>
        {selection === 'other' && <AssetMentionInput inputRef={customRef} assets={assets} mentions={message.customStyleMentions}
          className="im-human-style-custom" aria-label="自定义风格描述" placeholder="写下你的想法…" rows={1}
          value={message.customStyle || ''} onSubmit={submit}
          onChange={(customStyle, customStyleMentions) => onUpdate({ customStyle, customStyleMentions })} />}
      </div>
    </div>
    {!floating && <div className="im-human-style-inline-actions">
      <button type="button" className="im-human-expand" disabled={!answer} onClick={() => onSubmit(answer)}>发送</button>
    </div>}
  </section>;
}
