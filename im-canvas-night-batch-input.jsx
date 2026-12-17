import React, { useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, FileText, Files, Plus, Trash2, Upload, X } from 'lucide-react';
import { NightBatchStep } from './im-canvas-night-batch-step.jsx';

const scriptExample = {
  name: 'LS8 城市夜归 · 都市通勤篇',
  text: [
    '全局风格：写实汽车商业摄影，冷暖对比的城市夜景光线',
    '镜头1：地下车库里，驾驶者走向停靠的 LS8，车灯缓缓亮起。',
    '时长：4 秒 | 景别：全景 | 运镜：缓慢推进 | 角色：驾驶者 | 场景：地下车库 | 道具：LS8',
    '镜头2：跟拍车身，路灯掠过车窗，车辆驶过夜晚的城市街道。',
    '时长：3 秒 | 景别：中景 | 运镜：跟拍 | 场景：城市街道 | 道具：LS8',
    '镜头3：车缓缓停在目的地广场，驾驶者下车回望。旁白：“到家了。”',
    '时长：4 秒 | 景别：近景 | 运镜：固定镜头 | 角色：驾驶者 | 场景：目的地广场 | 道具：LS8'
  ].join('\n')
};

export function newBatchId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
function makeScript(name, text) { return { id: newBatchId(), name, text }; }
function namedScripts(texts, existing = []) {
  const names = new Set(existing.map(script => script.name));
  let number = 1;
  return texts.map(text => {
    while (names.has('脚本 ' + number)) number++;
    return makeScript('脚本 ' + number++, text);
  });
}
export function newEmptyBatchScript(existing = []) {
  return { ...makeScript('', ''), exampleAvailable: { name: true, text: true } };
}

function hasOnlyEmptyDefault(scripts) {
  return scripts.length === 1 && (!scripts[0].name.trim() || scripts[0].name === '脚本 1') && !scripts[0].text.trim();
}

function UploadScriptsDialog({ onImport, onClose }) {
  const modal = useRef(null);
  const picker = useRef(null);
  const uploading = useRef(false);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState('');

  useLayoutEffect(() => {
    const element = modal.current;
    element.showModal();
    return () => element.close();
  }, []);

  async function upload(selection) {
    if (!selection.length || uploading.current) return;
    const files = Array.from(selection);
    uploading.current = true;
    setBusy(true);
    setError('');
    try {
      for (const file of files) {
        if (!/\.(txt|md)$/iu.test(file.name)) throw Error(file.name + ' 需要为 TXT 或 Markdown 文件。');
      }
      if (files.reduce((size, file) => size + file.size, 0) > 1024 * 1024) throw Error('所选脚本超过 1 MiB，请分批导入。');
      const items = await Promise.all(files.map(async file => {
        const text = (await file.text()).trim();
        if (!text) throw Error(file.name + ' 缺少脚本正文。');
        return makeScript(file.name, text);
      }));
      onImport(items);
      onClose();
    } catch (e) { setError(e.message); }
    finally { uploading.current = false; setBusy(false); }
  }
  return <dialog ref={modal} className="nb-upload-dialog" aria-label="上传脚本" aria-busy={busy}
    onKeyDown={e => e.stopPropagation()} onCancel={e => { e.preventDefault(); e.stopPropagation(); if (!busy) onClose(); }}>
    <header><h2>上传脚本</h2><button type="button" className="nb-icon" disabled={busy} aria-label="关闭上传弹窗" onClick={onClose}><X size={17}/></button></header>
    <div className="nb-upload-body" onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
      onDrop={e => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files); }}>
      <input ref={picker} type="file" multiple accept=".txt,.md" hidden aria-label="选择脚本文件"
        onChange={e => { upload(e.target.files); e.target.value = ''; }} />
      <button className={'nb-drop' + (drag ? ' is-dragging' : '')} type="button" disabled={busy} autoFocus onClick={() => picker.current.click()}
        onDragEnter={e => { if (e.dataTransfer.types.includes('Files')) setDrag(true); }}
        onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false); }}>
        <Upload size={28} strokeWidth={1.5}/><strong>{busy ? '正在读取脚本…' : '拖入脚本文件，或点击选择文件'}</strong>
        <small>支持 TXT（.txt）和 Markdown（.md），可多选</small><small>每次最多 1 MiB</small>
      </button>
      {error && <p className="nb-error" role="alert">{error}</p>}
    </div>
  </dialog>;
}

export function BatchScriptInput({ scripts, onChange, onNext, catalogLoading, notices, editing = false, plans = [] }) {
  const [editingId, setEditingId] = useState(() => scripts[0]?.id || null);
  const [pasting, setPasting] = useState(false);
  const [paste, setPaste] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [error, setError] = useState('');
  const focusNew = useRef(null);
  const filled = scripts.filter(script => script.name.trim() && script.text.trim()).length;
  const title = editing ? '编辑脚本' : '添加脚本';
  const waitingForCatalog = catalogLoading && !editing;
  const original = editing ? plans.find(plan => plan.id === editingId) : null;

  function edit(id, field, value) {
    onChange(current => current.map(item => item.id === id ? {
      ...item, [field]: value,
      ...(field === 'text' && original?.text === value && { rebuildShots: false }),
      exampleAvailable: { ...item.exampleAvailable, [field]: false }
    } : item));
    setError('');
  }
  function fillExample(id, field) {
    onChange(current => current.map(item => {
      if (item.id !== id || !item.exampleAvailable?.[field] || item[field].trim()) return item;
      let value = scriptExample[field];
      if (field === 'name') {
        const names = new Set(current.filter(script => script.id !== id).map(script => script.name));
        let number = 2;
        while (names.has(value)) value = scriptExample.name + ' ' + number++;
      }
      return { ...item, [field]: value, exampleAvailable: { ...item.exampleAvailable, [field]: false } };
    }));
    setError('');
  }
  function addEmpty() {
    const item = newEmptyBatchScript(scripts);
    focusNew.current = item.id;
    onChange(current => [...current, item]);
    setEditingId(item.id);
    setError('');
  }
  function remove(id) {
    const remaining = scripts.filter(script => script.id !== id);
    if (!remaining.length) remaining.push(newEmptyBatchScript());
    onChange(remaining);
    if (editingId === id || remaining.length === 1) setEditingId(remaining[0].id);
    setError('');
  }
  function importScripts(items) {
    onChange(current => hasOnlyEmptyDefault(current) ? items : [...current, ...items]);
    setEditingId(items[0].id);
    setError('');
  }
  function addPasted() {
    const parts = paste.split(/^\s*---\s*$/mu).map(text => text.trim()).filter(Boolean);
    if (!parts.length) { setError('请粘贴脚本正文。'); return; }
    const items = namedScripts(parts, hasOnlyEmptyDefault(scripts) ? [] : scripts);
    importScripts(items); setPaste(''); setPasting(false);
  }
  function next() {
    try {
      const invalid = scripts.find(item => !item.text.trim() || !item.name.trim());
      if (invalid) { setEditingId(invalid.id); throw Error('请填写脚本名称和正文。'); }
      onNext();
    } catch (e) { setError(e.message); }
  }
  return <NightBatchStep contentClass="nb-input-page" label={title} notices={notices} actions={<>
    <span aria-live="polite">已填写 {filled} / {scripts.length}</span>
    <button type="button" className="nb-primary" onClick={next} disabled={!filled || filled !== scripts.length || waitingForCatalog}>
      {waitingForCatalog ? '正在读取素材库…' : editing ? '编辑分镜' : '生成分镜脚本'}<ArrowRight size={16}/></button>
  </>}>
    <header className="nb-page-heading nb-input-heading">
      <h2>{title} <small>{scripts.length}</small></h2>
      <div className="nb-input-actions">
        <button type="button" className="nb-secondary" onClick={addEmpty}><Plus size={15}/>添加脚本</button>
        <button type="button" className="nb-secondary" aria-expanded={pasting} onClick={() => setPasting(!pasting)}><Files size={15}/>批量粘贴</button>
        <button type="button" className="nb-secondary" aria-haspopup="dialog" onClick={() => setUploadOpen(true)}><Upload size={15}/>上传脚本</button>
      </div>
    </header>
    <section className="nb-card nb-input-card" aria-label="脚本列表">
      {pasting && <div className="nb-paste"><label>批量粘贴脚本<textarea autoFocus rows={6} placeholder="每份脚本之间用单独一行 --- 分隔" value={paste} onChange={e => setPaste(e.target.value)}/></label>
        <div><button type="button" className="nb-quiet" onClick={() => { setPasting(false); setPaste(''); setError(''); }}>取消</button>
        <button type="button" className="nb-secondary" disabled={!paste.trim()} onClick={addPasted}>加入本批</button></div></div>}
      <ul className="nb-input-list">{scripts.map((item,index) => <li key={item.id}>
        <div className="nb-input-row"><h3><button type="button" aria-expanded={editingId === item.id} onClick={() => setEditingId(editingId === item.id ? null : item.id)}>
          <FileText size={17}/><span>{item.name || '脚本 ' + (index+1)}</span><ChevronDown size={15}/></button></h3>
          <button className="nb-icon" type="button" aria-label={'移除 ' + (item.name || '脚本 '+(index+1))} disabled={hasOnlyEmptyDefault(scripts)} onClick={() => remove(item.id)}><Trash2 size={15}/></button></div>
        {editingId === item.id && <div className="nb-script-fields"><label>脚本名称<input value={item.name} placeholder="脚本名称" data-filled={!!item.name.trim()}
          onClick={() => fillExample(item.id, 'name')}
          onChange={e => edit(item.id, 'name', e.target.value)}/></label>
          <label>脚本正文<textarea rows={6} ref={element => {
            if (element && item.id === focusNew.current) { focusNew.current = null; element.focus(); }
          }} value={item.text} placeholder={'脚本示例\n' + scriptExample.text} data-filled={!!item.text.trim()}
            onClick={() => fillExample(item.id, 'text')}
            onChange={e => edit(item.id, 'text', e.target.value)}/></label>
          {original && original.text !== item.text && <label className="nb-rebuild-shots">
            <input type="checkbox" checked={!!item.rebuildShots} onChange={event => {
              const rebuildShots = event.target.checked;
              onChange(current => current.map(script => script.id === item.id ? { ...script, rebuildShots } : script));
            }}/>按新正文重新生成这份脚本的分镜
          </label>}</div>}
      </li>)}</ul>
    </section>
    {uploadOpen && <UploadScriptsDialog onImport={importScripts} onClose={() => setUploadOpen(false)}/>}
    {error && <p role="alert" className="nb-error">{error}</p>}
  </NightBatchStep>;
}
