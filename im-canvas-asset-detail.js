/* Shared Figma asset-detail surface for workspace and canvas libraries. */
(() => {
  const make=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls||'';if(text!=null)e.textContent=text;return e;};
  const clock=v=>Number.isFinite(v)?`${Math.floor(v/60).toString().padStart(2,'0')}:${Math.floor(v%60).toString().padStart(2,'0')}`:'00:00';
  const size=v=>v? v>=1048576?(v/1048576).toFixed(1)+'MB':Math.ceil(v/1024)+'KB':'—';
  const date=v=>v?new Date(v).toLocaleDateString('zh-CN'):'—';
  const format=f=>(f.name?.match(/\.([^.]+)$/)?.[1]||f.type?.split('/')[1]||f.src?.split('?')[0].match(/\.([a-z0-9]+)$/i)?.[1]||'—').toUpperCase();
  function audio(src,options={}){
    const panel=make('div','iad-audio');const player=make('audio');player.src=src||'';player.preload='metadata';
    const wave=make('div','iad-wave');wave.setAttribute('role','slider');wave.setAttribute('aria-label','音频播放进度');wave.setAttribute('aria-valuemin','0');wave.setAttribute('aria-valuemax','0');wave.setAttribute('aria-valuenow','0');wave.setAttribute('aria-disabled','true');wave.tabIndex=-1;
    [10,54,18,17,18,37,45,38,47,17,11,11,50,22,54,28,23,15,27,49,27,54,12,18,13,42,32,50,38,25,12,18,48,16,58,16,27,12,33,39,43,48,23,20,12,43,16,58,26,32,12,24,41,32,56,17,29].forEach(h=>{const b=make('i');b.setAttribute('aria-hidden','true');b.style.height=h+'px';wave.append(b);});
    const controls=make('div','iad-audio-controls'),now=make('span','','00:00'),end=make('span','','00:00'),play=make('button');play.type='button';play.setAttribute('aria-label','播放音频');const img=make('img');img.src=options.playIcon||'assets/workspace/detail-play.svg';img.alt='';play.append(img);
    play.disabled=!src;if(!src)play.title='暂无可试听的音频';
    play.onclick=()=>player.paused?player.play().catch(()=>{play.title='音频暂时无法播放';}):player.pause();
    const duration=()=>Number.isFinite(player.duration)&&player.duration>0?player.duration:0;
    const update=()=>{
      const total=duration(),time=player.currentTime||0,bars=[...wave.children];
      now.textContent=clock(time);end.textContent=clock(total);wave.tabIndex=total?0:-1;
      wave.setAttribute('aria-disabled',String(!total));wave.setAttribute('aria-valuemax',String(total));wave.setAttribute('aria-valuenow',String(Math.round(time*100)/100));wave.setAttribute('aria-valuetext',clock(time));
      bars.forEach((b,i)=>b.style.setProperty('--audio-bar-progress',Math.max(0,Math.min(1,(total?time/total:0)*bars.length-i))*100+'%'));
      play.classList.toggle('playing',!player.paused);play.setAttribute('aria-label',player.paused?'播放音频':'暂停音频');
    };
    const seek=value=>{if(!duration())return;player.currentTime=Math.max(0,Math.min(duration(),value));update();};
    const seekAt=event=>{const bounds=wave.getBoundingClientRect();if(bounds.width)seek((event.clientX-bounds.left)/bounds.width*duration());};
    let pointer=null;
    wave.onpointerdown=event=>{if(event.button!==0||!duration())return;event.preventDefault();event.stopPropagation();pointer=event.pointerId;wave.setPointerCapture(pointer);wave.focus({preventScroll:true});seekAt(event);};
    wave.onpointermove=event=>{if(pointer===event.pointerId)seekAt(event);};
    wave.onpointerup=event=>{if(pointer!==event.pointerId)return;seekAt(event);pointer=null;if(wave.hasPointerCapture(event.pointerId))wave.releasePointerCapture(event.pointerId);};
    wave.onpointercancel=wave.onlostpointercapture=()=>{pointer=null;};
    wave.onkeydown=event=>{const values={ArrowLeft:player.currentTime-1,ArrowDown:player.currentTime-1,ArrowRight:player.currentTime+1,ArrowUp:player.currentTime+1,Home:0,End:duration()};if(!(event.key in values)||!duration())return;event.preventDefault();event.stopPropagation();seek(values[event.key]);};
    ['loadedmetadata','durationchange','timeupdate','seeked','play','pause','ended','emptied'].forEach(ev=>player.addEventListener(ev,update));controls.append(now,play,end);panel.append(player,wave,controls);return panel;
  }
  let destinationId = 0;
  function add(file, series, seriesTitle) {
    if (document.querySelector('.iad-destination[open]')) return;
    const api = window.IMCanvasProjectFiles, trigger = document.activeElement;
    const d = make('dialog', 'iad-destination'), uid = 'iad-target-' + ++destinationId;
    const events = new AbortController(), { signal } = events;
    const header = make('header', 'iad-destination-header'), title = make('h2', '', '添加到画布');
    title.id = uid + '-title'; d.setAttribute('aria-labelledby', title.id);
    const close = make('button', 'iad-close'); close.type = 'button'; close.setAttribute('aria-label', '关闭弹窗');
    close.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
    header.append(title, close);
    const form = make('form'), body = make('div', 'iad-destination-body');
    const description = make('p', 'iad-destination-description', '选择一个画布，保存素材以便后续创作。');
    const asset = make('div', 'iad-destination-asset');
    asset.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>';
    asset.append(make('span', '', series ? (seriesTitle || file.name) + '（共 ' + series.length + ' 张）' : file.name || '当前素材'));
    const field = make('div', 'iad-destination-field'), label = make('label', '', '目标画布');
    const control = make('div', 'iad-project-control'), input = make('input'), toggle = make('button', 'iad-project-toggle');
    input.id = uid; input.type = 'text'; input.placeholder = '请选择画布'; input.autocomplete = 'off';
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-haspopup', 'listbox'); input.setAttribute('aria-expanded', 'false'); input.setAttribute('aria-required', 'true');
    label.htmlFor = uid; toggle.type = 'button'; toggle.tabIndex = -1; toggle.setAttribute('aria-label', '展开画布选项');
    toggle.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>';
    const menu = make('div', 'iad-project-menu'), list = make('div', 'iad-project-options'), empty = make('p', 'iad-project-empty', '没有匹配的画布，试试其他关键词。');
    list.id = uid + '-options'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', '画布选项');
    input.setAttribute('aria-controls', list.id); menu.hidden = true; menu.append(list, empty);
    const status = make('p', 'iad-destination-status'); status.id = uid + '-status'; status.setAttribute('role', 'status'); input.setAttribute('aria-describedby', status.id);
    const footer = make('footer', 'iad-destination-footer'), cancel = make('button', '', '取消'), submit = make('button', 'primary', '添加到画布');
    cancel.type = 'button'; submit.type = 'submit'; submit.disabled = true; footer.append(cancel, submit);
    control.append(input, toggle); field.append(label, control); body.append(description, asset, field, status); form.append(body, footer); d.append(header, form, menu);
    let projects = [], filtered = [], selected = null, highlighted = -1, busy = false, saved = false, projectKey;
    try {
      projectKey = api.projectListKey();
      const stored = JSON.parse(localStorage.getItem(projectKey) || '[]');
      projects = Array.isArray(stored) ? stored.filter(p => p.id && !p.deletedAt) : [];
      if (!projects.length) status.textContent = '暂无可用画布，请先新建一个画布。';
    } catch { status.textContent = '画布读取失败，请关闭弹窗后重试。'; status.dataset.state = 'error'; }
    input.disabled = toggle.disabled = !projects.length;
    function hideMenu() {
      menu.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant');
    }
    function placeMenu() {
      if (menu.hidden) return;
      const rect = control.getBoundingClientRect(), viewport = window.visualViewport;
      const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0;
      const right = left + (viewport?.width || innerWidth), bottom = top + (viewport?.height || innerHeight);
      const below = bottom - rect.bottom - 14, above = rect.top - top - 14;
      const upward = below < Math.min(menu.scrollHeight, 240) && above > below;
      menu.style.width = Math.min(rect.width, right - left - 24) + 'px';
      menu.style.maxHeight = Math.max(0, Math.min(240, upward ? above : below)) + 'px';
      menu.style.left = Math.max(left + 12, Math.min(rect.left, right - menu.offsetWidth - 12)) + 'px';
      menu.style.top = (upward ? rect.top - menu.offsetHeight - 6 : rect.bottom + 6) + 'px';
    }
    function highlight(index) {
      if (!filtered.length) { highlighted = -1; input.removeAttribute('aria-activedescendant'); return; }
      highlighted = (index + filtered.length) % filtered.length;
      [...list.children].forEach((option, i) => option.toggleAttribute('data-highlighted', i === highlighted));
      input.setAttribute('aria-activedescendant', list.children[highlighted].id);
      list.children[highlighted].scrollIntoView({ block: 'nearest' });
    }
    function renderOptions(query = '') {
      filtered = projects.filter(p => String(p.title || '未命名画布').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
      list.replaceChildren(...filtered.map((project, index) => {
        const option = make('div', 'iad-project-option'); option.id = uid + '-option-' + index;
        option.setAttribute('role', 'option'); option.setAttribute('aria-selected', String(project.id === selected?.id));
        option.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 10h18M9 10v10"/></svg>';
        option.append(make('span', '', project.title || '未命名画布'));
        if (project.id === selected?.id) option.append(make('span', 'iad-project-check', '✓'));
        option.onpointerdown = event => event.preventDefault();
        option.onclick = () => choose(project); return option;
      }));
      empty.hidden = !!filtered.length; highlighted = -1; input.removeAttribute('aria-activedescendant');
    }
    function openMenu() {
      if (busy || saved || !projects.length) return;
      renderOptions(selected && input.value === (selected.title || '未命名画布') ? '' : input.value);
      menu.hidden = false; input.setAttribute('aria-expanded', 'true'); placeMenu();
      const index = filtered.findIndex(p => p.id === selected?.id); if (index >= 0) highlight(index);
    }
    function choose(project) {
      selected = project; input.value = project.title || '未命名画布'; submit.disabled = false;
      status.textContent = ''; delete status.dataset.state; hideMenu(); input.focus({ preventScroll: true });
    }
    input.onclick = openMenu;
    input.oninput = () => { selected = null; submit.disabled = true; status.textContent = ''; openMenu(); };
    toggle.onclick = () => { if (menu.hidden) { input.focus(); openMenu(); } else hideMenu(); };
    input.onkeydown = event => {
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        if (['Home', 'End'].includes(event.key) && menu.hidden) return;
        event.preventDefault(); if (menu.hidden) openMenu();
        highlight(event.key === 'Home' ? 0 : event.key === 'End' ? filtered.length - 1 : highlighted < 0 ? (event.key === 'ArrowUp' ? filtered.length - 1 : 0) : highlighted + (event.key === 'ArrowUp' ? -1 : 1));
      } else if (event.key === 'Enter' && !menu.hidden) {
        event.preventDefault(); if (filtered[highlighted]) choose(filtered[highlighted]);
      } else if (event.key === 'Tab') hideMenu();
    };
    const dismiss = () => { if (!busy) d.close(); };
    close.onclick = cancel.onclick = dismiss;
    d.addEventListener('cancel', event => { if (busy || !menu.hidden) { event.preventDefault(); hideMenu(); } }, { signal });
    d.addEventListener('click', event => {
      if (event.target !== d) return;
      const rect = d.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dismiss();
    }, { signal });
    document.addEventListener('pointerdown', event => { if (!menu.contains(event.target) && !control.contains(event.target)) hideMenu(); }, { signal, capture: true });
    window.addEventListener('resize', placeMenu, { signal });
    window.visualViewport?.addEventListener('resize', placeMenu, { signal });
    window.visualViewport?.addEventListener('scroll', placeMenu, { signal });
    document.addEventListener('scroll', event => { if (!menu.contains(event.target)) placeMenu(); }, { signal, capture: true });
    form.onsubmit = async event => {
      event.preventDefault(); if (!selected || busy || saved) return;
      const target = selected;
      busy = true; hideMenu(); submit.disabled = input.disabled = toggle.disabled = close.disabled = cancel.disabled = true;
      submit.textContent = '正在添加…'; d.setAttribute('aria-busy', 'true'); status.textContent = ''; delete status.dataset.state;
      try {
        const checkTarget = () => {
          if (api.projectListKey() !== projectKey) throw new Error('登录账号已变更，请重新打开弹窗。');
          const current = JSON.parse(localStorage.getItem(projectKey) || '[]');
          if (!Array.isArray(current) || !current.some(p => p.id === target.id && !p.deletedAt)) throw new Error('目标画布已删除，请关闭弹窗后重新选择。');
        };
        checkTarget();
        if (series) {
          api.queuePublicSeries(target.id, series);
        } else {
          let blob = file.blob;
          if (!blob && file.type !== 'image' && file.type !== 'video' && (file.text != null || file.content != null)) blob = new Blob([file.text ?? file.content], { type: 'text/plain' });
          if (!blob) { const response = await fetch(file.src); if (!response.ok) throw new Error('素材读取失败，请重试。'); blob = await response.blob(); }
          checkTarget(); await api.add(target.id, [new File([blob], file.name || '素材', { type: blob.type })]);
        }
        saved = true; submit.textContent = '已添加'; cancel.textContent = '完成';
        status.textContent = (series ? '已添加 ' + series.length + ' 张图片到「' : '已添加到「') + (target.title || '未命名画布') + '」'; status.dataset.state = 'success';
      } catch (error) {
        status.textContent = error.name === 'QuotaExceededError' ? '本地空间不足，请清理后重试。' : error.message || '添加失败，请重试。';
        status.dataset.state = 'error'; submit.textContent = '重新添加'; submit.disabled = false;
      } finally {
        busy = false; d.removeAttribute('aria-busy'); close.disabled = cancel.disabled = false;
        input.disabled = toggle.disabled = saved; if (saved) cancel.focus({ preventScroll: true });
      }
    };
    d.addEventListener('close', () => { events.abort(); d.remove(); if (trigger?.isConnected) trigger.focus({ preventScroll: true }); }, { once: true });
    document.body.append(d); d.showModal();
  }
  function openImageFullscreen(file, { onClose } = {}) {
    const trigger = document.activeElement;
    const full = make('dialog', 'iad-full');
    full.setAttribute('aria-label', '全屏查看：' + (file.name || '图片'));
    const photo = make('img'); photo.src = file.src || ''; photo.alt = file.name || '';
    const close = make('button'); close.type = 'button'; close.setAttribute('aria-label', '关闭全屏查看');
    const icon = make('img'); icon.src = 'assets/workspace/detail-close.svg'; icon.alt = ''; close.append(icon);
    close.onclick = () => full.close();
    full.append(photo, close); document.body.append(full);
    full.addEventListener('close', () => {
      full.remove(); onClose?.();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    }, { once: true });
    full.showModal(); return full;
  }
  function openVideoFullscreen(file) {
    const trigger = document.activeElement, full = make('dialog', 'iad-full iad-video-full');
    full.setAttribute('aria-label', '查看原片：' + (file.name || '视频'));
    const player = make('video'); player.controls = true; player.playsInline = true;
    player.src = file.originalSrc || file.originalUrl || file.src || '';
    const close = make('button'); close.type = 'button'; close.setAttribute('aria-label', '关闭原片');
    const icon = make('img'); icon.src = 'assets/workspace/detail-close.svg'; icon.alt = ''; close.append(icon);
    const error = make('p', 'iad-video-error', '原片暂时无法播放，请关闭后重试。'); error.hidden = true; error.setAttribute('role', 'alert');
    player.addEventListener('error', () => { error.hidden = false; });
    close.onclick = () => full.close(); full.append(player, error, close); document.body.append(full);
    full.addEventListener('close', () => {
      player.pause(); full.remove();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    }, { once: true });
    full.showModal(); return full;
  }
  let feedbackId = 0;
  function assetFeedback(config, footer, message) {
    const file = config.file || {}, session = window.IMAccess?.session;
    const account = (session?.mode || 'local') + ':' + (session?.profile?.id || 'demo');
    const identity = file.libraryRef?.id || file.ref?.id || file.id || file.groupId || file.src || config.title;
    const key = 'im.canvas.asset-feedback.v1.' + encodeURIComponent(account) + '.' + encodeURIComponent(identity);
    let feedback = null;
    try { const saved = JSON.parse(localStorage.getItem(key)); if (saved?.vote === 'like' || saved?.vote === 'dislike') feedback = saved; } catch { /* Feedback can still be entered when storage is unavailable. */ }
    const group = make('div', 'iad-feedback'); group.setAttribute('role', 'group'); group.setAttribute('aria-label', '素材评价');
    const like = make('button'), dislike = make('button'); like.type = dislike.type = 'button';
    like.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 10v12M15 5.9 14 10h5.8a2 2 0 0 1 1.9 2.6l-2.3 7.5A2 2 0 0 1 17.5 22H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.8a2 2 0 0 0 1.8-1.1L13 2a3.1 3.1 0 0 1 2 3.9Z"/></svg>';
    dislike.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 14V2M9 18.1l1-4.1H4.2a2 2 0 0 1-1.9-2.6L4.6 3.9A2 2 0 0 1 6.5 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.8a2 2 0 0 0-1.8 1.1L11 22a3.1 3.1 0 0 1-2-3.9Z"/></svg>';
    const dialog = footer.closest('dialog');
    const toast = make('div', 'iad-feedback-toast');
    toast.setAttribute('role', 'status');
    let toastTimer;
    const clearToast = () => {
      clearTimeout(toastTimer);
      toast.textContent = '';
    };
    dialog.append(toast);
    dialog.addEventListener('close', clearToast, { once:true });
    const form = make('form', 'iad-feedback-form'), uid = 'iad-feedback-' + ++feedbackId;
    const header = make('div', 'iad-feedback-head');
    const title = make('h3', 'iad-feedback-title', '意见反馈');
    title.id = uid + '-title';
    const close = make('button', 'iad-feedback-close');
    close.type = 'button'; close.setAttribute('aria-label', '关闭意见反馈');
    header.append(title, close);
    form.id = uid; form.hidden = true; form.setAttribute('aria-labelledby', title.id);
    dislike.setAttribute('aria-controls', uid); dislike.setAttribute('aria-expanded', 'false');
    const input = make('textarea');
    input.rows = 3; input.maxLength = 500; input.required = true; input.setAttribute('aria-label', '点踩原因');
    input.placeholder = '请描述素材存在的问题，帮助我们改进';
    const error = make('span', 'iad-feedback-error');
    error.id = uid + '-error'; error.setAttribute('role', 'alert'); input.setAttribute('aria-describedby', error.id);
    const actions = make('div', 'iad-feedback-actions'), submit = make('button', 'primary', '提交');
    submit.type = 'submit'; submit.disabled = true;
    actions.append(submit); form.append(header, input, error, actions);
    const render = () => {
      like.setAttribute('aria-pressed', String(feedback?.vote === 'like')); dislike.setAttribute('aria-pressed', String(feedback?.vote === 'dislike'));
      like.title = feedback?.vote === 'like' ? '取消点赞' : '点赞'; dislike.title = feedback?.vote === 'dislike' ? '取消点踩' : '点踩';
      like.setAttribute('aria-label', like.title); dislike.setAttribute('aria-label', dislike.title);
    };
    const updateReason = () => {
      submit.disabled = !input.value.trim();
      error.textContent = '';
      input.removeAttribute('aria-invalid');
    };
    const hide = () => {
      form.hidden = true;
      dislike.setAttribute('aria-expanded', 'false');
      form.reset();
      updateReason();
      dislike.focus({ preventScroll: true });
    };
    const save = next => {
      clearToast();
      try {
        const current = window.IMAccess?.session;
        if (account !== (current?.mode || 'local') + ':' + (current?.profile?.id || 'demo')) throw Error('account changed');
        if (next) localStorage.setItem(key, JSON.stringify(next)); else localStorage.removeItem(key);
        feedback = next; message.textContent = ''; render(); return true;
      } catch { message.textContent = '评价保存失败，请重试。'; return false; }
    };
    like.onclick = () => save(feedback?.vote === 'like' ? null : { vote:'like', reason:'', updatedAt:Date.now() });
    dislike.onclick = () => {
      if (feedback?.vote === 'dislike') { save(null); return; }
      if (!save({ vote:'dislike', reason:'', updatedAt:Date.now() })) return;
      form.hidden = false; dislike.setAttribute('aria-expanded', 'true'); input.focus();
    };
    input.oninput = updateReason;
    close.onclick = hide;
    form.onsubmit = event => {
      event.preventDefault(); const reason = input.value.trim();
      if (!reason) { error.textContent = '请输入点踩原因'; input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
      if (!save({ ...feedback, reason, updatedAt:Date.now() })) return;
      hide();
      toast.textContent = '提交成功';
      toastTimer = setTimeout(clearToast, 2000);
    };
    dialog.addEventListener('click', event => {
      if (form.hidden || form.contains(event.target)) return;
      hide();
      if (group.contains(event.target)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
    dialog.addEventListener('cancel', event => {
      if (form.hidden) return;
      event.preventDefault();
      hide();
    });
    group.append(like, dislike); footer.prepend(group); footer.append(form); render();
  }
  // Same series tabs and thumbnail navigation as AI-Mixcut im/detail.js.
  // Browsing a series is independent of permission to change its members.
  let seriesId = 0;
  function seriesLayout(details, images, show, clearSelection) {
    const id = 'iad-series-' + ++seriesId;
    const bar = make('div','iad-series-bar');
    const tabs = make('div','iad-series-tabs');
    const count = make('span','iad-series-count');
    const pager = make('div','iad-image-pager');
    const previous = make('button','iad-gallery-arrow');
    const position = make('span');
    const next = make('button','iad-gallery-arrow');
    details.classList.add('iad-series-details');
    details.removeAttribute('tabindex');
    tabs.setAttribute('role','tablist');
    tabs.setAttribute('aria-label','素材信息');
    previous.type = next.type = 'button';
    previous.setAttribute('aria-label','上一张图片');
    next.setAttribute('aria-label','下一张图片');
    position.setAttribute('aria-live','polite');
    pager.append(previous, position, next);
    bar.append(tabs, count, pager);
    details.replaceChildren(bar);

    function makePanel(name, label, panelClass, rowsClass) {
      const tab = make('button','',label);
      const panel = make('section',panelClass);
      const intro = make('div','iad-series-intro');
      const rows = make('dl','iad-rows ' + rowsClass);
      panel.id = id + '-' + name;
      panel.setAttribute('role','tabpanel');
      tab.type = 'button';
      tab.id = panel.id + '-tab';
      tab.setAttribute('role','tab');
      tab.setAttribute('aria-controls',panel.id);
      panel.setAttribute('aria-labelledby',tab.id);
      panel.append(intro, make('hr'), rows);
      tabs.append(tab);
      details.append(panel);
      return {tab, panel, intro, rows};
    }
    const series = makePanel('series', '系列信息', 'iad-series-overview', 'iad-shared-rows');
    const image = makePanel('image', '图片信息', 'iad-image-details', 'iad-current');
    let currentIndex = 0;
    let seriesScroll = 0;

    function activate(active) {
      for (const {tab, panel} of [series, image]) {
        const selected = active.tab === tab;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
        panel.hidden = !selected;
      }
      count.hidden = active === image;
      pager.hidden = active === series;
    }
    function navigate(active) {
      if (!active.panel.hidden) return;
      // On narrow screens the preview and details share the body scroller.
      const scroller = getComputedStyle(details).overflowY === 'visible'
        ? details.closest('.iad-body') : details;
      if (active === image) seriesScroll = scroller.scrollTop;
      activate(active);
      scroller.scrollTop = active === image ? 0 : seriesScroll;
    }
    function openSeries() {
      clearSelection();
      navigate(series);
      series.tab.focus({preventScroll:true});
    }
    series.tab.onclick = openSeries;
    image.tab.onclick = () => {
      if (!image.panel.hidden) return;
      show(currentIndex);
      navigate(image);
    };
    tabs.onkeydown = event => {
      let target;
      if (event.key === 'Home') target = series.tab;
      else if (event.key === 'End') target = image.tab;
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        target = event.target === series.tab ? image.tab : series.tab;
      } else return;
      event.preventDefault(); event.stopPropagation();
      target.focus({preventScroll:true});
      target.click();
    };
    previous.onclick = () => { if (currentIndex > 0) show(currentIndex - 1); };
    next.onclick = () => { if (currentIndex + 1 < images.length) show(currentIndex + 1); };
    function update(index) {
      currentIndex = index;
      count.textContent = '共 ' + images.length + ' 张';
      position.textContent = (index + 1) + ' / ' + images.length;
      previous.disabled = index === 0;
      next.disabled = index === images.length - 1;
      previous.setAttribute('aria-disabled',String(previous.disabled));
      next.setAttribute('aria-disabled',String(next.disabled));
    }
    activate(series);
    update(0);
    return {
      intro:series.intro, shared:series.rows, imageIntro:image.intro, current:image.rows,
      update, openSeries, openImage:() => navigate(image)
    };
  }

  function imageGallery(dialog, images, layout, selectImage) {
    const gallery = make('div', 'iad-gallery');
    const strip = make('div', 'iad-strip');
    const previous = make('button', 'iad-gallery-arrow');
    const next = make('button', 'iad-gallery-arrow');
    gallery.setAttribute('role', 'group');
    gallery.setAttribute('aria-label', '图片缩略图');
    previous.type = next.type = 'button';
    previous.hidden = next.hidden = true;
    previous.setAttribute('aria-label', '上一组图片');
    next.setAttribute('aria-label', '下一组图片');

    // Series info keeps the current preview without selecting a thumbnail.
    let selectedIndex = layout ? -1 : 0;
    const thumbnails = [];
    function select(index) {
      if (selectedIndex !== index) {
        thumbnails[selectedIndex]?.setAttribute('aria-pressed', 'false');
        selectedIndex = index;
        thumbnails[index].setAttribute('aria-pressed', 'true');
        selectImage(images[index], index);
      }
    }
    function addThumbnail(image) {
      const index = thumbnails.length;
      const button = make('button');
      const thumbnail = make('img');
      button.type = 'button';
      button.setAttribute('aria-label', '查看图片 ' + (index + 1));
      button.setAttribute('aria-pressed', String(index === selectedIndex));
      thumbnail.src = image.src;
      thumbnail.alt = image.materialName || image.name || '';
      button.append(thumbnail);
      button.onclick = () => {
        if (layout && index === selectedIndex) return layout.openSeries();
        select(index);
        layout?.openImage();
      };
      thumbnails.push(button);
      strip.append(button);
    }
    images.forEach(addThumbnail);
    gallery.append(previous, strip, next);

    const maxScroll = () => strip.scrollWidth - strip.clientWidth;
    const updateArrows = () => {
      const overflow = strip.scrollWidth > gallery.clientWidth;
      previous.hidden = next.hidden = !overflow;
      previous.setAttribute('aria-disabled', String(strip.scrollLeft <= 0.5));
      next.setAttribute('aria-disabled', String(strip.scrollLeft >= maxScroll() - 0.5));
    };
    function turnPage(direction) {
      const [first, second] = thumbnails;
      if (!second) return;
      const stride = second.offsetLeft - first.offsetLeft;
      const gap = stride - first.offsetWidth;
      const pageSize = Math.max(1, Math.floor((strip.clientWidth + gap) / stride)) * stride;
      const left = strip.scrollLeft;
      const page = direction < 0 ? Math.ceil((left - 0.5) / pageSize) - 1 : Math.floor((left + 0.5) / pageSize) + 1;
      strip.scrollLeft = Math.max(0, Math.min(page * pageSize, maxScroll()));
      updateArrows();
    }
    previous.onclick = () => { if (previous.getAttribute('aria-disabled') === 'false') turnPage(-1); };
    next.onclick = () => { if (next.getAttribute('aria-disabled') === 'false') turnPage(1); };
    strip.addEventListener('scroll', updateArrows, { passive: true });
    const observer = new ResizeObserver(updateArrows);
    observer.observe(gallery);
    dialog.addEventListener('close', () => observer.disconnect(), { once: true });
    return {
      element:gallery,
      clearSelection() {
        thumbnails[selectedIndex]?.setAttribute('aria-pressed', 'false');
        selectedIndex = -1;
      },
      show(index) {
        const button = thumbnails[index];
        select(index);
        // Move only the thumbnail strip. The user may be reading below the preview.
        const item = button.getBoundingClientRect(), bounds = strip.getBoundingClientRect();
        if (item.left < bounds.left) strip.scrollLeft += item.left - bounds.left;
        else if (item.right > bounds.right) strip.scrollLeft += item.right - bounds.right;
      },
    };
  }

  function saveDownload(name, blob, src) {
    const link = make('a');
    link.download = name;
    link.href = blob ? URL.createObjectURL(blob) : src;
    document.body.append(link);
    link.click();
    link.remove();
    if (blob) setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }

  async function downloadSeries(images, title) {
    const { createGraphicZip, safeGraphicFilename } = await import('./im-canvas-graphic-export.js');
    const used = new Set();
    const entries = await Promise.all(images.map(async (image, index) => {
      const filename = safeGraphicFilename(image.name || '图片' + (index + 1));
      const stem = filename.replace(/\.[^.]+$/, '');
      let name = filename;
      for (let n = 2; used.has(name); n++) name = stem + ' (' + n + ')' + filename.slice(stem.length);
      used.add(name);
      let blob = image.blob;
      if (!blob) {
        if (!image.src) throw Error(name);
        const response = await fetch(image.src);
        if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw Error(name);
        blob = await response.blob();
      }
      if (!blob.size) throw Error(name);
      return { name, blob };
    }));
    saveDownload(safeGraphicFilename(title) + '-' + entries.length + '项.zip', await createGraphicZip(entries));
  }

  function open(host,config){
    const trigger=document.activeElement,d=make('dialog','im-asset-detail');d.setAttribute('aria-label',config.header);if(config.type==='person')d.classList.add('iad-person-detail');const header=make('header','iad-header'),heading=make('h2','',config.header),close=make('button');close.type='button';close.setAttribute('aria-label','关闭详情');const ci=make('img');ci.src=config.type==='person'?'assets/workspace/detail-person-close.svg':'assets/workspace/detail-close.svg';ci.alt='';close.append(ci);close.onclick=()=>d.close();header.append(heading,close);
    const file=config.file||{},images=config.images||[file];let index=0;
    const publicAsset = config.publicAsset ?? /^公共素材(?:\s|\/|$)/u.test(config.header || '');
    const body=make('div','iad-body'),media=make('div','iad-media'),details=make('section','iad-details'),title=make('h3','',config.title),rows=make('dl','iad-rows');details.append(title);
    let gallery;
    const layout = config.imageInfo
      ? seriesLayout(details, images, selected => gallery.show(selected), () => gallery.clearSelection()) : null;
    function fillRows(list, entries) {
      list.replaceChildren();
      for (const [label,value] of entries || []) {
        const row = make('div');
        const text = Array.isArray(value) ? value.filter(Boolean).join(config.general ? '、' : ' / ') : value;
        row.append(make('dt','',label), make('dd','',text || (config.general ? '-' : '—')));
        list.append(row);
      }
    }
    function fillPanel(intro, list, info) {
      intro.replaceChildren(make('h3','',info.title), make('p','iad-description',info.description || '-'));
      fillRows(list,info.rows);
    }
    if (config.general) {
      d.classList.add('iad-general');
      details.setAttribute('aria-label','素材信息');
    }
    if (layout) {
      fillPanel(layout.intro,layout.shared,config);
      fillPanel(layout.imageIntro,layout.current,config.imageInfo(images[0]));
    } else {
      if (config.general) details.tabIndex = 0;
      const description = config.general ? config.description || '-' :
        config.description || (publicAsset && config.type === 'video' ? file.description || '—' : '');
      if (description) details.append(make('p','iad-description',description));
      fillRows(rows, config.rows);
      details.append(make('hr'),rows);
    }
    function imageView(f){const b=make('button','iad-image');b.type='button';b.setAttribute('aria-label','放大查看图片');const img=make('img');img.src=f.src||'';img.alt=f.name||config.title;b.append(img);b.onclick=()=>openImageFullscreen({src:img.src,name:img.alt});img.onload=()=>config.onDimensions?.(img.naturalWidth,img.naturalHeight,rows);return b;}
    if(config.type==='person'){const photos=make('div','iad-person-photos');[file.preview||file.photos?.half||file.src||file.face,file.photos?.views||file.views].filter(Boolean).forEach(src=>photos.append(imageView({src,name:config.title})));media.append(photos,audio(file.voiceSrc,{playIcon:'assets/workspace/detail-person-play.svg'}));}
    else if(config.type==='text'){const pre=make('div','iad-text');pre.append(make('strong','',config.title),make('pre','',file.text||file.content||file.description||''));media.append(pre);if(file.blob)file.blob.text().then(t=>pre.querySelector('pre').textContent=t);}
    else if(config.type==='audio')media.append(audio(file.src));
    else if(config.type==='video'){const v=make('video');v.controls=true;v.playsInline=true;v.preload='metadata';v.src=file.src||'';if(file.poster)v.poster=file.poster;media.append(v);}
    else {
      const main = imageView(images[0]);
      media.append(main);
      if (images.length > 1 || layout) {
        media.classList.add('has-gallery');
        gallery = imageGallery(d, images, layout, (image, selectedIndex) => {
          index = selectedIndex;
          const img = main.querySelector('img');
          img.src = image.src;
          img.alt = image.name || config.title;
          if (layout) {
            fillPanel(layout.imageIntro, layout.current, config.imageInfo(image));
            layout.update(index);
          }
        });
        media.append(gallery.element);
      }
    }
    const footer = make('footer', 'iad-footer'), message = make('span', 'iad-status'), actions = make('div', 'iad-actions');
    message.setAttribute('role', 'status');
    const download = make('button', 'iad-download'); download.type = 'button';
    const downloadIcon = make('img');
    downloadIcon.src = 'assets/image-node/download.svg'; downloadIcon.alt = '';
    download.append(downloadIcon);
    const currentDownload = layout ? make('button', 'iad-download-current') : download;
    currentDownload.type = 'button';
    currentDownload.title = '下载';
    currentDownload.setAttribute('aria-label', layout ? '下载当前图片' : '下载：' + config.title);
    currentDownload.onclick = () => {
      const f = images[index] || file;
      const blob = f.blob || (!f.src ? new Blob([f.text || f.content || ''], {type:'text/plain'}) : null);
      saveDownload(f.name || config.title, blob, f.src);
    };
    if (layout) {
      currentDownload.append(downloadIcon.cloneNode());
      media.insertBefore(currentDownload, gallery.element);
      download.classList.add('iad-group-action');
      download.append('下载整组');
      let timer;
      download.onclick = async () => {
        clearTimeout(timer);
        download.disabled = true;
        message.textContent = '正在打包…';
        try {
          await downloadSeries(images, config.title);
          message.textContent = '已打包下载 ' + images.length + ' 张图片';
        } catch {
          message.textContent = '下载失败，请检查素材是否可用后重试';
        } finally {
          download.disabled = false;
          timer = setTimeout(() => { message.textContent = ''; }, 3000);
        }
      };
    }
    let originalDialog;
    if (publicAsset && config.type === 'video') {
      const original = make('button', 'iad-original', '查看原片'); original.type = 'button';
      original.disabled = !(file.originalSrc || file.originalUrl || file.src);
      original.onclick = () => { media.querySelector('video')?.pause(); originalDialog = openVideoFullscreen(file); };
      actions.append(original);
    }
    actions.append(download);
    if (config.showAddToCanvas !== false) {
      const use = make('button', config.onViewCanvas ? '' : 'primary', '添加到画布'); use.type = 'button';
      const series = publicAsset && config.type === 'image' && images.length > 1 ? images : null;
      if (series) use.title = '添加整组 ' + series.length + ' 张图片到画布';
      use.onclick = () => {
        const selected = series ? file : images[index] || file;
        if (config.onAdd) config.onAdd(selected);
        else add(selected, series, config.title);
      };
      actions.append(use);
    }
    if (config.onViewCanvas) {
      const view = make('button', 'iad-view-canvas primary', '去画布查看'); view.type = 'button';
      view.onclick = config.onViewCanvas;
      actions.append(view);
    }
    footer.append(message, actions); body.append(media, details); d.append(header, body, footer);
    if (publicAsset) assetFeedback(config, footer, message);
    host.append(d);
    d.addEventListener('close', () => {
      originalDialog?.close(); d.querySelectorAll('audio,video').forEach(p => p.pause()); d.remove(); config.onClose?.();
      if (trigger?.isConnected) trigger.focus({ preventScroll:true });
    }, { once:true });
    d.addEventListener('click', e => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); } });
    d.showModal(); return d;
  }
  window.IMAssetDetail={open,openImageFullscreen,openVideoFullscreen,audio,size,date,format};
})();
