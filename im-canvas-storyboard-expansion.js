import { defaultNodeDimensions, freeCardPosition, groupBounds, humanGroupFrames, nodeBounds, nodeSize } from './im-canvas-human-nodes.js';
import { matchesStoryboardExamplePreview, storyboardExamplePreviewIdForPrompt } from './im-canvas-storyboard-example.js';
import { resolveStoryboardPlan, shotHeading } from './im-canvas-storyboard.js';

const assetLabels = { character: '人物', scene: '场景', prop: '道具' };
const columnGap = 44;
const rowGap = 43;

function expansionId(board) {
  return 'storyboard-images-' + board.id + '-v' + (board.storyboardPlan.revision || 1);
}

function assetNodeId(groupId, asset) {
  return groupId + '-asset-' + asset.id;
}

function compositeNodeId(groupId, section) {
  return groupId + '-section-' + section.number;
}

export function storyboardIsExpanded(board, nodeIds) {
  if (!board.storyboardPlan?.shots?.length) return false;
  const groupId = expansionId(board);
  if (!nodeIds.has(groupId + '-script')) return false;
  const plan = resolveStoryboardPlan(board);
  return plan.assets.every(asset => nodeIds.has(assetNodeId(groupId, asset))) &&
    plan.sections.every(section => nodeIds.has(compositeNodeId(groupId, section)));
}

// Keep mention ranges aligned with the original shot descriptions and the editable prompt.
function appendText(document, text, mentions = []) {
  const offset = document.text.length;
  document.text += text;
  for (const mention of mentions) {
    document.mentions.push({ ...mention, start: offset + mention.start, end: offset + mention.end });
  }
}

function appendShots(document, shots) {
  for (const shot of shots) {
    appendText(document, '\n' + shotHeading(shot) + '（' + shot.start + '–' + shot.end + ' 秒）\n');
    appendText(document, shot.description, shot.descriptionMentions);
  }
}

function scriptText(plan) {
  const script = { text: '《' + plan.title + '》分镜脚本', mentions: [] };
  if (plan.style) appendText(script, '\n整体风格：' + plan.style);
  for (const [type, label] of Object.entries(assetLabels)) {
    const names = plan.assets.filter(asset => asset.type === type).map(asset => asset.name);
    if (names.length) appendText(script, '\n' + label + '：' + names.join('、'));
  }
  for (const section of plan.sections) {
    appendText(script, '\n\n第' + section.number + '段（' + section.start + '–' + section.end + ' 秒） · ' + section.title);
    if (section.summary) appendText(script, '\n' + section.summary);
    appendShots(script, plan.shots.filter(shot => shot.segment === section.number));
  }
  return script;
}

function appendReferences(prompt, sources) {
  if (!sources.length) return;
  appendText(prompt, '\n\n本段参考图：');
  for (const { asset, id, title } of sources) {
    appendText(prompt, '\n' + assetLabels[asset.type] + '「' + asset.name + '」参考 ');
    const token = '@' + title;
    appendText(prompt, token, [{ source: 'canvas-node', id, name: title, type: 'image', start: 0, end: token.length }]);
  }
}

function compositePrompt(plan, section, shots, sources) {
  if (section.compositePrompt) {
    const authored = { text: section.compositePrompt, mentions: [] };
    const shotsByNumber = new Map(shots.map(shot => [shot.number, shot]));
    for (const range of section.compositeShotRanges || []) {
      const shot = shotsByNumber.get(range.number);
      for (const mention of shot?.descriptionMentions || []) {
        authored.mentions.push({ ...mention, start: range.start + mention.start, end: range.start + mention.end });
      }
    }
    appendReferences(authored, sources);
    return authored;
  }
  const columns = Math.min(2, shots.length);
  const rows = Math.ceil(shots.length / columns);
  const grid = columns + '列' + rows + '行共' + columns * rows + '格';
  const prompt = { text: '生成一张专业电影预制作分镜故事板，16:9横版，网格布局，' + grid + '，排版清晰专业。', mentions: [] };
  if (columns * rows > shots.length) appendText(prompt, '本段共' + shots.length + '镜，末格留空。');
  if (plan.style) appendText(prompt, '\n\n整体风格：' + plan.style);
  appendText(prompt, '\n《' + plan.title + '》第' + section.number + '段 · ' + section.title);
  if (section.summary) appendText(prompt, '\n' + section.summary);
  appendReferences(prompt, sources);
  appendText(prompt, [
    '\n',
    '【顶部创意总览栏】标注风格、色调、镜头数量和统一的环境背景。',
    '【角色参考区】根据本段的人物参考图展示正面、侧面、背面和特写，标注服装与标志性道具，保持各镜头外貌一致。',
    '【场景环境区】以场景参考图为准，附核心空间概念图和俯视机位调度图，标明机位、移动路径和拍摄方向。',
    '【分镜格区】逐格按顺序呈现镜头编号、景别、摄影机运动、主体动作与情绪。有对白时保留原文。',
    '【灯光与氛围区】标注光线类型、色调、时间段和情绪关键词。',
    '【音频方向区】标注环境音、音乐风格与整体声音氛围。',
    '【摄影风格备注区】说明镜头焦段、景深与后期调色方向。',
    '',
    shots.length + '镜分镜如下：'
  ].join('\n'));
  appendShots(prompt, shots);
  appendText(prompt, '\n\n各镜头的景别、机位、构图与动作要能体现叙事进展，关键情绪镜头可适当放大。以专业导演预制作指南的形式呈现，保持各分镜格之间的画面差异。');
  appendText(prompt, '\n图上文字要求：使用规范简体中文和简短标签，字形准确完整、清晰可读。控制字号与间距，文字与画面分开排版，避免错别字、乱码和重复字。');
  return prompt;
}

function layoutExpansion(plan, groupId, existing) {
  const script = scriptText(plan);
  const scriptNode = {
    id: groupId + '-script', kind: '文本', groupId, storyboardRole: 'script', title: '分镜脚本',
    content: script.text, textPrompt: script.text, contentMentions: script.mentions, promptMentions: script.mentions,
    x: 0, y: 0, ...defaultNodeDimensions('文本')
  };
  const assetX = nodeSize(scriptNode).width + columnGap;
  let assetY = 0;
  const assets = plan.assets.map(asset => {
    const id = assetNodeId(groupId, asset);
    const previewId = asset.source === 'ai' && storyboardExamplePreviewIdForPrompt(asset.prompt);
    const node = {
      id, groupId, kind: '图片', storyboardRole: 'asset', title: asset.name,
      content: asset.prompt, promptMentions: asset.promptMentions || [],
      ...(previewId && previewId !== 'story-orange-board' && { storyboardExamplePreviewId: previewId }),
      creationSettings: { aspectRatio: asset.type === 'scene' ? '16:9' : '3:2' },
      generationQuantity: 1,
      ...(asset.source === 'upload' && asset.media && { media: asset.media }),
      x: assetX, y: assetY, ...defaultNodeDimensions('图片')
    };
    assetY += nodeSize(node).height + rowGap;
    // A renamed reference keeps its current display name when a composite is restored.
    return { asset, id, title: existing.get(id)?.title || node.title, node };
  });
  const assetWidth = Math.max(0, ...assets.map(({ node }) => nodeSize(node).width));
  const compositeX = assets.length ? assetX + assetWidth + columnGap : assetX;
  const edges = [];
  const composites = plan.sections.map((section, index) => {
    const shots = plan.shots.filter(shot => shot.segment === section.number);
    const referencedIds = new Set(shots.flatMap(shot => shot.assetIds || []));
    const useAllReferences = !referencedIds.size || (plan.sections.length === 1 && section.compositePrompt);
    const sources = useAllReferences ? assets : assets.filter(source => referencedIds.has(source.asset.id));
    const prompt = compositePrompt(plan, section, shots, sources);
    const id = compositeNodeId(groupId, section);
    for (const source of sources) {
      edges.push({ id: id + '-from-' + source.asset.id, from: source.id, to: id,
        directed: true, fromSide: 'right', toSide: 'left' });
    }
    const node = {
      id, groupId, kind: '图片', storyboardRole: 'composite', storyboardSegment: section.number,
      title: plan.sections.length > 1 ? '第' + section.number + '段 · 合成故事板' : '合成故事板',
      content: prompt.text, promptMentions: prompt.mentions,
      creationSettings: { aspectRatio: '16:9' }, generationQuantity: 1, x: compositeX, y: 0,
      ...defaultNodeDimensions('图片')
    };
    if (matchesStoryboardExamplePreview('story-orange-board', node.content)) {
      const sourceIds = sources.map(({ id, node }) => {
        const input = existing.get(id) || node;
        return !input.media && matchesStoryboardExamplePreview(input.storyboardExamplePreviewId, input.content)
          ? input.storyboardExamplePreviewId : null;
      });
      if (['story-orange-girl', 'story-orange-grandma', 'story-orange-alley'].every(id => sourceIds.includes(id))) {
        node.storyboardExamplePreviewId = 'story-orange-board';
      }
    }
    node.y = index * (nodeSize(node).height + rowGap);
    return node;
  });
  const assetNodes = assets.map(source => source.node);
  const columnHeight = cards => Math.max(0, ...cards.map(card => card.y + nodeSize(card).height));
  const assetHeight = columnHeight(assetNodes), outputHeight = columnHeight(composites);
  for (const node of assetNodes) node.y += Math.max(0, (outputHeight - assetHeight) / 2);
  for (const node of composites) node.y += Math.max(0, (assetHeight - outputHeight) / 2);
  scriptNode.y = composites[0].y + (nodeSize(composites[0]).height - nodeSize(scriptNode).height) / 2;
  const branches = assetNodes.length ? assetNodes : composites;
  for (const node of branches) edges.push({ id: node.id + '-from-script', from: scriptNode.id, to: node.id,
    directed: true, fromSide: 'right', toSide: 'left', storyboardStructure: true });
  return { cards: [scriptNode, ...assetNodes, ...composites], edges };
}

export function expandStoryboardShots(board, nodes) {
  const plan = resolveStoryboardPlan(board);
  if (!plan?.shots?.length) return null;
  const groupId = expansionId(board);
  const existing = new Map(nodes.map(node => [node.id, node]));
  const { cards, edges } = layoutExpansion(plan, groupId, existing);
  const missing = cards.filter(node => !existing.has(node.id));
  if (!missing.length) return null;

  const anchor = cards.find(card => existing.get(card.id)?.groupId === groupId);
  const canGroupSource = !board.groupId || board.groupId.startsWith('storyboard-images-');
  const moveSource = canGroupSource && !anchor;
  const occupiedNodes = moveSource ? nodes.filter(node => node.id !== board.id) : nodes;
  const occupied = [...occupiedNodes.map(nodeBounds), ...humanGroupFrames(occupiedNodes).filter(frame => frame.id !== groupId).map(groupBounds)];
  let origin;
  if (anchor) {
    const member = existing.get(anchor.id);
    origin = { x: member.x - anchor.x, y: member.y - anchor.y };
  } else {
    const offset = moveSource ? nodeSize('分镜').width + columnGap : 0;
    const width = offset + Math.max(...cards.map(node => node.x + nodeSize(node).width));
    const upperEdge = Math.min(0, ...cards.map(node => node.y));
    const height = Math.max(...cards.map(node => node.y + nodeSize(node).height)) - upperEdge;
    const left = moveSource ? board.x : board.x + nodeSize(board).width + columnGap;
    const top = board.y + (nodeSize('分镜').height - nodeSize(cards[0]).height) / 2 - cards[0].y;
    const group = freeCardPosition(left, top + upperEdge, left + width, width, height, occupied);
    origin = { x: group.x + offset, y: group.y - upperEdge };
  }
  const additions = missing.map(card => {
    const node = { ...card, x: origin.x + card.x, y: origin.y + card.y };
    const box = nodeBounds(node);
    const overlaps = anchor && occupied.some(other => box.x < other.x + other.width && box.x + box.width > other.x &&
      box.y < other.y + other.height && box.y + box.height > other.y);
    if (overlaps) Object.assign(node, freeCardPosition(node.x, node.y, node.x + box.width, box.width, nodeSize(node).height, occupied));
    occupied.push(nodeBounds(node));
    return node;
  });
  const addedIds = new Set(additions.map(node => node.id));
  const previous = board.storyboardLastExpansion;
  const revision = plan.revision || 1;
  const version = previous?.revision === revision ? previous.version || 1 : (previous?.version || 0) + 1;
  const script = additions.find(node => node.storyboardRole === 'script') || existing.get(groupId + '-script');
  const boardPatch = moveSource ? {
    groupId, x: script.x - columnGap - nodeSize('分镜').width,
    y: script.y + (nodeSize(script).height - nodeSize('分镜').height) / 2, width: undefined, height: undefined
  } : {};
  if (addedIds.has(script.id)) edges.push({ id: script.id + '-from-board', from: board.id, to: script.id,
    directed: true, fromSide: 'right', toSide: 'left', storyboardStructure: true });
  return { groupId, version, revision, additions, boardPatch, edges: edges.filter(edge => addedIds.has(edge.from) || addedIds.has(edge.to)) };
}
