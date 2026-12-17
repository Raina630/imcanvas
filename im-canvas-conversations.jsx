import React, { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { restoreAgentPlanMessage } from './im-canvas-agent-plan.js';

function newConversation() {
  const id = globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
  return { id, messages: [], prompt: '', promptMentions: [], draftIntent: '' };
}

function hasContent(chat) {
  return chat.messages.length > 0 || Boolean(chat.prompt.trim() || chat.draftIntent);
}

const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', {granularity:'grapheme'}) : null;
function topic(chat) {
  const first = chat.messages.find(message => message.role === 'user' && message.text?.trim());
  const text = (first?.text || chat.prompt).trim().replace(/\s+/g, ' ');
  if (!text) return '新对话';
  const humanRequest = /^(?:请\s*)?(?:(?:帮我|给我|为我)\s*)?(?:生成|创作|设计|制作)\s*(?:一?[位个名])?\s*数字人/u.test(text);
  const subject = humanRequest ? text : text.replace(/^(?:(?:您好|你好|请问|麻烦|帮我|给我|请|我想要?|我需要|我希望|能不能|能否)[，,\s]*)+/u, '')
    .replace(/^(?:帮忙)?(?:生成|制作|创作|创建|设计|写|做)(?:一个|一份|一段|一条|一套|一款|一张|一组|个)?(?=.)/u, '')
    .replace(/^(?:给|为)(.+?)(?:制作|创作|生成|做)(?:一个|一份|一条|一段|一组|个)?(.+)/u, '$1 $2')
    .replace(/\s+/g, ' ');
  const clauses = (subject || text).split(/[，,。！？!?；;：:\n]+/u).map(part => part.trim()).filter(Boolean);
  let title = clauses[0] || text;
  if ((humanRequest || title.length < 7) && clauses[1]) title += ' · ' + clauses[1];
  const chars = graphemes ? Array.from(graphemes.segment(title), item => item.segment) : Array.from(title);
  if (chars.length > 22) title = chars.slice(0, 21).join('').trimEnd() + '…';
  return first ? title : '草稿 · ' + title;
}

export function useCanvasConversations(document) {
  const [state, setState] = useState(() => {
    const current = {
      id: document.activeConversationId || 'initial',
      messages: Array.isArray(document.messages) ? document.messages : [],
      prompt: document.prompt || '', promptMentions: document.promptMentions || [], draftIntent: document.draftIntent || ''
    };
    const history = Array.isArray(document.conversationHistory) ? document.conversationHistory : [];
    const nodeIds = new Set((document.nodes || []).map(node => node.id));
    const chats = [current, ...history.filter(chat => chat.id !== current.id)].map(chat => ({
      ...chat, messages: (chat.messages || []).map(message => restoreAgentPlanMessage(message, nodeIds))
    }));
    return { activeId: current.id, chats };
  });
  const current = state.chats.find(chat => chat.id === state.activeId);
  const history = state.chats.filter(chat => chat.id !== state.activeId);
  function patchChat(changes, id = current.id) {
    setState(previous => ({ ...previous, chats: previous.chats.map(chat => chat.id === id
      ? { ...chat, ...changes(chat) } : chat) }));
  }
  function start() {
    const chat = newConversation();
    setState(previous => !hasContent(previous.chats.find(item => item.id === previous.activeId)) ? previous
      : { activeId: chat.id, chats: [chat, ...previous.chats] });
  }
  function select(id) {
    setState(previous => ({
      activeId: id,
      chats: previous.chats.filter(chat => chat.id !== previous.activeId || chat.id === id || hasContent(chat))
    }));
  }
  return { current, history, chats: state.chats, start, select,
    setPrompt: (prompt, promptMentions = []) => patchChat(() => ({ prompt, promptMentions })),
    setDraftIntent: draftIntent => patchChat(() => ({ draftIntent })),
    setConversationMessages: (update, id) => patchChat(chat => ({ messages: typeof update === 'function' ? update(chat.messages) : update }), id) };
}

export function ConversationHeader({ conversations, onClose }) {
  const { current, chats, start, select } = conversations;
  const title = current.messages.length ? topic(current) : '新对话';
  const [open,setOpen]=useState(false);
  const container=useRef(null);
  useEffect(()=>{
    if(!open)return;
    function dismiss(event){if(!container.current?.contains(event.target))setOpen(false);}
    function escape(event){if(event.key==='Escape'){event.stopPropagation();setOpen(false);}}
    document.addEventListener('pointerdown',dismiss);document.addEventListener('keydown',escape,true);
    return()=>{document.removeEventListener('pointerdown',dismiss);document.removeEventListener('keydown',escape,true);};
  },[open]);
  return <header className="canvas-chat-header" ref={container}>
    <div className="canvas-chat-history">
      <span className="canvas-chat-title" title={title}>{title}</span>
      {open && <section id="canvas-conversation-history" className="canvas-history-popover" aria-label="会话历史记录" onKeyDown={event=>event.stopPropagation()}>
        <div className="canvas-history-items">{chats.map(chat=><button type="button" key={chat.id} aria-current={chat.id===current.id ? 'true' : undefined} title={topic(chat)} onClick={()=>{select(chat.id);setOpen(false);container.current?.querySelector('.canvas-chat-title')?.focus();}}>
          <span>{topic(chat)}</span>{chat.id===current.id && <Check size={15} aria-hidden="true"/>}</button>)}</div>
      </section>}
    </div>
    <div className="canvas-chat-header-actions">
      <button type="button" className="canvas-chat-header-icon" aria-label="新建对话" title="新建对话" onClick={()=>{start();setOpen(false);}}><img src="assets/chat-header/plus.svg" alt=""/></button>
      <button type="button" className="canvas-chat-header-icon" aria-label="会话历史" title="历史记录" aria-expanded={open} aria-controls={open ? 'canvas-conversation-history' : undefined} onClick={()=>setOpen(value=>!value)}><img src="assets/chat-header/clock.svg" alt=""/></button>
      <button type="button" className="canvas-chat-header-icon" aria-label="关闭对话面板" title="关闭对话面板" onClick={onClose}><img src="assets/chat-header/close.svg" alt=""/></button>
    </div>
  </header>;
}
