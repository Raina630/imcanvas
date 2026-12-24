// Browse assets used or created by each canvas.
(() => {
  'use strict';
  let nextProjectPickerId = 0;
  const labels = { image: '图片', video: '视频', audio: '音频', text: '文本', person: '数字人', file: '文件' };
  const shapes = {
    image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.3"/><path d="m4 18 5-5 3 3 4-5 5 6"/>',
    video:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
    audio:'<path d="M9 17V5l11-2v12M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/>',
    file:'<path d="M5 3h9l5 5v13H5zM14 3v5h5"/>',
    text:'<path d="M5 3h9l5 5v13H5zM14 3v5h5M8 12h8M8 16h6"/>',
    person:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    check:'<path d="m5 12 4 4L19 6"/>'
  };
  function icon(name, size = 17) {
    return '<svg aria-hidden="true" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' + shapes[name] + '</svg>';
  }
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function mediaType(file) {
    if (file.assetType && Object.hasOwn(labels, file.assetType)) return file.assetType;
    if (file.type === 'digital-human') return 'person';
    if (window.IMCanvasProjectFiles.isTextAsset(file)) return 'text';
    const type = file.type.split('/')[0];
    if (['image','video','audio'].includes(type)) return type;
    const extension = file.name.split('.').pop().toLowerCase();
    if (/^(jpe?g|png|gif|svg|webp|bmp|avif)$/.test(extension)) return 'image';
    if (/^(mp4|mov|m4v|webm|ogv)$/.test(extension)) return 'video';
    if (/^(mp3|wav|aac|ogg|m4a|flac)$/.test(extension)) return 'audio';
    return 'file';
  }
  function render(container, { readProjects, editorURL, initialType = '' }) {
    if (!['', 'text', 'image', 'video', 'audio'].includes(initialType)) initialType = '';
    const media = window.IMCanvasProjectFiles;
    const projectListKey = media.projectListKey();
    const root = element('section', 'im-library im-project-library');
    root.innerHTML = '<header class="im-lib-heading impl-heading">' +
      '<div class="impl-project im-clearable-selection"><h1 aria-labelledby="impl-heading-value"><button type="button" class="impl-project-trigger" data-project role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-label="所属画布"><span id="impl-heading-value" data-project-value>画布素材</span><span class="impl-project-indicator" aria-hidden="true"><img class="impl-project-caret" src="assets/workspace/figma-project-chevron.svg" alt=""></span></button></h1>' +
      '<button type="button" class="im-selection-clear" aria-label="清除所属画布筛选" title="清除所属画布筛选" hidden><img src="assets/workspace/detail-close.svg" alt=""></button></div>' +
      '<div class="im-lib-tools impl-tools"><label class="im-lib-search"><span class="impl-search-icon" aria-hidden="true"><img src="assets/asset-picker/3950c.svg" alt=""></span>' +
      '<input type="search" placeholder="素材名称" aria-label="搜索项目素材"></label>' +
      '</div></header>' +
      '<div class="im-lib-results-head"><fieldset class="impl-types" aria-label="筛选项目素材类型">' +
      Object.entries({'':'全部', text:'文本', image:'图片', video:'视频', audio:'音频'}).map(([value, label]) =>
        '<label><input type="radio" name="impl-type" value="' + value + '"' + (value === initialType ? ' checked' : '') + '><span>' + label + '</span></label>'
      ).join('') + '</fieldset></div>' +
      '<h2 class="impl-result-title">素材结果</h2><p class="impl-status" role="status" hidden></p><div class="im-lib-grid" aria-label="项目素材列表"></div>';
    container.replaceChildren(root);
    const $ = selector => root.querySelector(selector);
    const select = $('[data-project]'), projectValue = $('[data-project-value]');
    const projectPicker = $('.impl-project'), clearProject = $('.im-selection-clear');
    const search = $('input[type=search]'), filter = $('.impl-types'), grid = $('.im-lib-grid');
    const urls = new Map();
    const pageSize = 48;
    let visibleCount = pageSize;
    let activeId = '', projects = [], assets = [], ticket = 0, alive = true, loading = false, loadingMore = false, displayVersion = 0;
    let loadMoreObserver = null;
    let readError = '', previewDialog = null, previewedFile = null, targetDialog = null, projectMenu = null;

    function closeProjectPicker(returnFocus = false) {
      if (!projectMenu) return;
      const current = projectMenu;
      projectMenu = null;
      current.listeners.abort();
      current.panel.remove();
      select.setAttribute('aria-expanded', 'false');
      select.removeAttribute('aria-controls');
      select.removeAttribute('aria-activedescendant');
      if (returnFocus && select.isConnected) select.focus({ preventScroll: true });
    }
    function openProjectPicker() {
      if (!projects.length || projectMenu || select.disabled) return;
      const panel = element('div', 'impl-project-menu impl-canvas-menu');
      panel.id = 'impl-project-menu-' + ++nextProjectPickerId;
      panel.setAttribute('role', 'listbox');
      panel.setAttribute('aria-label', '所属画布选项');
      const choices = projects;
      const buttons = choices.map(project => {
        const button = element('button', 'impl-project-option');
        button.type = 'button';
        button.tabIndex = -1;
        button.id = panel.id + '-' + (project.id || 'all');
        button.dataset.projectId = project.id;
        button.setAttribute('role', 'option');
        const title = element('span', 'impl-project-option-title', project.title);
        const check = element('span', 'impl-project-option-check');
        check.setAttribute('aria-hidden', 'true');
        check.innerHTML = '<img src="assets/workspace/public-filter-check.svg" alt="">';
        button.append(title, check);
        panel.append(button);
        return button;
      });
      const listeners = new AbortController(), { signal } = listeners;
      let highlighted = Math.max(0, choices.findIndex(project => project.id === activeId));
      const current = { panel, listeners };
      projectMenu = current;
      panel.toggleAttribute('data-unfiltered', !activeId);
      select.setAttribute('aria-expanded', 'true');
      select.setAttribute('aria-controls', panel.id);
      document.body.append(panel);

      function highlight(index) {
        highlighted = (index + buttons.length) % buttons.length;
        buttons.forEach((button, i) => {
          const selected = choices[i].id === activeId;
          button.setAttribute('aria-selected', String(selected));
          button.toggleAttribute('data-highlighted', i === highlighted);
        });
        select.setAttribute('aria-activedescendant', buttons[highlighted].id);
        buttons[highlighted].scrollIntoView({ block: 'nearest' });
      }
      function choose(index) {
        const id = choices[index].id;
        closeProjectPicker(true);
        syncProjects(false, id);
      }
      function place() {
        if (!select.isConnected || !panel.isConnected) { closeProjectPicker(); return; }
        const rect = select.getBoundingClientRect();
        const viewport = window.visualViewport;
        const left = viewport?.offsetLeft ?? 0, top = viewport?.offsetTop ?? 0;
        const width = viewport?.width ?? document.documentElement.clientWidth;
        const height = viewport?.height ?? document.documentElement.clientHeight;
        if (rect.bottom <= top || rect.top >= top + height || rect.right <= left || rect.left >= left + width) {
          closeProjectPicker(); return;
        }
        const margin = 8, gap = 5;
        const panelWidth = Math.min(304, width - margin * 2);
        panel.style.width = panelWidth + 'px';
        const below = top + height - margin - rect.bottom - gap;
        const above = rect.top - top - margin - gap;
        panel.style.maxHeight = 'none';
        const naturalHeight = panel.scrollHeight + 2;
        const limit = parseFloat(getComputedStyle(panel).getPropertyValue('--im-project-menu-max-height')) || 360;
        const upward = below < Math.min(naturalHeight, limit) && above > below;
        panel.style.maxHeight = Math.max(0, Math.min(limit, upward ? above : below)) + 'px';
        panel.style.left = Math.max(left + margin, Math.min(rect.left, left + width - margin - panelWidth)) + 'px';
        panel.style.top = (upward ? rect.top - gap - panel.offsetHeight : rect.bottom + gap) + 'px';
      }
      function outside(event) {
        if (!panel.contains(event.target) && !projectPicker.contains(event.target)) closeProjectPicker();
      }
      panel.addEventListener('pointerdown', event => {
        const option = event.target.closest('[role="option"]');
        if (option) event.preventDefault();
      }, { signal });
      panel.addEventListener('pointermove', event => {
        const index = buttons.indexOf(event.target.closest('[role="option"]'));
        if (index >= 0 && index !== highlighted) highlight(index);
      }, { signal });
      panel.addEventListener('click', event => {
        const index = buttons.indexOf(event.target.closest('[role="option"]'));
        if (index >= 0) choose(index);
      }, { signal });
      document.addEventListener('pointerdown', outside, { capture: true, signal });
      document.addEventListener('focusin', outside, { signal });
      document.addEventListener('scroll', event => { if (!panel.contains(event.target)) place(); }, { capture: true, passive: true, signal });
      window.addEventListener('resize', place, { passive: true, signal });
      window.visualViewport?.addEventListener('scroll', place, { passive: true, signal });
      window.visualViewport?.addEventListener('resize', place, { passive: true, signal });
      place();
      if (projectMenu === current) highlight(highlighted);
    }
    function moveProjectHighlight(direction) {
      const buttons = projectMenu?.panel.querySelectorAll('[role="option"]');
      if (!buttons?.length) return;
      const index = Array.from(buttons).findIndex(button => button.id === select.getAttribute('aria-activedescendant'));
      const next = direction === 'first' ? 0 : direction === 'last' ? buttons.length - 1 : (index + direction + buttons.length) % buttons.length;
      buttons.forEach((button, i) => {
        button.setAttribute('aria-selected', String(button.dataset.projectId === activeId));
        button.toggleAttribute('data-highlighted', i === next);
      });
      select.setAttribute('aria-activedescendant', buttons[next].id);
      buttons[next].scrollIntoView({ block: 'nearest' });
    }

    function status(text, isError = false) {
      const line = $('.impl-status');
      line.textContent = text;
      line.hidden = !text;
      line.classList.toggle('error', isError);
    }
    function forgetStaleURLs(validIds) {
      for (const [id,url] of urls) {
        if (!validIds || !validIds.has(id)) { URL.revokeObjectURL(url); urls.delete(id); }
      }
    }
    const keyOf = file => file.key || JSON.stringify([file.projectId || '', file.id]);
    const blobKeyOf = file => {
      const face = file.person?.faceRef;
      return face ? JSON.stringify([face.source, face.projectId || '', face.id]) : keyOf(file);
    };
    const owner = file => (file.canvasIds || []).map(id => projects.find(p => p.id === id)?.title).filter(Boolean).join('、')
      || (file.sample ? '共享示例素材' : '');
    const sourceProjects = file => projects.filter(project =>
      file.canvasIds?.includes(project.id) || project.id === file.demoCanvasId);
    const editTimeFormat = new Intl.DateTimeFormat('zh-CN', {
      year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'
    });
    const editDateFormat = new Intl.DateTimeFormat('zh-CN', { year:'numeric', month:'2-digit', day:'2-digit' });
    function editTime(file) {
      const timestamps = [file.updatedAt, file.modifiedAt, file.person?.updatedAt,
        file.createdAt, file.generatedAt, file.added, file.person?.createdAt,
        /^\d{13}(?:-|$)/.test(file.id) ? Number(file.id.slice(0,13)) : null,
        file.lastModified, file.blob?.lastModified];
      const parse = value => {
        if (value === undefined || value === null || value === '') return NaN;
        const timestamp = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
        const time = new Date(timestamp).getTime();
        return time > 0 ? time : NaN;
      };
      const ownTime = timestamps.map(parse).find(Number.isFinite);
      const canvasTime = Math.max(...(file.canvasIds || [file.projectId]).map(id => {
        const project = projects.find(item => item.id === id);
        return parse(project?.updatedAt);
      }).filter(Number.isFinite));
      const timestamp = ownTime ?? canvasTime;
      const line = element('small');
      if (!Number.isFinite(timestamp)) { line.textContent = '暂无编辑时间'; return line; }
      const date = new Date(timestamp);
      const dateLabel = editDateFormat.formatToParts(date).filter(part => part.type !== 'literal').map(part => part.value).join('.');
      const time = element('time', '', dateLabel);
      time.dateTime = date.toISOString();
      line.title = (ownTime === undefined ? '画布编辑时间 ' : '编辑时间 ') + editTimeFormat.format(date);
      line.append('编辑于 ', time);
      return line;
    }
    const voiceName = file => typeof file.person?.voice === 'string' ? file.person.voice : file.person?.voiceRef?.name;
    const previewInfo = file => [labels[mediaType(file)], voiceName(file), owner(file)].filter(Boolean).join(' · ');
    function source(file) {
      if (file.assetType === 'person' && file.person?.face) return file.person.face;
      if (file.src || !file.blob) return file.src || '';
      const key = blobKeyOf(file);
      if (!urls.has(key)) urls.set(key, URL.createObjectURL(file.blob));
      return urls.get(key);
    }
    function closePreview() {
      if (previewDialog?.open) previewDialog.close();
      previewDialog?.remove();
      previewDialog = null; previewedFile = null;
    }
    function previewDescription(file) {
      const canvasNames = owner(file);
      return file.description || (canvasNames ? '来自“' + canvasNames + '”的项目素材，可在画布中继续使用。' : '项目素材预览。');
    }
    function updatePreviewDetails(file) {
      const viewCanvas = previewDialog?.querySelector('.iad-view-canvas');
      if (viewCanvas) {
        viewCanvas.disabled = !sourceProjects(file).length;
        viewCanvas.title = viewCanvas.disabled ? '此素材未关联可查看的画布' : '';
      }
      const details = previewDialog?.querySelector('.impl-preview-details');
      if (!details) return;
      const title = details.querySelector('[data-preview-title]');
      const description = details.querySelector('[data-preview-description]');
      const canvases = details.querySelector('[data-preview-canvases]');
      const category = details.querySelector('[data-preview-category]');
      const format = details.querySelector('[data-preview-format]');
      title.textContent = file.name.replace(/\.[^.]+$/u, '');
      description.textContent = previewDescription(file);
      const names = owner(file).split('、').filter(Boolean);
      canvases.replaceChildren(...names.map(name => element('span', 'impl-preview-chip', name)));
      category.textContent = names.join('、') || '未关联画布';
      const extension = file.name.match(/\.([^.]+)$/u)?.[1]?.toUpperCase();
      format.textContent = extension || labels[mediaType(file)] || '—';
    }
    function downloadPreviewFile(file) {
      const href = file.blob ? URL.createObjectURL(file.blob) : source(file);
      if (!href) return;
      const anchor = element('a');
      anchor.href = href; anchor.download = file.name; anchor.rel = 'noopener';
      document.body.append(anchor); anchor.click(); anchor.remove();
      if (file.blob) setTimeout(() => URL.revokeObjectURL(href), 1000);
    }
    async function addPreviewFile(file, projectId) {
      if (!readProjects().some(project => project.id === projectId)) throw new Error('目标画布已删除，请重新选择。');
      let blob = file.blob;
      if (!blob) {
        const response = await fetch(source(file));
        if (!response.ok) throw new Error('素材读取失败，请重试。');
        blob = await response.blob();
      }
      const copy = new File([blob], file.name, { type: file.type || blob.type || 'application/octet-stream' });
      await media.add(projectId, [copy]);
      if (!activeId || activeId === projectId) await load();
    }
    function viewSourceCanvas(file) {
      const getChoices = () => sourceProjects(file);
      const choices = getChoices();
      if (!choices.length) return;
      if (choices.length === 1) {
        location.assign(editorURL(choices[0]));
        return;
      }
      chooseTarget(projectId => {
        const project = getChoices().find(item => item.id === projectId);
        if (project) location.assign(editorURL(project));
      }, { title:'选择要查看的画布', action:'去画布查看', getChoices });
    }
    function preview(file) {
      closePreview();
      const detail = window.IMAssetDetail, type = mediaType(file);
      const rows = [['素材格式', detail.format(file)], ['素材尺寸', file.width && file.height ? file.width + '×' + file.height : '—'], ['文件大小', detail.size(file.size || file.blob?.size)], ['创建时间', detail.date(file.createdAt || file.added || file.lastModified)]];
      previewedFile = file;
      previewDialog = detail.open(root, {
        header:'画布素材', title:file.name.replace(/\.[^.]+$/u, ''), type,
        file:{...file, src:source(file)}, rows,
        onDimensions:(w,h,dl) => { dl.children[1].querySelector('dd').textContent = w + '×' + h; },
        onClose:() => { previewDialog = null; previewedFile = null; },
        onAdd:() => chooseTarget(projectId => {
          addPreviewFile(file, projectId).catch(error => status(error.message || '添加素材失败，请重试。', true));
        }, { title:'添加到画布', action:'添加素材' }),
        onViewCanvas:editorURL && (() => viewSourceCanvas(file))
      });
      updatePreviewDetails(file);
    }
    function card(file) {
      const kind = mediaType(file);
      const article = element('article','im-lib-card');
      const button = element('button','im-lib-card-open');
      button.type = 'button'; button.setAttribute('aria-label','预览 ' + file.name);
      const thumb = element('span','im-lib-thumb');
      if (file.poster || (['image','person'].includes(kind) && source(file))) {
        const img = new Image(); img.alt = ''; img.loading = 'lazy'; img.src = file.poster || source(file); thumb.append(img);
      } else if (kind === 'video' && source(file)) {
        const video = element('video'); video.muted = true; video.playsInline = true; video.preload = 'none'; video.src = source(file); thumb.append(video);
      } else if (kind === 'text') {
        const excerpt = element('span', 'impl-text-excerpt', file.text || '');
        thumb.append(excerpt);
        if (file.text == null && file.blob) {
          file.blob.slice(0, 1024).text().then(text => { excerpt.textContent = text; }).catch(() => {});
        }
      } else {
        const audio = element('span','im-lib-audio'); audio.innerHTML = icon(kind,36); thumb.append(audio);
      }
      if (kind !== 'image' && kind !== 'video') thumb.append(element('span','im-lib-kind',labels[kind]));
      if (kind === 'video') {
        const play = element('span', 'im-lib-play');
        play.setAttribute('aria-hidden', 'true');
        play.innerHTML = '<img src="assets/workspace/public-library-play.svg" alt="">';
        thumb.append(play);
      }
      const caption = element('span','im-lib-caption');
      const title = element('strong','',file.name); title.title = file.name;
      caption.append(title, editTime(file));
      button.append(thumb, caption); button.onclick = () => preview(file); article.append(button);
      return article;
    }
    function filteredItems() {
      const q = search.value.trim().toLocaleLowerCase();
      const type = filter.querySelector('input:checked').value;
      return assets.filter(file => mediaType(file) !== 'person' && (!type || mediaType(file) === type) &&
        [file.name, voiceName(file)].filter(Boolean).join(' ').toLocaleLowerCase().includes(q));
    }
    function observeLoadMore() {
      loadMoreObserver?.disconnect();
      const sentinel = grid.querySelector('.impl-load-more');
      if (!sentinel || typeof IntersectionObserver !== 'function') return;
      loadMoreObserver = loadMoreObserver || new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) loadMore();
      }, { rootMargin: '0px 0px 24px' });
      loadMoreObserver.observe(sentinel);
    }
    function appendLoadMore(items) {
      loadMoreObserver?.disconnect();
      if (visibleCount >= items.length) return;
      const sentinel = element('div', 'impl-load-more', '继续上滑加载更多');
      sentinel.setAttribute('role', 'status');
      sentinel.setAttribute('aria-live', 'polite');
      grid.append(sentinel);
      observeLoadMore();
    }
    function loadMore() {
      if (loadingMore) return;
      const items = filteredItems();
      if (visibleCount >= items.length) return;
      loadingMore = true;
      const version = displayVersion;
      const sentinel = grid.querySelector('.impl-load-more');
      if (sentinel) sentinel.textContent = '加载中…';
      const start = visibleCount;
      const append = () => {
        if (!alive || version !== displayVersion) { loadingMore = false; return; }
        visibleCount = Math.min(visibleCount + pageSize, items.length);
        sentinel?.remove();
        grid.append(...items.slice(start, visibleCount).map(card));
        loadingMore = false;
        appendLoadMore(items);
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(append);
      else setTimeout(append, 0);
    }
    function display(reset = false) {
      const q = search.value.trim().toLocaleLowerCase();
      const type = filter.querySelector('input:checked').value;
      const items = filteredItems();
      loadingMore = false;
      displayVersion += 1;
      if (reset) visibleCount = pageSize;
      loadMoreObserver?.disconnect();
      grid.replaceChildren();
      if (items.length) {
        visibleCount = Math.min(Math.max(visibleCount, pageSize), items.length);
        grid.append(...items.slice(0, visibleCount).map(card));
        appendLoadMore(items);
        return;
      }
      const empty = element('div','im-lib-empty');
      empty.append(element('strong','',readError || (loading ? '正在读取项目素材…' : q || type ? '没有匹配的素材' : !projects.length ? '还没有画布项目' : '暂无项目素材')));
      if (!projects.length && !readError && !loading && !q && !type) { const a = element('a','im-lib-btn','前往我的画布'); a.href = '#projects'; empty.append(a); }
      if (readError) { const retry = element('button','im-lib-btn','重试'); retry.type = 'button'; retry.onclick = () => syncProjects(true); empty.append(retry); }
      grid.append(empty);
    }
    async function load() {
      const generation = ++ticket;
      if (!projects.length) { loading = false; assets = []; forgetStaleURLs(); display(true); return; }
      loading = true; readError = ''; display();
      try {
        const ids = activeId ? [activeId] : projects.map(p => p.id);
        const lists = await Promise.allSettled(ids.map(id => media.listCanvasAssets(id)));
        if (!alive || ticket !== generation) return;
        const unique = new Map();
        const usedSamples = new Map();
        const loaded = lists.filter(result => result.status === 'fulfilled');
        if (!loaded.length) throw Error('项目素材读取失败');
        const partialFailure = '部分画布素材读取失败，请刷新重试。';
        if (loaded.length < lists.length) status(partialFailure, true);
        else if ($('.impl-status').textContent === partialFailure) status('');
        for (const file of loaded.flatMap(result => result.value)) {
          const key = keyOf(file);
          const existing = unique.get(key);
          if (existing) {
            if (!existing.canvasIds.includes(file.projectId)) existing.canvasIds.push(file.projectId);
          } else {
            const asset = { ...file, canvasIds: [file.projectId] };
            unique.set(key, asset);
            if (file.ref?.source === 'sample') usedSamples.set(file.ref.id, asset);
          }
        }
        assets = [...unique.values()];
        for (const sample of media.samples) {
          if (activeId && activeId !== sample.demoCanvasId) continue;
          const canvasIds = projects.some(project => project.id === sample.demoCanvasId) ? [sample.demoCanvasId] : [];
          const existing = usedSamples.get(sample.id);
          if (!existing) assets.push({ ...sample, canvasIds });
          else if (canvasIds.length && !existing.canvasIds.includes(sample.demoCanvasId)) existing.canvasIds.push(sample.demoCanvasId);
        }
        forgetStaleURLs(new Set(assets.map(blobKeyOf)));
      } catch {
        if (!alive || ticket !== generation) return;
        assets = []; readError = '项目素材读取失败，请重试。';
      }
      if (alive && generation === ticket) { loading = false; display(true); }
    }
    function updateTargetChoices() {
      if (targetDialog?.open) targetDialog.refreshChoices();
    }
    function syncProjects(reload = false, desired = activeId) {
      const previous = activeId;
      const previousProjects = projects;
      try {
        projects = readProjects();
        activeId = projects.some(p => p.id === desired) ? desired : '';
        projectValue.textContent = projects.find(p => p.id === activeId)?.title || '画布素材';
        select.title = activeId ? projectValue.textContent : '筛选所属画布';
        select.setAttribute('aria-valuetext', activeId ? projectValue.textContent : '全部画布');
        readError = '';
      } catch {
        projects = []; activeId = ''; projectValue.textContent = '画布素材'; select.title = '画布项目读取失败，请重试。'; select.setAttribute('aria-valuetext', '画布项目读取失败'); readError = '画布项目读取失败，请重试。';
      }
      if (projectMenu && (projects.length !== previousProjects.length || projects.some((p, i) => p.id !== previousProjects[i]?.id || p.title !== previousProjects[i]?.title))) closeProjectPicker();
      clearProject.hidden = !activeId;
      const changed = previousProjects.length !== projects.length ||
        previousProjects.some((p, i) => p.id !== projects[i]?.id || p.title !== projects[i]?.title);
      if (changed) updateTargetChoices();
      select.disabled = !projects.length;
      search.disabled = filter.disabled = false;
      if (activeId !== previous) {
        closePreview(); status(''); assets = []; visibleCount = pageSize;
      } else if (previewedFile && changed) {
        if (!projects.length || (!previewedFile.sample && !projects.some(p => previewedFile.canvasIds?.includes(p.id)))) closePreview();
        else updatePreviewDetails(previewedFile);
      }
      if (!projects.length || changed || activeId !== previous || reload) load();
    }
    function chooseTarget(proceed, { title = '选择目标画布', action = '添加素材', getChoices = () => projects } = {}) {
      let choices = getChoices();
      if (!choices.length || targetDialog?.open) return;
      const d = element('dialog','im-lib-dialog impl-target-dialog'); d.setAttribute('aria-label',title);
      d.innerHTML = '<div class="im-lib-dhead"><h2>' + title + '</h2><button type="button" data-close aria-label="关闭">' + icon('close') + '</button></div>' +
        '<form><div class="impl-target-field"><label>目标画布</label><button type="button" class="impl-target-trigger" role="combobox" aria-label="选择目标画布" aria-haspopup="listbox" aria-expanded="false"><span>请选择画布</span><img class="impl-project-caret" src="assets/workspace/figma-project-chevron.svg" alt=""></button></div><div class="im-lib-footer"><button type="button" class="im-lib-btn" data-close>取消</button>' +
        '<button type="submit" class="im-lib-btn primary" disabled>' + action + '</button></div></form>';
      d.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => d.close(); });
      const field = d.querySelector('.impl-target-trigger'), submit = d.querySelector('[type=submit]');
      const panel = element('div','impl-project-menu impl-target-menu');
      panel.id = 'impl-target-menu-' + ++nextProjectPickerId;
      panel.setAttribute('role','listbox'); panel.setAttribute('aria-label','目标画布选项'); panel.hidden = true;
      field.setAttribute('aria-controls',panel.id); d.append(panel);
      const events = new AbortController(), { signal } = events;
      let value = '', highlighted = 0;
      const closeMenu = () => { panel.hidden = true; field.setAttribute('aria-expanded','false'); field.removeAttribute('aria-activedescendant'); };
      function highlight(index) {
        const buttons = [...panel.children];
        if (!buttons.length) return;
        highlighted = (index + buttons.length) % buttons.length;
        buttons.forEach((button,i) => button.toggleAttribute('data-highlighted',i === highlighted));
        field.setAttribute('aria-activedescendant',buttons[highlighted].id);
        buttons[highlighted].scrollIntoView({ block:'nearest' });
      }
      function place() {
        if (panel.hidden) return;
        const rect = field.getBoundingClientRect(), margin = 12, gap = 6;
        const below = innerHeight - rect.bottom - margin - gap, above = rect.top - margin - gap;
        const limit = parseFloat(getComputedStyle(panel).getPropertyValue('--im-project-menu-max-height')) || 360;
        panel.style.width = Math.min(rect.width,innerWidth - margin * 2) + 'px'; panel.style.maxHeight = 'none';
        const upward = below < Math.min(panel.scrollHeight + 2,limit) && above > below;
        panel.style.maxHeight = Math.max(0,Math.min(limit,upward ? above : below)) + 'px';
        panel.style.left = Math.max(margin,Math.min(rect.left,innerWidth - margin - panel.offsetWidth)) + 'px';
        panel.style.top = (upward ? rect.top - gap - panel.offsetHeight : rect.bottom + gap) + 'px';
      }
      function choose(index) {
        if (!choices[index]) return;
        value = choices[index].id; d.refreshChoices(); closeMenu(); field.focus({preventScroll:true});
      }
      d.refreshChoices = () => {
        choices = getChoices();
        if (!choices.length) { d.close(); return; }
        const selected = choices.find(project => project.id === value);
        if (!selected) value = '';
        field.querySelector('span').textContent = selected?.title || '请选择画布';
        field.toggleAttribute('data-selected',!!value); submit.disabled = !value;
        panel.replaceChildren(...choices.map((project,index) => {
          const button = element('button','impl-project-option'); button.type = 'button'; button.tabIndex = -1;
          button.id = panel.id + '-' + index; button.setAttribute('role','option'); button.setAttribute('aria-selected',String(project.id === value));
          button.append(element('span','impl-project-option-title',project.title));
          const check = element('span','impl-project-option-check'); check.innerHTML = icon('check',15); check.setAttribute('aria-hidden','true'); button.append(check);
          button.onclick = () => choose(index); return button;
        }));
        if (!panel.hidden) { place(); highlight(Math.max(0,choices.findIndex(project => project.id === value))); }
      };
      function openMenu() {
        panel.hidden = false; field.setAttribute('aria-expanded','true'); place();
        highlight(Math.max(0,choices.findIndex(project => project.id === value)));
      }
      field.onclick = () => panel.hidden ? openMenu() : closeMenu();
      field.onkeydown = event => {
        if (['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(event.key)) {
          event.preventDefault();
          if (panel.hidden) openMenu();
          else if (['Enter',' '].includes(event.key)) choose(highlighted);
          else highlight(event.key === 'Home' ? 0 : event.key === 'End' ? choices.length - 1 : highlighted + (event.key === 'ArrowUp' ? -1 : 1));
        } else if (event.key === 'Tab') closeMenu();
      };
      d.addEventListener('cancel',event => { if (!panel.hidden) { event.preventDefault(); closeMenu(); field.focus(); } },{signal});
      document.addEventListener('pointerdown',event => { if (!panel.contains(event.target) && !field.contains(event.target)) closeMenu(); },{signal,capture:true});
      window.addEventListener('resize',place,{signal});
      window.visualViewport?.addEventListener('resize',place,{signal});
      document.addEventListener('scroll',event => { if (!panel.contains(event.target)) place(); },{signal,capture:true});
      d.querySelector('form').onsubmit = event => {
        event.preventDefault();
        const id = value;
        if (!id || !getChoices().some(p => p.id === id)) return;
        d.close(); proceed(id);
      };
      d.onclose = () => { events.abort(); d.remove(); if (targetDialog === d) targetDialog = null; };
      root.append(d); targetDialog = d; d.showModal(); updateTargetChoices(); field.focus();
    }
    select.onclick = () => projectMenu ? closeProjectPicker() : openProjectPicker();
    select.onkeydown = event => {
      if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (!projectMenu) openProjectPicker();
        else moveProjectHighlight(event.key === 'ArrowDown' ? 1 : -1);
      } else if (event.key === 'Home' && projectMenu) {
        event.preventDefault(); moveProjectHighlight('first');
      } else if (event.key === 'End' && projectMenu) {
        event.preventDefault(); moveProjectHighlight('last');
      } else if ((event.key === 'Enter' || event.key === ' ') && !projectMenu) {
        event.preventDefault(); openProjectPicker();
      } else if ((event.key === 'Enter' || event.key === ' ') && projectMenu) {
        event.preventDefault();
        const options = Array.from(projectMenu.panel.querySelectorAll('[role="option"]'));
        const index = options.findIndex(option => option.id === select.getAttribute('aria-activedescendant'));
        if (index >= 0) { closeProjectPicker(true); syncProjects(false, options[index].dataset.projectId); }
      } else if (event.key === 'Escape' && projectMenu) {
        event.preventDefault(); event.stopPropagation(); closeProjectPicker(true);
      } else if (event.key === 'Tab' && projectMenu) closeProjectPicker();
    };
    clearProject.onclick = () => {
      closeProjectPicker();
      syncProjects(false, '');
      select.focus({ preventScroll: true });
    };
    search.oninput = filter.onchange = () => display(true);
    const onScrollLoadMore = () => {
      if (typeof IntersectionObserver === 'function') return;
      const sentinel = grid.querySelector('.impl-load-more');
      if (sentinel && sentinel.getBoundingClientRect().top <= innerHeight + 24) loadMore();
    };
    const onProjects = () => syncProjects();
    const onStorage = event => {
      if (!event.key || event.key === projectListKey) syncProjects(true);
      else if (event.key.startsWith('imCanvas.personalPeople.v1:') || event.key === 'imCanvas.publicPeople.v1') load();
    };
    const onFiles = event => {
      const id = event.detail?.projectId;
      if (id === activeId || (!activeId && projects.some(p => p.id === id)) ||
          assets.some(file => file.ref?.source === 'project' && file.ref.projectId === id)) load();
    };
    const onVisible = () => { if (!document.hidden) syncProjects(true); };
    const onPageShow = event => syncProjects(true, event.persisted ? '' : activeId);
    window.addEventListener('im-projects-changed', onProjects);
    window.addEventListener('storage', onStorage);
    window.addEventListener('im-project-files-change', onFiles);
    window.addEventListener('im-canvas-assets-change', onFiles);
    window.addEventListener('im-library-change', load);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('scroll', onScrollLoadMore, { passive: true });
    document.addEventListener('visibilitychange', onVisible);
    syncProjects(true);
    return () => {
      alive = false; ++ticket;
      loadMoreObserver?.disconnect();
      window.removeEventListener('im-projects-changed', onProjects);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('im-project-files-change', onFiles);
      window.removeEventListener('im-canvas-assets-change', onFiles);
      window.removeEventListener('im-library-change', load);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('scroll', onScrollLoadMore);
      document.removeEventListener('visibilitychange', onVisible);
      closePreview(); closeProjectPicker(); targetDialog?.close(); targetDialog?.remove(); forgetStaleURLs(); root.remove();
    };
  }
  window.IMProjectLibrary = { render };
})();
