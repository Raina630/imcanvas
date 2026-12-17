import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Aperture, AudioLines, Check, ChevronDown, File, Info, MessageCircle, Plus, RotateCcw, Upload, Video, X } from 'lucide-react';
import { audioInstructionPlaceholder, audioModel, audioVoices } from './im-canvas-audio-settings.jsx';
import { imageSettings } from './im-canvas-image-settings.jsx';
import { maxImageGenerationCount } from './im-canvas-generation-draft.js';
import { videoSettings } from './im-canvas-video-settings.jsx';
import { textSettings } from './im-canvas-node-settings.jsx';
import CanvasSelect from './im-canvas-select.jsx';

const preferenceKey = 'imCanvas.userPreferences.v1';
const shortcutKey = 'imCanvas.accountShortcuts.v1';
const audioFormats = ['MP3', 'WAV', 'Opus', 'PCM'];
const imageRatios = imageSettings.aspectRatio.options.filter(value => value !== '自定义');

export const defaultAccountPreferences = {
  defaultModels: {
    图片: imageSettings.model.options[0],
    视频: videoSettings.model.options[0],
    文本: textSettings.model.options[0],
    音频: audioModel,
  },
  imageRatio: '16:9', imageResolution: '2K', videoRatio: '16:9', videoResolution: '720p', imageCount: 1,
  autoCenterNewNodes: true, showNodeNavigation: true, canvasMotion: true, confirmGeneration: false,
  remindUnusedReference: true, nodePanelWidth: 620, promptHeight: 96, keepConnectionsOnCopy: true,
  audioVoice: 'Alloy', audioFormat: 'MP3', audioSpeed: 1, audioInstruction: '',
};

function readJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') || fallback; } catch { return fallback; }
}

export function loadAccountPreferences() {
  const saved = readJson(preferenceKey, {});
  const models = saved.defaultModels || {};
  const validModel = (kind, options) => options.includes(models[kind]) ? models[kind] : defaultAccountPreferences.defaultModels[kind];
  const numeric = (value, min, max, fallback) => Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Math.round(Number(value)))) : fallback;
  const speed = Number(saved.audioSpeed);
  return {
    ...defaultAccountPreferences, ...saved,
    defaultModels: {
      图片: validModel('图片', imageSettings.model.options), 视频: validModel('视频', videoSettings.model.options),
      文本: validModel('文本', textSettings.model.options), 音频: audioModel,
    },
    imageRatio: imageRatios.includes(saved.imageRatio) ? saved.imageRatio : defaultAccountPreferences.imageRatio,
    imageResolution: imageSettings.resolution.options.includes(saved.imageResolution) ? saved.imageResolution : defaultAccountPreferences.imageResolution,
    videoRatio: videoSettings.aspectRatio.options.includes(saved.videoRatio) ? saved.videoRatio : defaultAccountPreferences.videoRatio,
    videoResolution: videoSettings.resolution.options.includes(saved.videoResolution) ? saved.videoResolution : defaultAccountPreferences.videoResolution,
    imageCount: numeric(saved.imageCount, 1, maxImageGenerationCount, 1),
    nodePanelWidth: numeric(saved.nodePanelWidth, 420, 1400, 620), promptHeight: numeric(saved.promptHeight, 60, 400, 96),
    audioVoice: audioVoices.includes(saved.audioVoice) ? saved.audioVoice : 'Alloy',
    audioFormat: audioFormats.includes(saved.audioFormat) ? saved.audioFormat : 'MP3',
    audioSpeed: Number.isFinite(speed) ? Math.max(0.5, Math.min(2, Number(speed.toFixed(2)))) : 1,
    audioInstruction: typeof saved.audioInstruction === 'string' ? saved.audioInstruction : '',
  };
}

const defaultsForShortcuts = {
  undo: [{ mod: true, shift: false, alt: false, key: 'z' }],
  redo: [{ mod: true, shift: true, alt: false, key: 'z' }, { mod: true, shift: false, alt: false, key: 'y' }],
  selectAll: [{ mod: true, shift: false, alt: false, key: 'a' }],
  copy: [{ mod: true, shift: false, alt: false, key: 'c' }],
  paste: [{ mod: true, shift: false, alt: false, key: 'v' }],
  delete: [{ mod: false, shift: false, alt: false, key: 'delete' }, { mod: false, shift: false, alt: false, key: 'backspace' }],
  lock: [{ mod: true, shift: true, alt: false, key: 'l' }],
};

export function loadAccountShortcuts() {
  const saved = readJson(shortcutKey, {});
  const allowed = Object.keys(defaultsForShortcuts);
  return Object.fromEntries(allowed.map(action => {
    const items = Array.isArray(saved[action]) ? saved[action] : defaultsForShortcuts[action];
    const normalized = items.slice(0, 3).filter(item => item?.key).map(item => ({
      mod: item.mod === true, ctrl: item.ctrl === true, shift: item.shift === true, alt: item.alt === true,
      key: String(item.key).toLowerCase(),
    }));
    return [action, normalized.length ? normalized : defaultsForShortcuts[action]];
  }));
}

export function shortcutMatches(event, shortcuts) {
  const bindings = Array.isArray(shortcuts) ? shortcuts : [shortcuts];
  const key = event.code === 'Space' || event.key === ' ' ? 'space' : event.key.toLowerCase();
  return bindings.some(binding => binding?.key === key &&
    (binding.mod ? event.metaKey || event.ctrlKey : binding.ctrl ? event.ctrlKey && !event.metaKey : !event.metaKey && !event.ctrlKey) &&
    Boolean(binding.shift) === event.shiftKey && Boolean(binding.alt) === event.altKey);
}

function formatShortcut(binding) {
  if (!binding) return '按下快捷键';
  const mac = /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent || '');
  const parts = [];
  if (binding.mod) parts.push(mac ? '⌘' : 'Ctrl');
  else if (binding.ctrl) parts.push('Ctrl');
  if (binding.alt) parts.push(mac ? '⌥' : 'Alt');
  if (binding.shift) parts.push(mac ? '⇧' : 'Shift');
  const keyNames = { space: '空格', delete: 'Delete', backspace: 'Backspace', escape: 'Esc', arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→' };
  parts.push(keyNames[binding.key] || binding.key.toUpperCase());
  return parts.join(mac ? ' ' : ' + ');
}

function PanelDialog({ title, description, onClose, className = '', children, footer }) {
  const titleId = useId();
  const descriptionId = useId();
  const dialog = useRef(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    const previousFocus = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={dialog} className={'canvas-account-dialog ' + className} aria-labelledby={titleId}
    aria-describedby={description ? descriptionId : undefined} onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === dialog.current) onClose(); }}>
    <header className="canvas-account-dialog-header">
      <div><h2 id={titleId}>{title}</h2>{description && <p id={descriptionId}>{description}</p>}</div>
      <button type="button" className="canvas-account-dialog-close" aria-label={'关闭' + title} onClick={onClose}><X size={19} /></button>
    </header>
    <div className="canvas-account-dialog-body">{children}</div>
    {footer && <footer className="canvas-account-dialog-footer">{footer}</footer>}
  </dialog>;
}

function FormField({ label, children, className = '' }) {
  return <label className={'canvas-pref-field ' + className}><span>{label}</span>{children}</label>;
}

function PreferenceCard({ title, description, className = '', children }) {
  return <section className={'canvas-pref-card ' + className}><header><h3>{title}</h3>{description && <p>{description}</p>}</header>{children}</section>;
}

function PreferenceSwitch({ value, onChange, label, description }) {
  return <label className="canvas-pref-switch-row"><span><strong>{label}</strong><small>{description}</small></span>
    <input type="checkbox" role="switch" checked={value} onChange={event => onChange(event.target.checked)} />
  </label>;
}

export function AccountPreferencesDialog({ value, onClose, onSave, shortcuts, onSaveShortcuts }) {
  const [editShortcuts, setEditShortcuts] = useState(false);
  const [draft, setDraft] = useState(() => ({ ...loadAccountPreferences(), ...value,
    defaultModels: { ...defaultAccountPreferences.defaultModels, ...(value?.defaultModels || {}) } }));
  const change = (key, next) => setDraft(current => ({ ...current, [key]: next }));
  const changeModel = (kind, model) => setDraft(current => ({ ...current, defaultModels: { ...current.defaultModels, [kind]: model } }));
  const updateNumber = (key, event, min, max) => {
    const next = event.target.valueAsNumber;
    if (Number.isFinite(next)) change(key, Math.max(min, Math.min(max, Math.round(next))));
  };
  const restore = () => setDraft(structuredClone(defaultAccountPreferences));
  const save = () => { onSave(draft); onClose(); };

  return <><PanelDialog title="偏好设置" description="让工作区更符合你的创作习惯" onClose={onClose} className="canvas-preferences-dialog"
    footer={<><button type="button" className="canvas-panel-button canvas-shortcuts-entry" onClick={() => setEditShortcuts(true)}>画布快捷键</button>
      <button type="button" className="canvas-panel-button" onClick={restore}><RotateCcw size={16} />恢复默认</button>
      <button type="button" className="canvas-panel-button primary" onClick={save}><Check size={16} />完成</button></>}>
    <PreferenceCard title="默认模型" description="为不同创作类型选择常用模型。" className="canvas-pref-model-card">
      <div className="canvas-pref-grid two">
        {[
          ['图片', Aperture, imageSettings.model.options], ['视频', Video, videoSettings.model.options],
          ['文本', File, textSettings.model.options], ['音频', AudioLines, [audioModel]],
        ].map(([kind, ModelIcon, options]) => <FormField key={kind} label={'默认' + kind + '模型'}>
          <span className="canvas-pref-select-wrap"><ModelIcon size={17} /><select value={draft.defaultModels[kind]} disabled={options.length === 1}
            onChange={event => changeModel(kind, event.target.value)}>{options.map(option => <option key={option}>{option}</option>)}</select><ChevronDown size={15} /></span>
        </FormField>)}
      </div>
    </PreferenceCard>
    <PreferenceCard title="图像与视频" description="这些默认值用于新节点，之后仍可在节点上单独调整。">
      <div className="canvas-pref-grid three">
        <FormField label="图片节点默认比例"><select value={draft.imageRatio} onChange={event => change('imageRatio', event.target.value)}>{imageRatios.map(item => <option key={item}>{item}</option>)}</select></FormField>
        <FormField label="图片节点默认分辨率"><select value={draft.imageResolution} onChange={event => change('imageResolution', event.target.value)}>{imageSettings.resolution.options.map(item => <option key={item}>{item}</option>)}</select></FormField>
        <FormField label="视频节点默认比例"><select value={draft.videoRatio} onChange={event => change('videoRatio', event.target.value)}>{videoSettings.aspectRatio.options.map(item => <option key={item}>{item}</option>)}</select></FormField>
        <FormField label="视频节点默认分辨率"><select value={draft.videoResolution} onChange={event => change('videoResolution', event.target.value)}>{videoSettings.resolution.options.map(item => <option key={item}>{item}</option>)}</select></FormField>
        <FormField label="画布默认生图张数"><input type="number" min="1" max={maxImageGenerationCount} value={draft.imageCount}
          onChange={event => updateNumber('imageCount', event, 1, maxImageGenerationCount)} /></FormField>
      </div>
    </PreferenceCard>
    <PreferenceCard title="画布与操作" description="按你的创作习惯调整编辑区域和生成提醒。">
      <div className="canvas-pref-grid two canvas-pref-switch-grid">
        <PreferenceSwitch value={draft.autoCenterNewNodes} onChange={next => change('autoCenterNewNodes', next)} label="新建节点自动居中" description="新建、复制或导入后定位到新节点。" />
        <PreferenceSwitch value={draft.showNodeNavigation} onChange={next => change('showNodeNavigation', next)} label="显示节点导航" description="在画布左侧搜索、筛选和定位节点。" />
        <PreferenceSwitch value={draft.canvasMotion} onChange={next => change('canvasMotion', next)} label="画布过渡动画" description="定位、缩放和面板开合使用柔和过渡。" />
        <PreferenceSwitch value={draft.confirmGeneration} onChange={next => change('confirmGeneration', next)} label="生成二级确认" description="每次从节点面板生成前再次确认。" />
        <PreferenceSwitch value={draft.remindUnusedReference} onChange={next => change('remindUnusedReference', next)} label="未使用参考提醒" description="已连接素材未写入提示词时提醒你。" />
        <PreferenceSwitch value={draft.keepConnectionsOnCopy} onChange={next => change('keepConnectionsOnCopy', next)} label="复制时保留连线" description="关闭后复制的节点会保持独立。" />
        <FormField label="节点面板宽度"><span className="canvas-pref-number-unit"><input type="number" min="420" max="1400" value={draft.nodePanelWidth} onChange={event => updateNumber('nodePanelWidth', event, 420, 1400)} /><i>px</i></span></FormField>
        <FormField label="提示词框高度"><span className="canvas-pref-number-unit"><input type="number" min="60" max="400" value={draft.promptHeight} onChange={event => updateNumber('promptHeight', event, 60, 400)} /><i>px</i></span></FormField>
      </div>
    </PreferenceCard>
    <PreferenceCard title="声音与旁白" description="用于新建音频节点，单个节点仍可以单独修改。">
      <div className="canvas-pref-grid three">
        <FormField label="默认音频声音"><select value={draft.audioVoice} onChange={event => change('audioVoice', event.target.value)}>{audioVoices.map(item => <option key={item}>{item}</option>)}</select></FormField>
        <FormField label="默认音频格式"><select value={draft.audioFormat} onChange={event => change('audioFormat', event.target.value)}>{audioFormats.map(item => <option key={item}>{item}</option>)}</select></FormField>
        <FormField label="默认音频语速"><input type="number" min="0.5" max="2" step="0.05" value={draft.audioSpeed} onChange={event => {
          const next = event.target.valueAsNumber; if (Number.isFinite(next)) change('audioSpeed', Number(Math.max(0.5, Math.min(2, next)).toFixed(2)));
        }} /></FormField>
        <FormField label="默认音频指令" className="wide"><textarea rows="2" maxLength="1000" placeholder={audioInstructionPlaceholder} value={draft.audioInstruction} onChange={event => change('audioInstruction', event.target.value)} /></FormField>
      </div>
    </PreferenceCard>
  </PanelDialog>
    {editShortcuts && <AccountShortcutsDialog value={shortcuts} onSave={onSaveShortcuts} onClose={() => setEditShortcuts(false)} />}
  </>;
}

const shortcutRows = [
  { id: 'undo', label: '撤销', detail: '撤回上一步画布操作' },
  { id: 'redo', label: '重做', detail: '恢复被撤销的操作' },
  { id: 'selectAll', label: '全选节点', detail: '选中当前画布的全部节点' },
  { id: 'copy', label: '复制', detail: '复制选中的节点' },
  { id: 'paste', label: '粘贴', detail: '粘贴节点，或粘贴系统剪贴板里的图片和文字' },
  { id: 'delete', label: '删除', detail: '删除选中的节点；锁定节点不会删除' },
  { id: 'lock', label: '锁定 / 解锁节点', detail: '锁定后不能拖动、拉伸或删除；全部已锁定时解锁' },
];

export function AccountShortcutsDialog({ value, onClose, onSave }) {
  const [bindings, setBindings] = useState(() => ({ ...loadAccountShortcuts(), ...(value || {}) }));
  const [recording, setRecording] = useState(null);
  const [message, setMessage] = useState('点击键位即可重新录制，按 Esc 取消录制。');
  const update = (action, index, binding) => setBindings(current => ({ ...current,
    [action]: current[action].map((item, itemIndex) => itemIndex === index ? binding : item),
  }));
  const record = (event) => {
    if (!recording) return;
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!bindings[recording.action][recording.index]?.key) {
        setBindings(current => ({ ...current, [recording.action]: current[recording.action].filter((_, index) => index !== recording.index) }));
      }
      setRecording(null); setMessage('已取消录制。'); return;
    }
    if (['Meta', 'Control', 'Shift', 'Alt'].includes(event.key)) return;
    event.preventDefault();
    const key = event.code === 'Space' || event.key === ' ' ? 'space' : event.key.toLowerCase();
    const binding = { mod: event.metaKey || event.ctrlKey, ctrl: false, shift: event.shiftKey, alt: event.altKey, key };
    if (!binding.mod && !binding.shift && !binding.alt && !['delete', 'backspace'].includes(key)) {
      setMessage('请搭配 ⌘、Ctrl、Shift 或 Alt，避免在画布输入文字时误触。'); return;
    }
    const duplicate = Object.entries(bindings).some(([action, items]) => items.some((item, index) =>
      !(action === recording.action && index === recording.index) && item.key === binding.key &&
      Boolean(item.mod) === binding.mod && Boolean(item.ctrl) === binding.ctrl &&
      Boolean(item.shift) === binding.shift && Boolean(item.alt) === binding.alt));
    if (duplicate) { setMessage('这个组合键已分配给其它操作，请选择另一个组合。'); return; }
    update(recording.action, recording.index, binding);
    setRecording(null); setMessage('快捷键已更新，点击“完成”保存。');
  };
  const addAlternate = action => {
    const index = bindings[action].length;
    setBindings(current => ({ ...current, [action]: [...current[action], { key: '', mod: false, ctrl: false, shift: false, alt: false }] }));
    setRecording({ action, index }); setMessage('按下新的组合键；按 Esc 取消录制。');
  };
  const restore = () => { setBindings(Object.fromEntries(Object.entries(defaultsForShortcuts).map(([action, items]) =>
    [action, items.map(item => ({ ...item, ctrl: false }))]))); setRecording(null); setMessage('已恢复默认绑定，点击“完成”保存。'); };
  return <PanelDialog title="快捷键" description="点击键位即可重新录制；设置保存在这台设备。" onClose={onClose} className="canvas-shortcuts-dialog"
    footer={<><button type="button" className="canvas-panel-button" onClick={restore}><RotateCcw size={16} />全部恢复默认</button>
      <button type="button" className="canvas-panel-button primary" onClick={() => { onSave(bindings); onClose(); }}>完成</button></>}>
    <div className="canvas-shortcut-note" role="status">{message}</div>
    <h3 className="canvas-shortcut-section-title">编辑</h3>
    <div className="canvas-shortcut-list" onKeyDown={record}>
      {shortcutRows.map(row => <div className="canvas-shortcut-row" key={row.id}>
        <div><strong>{row.label}</strong><small>{row.detail}</small></div>
        <div className="canvas-shortcut-bindings">
          {bindings[row.id].map((binding, index) => <button type="button" key={index}
            className={'canvas-shortcut-key' + (recording?.action === row.id && recording.index === index ? ' recording' : '')}
            aria-label={`${row.label}快捷键 ${formatShortcut(binding)}，点击重新录制`}
            onClick={() => { setRecording({ action: row.id, index }); setMessage('按下新的组合键；按 Esc 取消录制。'); }}>
            {recording?.action === row.id && recording.index === index ? '按下快捷键' : formatShortcut(binding)}
          </button>)}
          {bindings[row.id].length < 3 && <button type="button" className="canvas-shortcut-alternate" onClick={() => addAlternate(row.id)}><Plus size={14} />备用键</button>}
        </div>
      </div>)}
    </div>
    <h3 className="canvas-shortcut-section-title">画布</h3>
    <div className="canvas-shortcut-row fixed"><div><strong>平移画布（按住）</strong><small>按住这个键再拖动鼠标左键即可平移画布</small></div><kbd>空格</kbd></div>
    <h3 className="canvas-shortcut-section-title">鼠标操作（固定）</h3>
    <div className="canvas-mouse-shortcuts">
      {[
        ['左键拖动空白处', '框选节点'], ['Shift + 框选 / 点击', '追加选择'], ['⌘ / Ctrl + 点击节点', '切换该节点的选中'],
        ['Alt + 拖动节点', '临时关闭对齐吸附'], ['中键拖动', '平移视图'], ['滚轮 / 触摸板捏合', '缩放画布'], ['拖入图片 / 视频 / 音频', '上传到画布'],
      ].map(([action, result]) => <div key={action}><span>{action}</span><span>{result}</span></div>)}
    </div>
    <p className="canvas-shortcut-footnote">Esc（取消 / 关闭浮层）是固定的，不能修改。自定义键位请至少搭配 ⌘ / Ctrl / Alt / Shift 使用，避免在画布上打字时误触发。</p>
  </PanelDialog>;
}

const feedbackCategories = [
  ['canvas', '画布或内容不见了', '画布消失、节点变少、之前做的东西打开后没了'],
  ['media', '图片 / 视频丢失或打不开', '白框、加载不出来、点开是坏的'],
  ['generation', '生成失败或一直不出结果', '报错、转圈很久、扣了点数没出东西'],
  ['sync', '同步异常', '右上角一直提示同步失败、换设备打开对不上'],
  ['billing', '算力点或计费有疑问', '扣多了、没扣、失败没退'],
  ['performance', '卡顿或加载慢', '画布拖不动、进画布很久'],
  ['other', '其它问题', ''],
];

function encodeScreenshot(file) {
  return new Promise((resolve, reject) => {
    const finish = data => data ? resolve({ name: file.name, data }) : reject(new Error('无法读取截图'));
    if (!globalThis.createImageBitmap || !document.createElement('canvas').toBlob) {
      const reader = new FileReader(); reader.onload = () => finish(reader.result); reader.onerror = () => reject(reader.error); reader.readAsDataURL(file); return;
    }
    createImageBitmap(file).then(bitmap => {
      const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas'); canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close?.();
      canvas.toBlob(blob => {
        if (!blob) { reject(new Error('截图压缩失败')); return; }
        const reader = new FileReader(); reader.onload = () => finish(reader.result); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob);
      }, 'image/jpeg', 0.68);
    }).catch(reject);
  });
}

export function AccountFeedbackDialog({ projects, projectId, projectTitle, diagnostics, onClose }) {
  const input = useRef(null);
  const detailHintId = useId();
  const projectFieldId = useId();
  const [category, setCategory] = useState('canvas');
  const [detail, setDetail] = useState('');
  const [contact, setContact] = useState('');
  const [targetProject, setTargetProject] = useState('');
  const [attachments, setAttachments] = useState([]);
  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const addFiles = files => {
    const images = Array.from(files || []).filter(file => file.type.startsWith('image/'));
    if (!images.length) { setError('请选择图片格式的截图。'); return; }
    setAttachments(current => {
      const next = [...current];
      for (const file of images) {
        if (next.length >= 4) break;
        if (file.size > 12 * 1024 * 1024) { setError('单张截图不能超过 12 MB。'); continue; }
        next.push({ id: `${Date.now()}-${Math.random()}`, file, url: URL.createObjectURL(file) });
      }
      return next;
    });
    setError('');
  };
  const removeAttachment = id => setAttachments(current => {
    const item = current.find(file => file.id === id); if (item) URL.revokeObjectURL(item.url);
    return current.filter(file => file.id !== id);
  });
  useEffect(() => () => attachmentsRef.current.forEach(item => URL.revokeObjectURL(item.url)), []);
  const snapshot = {
    app: 'IM 画布', project: { id: targetProject || projectId, title: projects.find(item => item.id === targetProject)?.title || projectTitle },
    browser: navigator.userAgent, language: navigator.language, viewport: `${window.innerWidth} × ${window.innerHeight}`,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...diagnostics,
  };
  async function submit(event) {
    event.preventDefault(); setError(''); setStatus('');
    if (!detail.trim()) { setError('请填写具体问题，便于定位。'); return; }
    setSubmitting(true);
    try {
      const screenshots = await Promise.all(attachments.map(item => encodeScreenshot(item.file)));
      const record = { category,
        detail: detail.trim(), contact: contact.trim(), projectId: targetProject || projectId,
        screenshots, diagnostics: { ...snapshot, operationRecords: (diagnostics?.operationRecords || []).slice(-27) } };
      await window.IMOperations.request('feedback', 'POST', record);
      setDetail(''); setContact('');
      attachments.forEach(item => URL.revokeObjectURL(item.url)); setAttachments([]);
      setStatus('反馈已提交，管理员可查看问题详情。');
    } catch (cause) {
      setError(cause?.name === 'QuotaExceededError' ? '本机存储空间不足。请减少截图后重试。' : (cause?.message || '截图读取失败，请重新添加。'));
    } finally { setSubmitting(false); }
  }
  return <PanelDialog title="问题反馈" onClose={onClose} className="canvas-feedback-dialog"
    footer={<><button type="button" className="canvas-panel-button" onClick={onClose}>{status ? '完成' : '取消'}</button>
      <button type="submit" form="canvas-feedback-form" className="canvas-panel-button primary" disabled={submitting}>{submitting ? '正在整理…' : '提交反馈'}</button></>}>
    <form id="canvas-feedback-form" className="canvas-feedback-form" onSubmit={submit} onPaste={event => {
      const files = Array.from(event.clipboardData?.items || []).filter(item => item.type.startsWith('image/')).map(item => item.getAsFile()).filter(Boolean);
      if (files.length) { event.preventDefault(); addFiles(files); }
    }}>
      <fieldset className="canvas-feedback-categories"><legend>问题类型</legend>
        {feedbackCategories.map(([value, label, description]) => <label key={value} title={description ? `${label}：${description}` : label}
          className={category === value ? 'selected' : ''}>
          <input type="radio" name="feedback-category" aria-label={description ? `${label}，${description}` : label}
            checked={category === value} onChange={() => setCategory(value)} />
          <span><strong>{label}</strong></span>
        </label>)}
      </fieldset>
      <label className="canvas-feedback-field"><span>问题描述</span><div className="canvas-feedback-textarea-wrap">
        <textarea value={detail} maxLength={2000} required rows={5} aria-describedby={detailHintId}
          placeholder="例：昨天下午在「分镜03」里做了十几张图，今天早上打开只剩三张。" onChange={event => setDetail(event.target.value)} />
        <div id={detailHintId} className="canvas-feedback-textarea-meta">
          <small>建议说明时间、所属画布、原状态和当前变化</small><span>{detail.length} / 2000</span>
        </div>
      </div>
      </label>
      <section className="canvas-feedback-field"><span>问题截图</span>
        <div className="canvas-feedback-drop" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); addFiles(event.dataTransfer.files); }}>
      <button type="button" title="拖动或点击上传图片，最多4张；也支持粘贴" onClick={() => input.current?.click()}>
        <Upload size={21} /><span>拖动或点击上传图片，最多4张</span>
      </button>
          <input ref={input} hidden type="file" accept="image/*" multiple aria-label="添加反馈截图" onChange={event => { addFiles(event.target.files); event.target.value = ''; }} />
        </div>
        {attachments.length > 0 && <div className="canvas-feedback-attachments">{attachments.map(item => <figure key={item.id}>
          <img src={item.url} alt={item.file.name} /><figcaption>{item.file.name}</figcaption>
          <button type="button" aria-label={'移除截图 ' + item.file.name} onClick={() => removeAttachment(item.id)}><X size={14} /></button>
        </figure>)}</div>}
      </section>
      <div className="canvas-feedback-meta-fields">
        <div className="canvas-pref-field"><span id={projectFieldId}>问题所属画布</span>
          <CanvasSelect ariaLabelledBy={projectFieldId} value={targetProject} onChange={setTargetProject}
            options={[{ value: '', label: projectId ? '当前画布 · ' + projectTitle : '首页工作区' }, ...projects.filter(item => item.id !== projectId).map(item => ({ value: item.id, label: item.title }))]} />
        </div>
        <FormField label="联系方式"><input value={contact} maxLength={120} placeholder="微信 / 手机号，方便需要时找你确认" onChange={event => setContact(event.target.value)} /></FormField>
      </div>
      <div className="canvas-feedback-privacy"><Info size={18} aria-hidden="true" />
        <p>{projectId ? '将附带最近 27 条操作摘要和运行环境信息，不包含提示词、图片或视频等内容。' : '将附带当前工作区的运行环境信息。'}</p>
      </div>
      {error && <p className="canvas-feedback-message error" role="alert">{error}</p>}
      {status && <p className="canvas-feedback-message success" role="status">{status}</p>}
    </form>
  </PanelDialog>;
}

export function AccountGenerationConfirmDialog({ node, onCancel, onConfirm }) {
  const title = '生成' + (node?.kind || '内容');
  return <PanelDialog title={title} description="请确认后开始生成。" onClose={onCancel} className="canvas-generation-confirm-dialog"
    footer={<><button type="button" className="canvas-panel-button" onClick={onCancel}>取消</button>
      <button type="button" className="canvas-panel-button primary" onClick={onConfirm}>确认生成</button></>}>
    <div className="canvas-generation-confirm-copy"><MessageCircle size={22} /><p>将使用所选模型和节点中的提示词及已连接素材生成预览。</p></div>
  </PanelDialog>;
}
