import { fillExample, promptExamples } from './im-canvas-prompt-examples.js';
import React, { useEffect, useId, useRef, useState } from 'react';
import { BookOpen, ChevronDown, Clapperboard, Cpu, Download, FileText, FileUp, History, Plus, SlidersHorizontal, Sparkles, Users, X } from 'lucide-react';
import { screenplayDocument, screenplayDraft, screenplayProjectName, screenplayStages, screenplayTitle } from './im-canvas-screenplay.js';
import { textSettings } from './im-canvas-node-settings.jsx';
import CanvasSelect from './im-canvas-select.jsx';

export const screenplayAssets = 'assets/screenplay-node/';
const emptyScene = { text: '', history: [] };
const defaultModel = '火山官方原价 · doubao';
const modelOptions = [defaultModel, ...textSettings.model.options].map(value => ({ value, label: value }));
const stop = event => event.stopPropagation();

export function ScreenplayCard({ inactive, onOpen }) {
  return <div className="im-screenplay-card">
    <img src={screenplayAssets + 'body.svg'} alt="" />
    <p>创意→剧本纲要→集纲→正式剧本→分镜→提示词</p>
    <button type="button" aria-haspopup="dialog" inert={inactive ? '' : undefined}
      onPointerDown={stop} onDoubleClick={stop} onClick={onOpen}>打开制作台</button>
  </div>;
}

function StudioSelect({ label, hint, options, value, onChange, readOnly, icon }) {
  return <div className="im-screenplay-field">
    <div>{label}{hint && <small>{hint}</small>}</div>
    {readOnly
      ? <input aria-label={label} readOnly value={options.find(item => item.value === value)?.label ?? value} />
      : <CanvasSelect ariaLabel={label} icon={icon} options={options} value={value} onChange={onChange} />}
  </div>;
}

export function ScreenplayStudio({ node, onPatch, onClose }) {
  const dialog = useRef(null);
  const closeButton = useRef(null);
  const editor = useRef(null);
  const importer = useRef(null);
  const skillInput = useRef(null);
  const id = useId();
  const [stageIndex, setStageIndex] = useState(0);
  const [episode, setEpisode] = useState('all');
  const [panel, setPanel] = useState('');
  const [notice, setNotice] = useState('');
  const draft = screenplayDocument(node);
  const stage = screenplayStages[stageIndex];
  const nextStage = screenplayStages[stageIndex + 1];
  const sceneKey = episode + ':' + stage.id;
  const scene = draft.scenes[sceneKey] || emptyScene;
  const settings = draft.settings;
  const skill = settings.skills?.[stage.id];
  const readOnly = Boolean(node.locked);

  useEffect(() => {
    const element = dialog.current;
    // React's autoFocus runs while the dialog is hidden. Let showModal focus the close button.
    closeButton.current.autofocus = true;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    const tab = dialog.current.querySelector('[role="tab"][aria-selected="true"]');
    if (tab.parentElement.scrollWidth > tab.parentElement.clientWidth) {
      tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [stageIndex]);

  function update(change) {
    onPatch(node.id, current => current.locked ? {} : {
      screenplay: true,
      screenplayDocument: change(screenplayDocument(current)),
    });
  }

  function patchScene(key, change) {
    update(current => ({
      ...current,
      scenes: { ...current.scenes, [key]: change(current.scenes[key] || emptyScene) },
    }));
  }

  function editText(text, snapshot = false) {
    patchScene(sceneKey, current => ({
      ...current,
      text,
      history: snapshot && current.text.trim() && current.text !== text
        ? [{ text: current.text, at: Date.now() }, ...current.history].slice(0, 20) : current.history,
    }));
  }

  function updateSettings(change) {
    update(current => ({ ...current, settings: { ...current.settings, ...change(current.settings) } }));
  }

  function updateSkill(change) {
    updateSettings(current => ({
      skills: { ...current.skills, [stage.id]: { ...current.skills?.[stage.id], ...change } },
    }));
  }

  function selectStage(index) {
    setStageIndex(index);
    setPanel('');
    setNotice('');
  }

  function navigateTabs(event) {
    const last = screenplayStages.length - 1;
    const target = { ArrowLeft: stageIndex > 0 ? stageIndex - 1 : last, ArrowRight: stageIndex < last ? stageIndex + 1 : 0,
      Home: 0, End: last }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    selectStage(target);
    event.currentTarget.querySelectorAll('[role="tab"]')[target].focus();
  }

  function addEpisode() {
    const key = 'episode-' + (draft.episodes.length + 1);
    update(current => ({ ...current, episodes: [...current.episodes, key] }));
    setEpisode(key);
    setPanel('');
    setNotice('');
  }

  function saveVersion() {
    patchScene(sceneKey, current => current.history[0]?.text === current.text ? current : {
      ...current, history: [{ text: current.text, at: Date.now() }, ...current.history].slice(0, 20),
    });
    setNotice('已保存当前版本');
  }

  async function importFile(event, asSkill = false) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 1024 * 1024 || !/\.(?:txt|md)$/i.test(file.name)) {
      setNotice('请选择 1 MB 以内的 TXT 或 Markdown 文件。');
      return;
    }
    try {
      const content = await file.text();
      if (!content.trim()) { setNotice('文件内容为空。'); return; }
      if (asSkill) {
        updateSkill({ name: file.name, text: content, selected: 'file' });
        setPanel('skill');
      } else {
        editText(content, true);
      }
      setNotice('已导入 ' + file.name);
    } catch {
      setNotice('无法读取文件，请重试。');
    }
  }

  function exportDocument() {
    const name = draft.name.trim() || screenplayProjectName;
    const sections = ['# ' + name];
    for (const [index, key] of ['all', ...draft.episodes].entries()) {
      const entries = screenplayStages.filter(item => draft.scenes[key + ':' + item.id]?.text.trim());
      if (!entries.length) continue;
      sections.push(index ? '## 第 ' + index + ' 集' : '## 全剧内容');
      entries.forEach(item => sections.push('### ' + item.label + '\n\n' + draft.scenes[key + ':' + item.id].text));
    }
    const url = URL.createObjectURL(new Blob([sections.join('\n\n')], { type: 'text/markdown;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name.replace(/[\\/:*?"<>|]/g, '-') + '.md';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function generateCandidate() {
    const candidate = screenplayDraft(nextStage, scene.text);
    patchScene(episode + ':' + nextStage.id, current => ({ ...current, candidate }));
    selectStage(stageIndex + 1);
  }

  function applyCandidate() {
    patchScene(sceneKey, current => ({
      text: current.candidate,
      history: current.text.trim() ? [{ text: current.text, at: Date.now() }, ...current.history].slice(0, 20) : current.history,
    }));
    setNotice('已采纳候选稿');
    editor.current?.focus();
  }

  const togglePanel = name => setPanel(current => current === name ? '' : name);
  const contextTitle = episode === 'all' ? '全剧内容' : '第 ' + (draft.episodes.indexOf(episode) + 1) + ' 集';

  return <dialog ref={dialog} className="im-dialog im-screenplay-studio" aria-labelledby={id + '-title'} data-camera-ignore=""
    onClose={onClose} onKeyDown={stop} onPointerDown={stop}>
    <header className="im-dialog-heading im-screenplay-heading">
      <h2 id={id + '-title'}><BookOpen size={20} aria-hidden="true" />{screenplayTitle}</h2>
      <span className="im-screenplay-test-label">测试中，请勿使用</span>
      <div className="im-screenplay-project">
        <input aria-label="制作项目名称" value={draft.name} placeholder={screenplayProjectName} readOnly={readOnly}
          onChange={event => { const name = event.target.value; update(current => ({ ...current, name })); }} />
        <span>修改随画布保存，云端同步以画布状态为准</span>
        <input type="file" ref={importer} accept=".txt,.md" hidden onChange={event => importFile(event)} />
        <button type="button" className="im-story-button" disabled={readOnly} onClick={() => importer.current.click()}><FileUp />导入</button>
        <button type="button" className="im-story-button" onClick={exportDocument}><Download />导出</button>
      </div>
      <button type="button" ref={closeButton} className="canvas-project-edit-close im-screenplay-close" aria-label="关闭剧本制作台" onClick={() => dialog.current.close()}><X size={18} /></button>
    </header>
    <div className="im-screenplay-scroll">
      <div className="im-screenplay-tools">
        <div className="im-screenplay-tabs" role="tablist" aria-label="剧本阶段" onKeyDown={navigateTabs}>
          {screenplayStages.map((item, index) => <button type="button" key={item.id} role="tab" id={id + '-' + item.id}
            aria-selected={index === stageIndex} aria-controls={id + '-editor'} tabIndex={index === stageIndex ? 0 : -1}
            onClick={() => selectStage(index)}><span>{index + 1}</span>{item.label}</button>)}
        </div>
        <div className="im-screenplay-context">
          <button type="button" className="im-story-button" title="辅助整理，可随时打开，不必每次重新生成" aria-expanded={panel === 'continuity'} onClick={() => togglePanel('continuity')}><Users />人物与连续性</button>
          <button type="button" className="im-story-button" aria-expanded={panel === 'production'} onClick={() => togglePanel('production')}><Clapperboard />角色场景、配音与剪辑</button>
        </div>
      </div>
      <div id={id + '-editor'} role="tabpanel" aria-labelledby={id + '-' + stage.id}>
        {notice && <div className="im-screenplay-notice" role="status">{notice}</div>}
        {(panel === 'continuity' || panel === 'production') && <div className="im-screenplay-notes">
          <label>{panel === 'continuity' ? '人物与连续性' : '角色场景、配音与剪辑'}
            <textarea rows="4" readOnly={readOnly} value={draft[panel] || ''}
              onClick={event => fillExample(event, draft[panel], promptExamples[panel], value => update(current => ({ ...current, [panel]: value })))}
              placeholder={panel === 'continuity'
              ? '整理人物关系、动机和需要保持一致的设定' : '记录角色、拍摄场景、配音及剪辑需求'}
              onChange={event => {
                const value = event.target.value;
                update(current => ({ ...current, [panel]: value }));
              }} />
          </label>
        </div>}
        <div className="im-screenplay-workspace">
          <aside className="im-screenplay-episodes" aria-label="分集">
            <div><h3>分集</h3><button type="button" className="im-story-button" aria-label="添加分集" title="添加分集" disabled={readOnly} onClick={addEpisode}><Plus /></button></div>
            {draft.episodes.length > 0 && <div className="im-screenplay-episode-list">
              {['all', ...draft.episodes].map((key, index) => <button type="button" key={key} aria-pressed={episode === key}
                onClick={() => { setEpisode(key); setPanel(''); setNotice(''); }}><FileText size={16} />{index ? '第 ' + index + ' 集' : '全剧内容'}</button>)}
            </div>}
            <p>{episode === 'all' ? '当前编辑全剧内容，后续阶段按集展开。' : '当前编辑' + contextTitle + '。'}</p>
            <p>可从任一阶段开始。没有上游内容时，也能直接导入当前阶段。</p>
          </aside>
          <div className="im-screenplay-main">
            <section className="im-screenplay-editor">
              <div className="im-screenplay-editor-head">
                <h3>{contextTitle}</h3>
                <span>{scene.text.trim() ? '编辑中' : '未开始'}</span>
                <button type="button" className="im-story-button" disabled={!scene.text.trim() && !scene.history.length} aria-expanded={panel === 'history'}
                  onClick={() => togglePanel('history')}><History />历史版本</button>
              </div>
              {panel === 'history' && <div className="im-screenplay-panel">
                <button type="button" className="im-story-button" disabled={readOnly || !scene.text.trim()} onClick={saveVersion}>保存当前版本</button>
                {scene.history.map((version, index) => <div className="im-screenplay-version" key={index}>
                  <span>{version.at ? new Date(version.at).toLocaleString('zh-CN') : '旧节点内容'} · {version.text.slice(0, 38)}</span>
                  <button type="button" className="im-story-button" disabled={readOnly} onClick={() => { editText(version.text, true); setNotice('已恢复所选版本'); }}>恢复</button>
                </div>)}
              </div>}
              <textarea ref={editor} aria-label={stage.label + '正文'} readOnly={readOnly} value={scene.text}
                placeholder={'直接编写或粘贴' + stage.label + '，也可导入文件。AI 生成结果会先作为候选，不会自动覆盖这里。'}
                onChange={event => editText(event.target.value)} />
              {scene.candidate && <section className="im-screenplay-panel" aria-label="本地预览候选">
                <h3>候选稿 · 本地预览</h3>
                <pre>{scene.candidate}</pre>
                <button type="button" className="im-story-button im-story-generate" disabled={readOnly} onClick={applyCandidate}>采纳候选稿</button>
                <button type="button" className="im-story-button" disabled={readOnly}
                  onClick={() => patchScene(sceneKey, ({ candidate, ...current }) => current)}>丢弃候选稿</button>
              </section>}
            </section>
            <div className="im-screenplay-next">
              <span>检查当前内容后，继续下一阶段。也可直接点击顶部阶段导入。</span>
              {nextStage && <button type="button" className="im-story-button im-story-generate" disabled={readOnly || !scene.text.trim()} title="生成本地预览候选"
                onClick={generateCandidate}><Sparkles />AI 生成下一步 · {nextStage.label}</button>}
            </div>
          </div>
          <details className="im-screenplay-settings" open>
            <summary><SlidersHorizontal size={16} aria-hidden="true" />Skill 与生成设置<ChevronDown size={16} aria-hidden="true" /></summary>
            <div className="im-screenplay-setting-fields">
              <StudioSelect label="文本模型" hint="按用量" icon={<Cpu size={16} />} readOnly={readOnly}
                options={modelOptions} value={settings.model || defaultModel} onChange={model => updateSettings(() => ({ model }))} />
              <StudioSelect label="本阶段 Skill" readOnly={readOnly} value={skill?.selected || 'built-in'}
                options={[{ value: 'built-in', label: '内置 · ' + stage.skill }, ...(skill?.name ? [{ value: 'file', label: skill.name }] : [])]}
                onChange={selected => updateSkill({ selected })} />
              <p>{skill?.selected === 'file' ? '使用上传的阶段说明。' : stage.brief}</p>
              <p>{skill?.selected === 'file' ? skill.name : '内置 Skill · 阶段说明'}</p>
              <p>生成结果先作为候选，采纳后写入本阶段正文。</p>
              <p>当前为本地预览，模型与 Skill 设置会随画布保存。</p>
              <div className="im-screenplay-skill-actions">
                <button type="button" className="im-story-text-button" aria-expanded={panel === 'skill'} onClick={() => togglePanel('skill')}>查看 / 编辑正文</button>
                <input type="file" ref={skillInput} accept=".txt,.md" hidden onChange={event => importFile(event, true)} />
                <button type="button" className="im-story-button" disabled={readOnly} onClick={() => skillInput.current.click()}><FileUp />上传 Skill（MD / TXT）</button>
              </div>
              {panel === 'skill' && <textarea aria-label="Skill 正文" rows="5" readOnly={readOnly} value={skill?.selected === 'file' ? skill.text : skill?.notes ?? stage.brief}
                onChange={event => updateSkill(skill?.selected === 'file' ? { text: event.target.value } : { notes: event.target.value })} />}
              <div className="im-screenplay-meta">
                <input aria-label="题材" readOnly={readOnly} placeholder="题材，例如悬疑短剧" value={settings.genre || ''}
                  onClick={event => fillExample(event, settings.genre, promptExamples.genre, genre => updateSettings(() => ({ genre })))}
                  onChange={event => { const genre = event.target.value; updateSettings(() => ({ genre })); }} />
                <input aria-label="基调" readOnly={readOnly} placeholder="基调，例如克制、温暖" value={settings.tone || ''}
                  onClick={event => fillExample(event, settings.tone, promptExamples.tone, tone => updateSettings(() => ({ tone })))}
                  onChange={event => { const tone = event.target.value; updateSettings(() => ({ tone })); }} />
                <label>计划集数<input type="number" min="1" readOnly={readOnly} value={settings.episodeCount ?? 1}
                  onChange={event => { const episodeCount = event.target.value; updateSettings(() => ({ episodeCount })); }} /></label>
              </div>
            </div>
          </details>
        </div>
      </div>
    </div>
  </dialog>;
}
