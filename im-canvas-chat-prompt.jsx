import React from 'react';
import { AssetMentionInput, AssetMentionPreview } from './im-canvas-asset-mentions.jsx';
import { parseVehicleMentions } from './im-canvas-vehicle-mentions.js';

export function VehicleMentionText({ text, modelCodes, assets = [] }) {
  const mentions = parseVehicleMentions(text, modelCodes);
  if (!mentions.length) return text;
  const parts = [];
  let end = 0;
  mentions.forEach(mention => {
    parts.push(text.slice(end, mention.start));
    const code = mention.model.replace(/^智己/i, '').toLowerCase();
    const matchingAssets = assets.filter(item => ['image', 'video'].includes(item.type) &&
      [item.name, item.detail].join(' ').normalize('NFKC').toLowerCase().replace(/[\s._-]+/g, '').includes(code));
    matchingAssets.sort((a, b) => Number(b.sourceGroup === 'public') - Number(a.sourceGroup === 'public') ||
      Number(a.type !== 'image') - Number(b.type !== 'image'));
    const item = matchingAssets[0];
    parts.push(<AssetMentionPreview key={'vehicle-' + mention.start} item={item} label={mention.model}
      displayName={item?.name || mention.model} />);
    end = mention.end;
  });
  parts.push(text.slice(end));
  return parts;
}

export function ChatPromptInput({ inputRef, value, mentions, assets, onChange, onSubmit, modelCodes, placeholder }) {
  return <div className="canvas-chat-input">
    <AssetMentionInput inputRef={inputRef} aria-label="描述创作需求" enterKeyHint="send"
      placeholder={placeholder || '一起创作点什么？输入@引用素材'} value={value} mentions={mentions} assets={assets}
      onChange={onChange} onSubmit={onSubmit} modelCodes={modelCodes} />
  </div>;
}
