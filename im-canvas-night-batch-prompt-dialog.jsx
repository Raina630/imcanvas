import React, { useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, Cpu, LoaderCircle, RotateCcw, X } from 'lucide-react';
import { batchPromptModels, composeBatchPrompts, hasFinalPrompts } from './im-canvas-night-batch-prompt.js';
import { DEMO_GENERATION_MS } from './im-canvas-demo-timing.js';

export function NightBatchPromptDialog({ script, shotId, update, onAsset, onClose, readOnly, MentionInput }) {
  const dialog = useRef(null);
  const titleId = useId();
  const radioName = useId();
  const timers = useRef({});
  const shot = script.shots.find(item => item.id === shotId);
  const index = script.shots.indexOf(shot);
  const [draft, setDraft] = useState(() => ({
    prompt: hasFinalPrompts(shot) ? shot.prompt : '', motionPrompt: hasFinalPrompts(shot) ? shot.motionPrompt : '',
    promptModel: batchPromptModels.includes(shot.promptModel) ? shot.promptModel : batchPromptModels[0],
    synthesisMode: shot.synthesisMode === 'concat' ? 'concat' : 'smart'
  }));
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => {
    const panel = dialog.current;
    panel.showModal();
    return () => { Object.values(timers.current).forEach(clearTimeout); panel.close(); };
  }, []);
  function commit(next) {
    if (readOnly) return;
    setDraft(next); setSaving(true);
    update(group => ({...group, shots: group.shots.map(item => item.id === shotId ? {...item, ...next} : item)}), 2);
    clearTimeout(timers.current.save);
    timers.current.save = setTimeout(() => setSaving(false), 450);
  }
  function regenerate() {
    if (readOnly || generating) return;
    setGenerating(true); setAnnouncement('正在重新合成分镜提示词和视频运动提示词。');
    timers.current.generate = setTimeout(() => {
      commit({...draft, ...composeBatchPrompts(shot, script, draft.synthesisMode)});
      setGenerating(false); setAnnouncement('分镜提示词和视频运动提示词已重新合成。');
    }, DEMO_GENERATION_MS);
  }
  const assets = script.assets.filter(asset => shot.assetIds?.includes(asset.id));
  return <dialog ref={dialog} className="nbr-prompt-dialog" aria-labelledby={titleId} data-camera-ignore=""
    onKeyDown={event => event.stopPropagation()} onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }}>
    <header className="nbr-prompt-heading"><div><h3 id={titleId}>第 {index+1} 镜：最终提示词</h3></div>
      <button type="button" className="nb-icon" aria-label="关闭提示词" onClick={onClose}><X size={19}/></button>
    </header>
    <div className="nbr-prompt-body" aria-busy={generating}>
      {[['prompt','分镜提示词','分镜图提示词'],['motionPrompt','视频运动提示词','视频运动提示词']].map(([field,label,status]) => <section className="nbr-prompt-section" key={field}>
        <div className="nbr-prompt-section-head"><h4>{label}</h4><span className={'nbr-prompt-state'+(generating ? ' is-generating' : !draft[field].trim() ? ' is-pending' : '')}>
          {generating ? <LoaderCircle className="nbr-spin" size={14}/> : <CheckCircle2 size={14}/>}{status}·{generating ? '生成中' : draft[field].trim() ? '已生成' : '未生成'}</span>
          <span className="nbr-prompt-save">{readOnly ? '只读' : saving ? '保存中…' : draft[field].trim() ? '已自动保存' : '生成后自动保存'}</span></div>
        <MentionInput value={draft[field]} assets={assets} label={'镜头 '+(index+1)+' '+label} rows={field==='prompt' ? 7 : 10}
          readOnly={readOnly || generating} onAsset={onAsset} onChange={value => commit({...draft,[field]:value})}/>
      </section>)}
    </div>
    <footer className="nbr-prompt-toolbar">
      <label className="nbr-prompt-model"><Cpu size={17}/><span className="nbr-sr-only">合成模型</span><select aria-label="合成模型" value={draft.promptModel} disabled={readOnly || generating} onChange={event => commit({...draft,promptModel:event.target.value})}>
        {batchPromptModels.map(model => <option key={model}>{model}</option>)}</select><ChevronDown size={14}/></label>
      <fieldset className="nbr-prompt-modes" disabled={readOnly || generating}><legend className="nbr-sr-only">提示词合成方式</legend>
        {[['smart','智能合成'],['concat','自动拼接']].map(([value,label]) => <label key={value}><input type="radio" name={radioName} value={value} checked={draft.synthesisMode===value} onChange={() => commit({...draft,synthesisMode:value})}/>{label}</label>)}</fieldset>
      <button type="button" className="nb-primary" disabled={readOnly || generating} onClick={regenerate}>
        {generating ? <LoaderCircle className="nbr-spin" size={15}/> : <RotateCcw size={15}/>}{generating ? '正在生成…' : draft.prompt.trim() && draft.motionPrompt.trim() ? '重新生成提示词' : '生成提示词'}</button>
    </footer>
    <span className="nbr-sr-only" role="status">{announcement}</span>
  </dialog>;
}
