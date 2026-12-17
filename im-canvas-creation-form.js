(() => {
  'use strict';
  const names = { image: '图片', video: '视频', audio: '音频' };
  const suggestions = {
    image: ['夜色中的江南水乡，暖黄灯笼倒映河面，电影感构图', '樱花树下的白衣少女，柔和侧光，浅景深人像', '霓虹雨夜的未来城市天际线，广角镜头，高细节'],
    video: ['镜头缓慢推进，晨雾中的山峦与湖泊，宁静纪录片风格', '角色从画面左侧走入，回头微笑，柔和自然光，浅景深', '航拍沿海公路，夕阳金光，镜头平稳跟随，电影质感']
  };
  const modeHints = {
    '文生视频': '使用提示词生成视频。',
    '图生视频': '使用第一张参考图作为起始画面。',
    '首尾帧': '依次添加两张参考图，分别作为首帧和尾帧。',
    '参考生视频': '使用已添加的图片、视频或音频作为参考。'
  };
  const paths = {
    book:'<path d="M12 5.5C9 3 5.5 3.5 3 4v15c3-.7 6-.3 9 1.4 3-1.7 6-2.1 9-1.4V4c-2.5-.5-6-1-9 1.5Zm0 0v15"/>',
    folder:'<path d="M3 7V5a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v11H3zM12 10v6m-3-3h6"/>',
    upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/>',
    clipboard:'<rect x="7" y="3" width="9" height="4" rx="1"/><path d="M7 5H4v15h11m0-9 4 4-4 4m-6-4h10"/>',
    chip:'<rect x="5" y="5" width="14" height="14" rx="3"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M8 2v3m4-3v3m4-3v3M8 19v3m4-3v3m4-3v3M2 8h3m-3 4h3m-3 4h3m14-8h3m-3 4h3m-3 4h3"/>',
    chevron:'<path d="m6 9 6 6 6-6"/>', plus:'<path d="M12 5v14M5 12h14"/>', close:'<path d="m6 6 12 12M18 6 6 18"/>',
    spark:'<path d="m14 3 1.8 5.2L21 10l-5.2 1.8L14 17l-1.8-5.2L7 10l5.2-1.8ZM5 14l1 3 3 1-3 1-1 3-1-3-3-1 3-1z"/>',
    bolt:'<path fill="currentColor" stroke="none" d="M14.7 1 3.8 14h6.9l-1.3 9L21 9.5h-7.9z"/>',
    image:'<path d="M13 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7m-17 7 7-7 4 4 3-3 3 3M18 2v6m-3-3h6"/><circle cx="8" cy="8" r="1.5"/>',
    video:'<rect x="2.5" y="5" width="13.5" height="14" rx="2"/><path d="m16 10 5.5-3v10L16 14"/>',
    audio:'<path d="M9 18V5l11-2v13M9 9l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/>',
    ruler:'<path d="m3 7 4-4 14 14-4 4zM8 6 6 8m6 2-2 2m6 2-2 2"/>'
  };
  function icon(key) {
    return '<svg aria-hidden="true" class="icf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + paths[key] + '</svg>';
  }
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function button(cls, label, handler, glyph, iconOnly = false) {
    const node = el('button', cls);
    node.type = 'button';
    if (glyph) node.innerHTML = icon(glyph);
    if (iconOnly) { node.setAttribute('aria-label', label); node.title = label; }
    else node.append(label);
    node.onclick = handler;
    return node;
  }
  function createDraft(kind) {
    return { prompt: '', model: kind === 'image' ? 'Seedream 5.0 Lite' : 'Seedance 2.0', ratio: '16:9', resolution: kind === 'image' ? '2K' : '720p',
      customWidth: 16, customHeight: 9, duration: 6, mode: '文生视频', refs: [] };
  }

  function mount(host, { kind, draft, onChange, onGenerate, toast, readProjects }) {
    const isVideo = kind === 'video';
    const settings = window.IMCreationPreview.settings(kind);
    const title = names[kind] + '创作';
    const root = el('div', 'icf-form icf-' + kind);
    const header = el('header', 'icf-header im-creation-form-header');
    const mark = el('span', 'icf-mark');
    mark.innerHTML = icon(kind);
    const modelTag = el('span', 'icf-model-tag');
    header.append(mark, el('h1', '', title), modelTag);
    const panel = el('div', 'icf-panel');
    const footer = el('footer', 'icf-footer');
    const previewLabel = el('span', 'icf-preview-label');
    previewLabel.title = '使用参考素材或内置样片生成本地预览，未连接在线模型。';
    previewLabel.innerHTML = icon('bolt');
    previewLabel.append('本地预览');
    const submit = button('icf-submit', '开始生成', generate, 'spark');
    footer.append(previewLabel, submit);
    root.append(header, panel, footer);
    host.replaceChildren(root);
    const urls = new Map();
    const controls = [];
    let busy = false, alive = true, dialog = null;

    function section(label) {
      const box = el('section', 'icf-section');
      box.setAttribute('aria-label', label);
      box.append(el('h2', 'icf-heading', label));
      panel.append(box);
      return box;
    }
    function setValue(key, value) {
      draft[key] = value;
      refreshFields();
      onChange(draft);
    }
    function group(parent, label, key, choices, { style = '', disabled = [], ratios = false } = {}) {
      const field = el('fieldset', 'icf-field');
      field.append(el('legend', '', label));
      const list = el('div', ratios ? 'icf-ratios' : 'icf-segments ' + style);
      for (const value of choices) {
        const choice = button('icf-option', value, () => setValue(key, value));
        if (ratios) {
          choice.textContent = '';
          const glyph = el('span', 'icf-ratio-glyph');
          const [w, h] = value.split(':').map(Number);
          if (w && h) {
            const frame = el('i');
            frame.style.width = Math.max(5, 18 * w / Math.max(w, h)) + 'px';
            frame.style.height = Math.max(5, 18 * h / Math.max(w, h)) + 'px';
            glyph.append(frame);
          } else glyph.innerHTML = icon('ruler');
          choice.append(glyph, el('span', 'icf-ratio-label', value));
          choice.title = value;
        }
        choice.disabled = disabled.includes(value);
        controls.push(() => choice.setAttribute('aria-pressed', String(draft[key] === value)));
        list.append(choice);
      }
      field.append(list);
      parent.append(field);
      return field;
    }

    const promptSection = section('提示词');
    const editor = el('div', 'icf-editor');
    const textarea = el('textarea');
    textarea.setAttribute('aria-label', '提示词');
    textarea.placeholder = isVideo ? '描述画面、镜头运动和视频风格…' : '描述画面主体、构图、光线与风格…';
    textarea.oninput = () => setValue('prompt', textarea.value);
    const promptTools = el('div', 'icf-prompt-tools');
    const count = el('span', 'icf-counter');
    promptTools.append(button('icf-link', '提示词库', promptPicker, 'book'), button('icf-link', '我的素材', materialPicker, 'folder'), count);
    editor.append(textarea, promptTools);
    promptSection.append(editor);

    function refreshFields() {
      if (textarea.value !== draft.prompt) textarea.value = draft.prompt;
      count.textContent = Array.from(draft.prompt).length + ' 字';
      modelTag.textContent = draft.model;
      modelTag.title = draft.model;
      for (const sync of controls) sync();
    }
    function closePicker() {
      if (dialog) dialog.close();
    }
    function newPicker(label) {
      closePicker();
      const d = el('dialog', 'icf-dialog');
      d.setAttribute('aria-label', label);
      const top = el('header');
      top.append(el('h2', '', label), button('icf-close', '关闭' + label, () => d.close(), 'close', true));
      const body = el('div', 'icf-dialog-body');
      d.append(top, body);
      document.body.append(d);
      dialog = d;
      d.addEventListener('close', () => { if (dialog === d) dialog = null; d.remove(); }, { once:true });
      d.addEventListener('click', e => { if (e.target === d && !body.contains(e.target)) {
        const r = d.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
      } });
      d.showModal();
      return { d, body };
    }
    function promptPicker() {
      const { d, body } = newPicker('提示词库');
      function appendChoices(label, entries) {
        body.append(el('h3', '', label));
        for (const item of entries) {
          const choice = button('icf-prompt-choice', '', () => {
            setValue('prompt', item.text);
            d.close();
            textarea.focus();
          });
          if (item.name) choice.append(el('strong', '', item.name));
          choice.append(el('span', '', item.text));
          body.append(choice);
        }
      }
      appendChoices(title, suggestions[kind].map(text => ({ text })));
      if (window.IMCanvasClipPresets?.length) appendChoices('剪辑提示词', window.IMCanvasClipPresets);
    }
    function source(ref, ownedURLs) {
      if (!ref.blob) return ref.src;
      if (!ownedURLs.has(ref.blob)) ownedURLs.set(ref.blob, URL.createObjectURL(ref.blob));
      return ownedURLs.get(ref.blob);
    }
    function addRefs(list) {
      if (!alive || !list.length) return;
      const next = [...draft.refs, ...list];
      if (isVideo) {
        const onlyImages = next.every(ref => ref.type === 'image');
        if (draft.mode === '文生视频') draft.mode = onlyImages && next.length === 1 ? '图生视频' : '参考生视频';
        if (draft.mode === '图生视频' && (!onlyImages || next.length > 1)) draft.mode = '参考生视频';
        if (draft.mode === '首尾帧' && (!onlyImages || next.length > 2)) draft.mode = '参考生视频';
      }
      setValue('refs', next);
      refreshRefs();
    }
    async function materialPicker() {
      const { d, body } = newPicker('我的素材');
      const files = window.IMCanvasProjectFiles;
      const modalURLs = new Map();
      d.addEventListener('close', () => modalURLs.forEach(url => URL.revokeObjectURL(url)), { once:true });
      const status = el('p', 'icf-dialog-status', '正在读取画布素材…');
      status.setAttribute('role', 'status');
      body.append(status);
      try {
        const projects = readProjects();
        const lists = await Promise.allSettled(projects.map(p => files.listCanvasAssets(p.id)));
        if (!d.open || !alive) return;
        const media = new Map();
        function consider(file, location) {
          const type = (file.assetType || file.type || '').split('/')[0];
          if (!(file.blob || file.src) || !(isVideo ? Object.hasOwn(names, type) : type === 'image')) return;
          const key = file.ref?.source === 'sample' || file.sample ? 'sample-' + file.id : file.key || file.id;
          if (!media.has(key)) media.set(key, { type, name: file.name, src: file.src, blob: file.blob, poster: file.poster, location });
        }
        lists.forEach((result, i) => {
          if (result.status === 'fulfilled') result.value.forEach(f => consider(f, projects[i].title));
        });
        files.samples.forEach(f => consider(f, '共享示例素材'));
        if (!media.size) {
          status.textContent = lists.some(item => item.status === 'rejected') ? '画布素材读取失败，请关闭后重试。' : '暂无可用素材。可在创作面板上传参考文件。';
          return;
        }
        if (lists.some(item => item.status === 'rejected')) status.textContent = '部分画布素材读取失败。';
        else status.remove();
        const grid = el('div', 'icf-material-grid');
        for (const ref of media.values()) {
          const choice = button('icf-material', '', () => {
            addRefs([{ type:ref.type, name:ref.name, src:ref.src, blob:ref.blob }]);
            d.close();
          });
          const tile = el('span', 'icf-material-thumb');
          if (ref.type === 'image' || ref.poster) {
            const img = el('img');
            img.alt = ''; img.loading = 'lazy'; img.src = ref.poster || source(ref, modalURLs);
            tile.append(img);
          } else tile.innerHTML = icon(ref.type);
          choice.append(tile, el('strong', '', ref.name), el('small', '', ref.location));
          grid.append(choice);
        }
        body.append(grid);
      } catch {
        if (d.open) status.textContent = '画布素材读取失败，请关闭后重试。';
      }
    }
    const refsSection = section('参考图');
    const listsByType = new Map();
    function uploadFiles(fileList, type) {
      const list = Array.from(fileList);
      const valid = list.filter(file => file.type.startsWith(type + '/'));
      if (valid.length !== list.length) toast('请选择' + names[type] + '文件');
      addRefs(valid.map((blob, i) => ({ type, name: blob.name || names[type] + ' ' + (draft.refs.length + i + 1), blob })));
    }
    async function pasteImage() {
      if (!navigator.clipboard?.read) { textarea.focus(); toast('请粘贴剪贴板中的图片，或选择上传'); return; }
      try {
        const items = await navigator.clipboard.read();
        const images = [];
        for (const item of items) {
          const mime = item.types.find(type => type.startsWith('image/'));
          if (mime) images.push(await item.getType(mime));
        }
        if (!alive) return;
        if (images.length) uploadFiles(images, 'image');
        else toast('剪贴板中没有图片');
      } catch {
        if (alive) { textarea.focus(); toast('请在提示词框中粘贴图片，或选择上传'); }
      }
    }
    root.addEventListener('paste', event => {
      const images = Array.from(event.clipboardData?.files || []).filter(file => file.type.startsWith('image/'));
      if (images.length) { event.preventDefault(); uploadFiles(images, 'image'); }
    });
    for (const type of (isVideo ? ['image', 'video', 'audio'] : ['image'])) {
      const area = el('div', 'icf-upload-area');
      const bar = el('div', 'icf-upload-bar');
      const input = el('input');
      input.type = 'file'; input.accept = type + '/*'; input.multiple = true; input.hidden = true;
      input.onchange = () => { uploadFiles(input.files, type); input.value = ''; };
      input.setAttribute('aria-label', '上传参考' + names[type]);
      if (type === 'image') bar.append(button('icf-link', '剪贴板', pasteImage, 'clipboard'));
      else bar.append(el('h3', '', '参考' + names[type]));
      bar.append(button('icf-link', '上传', () => input.click(), 'upload'));
      const list = el('div', 'icf-thumbnails');
      const add = button('icf-add', '添加参考' + names[type], () => input.click(), 'plus', true);
      list.append(add);
      area.append(bar, list, input);
      area.ondragover = event => { event.preventDefault(); area.classList.add('icf-dragging'); };
      area.ondragleave = event => { if (!area.contains(event.relatedTarget)) area.classList.remove('icf-dragging'); };
      area.ondrop = event => { event.preventDefault(); area.classList.remove('icf-dragging'); uploadFiles(event.dataTransfer.files, type); };
      refsSection.append(area);
      listsByType.set(type, { list, add });
    }
    function refreshRefs() {
      const inUse = new Set(draft.refs.map(ref => ref.blob));
      for (const [blob, url] of urls) {
        if (!inUse.has(blob)) { URL.revokeObjectURL(url); urls.delete(blob); }
      }
      for (const [type, { list, add }] of listsByType) {
        list.replaceChildren();
        for (const [index, ref] of draft.refs.entries()) {
          if (ref.type !== type) continue;
          const item = el('div', 'icf-thumb');
          item.title = ref.name;
          if (type === 'image') {
            const img = el('img'); img.alt = ref.name; img.src = source(ref, urls);
            item.append(img);
          } else {
            item.innerHTML = icon(type);
            item.append(el('span', '', ref.name));
          }
          item.append(button('icf-remove', '移除 ' + ref.name, () => {
            setValue('refs', draft.refs.filter((_, i) => i !== index));
            refreshRefs();
            add.focus();
          }, 'close', true));
          list.append(item);
        }
        list.append(add);
      }
    }
    const modelSection = section('模型');
    const label = el('label', 'icf-select');
    label.innerHTML = icon('chip');
    const model = el('select'); model.setAttribute('aria-label', '模型');
    settings.models.forEach(value => model.add(new Option(value, value)));
    model.onchange = () => setValue('model', model.value);
    label.append(model);
    label.insertAdjacentHTML('beforeend', icon('chevron'));
    modelSection.append(label);
    controls.push(() => { model.value = draft.model; });

    if (isVideo) {
      const modes = group(modelSection, '模式', 'mode', settings.modes, {style:'icf-modes'});
      const hint = el('p', 'icf-note');
      modes.append(hint);
      controls.push(() => { hint.textContent = modeHints[draft.mode]; });
    }
    const output = isVideo ? modelSection : section('输出');
    group(output, isVideo ? '清晰度' : '分辨率', 'resolution', settings.qualities || settings.resolutions, {
      disabled: (settings.qualities || []).filter(quality => !settings.resolutions.includes(quality))
    });
    group(output, '宽高比', 'ratio', settings.ratios, {ratios:true});
    const custom = el('div', 'icf-custom');
    for (const [key, lab] of [['customWidth','宽'],['customHeight','高']]) {
      const wrap = el('label', '', lab);
      const input = el('input');
      input.type = 'number'; input.min = '1'; input.max = '10000'; input.step = '1';
      input.setAttribute('aria-label', '自定义比例' + lab);
      input.oninput = () => {
        if (input.value && input.validity.valid) setValue(key, input.valueAsNumber);
      };
      input.onblur = () => { input.value = draft[key]; };
      controls.push(() => { if (document.activeElement !== input) input.value = draft[key]; });
      wrap.append(input); custom.append(wrap);
    }
    controls.push(() => { custom.hidden = draft.ratio !== '自定义'; });
    output.append(custom);
    if (isVideo) {
      const field = el('label', 'icf-duration');
      const value = el('output');
      const range = el('input');
      range.type = 'range'; range.min = '4'; range.max = '15'; range.step = '1';
      range.setAttribute('aria-label', '视频时长');
      range.oninput = () => setValue('duration', range.valueAsNumber);
      field.append('时长', range, value);
      controls.push(() => { range.value = draft.duration; value.textContent = draft.duration + ' 秒'; });
      output.append(field);
    }
    function refresh() { refreshFields(); refreshRefs(); }
    async function generate() {
      if (busy) return;
      let refs = draft.refs;
      if (isVideo) {
        if (draft.mode === '文生视频') refs = [];
        if (draft.mode === '图生视频' || draft.mode === '首尾帧') {
          const needed = draft.mode === '首尾帧' ? 2 : 1;
          refs = refs.filter(ref => ref.type === 'image').slice(0, needed);
          if (refs.length < needed) {
            toast(needed === 2 ? '请依次添加首帧和尾帧图片' : '请添加一张起始参考图');
            listsByType.get('image').add.focus(); return;
          }
        }
        if (draft.mode === '参考生视频' && !refs.length) {
          toast('请添加至少一个参考素材');
          listsByType.get('image').add.focus(); return;
        }
      }
      if (!draft.prompt.trim() && !refs.length) { toast('请先填写提示词'); textarea.focus(); return; }
      busy = true; submit.disabled = true; submit.lastChild.textContent = '正在生成…';
      try { await onGenerate({ ...draft, refs: refs.slice() }); }
      catch (error) { if (alive) toast(error?.message || '生成预览失败，请重试'); }
      finally {
        busy = false;
        if (alive) { submit.disabled = false; submit.lastChild.textContent = '开始生成'; }
      }
    }
    refresh();
    function dispose() {
      alive = false;
      closePicker();
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    }
    dispose.refresh = refresh;
    return dispose;
  }
  window.IMCreationForm = Object.freeze({ createDraft, mount, suggestions });
})();
