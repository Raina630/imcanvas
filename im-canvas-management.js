/* Public digital humans and member permissions for the standalone IM workspace. */
(function () {
  'use strict';

  const can = action => IMAccess.can(action);
  const PEOPLE_KEY = 'imCanvas.publicPeople.v1';
  const permissions = [
    ['canvas.create', '新建画布'], ['library.manage', '管理公共素材'],
    ['library.view.general', '通用素材可见'], ['library.view.vehicle', '车型素材可见'],
    ['library.view.creative', '创意对标可见'], ['library.view.people', '数字人素材可见'],
    ['people.manage', '管理数字人'], ['admin.access', '进入管理后台']
  ];
  const presets = [
    ['dh-jp-casual', '日系松弛', '自然松弛女声', '日系松弛.png', '日系松弛-音色.mp3'],
    ['dh-academy-sport', '学院运动', '元气清爽女声', '学院运动.jpg', '学院运动-音色.mp3'],
    ['dh-modern-moto', '摩登机车', '摩登机车女声', '摩登机车.png', '摩登机车-音色.mp3'],
    ['dh-elegant', '知性优雅', '知性优雅女声', '知性优雅.png', '知性优雅-音色.mp3'],
    ['dh-sweet-cool', '甜酷时髦', '甜酷时髦女声', '甜酷时髦.png', '甜酷时髦-音色.mp3'],
    ['dh-gentleman', '沉稳绅士', '沉稳绅士男声', '沉稳绅士.png', '沉稳绅士-音色.mp3'],
    ['dh-minimal-cool', '极简清冷', '极简清冷女声', '极简清冷.png', '极简清冷-音色.mp3'],
    ['dh-campus', '元气校园', '元气校园女声', '元气校园.png', '元气校园-音色.mp3'],
    ['dh-lady', '精致名媛', '精致名媛女声', '精致名媛.png', '精致名媛-音色.mp3'],
    ['dh-french', '法式文艺', '法式文艺女声', '法式文艺.png', '法式文艺-音色.mp3'],
    ['dh-city', '都会轻熟', '都会轻熟女声', '都会轻熟.png', '都会轻熟-音色.mp3']
  ].map(([id, name, voice, face, audio]) => ({
    id, name, voice, face: 'assets/digital-humans/' + face,
    preview: 'assets/digital-humans/previews/' + face.replace(/\.[^.]+$/, '.png'),
    photos: {half:'assets/digital-humans/previews/' + face.replace(/\.[^.]+$/, '.png'), views: 'assets/digital-humans/three-views/' + face.replace(/\.[^.]+$/, '.png')},
    voiceSrc: 'assets/digital-humans/' + audio, description: name + '数字人形象与音色参考。', enabled: true
  }));
  const legacyPresetIds = new Set(['d0','d1','d4','d5','d6','d3','d7']);
  const filterLabels = {all:'全部', off:'未发布', pending:'待审核', approved:'审核通过', rejected:'审核驳回'};
  function personStatus(person) {
    if (person.reviewStatus === 'pending') return 'pending';
    if (person.reviewStatus === 'rejected') return 'rejected';
    return person.enabled === false ? 'off' : 'approved';
  }
  const personPreview = person => person.preview || person.photos?.half || person.face || '';
  const personViews = person => person.photos?.views || person.views || (person.id?.startsWith('dh-') ? person.face : '');
  function readList(key, initial) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(value)) return value;
    } catch (_) { /* Read-only browser sessions can still display the original catalog. */ }
    return initial.slice();
  }
  const seeded = new Map(presets.map(person => [person.id, person]));
  function readPeople(options = {}) {
    const stored = readList(PEOPLE_KEY, []);
    // Never repopulate the public catalog with demos. Resolve a saved canvas by exact ID only.
    const { referenceId } = options;
    const records = referenceId
      ? [stored.find(person => person.id === referenceId) || seeded.get(referenceId)].filter(Boolean)
      : stored.filter(person => !legacyPresetIds.has(person.id) && !seeded.has(person.id));
    const all = records.map(person => {
      const preset = seeded.get(person.id);
      if (!preset) return { ...person, description: person.description || person.name + '数字人形象与音色参考。' };
      const photos = {...preset.photos, ...(person.photos || {})};
      if (photos.views === preset.face) photos.views = preset.photos.views;
      const preview = person.preview || photos.half || preset.preview;
      return {...person, description:person.description || preset.description, preview, photos:{...photos, half:photos.half || preview}};
    });
    return options.activeOnly ? all.filter(person => personStatus(person) === 'approved') : all;
  }
  function save(key, records) {
    try { localStorage.setItem(key, JSON.stringify(records)); }
    catch (_) { throw new Error('保存失败，请确认浏览器允许本地存储并有足够空间。'); }
  }

  const glyphs = {
    copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    play:'<path fill="currentColor" stroke="none" d="m8 5 11 7-11 7z"/>',
    pause:'<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none"/>',
    arrow:'<path d="m9 6 6 6-6 6"/>',
    upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
    people:'<circle cx="12" cy="8" r="3.5"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/>',
    mic:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4m-3 0h6"/>'
  };
  function icon(name) {
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + glyphs[name] + '</svg>';
  }
  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  }
  function uid() { return globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2); }
  function dialog(host, title, body) {
    const d = document.createElement('dialog');
    d.className = 'imm-dialog';
    const labelId = 'imm-title-' + uid();
    d.setAttribute('aria-labelledby', labelId);
    d.innerHTML = '<div class="imm-dialog-head"><h2 id="' + labelId + '">' + esc(title) + '</h2><button type="button" class="imm-icon" aria-label="关闭">' + icon('close') + '</button></div>' + body;
    host.append(d);
    d.querySelector('.imm-icon').onclick = () => d.close();
    d.addEventListener('close', () => d.remove(), {once:true});
    d.addEventListener('click', event => { if (event.target === d && (event.offsetX < 0 || event.offsetY < 0 || event.offsetX > d.clientWidth || event.offsetY > d.clientHeight)) d.close(); });
    d.querySelectorAll('[data-cancel]').forEach(btn => { btn.onclick = () => d.close(); });
    d.showModal();
    return d;
  }
  function message(host, text) {
    const slot = host.querySelector('.imm-notice');
    if (!slot) return;
    slot.textContent = text;
    clearTimeout(slot.hideTimer);
    slot.hideTimer = setTimeout(() => { slot.textContent = ''; }, 3200);
  }
  function mount(container) {
    const view = document.createElement('section');
    view.className = 'imm';
    container.replaceChildren(view);
    return view;
  }
  function cleanup(view) {
    view.querySelectorAll('dialog[open]').forEach(d => d.close());
    view.remove();
  }
  function statusBadge(person) {
    const status = personStatus(person);
    const className = status === 'approved' ? ' live' : status === 'pending' ? ' review-pending' : status === 'rejected' ? ' review-rejected' : '';
    return '<span class="imm-badge' + className + '"><i></i>' + filterLabels[status] + '</span>';
  }
  function filePortrait(file) {
    return new Promise((resolve, reject) => {
      if (!['image/jpeg','image/png','image/webp'].includes(file.type)) {
        reject(new Error('请选择 JPG、PNG 或 WebP 图片。')); return;
      }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const ratio = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
          canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#f2f2f4';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        } catch (_) { reject(new Error('图片处理失败，请重新选择。')); }
        finally { URL.revokeObjectURL(url); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片无法读取，请重新选择。')); };
      img.src = url;
    });
  }

  function personCard(person, action, withStatus = false) {
    return '<button class="imm-card" type="button" data-person="' + esc(person.id) + '" aria-label="' + esc(action + person.name) + '">' +
      '<span class="imm-face"><img src="' + esc(personPreview(person)) + '" alt="" loading="lazy">' + (withStatus ? statusBadge(person) : '') + '</span>' +
      '<span class="imm-card-text"><strong>' + esc(person.name) + '</strong><span class="imm-voice">' + icon('mic') + esc(person.voice) + '</span></span></button>';
  }

  // The preset contact sheets share the same source images as the design.
  const publicPortraits = new Map([
    ['dh-academy-sport', 491.767, -20.707],
    ['dh-jp-casual', 491.767, -6.657],
    ['dh-modern-moto', 491.767, -1.479],
    ['dh-gentleman', 491.767, -0.740],
    ['dh-minimal-cool', 491.767, 0],
    ['dh-french', 528.584, 0],
    ['dh-sweet-cool', 491.767, -11.094],
    ['dh-elegant', 529.899, 0],
    ['dh-lady', 495.711, -4.438],
    ['dh-city', 535, -4],
    ['dh-campus', 491.767, -1.479, -1.479]
  ].map(([id, width, left, top = 0], order) => [id, {width, left, top, order}]));

  function publicPersonCard(person) {
    const name = esc(person.name), id = esc(person.id);
    const layout = publicPortraits.get(person.id);
    const preset = presets.find(item => item.id === person.id);
    const originalPortrait = layout && person.face === preset?.face && personPreview(person) === preset.preview;
    const portraitStyle = originalPortrait ? ' style="--imm-portrait-width:' + layout.width / 196 * 100 + '%;--imm-portrait-left:' + layout.left / 196 * 100 + '%;--imm-portrait-top:' + layout.top / 240 * 100 + '%"' : '';
    return '<article class="imm-card imm-public-person" data-public-person="' + id + '"><span class="imm-face' + (originalPortrait ? ' imm-portrait-sheet' : '') + '"' + portraitStyle + '><img src="' + esc(originalPortrait ? person.face : personPreview(person)) + '" alt="" loading="lazy"></span>' +
      '<div class="imm-card-text"><div class="imm-public-name"><button class="imm-public-preview" type="button" data-person="' + id +
      '" aria-label="预览' + name + '">' + name + '</button></div>' +
      '<button class="imm-public-voice" type="button" data-public-voice="' + id + '" aria-label="试听' + name + '的音色" aria-pressed="false"' + (!person.voiceFileId && !person.voiceSrc ? ' disabled title="暂无可用音色"' : '') + '><img src="assets/workspace/public-person-play.svg" alt=""><span>试听音色</span></button></div></article>';
  }

  // Each local copy has its own key so simultaneous copies in different tabs cannot overwrite one another.
  function personalPrefix(owner) { return 'imCanvas.personalPeople.v1:' + encodeURIComponent(owner) + ':'; }
  function personalCopies(owner) {
    if (!owner) return [];
    const prefix = personalPrefix(owner);
    return Object.keys(localStorage).filter(key => key.startsWith(prefix)).map(key => JSON.parse(localStorage.getItem(key)))
      .filter(person => person && typeof person.id === 'string').sort((a,b) => b.createdAt - a.createdAt);
  }

  function renderPeopleCatalog(container, personal, embedded = false) {
    const owner = IMAccess.session.profile?.id;
    const view = mount(container);
    if (embedded) view.classList.add('imm-embedded');
    const title = personal ? '我的数字人' : '公共数字人';
    let query = '';
    view.innerHTML = '<header class="imm-header"><h1>' + title + '</h1></header>' +
      '<div class="imm-toolbar"><label class="imm-search">' + icon('search') +
      '<input type="search" aria-label="搜索数字人" placeholder="搜索名称或音色"></label></div><div class="imm-grid"></div><div class="imm-notice" role="status"></div>';
    const grid = view.querySelector('.imm-grid');
    const records = () => personal ? personalCopies(owner) : readPeople({ activeOnly:true });
    const voiceAudio = new Audio();
    voiceAudio.preload = 'none';
    let voicePersonId = '', voiceObjectUrl = '', voiceLoading = false, voiceRevision = 0;
    function syncVoiceButtons() {
      grid.querySelectorAll('[data-public-voice]').forEach(button => {
        const current = button.dataset.publicVoice === voicePersonId;
        const loading = current && voiceLoading;
        const playing = current && !voiceLoading && !voiceAudio.paused;
        const name = button.closest('[data-public-person]').querySelector('.imm-public-preview').textContent;
        button.classList.toggle('is-playing', playing);
        button.classList.toggle('is-loading', loading);
        button.setAttribute('aria-pressed', String(playing));
        button.setAttribute('aria-busy', String(loading));
        button.setAttribute('aria-label', (playing || loading ? '暂停' : '试听') + name + '的音色');
        button.querySelector('img').src = 'assets/workspace/public-person-' + (playing ? 'pause' : 'play') + '.svg';
        button.querySelector('span').textContent = loading ? '加载中…' : playing ? '播放中...' : '试听音色';
      });
    }
    function stopVoice() {
      ++voiceRevision;
      voicePersonId = ''; voiceLoading = false;
      voiceAudio.pause(); voiceAudio.removeAttribute('src'); voiceAudio.load();
      if (voiceObjectUrl) { URL.revokeObjectURL(voiceObjectUrl); voiceObjectUrl = ''; }
      syncVoiceButtons();
    }
    async function playPublicVoice(id) {
      if (voicePersonId === id) { stopVoice(); return; }
      stopVoice();
      const person = records().find(item => item.id === id);
      if (!person || !can('library.view.people')) return;
      const revision = voiceRevision;
      voicePersonId = id; voiceLoading = true; syncVoiceButtons();
      try {
        if (person.voiceFileId) {
          const blob = await IMVoiceFiles.get(person.voiceFileId);
          if (revision !== voiceRevision) return;
          if (!blob) throw Error('音色文件未找到。');
          voiceObjectUrl = URL.createObjectURL(blob);
          voiceAudio.src = voiceObjectUrl;
        } else {
          if (!person.voiceSrc) throw Error('暂无可用音色。');
          voiceAudio.src = new URL(person.voiceSrc, document.baseURI).href;
        }
        await voiceAudio.play();
        if (revision !== voiceRevision) return;
        voiceLoading = false; syncVoiceButtons();
      } catch (error) {
        if (revision !== voiceRevision) return;
        stopVoice(); message(view, error.message || '音色播放失败，请重试。');
      }
    }
    voiceAudio.addEventListener('ended', stopVoice);
    voiceAudio.addEventListener('pause', syncVoiceButtons);
    voiceAudio.addEventListener('error', () => {
      if (!voicePersonId || voiceLoading) return;
      stopVoice(); message(view, '音色播放失败，请重试。');
    });
    function refresh() {
      if (!personal && !can('library.view.people')) {
        stopVoice();
        grid.innerHTML = '<div class="imm-empty">当前部门没有查看数字人素材的权限。</div>';
        return;
      }
      let list;
      try { list = records().filter(person => (person.name + ' ' + person.voice).toLowerCase().includes(query)); }
      catch { grid.innerHTML = '<div class="imm-empty">个人数字人读取失败，请检查浏览器存储设置。</div>'; return; }
      if (!personal) list.sort((a,b) => (publicPortraits.get(a.id)?.order ?? presets.length) - (publicPortraits.get(b.id)?.order ?? presets.length));
      if (voicePersonId && !list.some(person => person.id === voicePersonId)) stopVoice();
      grid.innerHTML = list.length ? list.map(person => personal ? personCard(person, '编辑') : publicPersonCard(person)).join('') : embedded ? '' :
        '<div class="imm-empty">' + icon('people') + '<strong>' +
        (query ? '未找到匹配的数字人' : personal ? '暂无个人数字人' : '暂无已上架的公共数字人') + '</strong>' +
        (personal && !query ? '<a class="imm-btn" href="#people">前往公共数字人</a>' : '') + '</div>';
      syncVoiceButtons();
    }
    function requireOwner() {
      if (!view.isConnected || !owner || owner !== IMAccess.session.profile?.id) throw Error('当前页面或用户已变更，请重新打开此页面。');
    }
    function publicSource(id) {
      const source = readPeople({ activeOnly:true }).find(item => item.id === id);
      if (!source) throw Error('该公共数字人已下架或删除。');
      return source;
    }
    async function duplicateRecording(fileId) {
      if (!fileId) return null;
      const blob = await IMVoiceFiles.get(fileId);
      if (!blob) throw Error('音色文件不存在，请重新打开页面后选择音色。');
      return IMVoiceFiles.put(blob);
    }
    async function discardRecording(fileId) {
      if (!fileId) return true;
      try { await IMVoiceFiles.remove(fileId); return true; }
      catch { return false; }
    }
    const playerMarkup = '<div class="imm-recording-preview"><audio controls preload="metadata" aria-label="试听音色" hidden></audio><p class="imm-error" role="status"></p></div>';
    function attachPlayer(d) {
      const host = d.querySelector('.imm-recording-preview'), audio = host.querySelector('audio');
      let url = '', revision = 0;
      function clear() {
        ++revision;
        audio.pause(); audio.removeAttribute('src'); audio.load();
        if (url) {
          URL.revokeObjectURL(url); url = '';
        }
        audio.hidden = true;
        host.querySelector('p').textContent = '';
      }
      d.addEventListener('close', clear, {once:true});
      return async function show(fileId, sourceUrl) {
        clear();
        if (!fileId && !sourceUrl) return;
        const current = revision;
        try {
          if (sourceUrl) {
            if (!d.open || !d.isConnected || revision !== current) return;
            audio.src = new URL(sourceUrl, document.baseURI).href; audio.hidden = false;
            return;
          }
          const blob = await IMVoiceFiles.get(fileId);
          if (!d.open || !d.isConnected || revision !== current) return;
          if (!blob) throw Error();
          url = URL.createObjectURL(blob);
          audio.src = url; audio.hidden = false;
        } catch {
          if (d.open && revision === current) host.querySelector('p').textContent = '暂时无法试听此音色。';
        }
      };
    }
    async function copyToMine(id, d) {
      requireOwner();
      const source = publicSource(id);
      const fileId = await duplicateRecording(source.voiceFileId);
      try {
        requireOwner();
        if (d && !d.open) throw Error('已取消复制。');
        const latest = publicSource(id);
        if (source.voiceFileId !== latest.voiceFileId) throw Error('该音色已更新，请重新复制。');
        const preview = personPreview(latest);
        const copy = { id:uid(), name:latest.name, voice:latest.voice, face:preview, preview, photos:{half:preview, views:personViews(latest)}, voiceSrc:latest.voiceSrc, createdAt:Date.now() };
        if (fileId) { copy.voiceFileId = fileId; copy.voiceFileName = latest.voiceFileName; }
        save(personalPrefix(owner) + copy.id, copy);
      } catch (error) {
        if (!await discardRecording(fileId)) throw Error(error.message + ' 临时录音清理失败。');
        throw error;
      }
      message(view, '已复制到我的数字人');
    }
    function preview(person) {
      stopVoice();
      if (window.IMAssetDetail) return window.IMAssetDetail.open(view, {
        header:'公共素材 / 数字人', title:person.name, type:'person',
        file:{...person, src:personPreview(person)}, description:person.description,
        rows:[['性别',person.gender],['年龄',person.age],['创建时间',window.IMAssetDetail.date(person.createdAt)],['素材格式','JPG / JPG / MP3']]
      });
      const portrait = personPreview(person), views = personViews(person);
      const photos = '<div class="imm-human-photos"><figure class="imm-human-photo imm-human-photo--portrait"><figcaption>预览图</figcaption>' +
        (portrait ? '<img src="' + esc(portrait) + '" alt="' + esc(person.name + '预览图') + '">' : '<span class="imm-human-photo-empty">暂无预览图</span>') + '</figure>' +
        '<figure class="imm-human-photo imm-human-photo--views"><figcaption>三视图</figcaption>' +
        (views ? '<img src="' + esc(views) + '" alt="' + esc(person.name + '三视图') + '">' : '<span class="imm-human-photo-empty">暂无三视图</span>') + '</figure></div>';
      const d = dialog(view, '数字人预览', '<div class="imm-human-identity"><h3>' + esc(person.name) + '</h3><p class="imm-voice">' + icon('mic') + esc(person.voice) + '</p></div>' + photos +
        playerMarkup + '<p class="imm-error" role="alert"></p><div class="imm-actions"><button class="imm-btn" data-cancel>关闭</button>' +
        '<button class="imm-btn primary" data-copy>复制到我的数字人</button></div>');
      d.classList.add('imm-human-preview-dialog');
      attachPlayer(d)(person.voiceFileId, person.voiceSrc);
      const button = d.querySelector('[data-copy]');
      button.onclick = async () => {
        button.disabled = true;
        try {
          await copyToMine(person.id, d);
          d.close();
        } catch (e) { d.querySelector('[role="alert"]').textContent = e.message; }
        finally { button.disabled = false; }
      };
    }
    function availableVoices(person) {
      const voices = new Map();
      for (const item of [person, ...readPeople({activeOnly:true})]) {
        if (!item.voice) continue;
        const key = item.voiceFileId ? 'file:' + item.voiceFileId : 'name:' + item.voice;
        if (!voices.has(key)) voices.set(key, item);
      }
      return voices;
    }
    function editCopy(person) {
      const key = personalPrefix(owner) + person.id;
      const original = localStorage.getItem(key);
      if (!original) throw Error('此个人数字人已不存在。');
      person = JSON.parse(original);
      const voices = availableVoices(person);
      const nameCounts = new Map();
      for (const item of voices.values()) nameCounts.set(item.voice, (nameCounts.get(item.voice) || 0) + 1);
      const options = Array.from(voices, ([key,item]) => {
        const detail = item === person ? '当前音色' : [item.name,item.voiceFileName].filter(Boolean).join(' · ');
        const label = nameCounts.get(item.voice) > 1 ? item.voice + '（' + detail + '）' : item.voice;
        return '<option value="' + esc(key) + '">' + esc(label) + '</option>';
      }).join('');
      const d = dialog(view, '编辑我的数字人', '<div class="imm-detail"><img src="' + esc(person.face) + '" alt="' + esc(person.name + '的形象') + '"></div>' +
        '<form class="imm-form"><label class="imm-field">数字人名称<input name="name" required maxlength="32" value="' + esc(person.name) + '"></label>' +
        '<label class="imm-field">音色<select name="voice" required>' + options + '</select></label>' + playerMarkup +
        '<p class="imm-error" role="alert"></p><div class="imm-actions"><button type="button" class="imm-btn" data-cancel>取消</button>' +
        '<button class="imm-btn primary" type="submit">保存</button></div></form>');
      const form = d.querySelector('form');
      const submit = form.querySelector('[type=submit]');
      const showRecording = attachPlayer(d);
      form.elements.voice.onchange = () => {
        const selectedVoice = voices.get(form.elements.voice.value);
        showRecording(selectedVoice?.voiceFileId, selectedVoice?.voiceSrc);
      };
      showRecording(person.voiceFileId, person.voiceSrc);
      form.onsubmit = async event => {
        event.preventDefault();
        if (submit.disabled) return;
        const choice = form.elements.voice.value;
        const name = form.elements.name.value.trim();
        const voice = voices.get(choice);
        const switched = voice !== person;
        form.elements.name.disabled = form.elements.voice.disabled = submit.disabled = true;
        let pendingFile = null;
        try {
          requireOwner();
          if (!name || !voice) throw Error('请填写数字人名称并选择音色。');
          if (switched) pendingFile = await duplicateRecording(voice.voiceFileId);
          const commit = () => {
            requireOwner();
            if (!d.open || !d.isConnected) throw Error('已取消保存。');
            if (localStorage.getItem(key) !== original) throw Error('此个人数字人已变更，请重新打开后编辑。');
            const latest = availableVoices(person).get(choice);
            if (!latest) throw Error('所选音色已更新，请重新打开后选择。');
            const updated = {...person, name, voice:latest.voice};
            if (switched) {
              delete updated.voiceFileId; delete updated.voiceFileName; delete updated.voiceSrc;
              if (latest.voiceSrc) updated.voiceSrc = latest.voiceSrc;
              if (pendingFile) { updated.voiceFileId = pendingFile; updated.voiceFileName = latest.voiceFileName; }
            }
            save(key, updated);
            pendingFile = null;
          };
          if (navigator.locks) await navigator.locks.request(key, commit); else commit();
        } catch(e) {
          const clean = await discardRecording(pendingFile);
          d.querySelector('[role="alert"]').textContent = e.message + (clean ? '' : ' 临时录音清理失败。');
          return;
        } finally {
          form.elements.name.disabled = form.elements.voice.disabled = submit.disabled = false;
        }
        d.close(); refresh(); message(view, '个人数字人已保存');
        if (switched && !await discardRecording(person.voiceFileId)) message(view, '个人数字人已保存，旧音色文件清理失败。');
      };
    }
    grid.onclick = async event => {
      const voice = event.target.closest('[data-public-voice]');
      if (voice) { await playPublicVoice(voice.dataset.publicVoice); return; }
      const copy = event.target.closest('[data-copy-person]');
      if (copy) {
        copy.disabled = true;
        try { await copyToMine(copy.dataset.copyPerson); }
        catch (e) { message(view, e.message); refresh(); }
        finally { copy.disabled = false; }
        return;
      }
      const id = event.target.closest('[data-person]')?.dataset.person;
      if (!id) return;
      try {
        const person = records().find(item => item.id === id);
        if (!person) { refresh(); return; }
        if (personal) editCopy(person); else preview(person);
      } catch { message(view, '读取数字人失败，请重新打开页面。'); }
    };
    view.querySelector('input[type="search"]').oninput = event => { query = event.target.value.trim().toLowerCase(); refresh(); };
    const onStorage = event => {
      if (event.key === null || (personal ? owner && event.key.startsWith(personalPrefix(owner)) : event.key === PEOPLE_KEY)) { stopVoice(); refresh(); }
    };
    const onVisibility = () => { if (document.hidden) stopVoice(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', stopVoice);
    window.addEventListener('im-permissions-changed', refresh);
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', refresh);
    refresh();
    const dispose = () => { stopVoice(); document.removeEventListener('visibilitychange', onVisibility); window.removeEventListener('pagehide', stopVoice); window.removeEventListener('im-permissions-changed', refresh); window.removeEventListener('storage', onStorage); window.removeEventListener('pageshow', refresh); cleanup(view); };
    return embedded ? { dispose, setQuery: (value, active = true) => { if (!active) stopVoice(); query = value.trim().toLowerCase(); refresh(); } } : dispose;
  }

  const renderPublicPeople = container => renderPeopleCatalog(container, false);
  const renderMyPeople = container => renderPeopleCatalog(container, true);

  function renderPeople(container, title = '数字人管理', options = {}) {
    const view = mount(container);
    let filter = 'all', query = '';
    view.innerHTML = '<header class="imm-header"><h1>' + esc(title) + '</h1><button class="imm-btn primary" data-new>' + icon('plus') + '添加数字人</button></header>' +
      '<div class="imm-toolbar"><div class="imm-filter" role="group" aria-label="按数字人状态筛选"></div><label class="imm-search">' + icon('search') +
      '<input type="search" aria-label="搜索数字人" placeholder="搜索名称或音色"></label></div><div class="imm-grid"></div><div class="imm-notice" role="status"></div>';
    view.querySelector('.imm-grid').classList.add('imm-people-list');
    const newButton = view.querySelector('[data-new]');
    const voiceAudio = new Audio();
    let playingPersonId = '', voiceObjectUrl = '';
    let reviewDialog = null;
    voiceAudio.preload = 'none';
    voiceAudio.addEventListener('ended', () => { playingPersonId = ''; paintGrid(); syncReviewVoiceControls(); });
    voiceAudio.addEventListener('pause', () => { if (!voiceAudio.paused || voiceAudio.ended) return; playingPersonId = ''; paintGrid(); syncReviewVoiceControls(); });
    function syncReviewVoiceControls() {
      const button = reviewDialog?.querySelector('[data-review-play-voice]');
      if (!button) return;
      const person = readPeople().find(item => item.id === button.dataset.reviewPlayVoice);
      if (!person) return;
      const playing = playingPersonId === person.id && !voiceAudio.paused;
      button.classList.toggle('is-playing', playing);
      button.setAttribute('aria-pressed', String(playing));
      button.setAttribute('aria-label', (playing ? '暂停试听' : '试听') + person.voice);
      button.title = playing ? '暂停试听' : '试听音色';
      button.innerHTML = icon(playing ? 'pause' : 'play') + '<span>' + esc(person.voice) + '</span>' +
        (playing ? '<span class="imm-audio-bars" aria-hidden="true"><i></i><i></i><i></i></span>' : '');
    }
    function rowActions(person, detail = false) {
      const manager = can('people.manage');
      const reviewer = can('people.review');
      if (!manager && !reviewer) return detail ? '<button class="imm-btn" type="button" data-cancel>关闭</button>' : '<span class="imm-table-muted">—</span>';
      const status = personStatus(person);
      const statusActions = status === 'pending' && reviewer ?
        '<button type="button" class="imm-text-action" data-person-action="review" data-person-id="' + esc(person.id) + '">审核</button>' :
        status === 'approved' && manager ? '<button type="button" class="imm-text-action" data-person-action="unpublish" data-person-id="' + esc(person.id) + '">下架</button>' :
          status !== 'pending' && manager ? '<button type="button" class="imm-text-action" data-person-action="publish" data-person-id="' + esc(person.id) + '">发布</button>' : '';
      const reasonAction = person.reviewStatus === 'rejected' && (reviewer || manager) ? '<button type="button" class="imm-text-action" data-person-action="reason" data-person-id="' + esc(person.id) + '">查看原因</button>' : '';
      return '<div class="imm-person-row-actions">' + statusActions + reasonAction + (manager ? '<button type="button" class="imm-text-action" data-person-action="edit" data-person-id="' + esc(person.id) + '">编辑</button>' +
        '<button type="button" class="imm-text-action is-danger" data-person-action="delete" data-person-id="' + esc(person.id) + '">删除</button>' : '') + '</div>';
    }
    function matchesStatusFilter(person) {
      if (filter === 'all') return true;
      if (filter === 'off') return person.enabled === false && person.reviewStatus !== 'pending';
      if (filter === 'pending') return person.reviewStatus === 'pending';
      if (filter === 'rejected') return person.reviewStatus === 'rejected';
      return personStatus(person) === filter;
    }
    function paintGrid() {
      const people = readPeople();
      const current = people.filter(person => matchesStatusFilter(person) && (options.embedded ? person.name : person.name + ' ' + person.voice).toLowerCase().includes(query.toLowerCase()));
      view.querySelector('.imm-grid').innerHTML = current.length ? '<div class="imm-people-table-wrap" role="region" aria-label="数字人列表，可横向滚动" tabindex="0"><table class="imm-people-table" aria-label="数字人列表"><colgroup><col class="imm-col-name"><col class="imm-col-preview"><col class="imm-col-views"><col class="imm-col-voice"><col class="imm-col-status"><col class="imm-col-actions"></colgroup><thead><tr><th scope="col">名称</th><th scope="col">预览图</th><th scope="col">三视图</th><th scope="col">音色</th><th scope="col">状态</th><th scope="col">操作</th></tr></thead><tbody>' + current.map(person => {
        const preview = person.preview || person.photos?.half || person.face;
        const views = person.photos?.views || person.views || (person.id.startsWith('dh-') ? person.face : '');
        const playing = playingPersonId === person.id;
        return '<tr><td><div class="imm-person-name-cell"><strong class="imm-person-name">' + esc(person.name) + '</strong></div></td>' +
        '<td>' + (preview ? '<button class="imm-person-image-button imm-person-preview" type="button" data-image-preview data-image-alt="' + esc(person.name + '预览图') + '" aria-label="全屏查看' + esc(person.name) + '预览图"><img src="' + esc(preview) + '" alt="" loading="lazy"></button>' : '<span class="imm-person-image-empty">未提供</span>') + '</td>' +
        '<td>' + (views ? '<button class="imm-person-image-button imm-person-views" type="button" data-image-preview data-image-alt="' + esc(person.name + '三视图') + '" aria-label="全屏查看' + esc(person.name) + '三视图"><img src="' + esc(views) + '" alt="" loading="lazy"></button>' : '<span class="imm-person-image-empty">未上传三视图</span>') + '</td>' +
        '<td><button type="button" class="imm-person-list-voice' + (playing ? ' is-playing' : '') + '" data-play-voice="' + esc(person.id) + '" aria-pressed="' + playing + '" aria-label="' + (playing ? '暂停试听' : '试听') + esc(person.voice) + (person.voiceFileId || person.voiceSrc ? '' : '（示例音频）') + '" title="' + (playing ? '暂停试听' : '试听音色') + '">' + icon(playing ? 'pause' : 'play') + '<span>' + esc(person.voice) + '</span>' + (playing ? '<span class="imm-audio-bars" aria-hidden="true"><i></i><i></i><i></i></span>' : '') + '</button></td>' +
        '<td>' + statusBadge(person) + '</td><td>' + rowActions(person) + '</td></tr>';
      }).join('') + '</tbody></table></div>' :
        '<div class="imm-empty">' + icon('people') + '<strong>' + (query ? '未找到匹配的数字人' : '暂无' + (filter === 'all' ? '' : filterLabels[filter]) + '数字人') + '</strong></div>';
    }
    function refresh() {
      const list = readPeople();
      newButton.hidden = !can('people.manage');
      view.querySelector('.imm-filter').innerHTML = [
        ['all',list.length], ['off',list.filter(person=>person.enabled===false && person.reviewStatus!=='pending').length],
        ['pending',list.filter(person=>person.reviewStatus==='pending').length],
        ['approved',list.filter(person=>personStatus(person)==='approved').length],
        ['rejected',list.filter(person=>person.reviewStatus==='rejected').length]
      ].map(([value,count])=>'<button type="button" data-filter="' + value + '" aria-pressed="' + (filter === value) + '">' + filterLabels[value] + '<small>' + count + '</small></button>').join('');
      paintGrid();
    }
    function selectFilter(value, reveal = false) {
      filter = value;
      refresh();
      if (reveal) {
        const button = view.querySelector('.imm-filter [data-filter="' + value + '"]');
        button?.focus({preventScroll:true});
        button?.scrollIntoView({block:'nearest', inline:'nearest'});
      }
    }
    function updatePerson(id, change, expected, permission = 'people.manage') {
      if (!can(permission)) throw new Error(permission === 'people.review' ? '当前成员没有审核数字人的权限。' : '当前成员没有管理数字人的权限。');
      const list = readPeople();
      const index = list.findIndex(p => p.id === id);
      if (index < 0) throw new Error('该数字人已被移除，请关闭并刷新列表。');
      const previous = list[index];
      if (expected && JSON.stringify(previous) !== JSON.stringify(expected)) throw Error('该数字人已更新，请关闭后重新编辑。');
      if (change) list[index] = {...list[index], ...change};
      else list.splice(index, 1);
      save(PEOPLE_KEY, list);
      if (previous.voiceFileId && !list.some(item => item.voiceFileId === previous.voiceFileId)) {
        window.IMVoiceFiles.remove(previous.voiceFileId).catch(() => {});
      }
    }
    function removePerson(person, closeDialog) {
      closeDialog?.close();
      const confirm = dialog(view, '删除数字人', '<p class="imm-description">确定删除「' + esc(person.name) + '」？删除后将从公共数字人库移除。</p>' +
        '<p class="imm-error" role="alert"></p><div class="imm-actions"><button class="imm-btn" type="button" data-cancel>取消</button><button class="imm-btn danger-solid" type="button" data-confirm>确认删除</button></div>');
      confirm.querySelector('[data-confirm]').onclick = () => {
        try { updatePerson(person.id, null, person); confirm.close(); refresh(); message(view, '数字人已删除'); }
        catch (error) { confirm.querySelector('.imm-error').textContent = error.message; }
      };
    }
    function performAction(action, id, closeDialog, options = {}) {
      const person = readPeople().find(item => item.id === id);
      if (!person) { closeDialog?.close(); refresh(); return; }
      const reviewAction = ['review','approve','reject'].includes(action);
      const reasonAction = action === 'reason';
      if (reviewAction ? !can('people.review') : reasonAction ? !(can('people.review') || can('people.manage')) : !can('people.manage')) {
        message(view, reviewAction || reasonAction ? '当前成员没有审核数字人的权限。' : '当前成员没有管理数字人的权限。');
        return;
      }
      if (action === 'review') { review(person); return; }
      if (action === 'edit') { closeDialog?.close(); edit(person); return; }
      if (action === 'delete') { removePerson(person, closeDialog); return; }
      if (action === 'reason') {
        closeDialog?.close();
        const reason = person.reviewReason?.trim() || '未填写驳回原因。';
        dialog(view, '驳回原因', '<p class="imm-rejection-reason">' + esc(reason) + '</p><div class="imm-actions"><button class="imm-btn" type="button" data-cancel>关闭</button></div>');
        return;
      }
      if (['publish','unpublish','approve','reject'].includes(action) && !options.confirmed) {
        closeDialog?.close();
        if (action === 'reject') {
          const review = dialog(view, '驳回数字人', '<form class="imm-form imm-review-form"><label class="imm-field">驳回原因<textarea name="reason" rows="4" maxlength="200" required placeholder="填写具体原因，方便提交人修改"></textarea></label>' +
            '<p class="imm-error" role="alert"></p><div class="imm-actions"><button class="imm-btn" type="button" data-cancel>取消</button><button class="imm-btn danger-solid" type="submit">确认驳回</button></div></form>');
          review.querySelector('form').onsubmit = event => {
            event.preventDefault();
            const reason = review.querySelector('[name="reason"]').value.trim();
            if (!reason) { review.querySelector('.imm-error').textContent = '请填写驳回原因。'; return; }
            performAction(action, id, review, {confirmed:true, reason});
          };
          return;
        }
        const confirmations = {
          publish:{title:'提交发布审核', copy:'提交后将进入待审核状态。审核通过前，成员不会在公共数字人库中看到此数字人。', button:'提交审核', style:'primary'},
          unpublish:{title:'下架数字人', copy:'下架后，该数字人会立即从公共数字人库中隐藏。确认继续吗？', button:'确认下架', style:'danger-solid'},
          approve:{title:'审核通过', copy:'确认通过「' + esc(person.name) + '」的发布申请？通过后会立即上架到公共数字人库。', button:'通过并发布', style:'primary'}
        }[action];
        const review = dialog(view, confirmations.title, '<p class="imm-description">' + confirmations.copy + '</p><p class="imm-error" role="alert"></p>' +
          '<div class="imm-actions"><button class="imm-btn" type="button" data-cancel>取消</button><button class="imm-btn ' + confirmations.style + '" type="button" data-confirm>' + confirmations.button + '</button></div>');
        review.querySelector('[data-confirm]').onclick = () => performAction(action, id, review, {confirmed:true});
        return;
      }
      const changes = {
        publish:{enabled:false,reviewStatus:'pending',submittedAt:Date.now(),reviewedAt:null,reviewReason:''},
        approve:{enabled:true,reviewStatus:'approved',reviewedAt:Date.now(),reviewReason:''},
        reject:{enabled:false,reviewStatus:'rejected',reviewedAt:Date.now(),reviewReason:options.reason},
        unpublish:{enabled:false,reviewStatus:'unpublished',unpublishedAt:Date.now()}
      }[action];
      if (!changes) return;
      try {
        updatePerson(id, changes, person, ['approve','reject'].includes(action) ? 'people.review' : 'people.manage'); closeDialog?.close();
        const nextFilter = ({publish:'pending', approve:'approved', reject:'rejected', unpublish:'off'})[action];
        if (nextFilter) selectFilter(nextFilter, true);
        else refresh();
        message(view, ({publish:'已提交审核，审核通过后才会发布',approve:'审核通过，数字人已发布',reject:'已驳回，数字人已恢复为未发布',unpublish:'数字人已下架'})[action]);
      } catch (error) { const errorSlot = closeDialog?.querySelector('.imm-error'); if (errorSlot) errorSlot.textContent = error.message; else message(view,error.message); }
    }
    function review(person) {
      if (!can('people.review')) return;
      const preview = person.preview || person.photos?.half || person.face;
      const views = person.photos?.views || person.views || (person.id.startsWith('dh-') ? person.face : '');
      const image = (source, label, empty) => source ? '<div class="imm-review-photo"><span>' + label + '</span><img src="' + esc(source) + '" alt="' + esc(person.name + label) + '"></div>' :
        '<div class="imm-review-photo"><span>' + label + '</span><div class="imm-review-image-empty">' + empty + '</div></div>';
      const d = dialog(view, '审核数字人', '<div class="imm-review-summary"><div><strong>' + esc(person.name) + '</strong>' + statusBadge(person) + '</div></div>' +
        '<div class="imm-review-photos">' + image(preview, '预览图', '未提供预览图') + image(views, '三视图', '未上传三视图') + '</div>' +
        '<div class="imm-review-voice"><strong>音色试听</strong><button type="button" class="imm-person-list-voice" data-review-play-voice="' + esc(person.id) + '" aria-pressed="false" aria-label="试听' + esc(person.voice) + '">' + icon('play') + '<span>' + esc(person.voice) + '</span></button></div>' +
        '<p class="imm-error" role="alert"></p>' +
        '<div class="imm-actions imm-review-actions" data-review-actions><button class="imm-btn danger" type="button" data-review-reject-open>驳回</button><button class="imm-btn primary" type="button" data-review-approve>审核通过并发布</button></div>' +
        '<div class="imm-review-reject-panel" data-review-reject-panel hidden><label class="imm-field">驳回原因<textarea data-review-reason rows="3" maxlength="200" required placeholder="填写具体原因，方便提交人修改"></textarea></label>' +
        '<div class="imm-actions"><button class="imm-btn" type="button" data-review-back>返回审核</button><button class="imm-btn danger-solid" type="button" data-review-confirm-reject>确认驳回</button></div></div>');
      d.classList.add('imm-review-dialog');
      reviewDialog = d;
      const rejectPanel = d.querySelector('[data-review-reject-panel]');
      const actions = d.querySelector('[data-review-actions]');
      const reason = d.querySelector('[data-review-reason]');
      d.querySelector('[data-review-play-voice]').onclick = event => playVoice(person.id, event.currentTarget);
      d.querySelector('[data-review-approve]').onclick = () => performAction('approve', person.id, d, {confirmed:true});
      d.querySelector('[data-review-reject-open]').onclick = () => {
        actions.hidden = true;
        rejectPanel.hidden = false;
        reason.focus();
      };
      d.querySelector('[data-review-back]').onclick = () => {
        rejectPanel.hidden = true;
        actions.hidden = false;
        d.querySelector('.imm-error').textContent = '';
      };
      d.querySelector('[data-review-confirm-reject]').onclick = () => {
        const value = reason.value.trim();
        if (!value) { d.querySelector('.imm-error').textContent = '请填写驳回原因。'; reason.focus(); return; }
        performAction('reject', person.id, d, {confirmed:true, reason:value});
      };
      d.addEventListener('close', () => {
        if (reviewDialog === d) reviewDialog = null;
        if (playingPersonId === person.id) voiceAudio.pause();
      }, {once:true});
    }
    async function playVoice(id, button) {
      const person = readPeople().find(item => item.id === id);
      if (!person) return;
      if (playingPersonId === id && !voiceAudio.paused) { voiceAudio.pause(); return; }
      button.disabled = true;
      try {
        voiceAudio.pause();
        if (voiceObjectUrl) { URL.revokeObjectURL(voiceObjectUrl); voiceObjectUrl = ''; }
        if (person.voiceFileId) {
          const blob = await window.IMVoiceFiles.get(person.voiceFileId);
          if (!blob) throw new Error('音色文件未找到。');
          voiceObjectUrl = URL.createObjectURL(blob);
          voiceAudio.src = voiceObjectUrl;
        } else if (person.voiceSrc) voiceAudio.src = new URL(person.voiceSrc,document.baseURI).href;
        else voiceAudio.src = new URL('assets/audio/dh-sample-voice.mp3',document.baseURI).href;
        playingPersonId = id; paintGrid();
        await voiceAudio.play();
        syncReviewVoiceControls();
      } catch (error) { playingPersonId = ''; paintGrid(); message(view,error.message || '音色播放失败，请重试。'); }
      finally { button.disabled = false; }
    }
    function edit(person) {
      if (!can('people.manage')) return;
      const slots = [['half','预览图'], ['views','三视图']];
      const photos = {half:personPreview(person || {}), views:personViews(person || {})};
      const d = dialog(view, person ? '编辑数字人' : '添加公共数字人',
        '<form class="imm-form imm-person-form"><fieldset><legend>形象照片</legend>' +
        '<p class="imm-field-note">上传预览图和三视图，供列表与审核快速查看。</p>' +
        '<div class="imm-photo-slots">' + slots.map(([key, label]) =>
          '<label class="imm-photo-slot"><span class="imm-photo-box" data-slot="' + key + '">' +
          (photos[key] ? '<img src="' + esc(photos[key]) + '" alt="">' : icon('upload')) +
          '</span><span>' + label + '</span><input type="file" data-portrait="' + key + '" name="' + (key === 'half' ? 'photo' : key) +
          '" aria-label="' + label + '" accept="image/jpeg,image/png,image/webp"></label>').join('') + '</div></fieldset>' +
        '<fieldset><legend>人物音色</legend><div class="imm-voice-modes" role="group" aria-label="音色来源">' +
        '<button type="button" data-mode="record">录制音色</button><button type="button" data-mode="upload">上传音色</button></div>' +
        '<div class="imm-voice-panel imm-record-panel" data-record><div class="imm-record-controls">' +
        '<button type="button" class="imm-btn" data-record-start>开始录制</button><button type="button" class="imm-btn danger-solid" data-record-stop hidden>停止录音</button>' +
        '<span class="imm-field-note" data-record-status role="status">使用麦克风录制，可试听后保存。</span></div></div>' +
        '<div class="imm-voice-panel" data-upload hidden><label class="imm-file-choice">' + icon('upload') +
        '<strong data-audio-action></strong><span>MP3、WAV、M4A、OGG 等音频</span>' +
        '<input type="file" name="recording" aria-label="选择音色文件" accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac"></label>' +
        '<span class="imm-file-name" data-file-name></span><p data-audio-status class="imm-field-note" role="status"></p></div>' +
        '<audio controls hidden preload="metadata" aria-label="试听音色"></audio>' +
        '<label class="imm-field">音色名称<input name="voiceName" maxlength="32" placeholder="输入音色名称" value="' + esc(person?.voice || '') + '"></label></fieldset>' +
        '<label class="imm-field">数字人名称<input name="name" maxlength="32" required placeholder="例如 王店长" value="' + esc(person?.name) + '"></label>' +
        '<p class="imm-field-note">保存资料不会直接发布。提交发布申请并审核通过后，才会上架到公共数字人库。</p>' +
        '<p class="imm-error" role="alert"></p><div class="imm-actions"><button type="button" class="imm-btn" data-cancel>取消</button>' +
        '<button type="submit" class="imm-btn primary">保存</button></div></form>');
      d.classList.add('imm-person-dialog');
      const form = d.querySelector('form'), fields = form.elements;
      const error = form.querySelector('.imm-error'), submit = form.querySelector('[type=submit]');
      const audio = form.querySelector('audio'), audioStatus = form.querySelector('[data-audio-status]');
      const recordStatus = form.querySelector('[data-record-status]');
      const recordStart = form.querySelector('[data-record-start]'), recordStop = form.querySelector('[data-record-stop]');
      const owner = IMAccess.session.profile?.id;
      const reading = new Set();
      let mode = person?.voiceFileId ? 'upload' : 'record';
      let file = null, audioURL = '', saving = false, recorder = null, microphone = null, recordingTimer = null;
      let recordingStartedAt = 0, recording = false, processingRecording = false;
      function drawMode() {
        const upload = mode === 'upload';
        const locked = recording || processingRecording;
        form.querySelectorAll('[data-mode]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
        form.querySelector('[data-record]').hidden = upload;
        form.querySelector('[data-upload]').hidden = !upload;
        form.querySelectorAll('[data-mode]').forEach(button => { button.disabled = locked; });
        fields.recording.disabled = !upload || locked;
        fields.voiceName.disabled = locked;
        submit.disabled = saving || reading.size > 0 || locked;
        recordStart.hidden = recording;
        recordStart.disabled = recording || processingRecording;
        recordStop.hidden = !recording;
        recordStop.disabled = !recording;
        form.querySelector('[data-audio-action]').textContent = file || person?.voiceFileId ? '替换音色文件' : '选择音色文件';
        form.querySelector('[data-file-name]').textContent = file?.name || person?.voiceFileName || '';
        if (!upload) audio.pause();
      }
      function setAudio(blob) {
        audio.pause();
        if (audioURL) URL.revokeObjectURL(audioURL);
        audioURL = URL.createObjectURL(blob);
        audio.src = audioURL;
        audio.hidden = false;
        audioStatus.textContent = '';
      }
      audio.onerror = () => { if (d.open && audio.src) audioStatus.textContent = '浏览器无法播放此文件，请检查格式后重新选择。'; };
      d.addEventListener('close', () => {
        clearInterval(recordingTimer);
        if (recorder?.state === 'recording') recorder.stop();
        microphone?.getTracks().forEach(track => track.stop());
        microphone = null;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        if (audioURL) URL.revokeObjectURL(audioURL);
      }, {once:true});
      form.querySelector('.imm-voice-modes').onclick = event => {
        const button = event.target.closest('[data-mode]');
        if (button) { mode = button.dataset.mode; error.textContent = ''; drawMode(); }
      };
      function finishRecording() {
        microphone?.getTracks().forEach(track => track.stop());
        microphone = null;
        clearInterval(recordingTimer);
        recordingTimer = null;
        recording = false;
        processingRecording = false;
        if (!d.open || !recorder) return;
        const chunks = recorder.recordedChunks || [];
        if (!chunks.some(chunk => chunk.size)) {
          recordStatus.textContent = '没有录到声音，请重新录制。';
          drawMode();
          return;
        }
        const rawType = recorder.mimeType || chunks[0].type || 'audio/webm';
        const type = rawType.startsWith('audio/') ? rawType : rawType.replace(/^video\//, 'audio/');
        const extension = ({'audio/mp4':'m4a','audio/ogg':'ogg','audio/wav':'wav'})[type.split(';')[0]] || 'webm';
        const date = new Date(recordingStartedAt);
        const stamp = date.toLocaleDateString('sv-SE') + '_' + [date.getHours(),date.getMinutes(),date.getSeconds()].map(value => String(value).padStart(2,'0')).join('-');
        file = new File(chunks, '录制音色_' + stamp + '.' + extension, {type});
        if (!fields.voiceName.value.trim()) fields.voiceName.value = person?.voice || '新音色';
        setAudio(file);
        recordStatus.textContent = '录制完成，可试听后保存。';
        drawMode();
      }
      recordStart.onclick = async () => {
        if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
          recordStatus.textContent = '当前浏览器无法录音，请改用上传音色。';
          return;
        }
        recordStart.disabled = true;
        recordStatus.textContent = '正在等待麦克风权限…';
        try {
          microphone = await navigator.mediaDevices.getUserMedia({audio:true});
          if (!d.open) { microphone.getTracks().forEach(track => track.stop()); microphone = null; return; }
          const formats = ['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm'];
          const mimeType = formats.find(type => MediaRecorder.isTypeSupported?.(type));
          recorder = new MediaRecorder(microphone, mimeType ? {mimeType} : {});
          recorder.recordedChunks = [];
          recorder.ondataavailable = event => { if (event.data.size) recorder.recordedChunks.push(event.data); };
          recorder.onerror = () => {
            recording = false; processingRecording = false;
            recordStatus.textContent = '录音中断，请检查麦克风后重试。';
            microphone?.getTracks().forEach(track => track.stop());
            microphone = null;
            clearInterval(recordingTimer); recordingTimer = null;
            drawMode();
          };
          recorder.onstop = finishRecording;
          recorder.start();
          recording = true;
          recordingStartedAt = Date.now();
          recordStatus.textContent = '录制中 00:00';
          recordingTimer = setInterval(() => {
            const elapsed = Math.floor((Date.now() - recordingStartedAt) / 1000);
            recordStatus.textContent = '录制中 ' + [Math.floor(elapsed / 60),elapsed % 60].map(value => String(value).padStart(2,'0')).join(':');
          }, 1000);
          drawMode();
        } catch (failure) {
          microphone?.getTracks().forEach(track => track.stop());
          microphone = null;
          recordStart.disabled = false;
          recordStatus.textContent = failure?.name === 'NotAllowedError' || failure?.name === 'SecurityError' ? '请允许访问麦克风后重试。' :
            failure?.name === 'NotFoundError' ? '未找到麦克风，请连接后重试。' : '无法开始录音，请检查麦克风后重试。';
        }
      };
      recordStop.onclick = () => {
        if (recorder?.state !== 'recording') return;
        recording = false;
        processingRecording = true;
        recordStatus.textContent = '正在处理录音…';
        recorder.stop();
        microphone?.getTracks().forEach(track => track.stop());
        microphone = null;
        drawMode();
      };
      drawMode();
      if (person?.voiceFileId) {
        audioStatus.textContent = '正在读取音色…';
        window.IMVoiceFiles.get(person.voiceFileId).then(blob => {
          if (!d.open || file) return;
          if (blob) setAudio(blob); else audioStatus.textContent = '音色文件未找到，可重新上传。';
        }).catch(() => { if (d.open && !file) audioStatus.textContent = '暂时无法读取音色，可重新上传。'; });
      }
      fields.recording.onchange = () => {
        const next = fields.recording.files[0];
        if (!next) return;
        fields.recording.value = '';
        if (!next.size || !(next.type.startsWith('audio/') || (!next.type && /\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(next.name)))) {
          error.textContent = '请选择非空的音频文件。'; return;
        }
        file = next;
        if (!fields.voiceName.value.trim()) fields.voiceName.value = next.name.replace(/\.[^.]+$/, '').slice(0,32);
        setAudio(file);
        error.textContent = '';
        drawMode();
      };
      form.querySelectorAll('[data-portrait]').forEach(input => {
        input.onchange = async () => {
          const image = input.files[0];
          if (!image) return;
          const key = input.dataset.portrait;
          input.disabled = true; submit.disabled = true;
          reading.add(key); error.textContent = '';
          try {
            const portrait = await filePortrait(image);
            if (!d.open) return;
            photos[key] = portrait;
            form.querySelector('[data-slot="' + key + '"]').innerHTML = '<img src="' + esc(portrait) + '" alt="">';
          } catch (e) { error.textContent = e.message; }
          finally {
            reading.delete(key);
            input.disabled = false; input.value = ''; submit.disabled = saving || reading.size > 0;
          }
        };
      });
      function checkAccess() {
        if (owner !== IMAccess.session.profile?.id || !can('people.manage')) throw Error('当前成员没有管理数字人的权限。');
      }
      form.onsubmit = async event => {
        event.preventDefault();
        if (saving || reading.size || recording || processingRecording) return;
        let newId;
        try {
          checkAccess();
          const name = fields.name.value.trim(), voice = fields.voiceName.value.trim();
          if (!photos.half || !name) throw Error('请上传预览图并填写数字人名称。');
          const hasExistingVoice = Boolean(person?.voiceFileId || person?.voiceSrc);
          if (!file && !hasExistingVoice) throw Error(mode === 'record' ? '请先录制音色，或切换到上传音色。' : '请选择要上传的音色文件。');
          if (!voice) throw Error('请填写音色名称。');
          if (file && audio.error) throw Error('音色文件无法播放，请重新选择。');
          if (file && audio.readyState < audio.HAVE_METADATA) throw Error('正在读取音色，请稍后保存。');
          saving = true; submit.disabled = true; form.inert = true;
          submit.textContent = '保存中…'; error.textContent = '';
          if (file) newId = await window.IMVoiceFiles.put(file);
          if (!d.open || !d.isConnected) return;
          checkAccess();
          const { half, ...references } = photos;
          const record = {name, voice, face:half, preview:half, photos:{...references, half},
            voiceSrc: file ? null : (person?.voiceSrc || presets.find(item => item.voice === voice)?.voiceSrc || null),
            voiceFileId:file ? newId : person?.voiceFileId,
            voiceFileName:file ? file.name : person?.voiceFileName};
          if (person) updatePerson(person.id, record, person);
          else { const list = readPeople(); list.unshift({id:uid(), ...record, enabled:false, reviewStatus:'unpublished'}); save(PEOPLE_KEY, list); }
          newId = null;
          d.close();
          if (!person) { filter = 'all'; query = ''; view.querySelector('input[type="search"]').value = ''; }
          refresh(); message(view, '数字人已保存');
        } catch (e) { error.textContent = e.message; }
        finally {
          if (newId) await window.IMVoiceFiles.remove(newId).catch(() => {});
          saving = false; form.inert = false; submit.disabled = false; submit.textContent = '保存';
        }
      };
    }
    function imagePreview(source, description) {
      const viewer = document.createElement('dialog');
      viewer.className = 'imm-image-viewer';
      viewer.setAttribute('aria-label', description);
      viewer.innerHTML = '<button type="button" class="imm-image-viewer-close" aria-label="关闭图片预览">' + icon('close') + '</button><img src="' + esc(source) + '" alt="' + esc(description) + '">';
      view.append(viewer);
      viewer.querySelector('.imm-image-viewer-close').onclick = () => viewer.close();
      viewer.addEventListener('click', event => { if (event.target === viewer) viewer.close(); });
      viewer.addEventListener('close', () => viewer.remove(), {once:true});
      viewer.showModal();
    }
    newButton.onclick = () => edit(null);
    view.querySelector('.imm-filter').onclick = event => {
      const btn = event.target.closest('[data-filter]');
      if (btn) selectFilter(btn.dataset.filter, true);
    };
    view.querySelector('.imm-grid').onclick = event => {
      const voice = event.target.closest('[data-play-voice]');
      if (voice) { playVoice(voice.dataset.playVoice,voice); return; }
      const action = event.target.closest('[data-person-action]');
      if (action) {
        if (action.dataset.personAction === 'review') {
          const person = readPeople().find(item => item.id === action.dataset.personId);
          if (person) review(person); else refresh();
        } else performAction(action.dataset.personAction,action.dataset.personId);
        return;
      }
      const quickEdit = event.target.closest('[data-edit-person]');
      if (quickEdit) {
        const person = readPeople().find(item => item.id === quickEdit.dataset.editPerson);
        if (person) edit(person); else refresh();
        return;
      }
      const image = event.target.closest('[data-image-preview]');
      if (image) {
        const source = image.querySelector('img')?.currentSrc;
        if (source) imagePreview(source,image.dataset.imageAlt || '数字人图片');
      }
    };
    view.querySelector('input[type="search"]').oninput = event => { query = event.target.value.trim(); paintGrid(); };
    function onStorage(event) { if (event.key === PEOPLE_KEY || event.key === null) refresh(); }
    window.addEventListener('storage', onStorage);
    window.addEventListener('im-permissions-changed', refresh);
    refresh();
    const dispose = () => { voiceAudio.pause(); voiceAudio.removeAttribute('src'); voiceAudio.load(); if (voiceObjectUrl) URL.revokeObjectURL(voiceObjectUrl); window.removeEventListener('storage', onStorage); window.removeEventListener('im-permissions-changed', refresh); cleanup(view); };
    return options.embedded ? { dispose, setQuery(value) { query = value.trim(); paintGrid(); }, openCreate() { if (can('people.manage')) edit(null); } } : dispose;
  }

  function mountAdmin(container, title, required = ['admin.access']) {
    const view = mount(container);
    const allowed = (Array.isArray(required) ? required : [required]).some(action => can(action));
    view.innerHTML = '<header class="imm-header"><h1>' + title + '</h1></header>' +
      (allowed ? '<div class="imm-admin-content"></div><div class="imm-notice" role="status"></div>' :
        '<p class="imm-empty">当前成员没有后台访问权限。</p>');
    return view;
  }

  function renderPublicAdmin(container, options = {}) {
    const view = mountAdmin(container, '素材管理', ['admin.access','library.manage','library.review','people.manage','people.review']);
    const area = view.querySelector('.imm-admin-content');
    const dispose = area && window.IMLibrary.render(area, {admin:true, initialPeople: options.initialPeople, initialStatus:options.initialStatus,
      canManage:() => can('library.manage'), canReview:() => can('library.review')});
    return () => { if (dispose) dispose(); cleanup(view); };
  }

  function renderPermissions(container) {
    const view = mountAdmin(container, '权限管理', ['admin.access','permissions.manage']);
    const area = view.querySelector('.imm-admin-content');
    if (!area) return () => cleanup(view);
    const demo = IMAccess.session.mode === 'local';
    const overviewListId = 'imm-grants-' + uid();
    const directoryStatus = demo ? '' : '<div class="imm-source"><div><strong>飞书通讯录</strong>' +
      '<span data-sync-label>正在读取通讯录…</span></div><button type="button" class="imm-btn" data-sync>同步通讯录</button></div>';
    area.innerHTML = directoryStatus +
      '<div class="imm-access-feedback" role="alert" hidden><span></span><button type="button" class="imm-btn" data-reload>重新加载</button></div>' +
      '<section class="imm-grants" aria-label="已生效权限" hidden><h2>已生效权限</h2><div class="imm-grant-actions"></div>' +
      '<div class="imm-grant-list" id="' + overviewListId + '" hidden></div></section>' +
      '<div class="imm-access" hidden><div class="imm-access-list"><div class="imm-index-tools">' +
      '<div class="imm-filter" role="group" aria-label="授权对象"><button data-mode="departments">按部门</button><button data-mode="members">按成员</button></div>' +
      '<label class="imm-search">' + icon('search') + '<input type="search" aria-label="搜索授权对象"></label></div>' +
      '<div data-index></div></div><div class="imm-access-detail"></div></div>' +
      '<div class="imm-save-row" hidden><span class="imm-pending" role="status"></span><button type="button" class="imm-btn primary" data-save disabled>保存权限</button></div>';

    const $ = selector => area.querySelector(selector);
    const search = $('input[type="search"]'), feedback = $('.imm-access-feedback'), saveButton = $('[data-save]');
    const expanded = new Set(), selected = {departments:'', members:''};
    let mode = 'departments', directory, policy, draft, byId, children, roots, memberCounts;
    let grants = new Map(), openGrant = '';
    let active = true, busy = false, conflict = false, dirty = false;
    const pathOf = id => {
      const names = [], visited = new Set();
      let dept = byId.get(id);
      while (dept && !visited.has(dept.id)) {
        names.push(dept.name); visited.add(dept.id); dept = byId.get(dept.parentId);
      }
      return names.reverse().join(' / ');
    };
    const memberPath = person => person.departmentIds.map(pathOf).filter(Boolean).join('；') || '未分配部门';
    function setError(text) {
      feedback.hidden = !text;
      feedback.querySelector('span').textContent = text || '';
    }
    function controls() {
      saveButton.disabled = busy || conflict || !dirty;
      $('[data-reload]').disabled = busy;
      if ($('[data-sync]')) $('[data-sync]').disabled = busy || dirty;
      $('.imm-pending').textContent = busy && dirty ? '正在保存…' : (dirty ? '有未保存的授权更改' : '');
    }
    function expandDepartment(id) {
      let curr = byId.get(id);
      const seen = new Set();
      while (curr && !seen.has(curr.id)) { expanded.add(curr.id); seen.add(curr.id); curr = byId.get(curr.parentId); }
    }
    function indexDirectory() {
      byId = new Map(directory.departments.map(d => [d.id, d]));
      children = new Map(); roots = []; memberCounts = new Map();
      for (const d of directory.departments) {
        if (!byId.has(d.parentId)) roots.push(d);
        else {
          if (!children.has(d.parentId)) children.set(d.parentId, []);
          children.get(d.parentId).push(d);
        }
      }
      for (const person of directory.members) {
        for (const id of new Set(person.departmentIds)) memberCounts.set(id, (memberCounts.get(id) || 0) + 1);
      }
      if (!byId.has(selected.departments)) {
        const own = IMAccess.session.profile?.departmentIds?.find(id => byId.has(id));
        selected.departments = own || roots[0]?.id || '';
      }
      expandDepartment(selected.departments);
      if (!directory.members.some(m => m.id === selected.members)) selected.members = directory.members.find(m => m.id === IMAccess.session.profile?.id)?.id || directory.members[0]?.id || '';
    }
    function refreshGrants() {
      grants = new Map(permissions.map(([key]) => [key, {
        departments: directory.departments.filter(d => IMCanvasPermissions.departmentCan(key, d.id, directory, policy)),
        members: directory.members.filter(m => IMCanvasPermissions.memberCan(key, m, directory, policy))
      }]));
      $('.imm-grant-actions').innerHTML = permissions.map(([key, label]) => {
        const {departments, members} = grants.get(key);
        return '<button type="button" data-grant="' + key + '" aria-controls="' + overviewListId + '" aria-expanded="false">' +
          '<span class="imm-grant-title">' + label + icon('arrow') + '</span><span class="imm-grant-counts">' +
          '<span><b>' + departments.length + '</b> 个部门</span><span><b>' + members.length + '</b> 位成员</span></span></button>';
      }).join('');
      $('.imm-grants').hidden = false;
      showGrant(openGrant);
    }
    function showGrant(key) {
      openGrant = key;
      area.querySelectorAll('[data-grant]').forEach(b => b.setAttribute('aria-expanded', String(b.dataset.grant === key)));
      const list = $('.imm-grant-list');
      list.hidden = !key;
      if (!key) { list.replaceChildren(); return; }
      const granted = grants.get(key);
      list.innerHTML = [['departments','部门'], ['members','成员']].map(([group, label]) => {
        const items = granted[group];
        return '<div><h3>已开通' + label + '</h3>' + (items.length ? '<ul>' + items.map(item => {
          const path = group === 'members' ? memberPath(item) : pathOf(item.id);
          return '<li><button type="button" data-grant-group="' + group + '" data-grant-target="' + esc(item.id) +
            '"><span><strong>' + esc(item.name) + '</strong>' + (item.name === path ? '' : '<small>' + esc(path) + '</small>') +
            '</span>' + icon('arrow') + '</button></li>';
        }).join('') + '</ul>' : '<p>暂无已开通' + label + '</p>') + '</div>';
      }).join('');
    }
    function drawIndex() {
      const query = search.value.trim().toLocaleLowerCase(), isDept = mode === 'departments';
      area.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
      search.placeholder = isDept ? '搜索部门或部门路径' : '搜索姓名或所属部门';
      let html = '';
      const matches = value => value.toLocaleLowerCase().includes(query);
      if (isDept) {
        const stack = roots.slice().reverse().map(item => ({item, depth:0})), seen = new Set();
        while (stack.length) {
          const {item, depth} = stack.pop();
          if (seen.has(item.id)) continue;
          seen.add(item.id);
          const sub = children.get(item.id) || [];
          if (matches(pathOf(item.id))) {
            html += '<div class="imm-tree-row" style="--depth:' + Math.min(depth, 8) + '">' +
              (sub.length ? '<button class="imm-expand" data-expand="' + esc(item.id) + '" aria-expanded="' + (query ? true : expanded.has(item.id)) +
                '" aria-label="' + esc((expanded.has(item.id) ? '折叠' : '展开') + item.name) + '"' + (query ? ' disabled' : '') + '>' + icon('arrow') + '</button>' : '<span class="imm-branch"></span>') +
              '<button class="imm-target" data-target="' + esc(item.id) + '" aria-pressed="' + (selected.departments === item.id) + '" title="' + esc(pathOf(item.id)) + '">' +
              '<span>' + esc(item.name) + '</span><small>' + (memberCounts.get(item.id) || 0) + ' 人</small></button></div>';
          }
          if (query || expanded.has(item.id)) for (let i = sub.length - 1; i >= 0; i--) stack.push({item:sub[i], depth:depth+1});
        }
      } else {
        html = directory.members.filter(m => matches(m.name + ' ' + memberPath(m))).map(m =>
          '<button class="imm-target imm-person-target" data-target="' + esc(m.id) + '" aria-pressed="' + (m.id === selected.members) + '">' +
          '<span class="imm-initial" aria-hidden="true">' + esc(m.name.slice(0,1)) + '</span><span><strong>' + esc(m.name) +
          (m.id === IMAccess.session.profile?.id ? '（我）' : '') + '</strong><small>' + esc(memberPath(m)) + '</small></span></button>').join('');
      }
      $('[data-index]').innerHTML = html || '<p class="imm-list-empty">' + (query ? '没有匹配结果' : '暂无' + (isDept ? '部门' : '成员')) + '</p>';
    }
    function drawDetail() {
      const dept = mode === 'departments';
      const item = dept ? byId.get(selected[mode]) : directory.members.find(m => m.id === selected[mode]);
      const detail = $('.imm-access-detail');
      if (!item) { detail.innerHTML = '<p class="imm-list-empty">请选择授权对象</p>'; return; }
      const owner = !dept && draft.ownerIds.includes(item.id);
      detail.innerHTML = '<h2 tabindex="-1">' + esc(item.name) + '</h2><p class="imm-org-path">' + esc(dept ? pathOf(item.id) : memberPath(item)) + '</p>' +
        '<p class="imm-rule-note">' + (dept
          ? '子部门和成员继承最近一级的部门设置。公共素材分类未设置时默认可见。'
          : '成员单独设置优先。继承多个部门时，其中一个部门禁用即生效；公共素材分类默认可见。') + '</p>' +
        '<div class="imm-rule-head"><span>功能权限</span><span>' + (dept ? '部门默认权限' : '成员单独设置') + '</span><span>' + (dirty ? '保存后权限' : '有效权限') + '</span></div>' +
        permissions.map(([key,label]) => {
          const fixed = owner && key === 'admin.access', value = draft[mode][item.id]?.[key];
          const enabled = dept ? IMCanvasPermissions.departmentCan(key, item.id, directory, draft) : IMCanvasPermissions.memberCan(key, item, directory, draft);
          const options = fixed ? '<option>所有者保留</option>' : [
            ['', dept ? '继承上级' : '继承部门'], ['allow','允许'], ['deny','禁用']
          ].map(([v,text]) => '<option value="' + v + '"' + ((value === true ? 'allow' : value === false ? 'deny' : '') === v ? ' selected' : '') + '>' + text + '</option>').join('');
          return '<div class="imm-rule"><strong>' + label + '</strong><select data-key="' + key + '" aria-label="' + esc(item.name + '：' + label) + '"' +
            (fixed || busy ? ' disabled' : '') + '>' + options + '</select><span class="imm-effective' + (enabled ? ' allowed' : '') + '">' + (enabled ? '允许' : '禁用') + '</span></div>';
        }).join('');
    }
    async function load(sync = false) {
      if (busy) return;
      busy = true; setError(''); controls();
      if (sync) $('[data-sync-label]').textContent = '正在同步飞书通讯录…';
      try {
        const next = await IMAccess.settings(sync);
        if (!active) return;
        directory = next.directory; policy = next.policy; draft = structuredClone(policy);
        dirty = false; conflict = false;
        indexDirectory(); refreshGrants(); drawIndex();
        $('.imm-access').hidden = false; $('.imm-save-row').hidden = false;
        if (!demo) {
          const when = new Date(directory.syncedAt);
          $('[data-sync-label]').textContent = directory.syncedAt && !isNaN(when) ? '上次同步 ' + when.toLocaleString('zh-CN', {hour12:false}) : '尚无成功同步记录';
        }
        if (sync) message(view, '飞书通讯录已同步');
      } catch (e) {
        if (!active) return;
        if (!demo) $('[data-sync-label]').textContent = '通讯录读取失败';
        setError(e.message);
      } finally { busy = false; if (active) { if (draft) drawDetail(); controls(); } }
    }
    search.oninput = drawIndex;
    area.onclick = event => {
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      if (button.hasAttribute('data-reload')) return load();
      if (button.hasAttribute('data-sync')) return load(true);
      if (button.dataset.grant) return showGrant(openGrant === button.dataset.grant ? '' : button.dataset.grant);
      if (button.dataset.grantTarget) {
        mode = button.dataset.grantGroup;
        selected[mode] = button.dataset.grantTarget;
        if (mode === 'departments') expandDepartment(selected[mode]);
        search.value = '';
        drawIndex(); drawDetail();
        $('.imm-access-detail h2')?.focus();
        return;
      }
      if (button.dataset.mode) { mode = button.dataset.mode; search.value = ''; drawIndex(); drawDetail(); }
      if (button.dataset.expand) {
        const id = button.dataset.expand;
        if (expanded.has(id)) expanded.delete(id); else expanded.add(id);
        drawIndex();
        [...area.querySelectorAll('[data-expand]')].find(b=>b.dataset.expand === id)?.focus();
      }
      if (button.dataset.target) {
        selected[mode] = button.dataset.target; drawIndex(); drawDetail();
        [...area.querySelectorAll('[data-target]')].find(b=>b.dataset.target === selected[mode])?.focus();
      }
    };
    area.onchange = e => {
      const key = e.target.dataset.key, value = e.target.value, id = selected[mode];
      if (!key || busy || !draft) return;
      const values = {...draft[mode][id]};
      if (value === '') delete values[key]; else values[key] = value === 'allow';
      if (Object.keys(values).length) draft[mode] = {...draft[mode], [id]:values};
      else delete draft[mode][id];
      dirty = JSON.stringify(policy.departments) !== JSON.stringify(draft.departments) || JSON.stringify(policy.members) !== JSON.stringify(draft.members);
      drawDetail(); $('.imm-access-detail [data-key="' + key + '"]').focus(); controls();
    };
    saveButton.onclick = async () => {
      if (!dirty || busy || conflict || !can('admin.access')) return;
      busy = true; setError(''); drawDetail(); controls();
      try {
        const saved = await IMAccess.persist(draft);
        if (!active) return;
        policy = saved; draft = structuredClone(saved); dirty = false;
        refreshGrants();
        message(view, demo ? '演示权限已保存到此浏览器' : '权限已保存');
      } catch (e) {
        if (!active) return;
        conflict = e.status === 409;
        setError(conflict ? '授权已在其他窗口更新。重新加载将放弃此处未保存的修改。' : e.message);
      } finally { busy = false; if (active) { drawDetail(); controls(); } }
    };
    function changedElsewhere() {
      if (!dirty) load();
      else { conflict = true; setError('授权已在其他窗口更新。重新加载将放弃此处未保存的修改。'); controls(); }
    }
    window.addEventListener('im-policy-updated', changedElsewhere);
    load();
    return () => { active = false; window.removeEventListener('im-policy-updated', changedElsewhere); cleanup(view); };
  }

  window.IMManagement = Object.freeze({
    get profile(){ return IMAccess.session.profile; }, get session(){ return IMAccess.session; },
    readMyPeople: () => personalCopies(IMAccess.session.profile?.id),
    personPreview, personViews,
    initialize:IMAccess.initialize, can, readPeople, personalCopies, renderEmbeddedPeople: (container, personal) => renderPeopleCatalog(container, personal, true), renderPeople, renderPublicPeople, renderMyPeople, renderPermissions, renderPublicAdmin
  });
})();
