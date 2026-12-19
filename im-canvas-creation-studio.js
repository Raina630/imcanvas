(() => {
  'use strict';

  const sessions = new Map();
  let database;

  function openHistory() {
    if (!database) {
      database = new Promise((resolve, reject) => {
        const request = indexedDB.open('im-canvas-creation-history', 1);
        request.onupgradeneeded = () => {
          const store = request.result.createObjectStore('records', { keyPath: 'id' });
          store.createIndex('workspace', 'workspace');
        };
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const connection = request.result;
          connection.onversionchange = () => { connection.close(); database = undefined; };
          resolve(connection);
        };
      }).catch(error => { database = undefined; throw error; });
    }
    return database;
  }

  async function historyOperation(mode, operation) {
    const connection = await openHistory();
    return new Promise((resolve, reject) => {
      const transaction = connection.transaction('records', mode);
      const request = operation(transaction.objectStore('records'));
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onabort = () => reject(transaction.error || new Error('记录操作已中断'));
      transaction.onerror = () => reject(transaction.error);
    });
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'im-icon');
    svg.setAttribute('aria-hidden', 'true');
    if (name === 'select' || name === 'image-add') {
      const path = document.createElementNS(ns, 'path');
      svg.setAttribute('viewBox', '0 0 24 24');
      path.setAttribute('d', name === 'select'
        ? 'M20 12v7a1.5 1.5 0 0 1-1.5 1.5h-14A1.5 1.5 0 0 1 3 19V5a1.5 1.5 0 0 1 1.5-1.5H15m-7 7.8 3.1 3.1 9-9'
        : 'M19.5 12v7.5a1.5 1.5 0 0 1-1.5 1.5h-14A1.5 1.5 0 0 1 2.5 19.5v-15A1.5 1.5 0 0 1 4 3h9m3.5 2.5h6m-3-3v6M2.8 18.8l5.3-5.3 2.6 2.4 4.4-5 4.4 4.3M9.8 8a1.6 1.6 0 1 1-3.2 0 1.6 1.6 0 0 1 3.2 0');
      svg.append(path);
    } else {
      const use = document.createElementNS(ns, 'use');
      use.setAttribute('href', '#ic-' + name);
      svg.append(use);
    }
    return svg;
  }

  function action(label, symbol, handler) {
    const button = element('button', 'im-icon-btn creation-icon-action');
    button.type = 'button';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.append(icon(symbol));
    button.addEventListener('click', handler);
    return button;
  }

  function aspectRatio(draft) {
    return draft.ratio === '自定义' ? draft.customWidth + ':' + draft.customHeight : draft.ratio;
  }

  function settings(draft, kind) {
    const ratio = aspectRatio(draft);
    if (kind === 'video') return [ratio, draft.resolution, draft.duration + 's'].join('　');
    const size = IMCreationPreview.imageDimensions(draft);
    return [ratio, draft.resolution, size?.join(' × ')].filter(Boolean).join('　');
  }

  // All three studios use the same desktop title and compact panel navigation.
  function studioHeader(root, title, symbol, panels) {
    const header = element('header', 'creation-header');
    const titleRow = element('div', 'creation-title');
    const heading = element('h1', '', title);
    heading.dataset.studioMobileMenu = '';
    heading.prepend(icon(symbol));
    titleRow.append(heading);
    const tabs = element('nav', 'creation-panel-tabs');
    tabs.setAttribute('aria-label', '工作区视图');
    header.append(titleRow, tabs);
    root.prepend(header);

    function showPanel(key) {
      root.dataset.panel = key;
      for (const tab of tabs.children) tab.setAttribute('aria-pressed', String(tab.dataset.panel === key));
    }
    for (const [key, label, panel] of panels) {
      panel.id = 'creation-' + key;
      panel.setAttribute('aria-label', label);
      const button = element('button', '', label);
      button.type = 'button';
      button.dataset.panel = key;
      button.setAttribute('aria-controls', panel.id);
      button.addEventListener('click', () => showPanel(key));
      tabs.append(button);
    }
    showPanel(panels[0][0]);
    return { titleRow, showPanel };
  }

  function render(content, { kind, toast, readProjects, generate }) {
    const workspace = IMCanvasProjectFiles.projectListKey() + '/' + kind;
    if (!sessions.has(workspace)) {
      sessions.set(workspace, {
        draft: IMCreationForm.createDraft(kind), records: [], revision: 0,
        activeId: '', pending: false, loadVersion: 0
      });
    }
    const session = sessions.get(workspace);
    const image = kind === 'image';
    const title = image ? '图片创作' : '视频创作';
    const resultIcon = image ? 'image-add' : 'video';
    const root = element('section', 'im-creation-studio');
    root.setAttribute('aria-label', title + '工作区');
    content.classList.add('im-creation-content');
    content.replaceChildren(root);
    const formHost = element('section', 'im-creation-form-host');
    const result = element('section', 'creation-result');
    const history = element('aside', 'creation-history');
    root.append(formHost, result, history);
    const { titleRow, showPanel } = studioHeader(root, title, kind, [
      ['form', '创作设置', formHost], ['result', '生成结果', result], ['history', '生成记录', history]
    ]);
    const modelTag = element('span', 'creation-model-tag');
    titleRow.append(modelTag);
    modelTag.textContent = modelTag.title = IMCreationForm.modelLabel(session.draft.model);

    const resultHead = element('header', 'creation-result-head');
    resultHead.append(element('h2', '', '生成结果'));
    const canvas = element('div', 'creation-stage');
    result.append(resultHead, canvas);
    const historyHead = element('header', 'creation-history-head');
    const count = element('span', 'creation-history-count', '0');
    const historyHeading = element('h2', '', '生成记录');
    historyHead.append(historyHeading, count);
    const toolbar = element('div', 'creation-history-tools');
    toolbar.setAttribute('role', 'group');
    toolbar.setAttribute('aria-label', '管理生成记录');
    const selection = new Set();
    let mounted = true;
    let form;
    let summary;
    let pendingError = '';
    let deleting = false;
    const mediaURLs = new Map();

    function recordSource(record) {
      if (!record.blob) return record.src;
      if (!mediaURLs.has(record.id)) mediaURLs.set(record.id, URL.createObjectURL(record.blob));
      return mediaURLs.get(record.id);
    }

    function newCreation() {
      Object.assign(session.draft, IMCreationForm.createDraft(kind));
      session.activeId = '';
      pendingError = '';
      selection.clear();
      form.refresh();
      showPanel('form');
      update();
      formHost.querySelector('textarea')?.focus();
    }

    const newButton = action('新建创作', 'plus', newCreation);
    const selectAll = action('全选记录', 'select', () => {
      const all = selection.size === session.records.length;
      selection.clear();
      if (!all) session.records.forEach(record => selection.add(record.id));
      updateSelection();
    });
    const remove = action('删除选中记录', 'trash', () => {
      if (!selection.size || deleting) return;
      confirmCount.textContent = '确定删除选中的 ' + selection.size + ' 条记录吗？';
      confirmDelete.showModal();
      cancelButton.focus();
    });
    toolbar.append(newButton, selectAll, remove);
    const list = element('div', 'creation-history-list');
    historyHead.append(toolbar);
    history.append(historyHead, list);

    const confirmDelete = element('dialog', 'im-dialog creation-delete-dialog');
    const dialogTitle = element('h2', '', '删除生成记录');
    dialogTitle.id = 'creation-delete-heading';
    confirmDelete.setAttribute('aria-labelledby', dialogTitle.id);
    const dialogHead = element('div', 'im-dialog-heading');
    dialogHead.append(dialogTitle, action('关闭', 'x', () => confirmDelete.close()));
    const confirmCount = element('p');
    const dialogBody = element('div', 'im-dialog-body');
    dialogBody.append(confirmCount);
    const dialogFooter = element('div', 'im-dialog-footer');
    const cancelButton = element('button', 'im-neutral', '取消');
    const deleteButton = element('button', 'im-primary danger', '删除记录');
    cancelButton.type = deleteButton.type = 'button';
    cancelButton.addEventListener('click', () => confirmDelete.close());
    deleteButton.addEventListener('click', deleteSelection);
    dialogFooter.append(cancelButton, deleteButton);
    confirmDelete.append(dialogHead, dialogBody, dialogFooter);
    root.append(confirmDelete);

    async function deleteSelection() {
      if (deleting || !selection.size) return;
      deleting = true;
      const ids = new Set(selection);
      const stored = session.records.filter(record => ids.has(record.id) && !record.temporary);
      deleteButton.disabled = true;
      try {
        if (stored.length) {
          await historyOperation('readwrite', store => { stored.forEach(record => store.delete(record.id)); });
        }
        session.loadVersion++;
        session.records = session.records.filter(record => !ids.has(record.id));
        if (ids.has(session.activeId)) session.activeId = '';
        selection.clear();
        if (mounted) {
          confirmDelete.close();
          toast('已删除 ' + ids.size + ' 条记录');
        }
        session.notify?.();
      } catch {
        if (mounted) toast('删除失败，请重试');
      } finally {
        deleting = false;
        deleteButton.disabled = false;
        if (mounted) updateSelection();
      }
    }

    function updateSelection() {
      const all = session.records.length > 0 && selection.size === session.records.length;
      selectAll.title = all ? '取消全选' : '全选记录';
      selectAll.setAttribute('aria-label', selectAll.title);
      selectAll.setAttribute('aria-pressed', String(all));
      selectAll.disabled = !session.records.length || deleting;
      remove.disabled = !selection.size || deleting;
      newButton.disabled = session.pending;
      list.querySelectorAll('input').forEach(input => { input.checked = selection.has(input.value); });
      list.querySelectorAll('.creation-history-preview').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.id === session.activeId));
      });
    }

    function drawHistory() {
      count.textContent = String(session.records.length);
      const existing = new Set(session.records.map(record => record.id));
      for (const id of selection) if (!existing.has(id)) selection.delete(id);
      for (const [id, url] of mediaURLs) {
        if (!existing.has(id)) { URL.revokeObjectURL(url); mediaURLs.delete(id); }
      }
      const fragment = document.createDocumentFragment();
      if (!session.records.length) {
        const empty = element('div', 'creation-history-empty');
        empty.append(icon('clock'), element('p', '', '暂无生成记录'));
        fragment.append(empty);
      }
      session.records.forEach(record => {
        const tile = element('div', 'creation-history-tile');
        const button = element('button', 'creation-history-preview');
        button.type = 'button';
        button.dataset.id = record.id;
        const recordTitle = record.prompt || record.name;
        button.title = recordTitle;
        button.setAttribute('aria-label', '查看预览，' + recordTitle);
        const src = recordSource(record);
        if (image || record.poster) {
          const img = element('img');
          img.src = record.poster || src;
          img.alt = '';
          img.loading = 'lazy';
          button.append(img);
        } else {
          const thumb = element('video');
          thumb.preload = 'metadata';
          thumb.muted = true;
          thumb.playsInline = true;
          thumb.src = src;
          button.append(thumb);
        }
        button.append(element('span', 'creation-record-label', record.label));
        button.addEventListener('click', () => {
          session.activeId = record.id;
          pendingError = '';
          showPanel('result');
          drawResult();
          updateSelection();
        });
        const check = element('input', 'im-media-checkbox creation-record-check');
        check.type = 'checkbox';
        check.value = record.id;
        check.setAttribute('aria-label', '选择记录，' + recordTitle);
        check.addEventListener('change', () => {
          if (check.checked) selection.add(record.id);
          else selection.delete(record.id);
          updateSelection();
        });
        tile.append(button, check);
        fragment.append(tile);
      });
      list.replaceChildren(fragment);
      updateSelection();
    }

    function updateSummary() {
      const draft = session.draft;
      modelTag.textContent = modelTag.title = IMCreationForm.modelLabel(draft.model);
      if (!summary) return;
      summary.textContent = settings(draft, kind);
      const [width, height] = aspectRatio(draft).split(':').map(Number);
      // Keep extreme custom crops legible; the caption retains the exact dimensions.
      const ratio = width > 0 && height > 0 ? Math.max(.5, Math.min(3, width / height)) : 16 / 9;
      summary.parentElement.style.setProperty('--creation-frame-ratio', ratio);
    }

    function drawResult() {
      summary = null;
      const record = session.records.find(row => row.id === session.activeId);
      const group = element('div', 'creation-result-group');
      if (record) {
        const media = element(image ? 'img' : 'video', 'creation-output-media');
        const src = recordSource(record);
        if (image) media.alt = record.name || '图片预览';
        else {
          media.controls = true;
          media.muted = record.settings?.sound === false;
          media.playsInline = true;
          media.preload = 'metadata';
          if (record.poster) media.poster = record.poster;
        }
        media.src = src;
        const frame = element('div', 'creation-output-frame');
        if (!image && record.settings?.watermark) {
          const wrapper = element('div', 'canvas-video-watermarked');
          wrapper.append(media, element('span', 'canvas-video-watermark', 'IM 画布'));
          frame.append(wrapper);
        } else frame.append(media);
        const detail = element('div', 'creation-output-detail');
        const info = element('div', 'creation-output-info');
        info.append(element('strong', '', record.label), element('span', '', record.name));
        const save = element('a', 'im-neutral creation-download', '下载预览');
        save.href = src;
        const extension = record.blob?.type.split('/')[1]?.split(';')[0] || record.src?.split('?')[0].match(/\.(\w+)$/)?.[1];
        save.download = /\.\w+$/.test(record.name) || !extension ? record.name : record.name + '.' + extension;
        detail.append(info, save);
        group.classList.add('has-output');
        group.append(frame, detail);
        if (record.settings) {
          const options = record.settings;
          const values = [IMCreationForm.modelLabel(options.model), options.ratio, options.resolution, options.duration && options.duration + 's'];
          group.append(element('p', 'creation-record-settings', '创作设置　' + values.filter(Boolean).join(' · ')));
        }
        if (record.prompt) group.append(element('p', 'creation-output-prompt', record.prompt));
        canvas.replaceChildren(group);
        return;
      }

      const blank = element('div', 'creation-blank');
      const loading = session.pending && session.activeId === 'pending';
      if (loading || pendingError) blank.setAttribute('role', 'status');
      const mark = element('span', 'creation-blank-mark');
      mark.append(icon(resultIcon));
      blank.append(mark, element('h3', '', loading ? '正在准备预览' : pendingError ? '预览生成失败' : '生成结果会显示在这里'));
      blank.append(element('p', '', loading ? '预览完成后会保存到生成记录' : pendingError || ('写下提示词，生成你的第一' + (image ? '张图' : '段视频'))));
      summary = element('span', 'creation-output-spec');
      blank.append(summary);
      updateSummary();
      group.append(blank);
      if (!loading && !pendingError) {
        const suggestions = element('div', 'creation-suggestions');
        suggestions.setAttribute('role', 'group');
        suggestions.setAttribute('aria-label', '提示词示例');
        IMCreationForm.suggestions[kind].forEach(prompt => {
          const button = element('button', '', prompt);
          button.type = 'button';
          button.addEventListener('click', () => {
            session.draft.prompt = prompt;
            form.refresh();
            showPanel('form');
            formHost.querySelector('.icf-panel').scrollTop = 0;
            formHost.querySelector('textarea')?.focus({ preventScroll: true });
          });
          suggestions.append(button);
        });
        group.append(suggestions);
      }
      canvas.replaceChildren(group);
    }

    function update() { drawHistory(); drawResult(); }
    session.notify = update;

    async function loadHistory() {
      const version = ++session.loadVersion;
      try {
        const rows = await historyOperation('readonly', store => store.index('workspace').getAll(workspace));
        if (version !== session.loadVersion) return;
        const temporary = session.records.filter(record => record.temporary);
        session.records = rows.concat(temporary).sort((a, b) => b.created - a.created || (a.index || 0) - (b.index || 0));
        session.revision = Math.max(session.revision, ...session.records.map(record => record.revision));
        session.notify?.();
      } catch {
        if (mounted) toast('当前浏览器仅在本页保留生成记录');
      }
    }

    const ready = loadHistory();
    async function submit(input) {
      if (session.pending) throw new Error('预览正在生成，请稍候');
      const snapshot = { ...input, refs: [...input.refs] };
      session.pending = true;
      session.activeId = 'pending';
      pendingError = '';
      showPanel('result');
      update();
      try {
        await ready;
        const revision = ++session.revision;
        const output = await generate({ kind, draft: snapshot, revision });
        const items = output?.items || [output];
        if (!items.length || items.some(item => !item?.src && !item?.blob)) throw new Error('没有可显示的预览，请重试');
        const created = Date.now();
        const records = items.map((item, index) => ({
          workspace, id: globalThis.crypto?.randomUUID?.() || created + '-' + Math.random().toString(36).slice(2),
          created, index, revision, prompt: snapshot.prompt,
          settings: {
            model: snapshot.model, ratio: aspectRatio(snapshot), resolution: snapshot.resolution,
            ...(image ? { quantity: items.length } : {
              duration: snapshot.duration, sound: snapshot.sound, watermark: snapshot.watermark
            })
          },
          label: item.label || '本地预览', name: item.name || (image ? '图片预览' : '视频预览'),
          src: item.src, blob: item.blob, poster: item.poster
        }));
        try { await historyOperation('readwrite', store => { records.forEach(record => store.add(record)); }); }
        catch {
          records.forEach(record => { record.temporary = true; });
          if (mounted) toast('预览已完成，当前记录暂存于本页');
        }
        session.loadVersion++;
        session.records.unshift(...records);
        if (session.activeId === 'pending') session.activeId = records[0].id;
      } catch (error) {
        if (session.activeId === 'pending') {
          session.activeId = '';
          pendingError = error.message || '请重新生成预览';
        }
        if (mounted) throw error;
      } finally {
        session.pending = false;
        session.notify?.();
      }
    }

    form = IMCreationForm.mount(formHost, {
      kind, draft: session.draft, toast, readProjects, onChange: updateSummary, onGenerate: submit
    });
    update();

    return () => {
      mounted = false;
      session.notify = null;
      form();
      confirmDelete.close();
      for (const url of mediaURLs.values()) URL.revokeObjectURL(url);
      mediaURLs.clear();
      content.classList.remove('im-creation-content');
    };
  }

  window.IMCreationStudio = { render, studioHeader };
})();
