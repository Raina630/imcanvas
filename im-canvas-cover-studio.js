(() => {
  'use strict';

  const formats = {
    png: { label: 'PNG · 透明无损', mime: 'image/png', hint: 'PNG 无损，保留透明。' },
    jpg: { label: 'JPG · 高质量', mime: 'image/jpeg', hint: 'JPG 高质量，透明区域填充为白色。' },
    webp: { label: 'WebP · 轻量', mime: 'image/webp', hint: 'WebP 压缩，保留透明。' },
  };
  const fonts = {
    narrow: { label: '重黑窄体', family: 'Impact, Haettenschweiler, "Arial Narrow", sans-serif', weight: 900 },
    sans: { label: '现代黑体', family: '"PingFang SC", "Microsoft YaHei", sans-serif', weight: 700 },
    serif: { label: '经典衬线', family: 'Georgia, "Songti SC", "SimSun", serif', weight: 700 },
    mono: { label: '等宽字体', family: 'Menlo, Consolas, monospace', weight: 700 },
  };
  const effects = { gradient: false, stroke: false, shadow: false, glow: false, plate: false, doubleStroke: false };
  const styles = {
    '素白': { color: '#ffffff' },
    '金渐变': { color: '#ffdd79', gradient: true, shadow: true },
    '霓虹粉': { color: '#ff71c9', glow: true },
    '赛博青': { color: '#75ffeb', glow: true, stroke: true },
    '血色': { color: '#ff4354', stroke: true, shadow: true },
    '白字胶囊': { color: '#ffffff', plate: true },
    '电影双描边': { color: '#ffffff', stroke: true, doubleStroke: true },
  };
  let account;
  let draft;

  function newDraft() {
    return {
      images: [], page: 1, prefix: 'EP', start: 1, count: 1, pad: 2, numbering: true,
      title: '', titleSize: 5, titleColor: '#ffffff', titleX: 50, titleY: 88,
      font: 'narrow', size: 11, spacing: 0, x: 50, y: 72, preset: '素白', format: 'png',
      ...effects, ...styles['素白'],
    };
  }

  function numberLabel(state, page) {
    return state.prefix + String(state.start + page - 1).padStart(state.pad, '0');
  }

  function drawText(ctx, text, color, size, x, y, state, styled) {
    if (!text || size <= 0) return;
    ctx.save();
    const font = fonts[state.font];
    ctx.font = font.weight + ' ' + size + 'px ' + font.family;
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    const spacing = styled ? size * state.spacing / 100 : 0;
    const letters = Array.from(text);
    const widths = spacing ? letters.map(letter => ctx.measureText(letter).width) : [];
    const width = spacing ? widths.reduce((sum, part) => sum + part, 0) + spacing * (letters.length - 1) : ctx.measureText(text).width;
    const left = x - width / 2;
    const paint = method => {
      if (!spacing) { ctx[method](text, left, y); return; }
      let pen = left;
      letters.forEach((letter, index) => { ctx[method](letter, pen, y); pen += widths[index] + spacing; });
    };
    if (styled && state.plate) {
      ctx.fillStyle = '#111111cc';
      ctx.beginPath();
      ctx.roundRect(left - size * .34, y - size * .94, width + size * .68, size * 1.22, size * .5);
      ctx.fill();
    }
    if (styled && (state.shadow || state.glow)) {
      ctx.shadowColor = state.glow ? color : '#000b';
      ctx.shadowBlur = size * (state.glow ? .22 : .09);
      ctx.shadowOffsetY = state.shadow ? size * .06 : 0;
    }
    if (styled && state.stroke) {
      if (state.doubleStroke) {
        ctx.strokeStyle = '#e6b963';
        ctx.lineWidth = size * .15;
        paint('strokeText');
      }
      ctx.strokeStyle = '#242128';
      ctx.lineWidth = size * .07;
      paint('strokeText');
    }
    if (styled && state.gradient) {
      const fill = ctx.createLinearGradient(0, y - size, 0, y);
      fill.addColorStop(0, '#fff9da');
      fill.addColorStop(.45, color);
      fill.addColorStop(1, '#a15f23');
      ctx.fillStyle = fill;
    } else ctx.fillStyle = color;
    paint('fillText');
    ctx.restore();
  }

  function paintCover(canvas, state, page, limit = Infinity) {
    const background = state.images[(page - 1) % state.images.length].image;
    const scale = Math.min(1, limit / Math.max(background.naturalWidth, background.naturalHeight));
    const w = Math.max(1, Math.round(background.naturalWidth * scale));
    const h = Math.max(1, Math.round(background.naturalHeight * scale));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (state.format === 'jpg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(background, 0, 0, w, h);
    const unit = Math.min(w, h) / 100;
    if (state.numbering) drawText(ctx, numberLabel(state, page), state.color, state.size * unit, w * state.x / 100, h * state.y / 100, state, true);
    drawText(ctx, state.title, state.titleColor, state.titleSize * unit, w * state.titleX / 100, h * state.titleY / 100, state, false);
  }

  const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    return value;
  });

  // Images are already compressed. Store the encoded blobs unchanged in a UTF-8 ZIP.
  async function addToZip(zip, name, blob) {
    const filename = new TextEncoder().encode(name);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let crc = 0xffffffff;
    for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    const local = new Uint8Array(30 + filename.length);
    const directory = new Uint8Array(46 + filename.length);
    const now = new Date();
    const stamp = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    for (const [data, central] of [[local, false], [directory, true]]) {
      const header = new DataView(data.buffer);
      const base = central ? 6 : 4;
      header.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
      if (central) { header.setUint16(4, 20, true); header.setUint32(42, zip.offset, true); }
      header.setUint16(base, 20, true);
      header.setUint16(base + 2, 0x0800, true);
      header.setUint16(base + 6, stamp, true);
      header.setUint16(base + 8, day, true);
      header.setUint32(base + 10, (crc ^ 0xffffffff) >>> 0, true);
      header.setUint32(base + 14, blob.size, true);
      header.setUint32(base + 18, blob.size, true);
      header.setUint16(base + 22, filename.length, true);
      data.set(filename, central ? 46 : 30);
    }
    zip.offset += local.length + blob.size;
    zip.directorySize += directory.length;
    if (zip.offset + zip.directorySize > 0xffffffff) throw new Error('文件包超过 ZIP 大小限制，请减少导出数量。');
    zip.files.push(local, blob);
    zip.directory.push(directory);
  }

  function finishZip(zip) {
    const end = new Uint8Array(22);
    const header = new DataView(end.buffer);
    header.setUint32(0, 0x06054b50, true);
    header.setUint16(8, zip.directory.length, true);
    header.setUint16(10, zip.directory.length, true);
    header.setUint32(12, zip.directorySize, true);
    header.setUint32(16, zip.offset, true);
    return new Blob([...zip.files, ...zip.directory, end], { type: 'application/zip' });
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function sectionHeading(number, label) {
    return '<h2>' + (number ? '<span aria-hidden="true">' + number + '</span>' : '') + label + '</h2>';
  }
  function range(key, label, min, max, colorKey) {
    const color = colorKey ? '<input type="color" data-field="' + colorKey + '" aria-label="标题颜色">' : '';
    return '<div class="cover-range"><label for="cover-' + key + '">' + label + '</label><input type="range" id="cover-' + key + '" data-field="' + key + '" min="' + min + '" max="' + max + '"><output for="cover-' + key + '" data-readout="' + key + '"></output>' + color + '</div>';
  }
  const option = ([key, item]) => '<option value="' + key + '">' + item.label + '</option>';
  const sliderUnit = { spacing: '%', size: '%', titleSize: '%', x: '%', y: '%', titleX: '%', titleY: '%' };
  function markup() {
    return `
      <header class="cover-intro"><h1>封面批量</h1><p>上传背景 <span>→</span> 排版与编号 <span>→</span> 预览导出</p></header>
      <div class="cover-mobile-tools" role="group" aria-label="切换工作区"><button data-panel="edit" aria-pressed="true">排版设置</button><button data-panel="preview" aria-pressed="false">预览与导出</button></div>
      <div class="cover-layout">
        <div class="cover-settings">
          <section>${sectionHeading(1, '背景图')}
            <button type="button" class="cover-upload" data-action="upload"><strong>点击或拖入背景图</strong><span>可一次选多张 · 支持 JPG / PNG / WEBP</span></button>
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden data-input="files" aria-label="选择背景图">
            <div class="cover-backgrounds" data-ui="backgrounds" hidden></div>
            <p data-ui="image-note"></p><p>切换工作台后保留本次素材，刷新或关闭页面会清空。</p>
          </section>
          <section>${sectionHeading(2, 'EP 编号')}
            <label class="cover-switch"><input type="checkbox" data-field="numbering" role="switch"><span aria-hidden="true"></span>叠加集号</label>
            <p>仅转换图片格式时可关闭集号。透明 PNG / WebP 可作底图。</p>
            <div class="cover-pair">
              <label>前缀<input data-field="prefix" type="text" maxlength="40"></label><label>起始<input data-field="start" type="number" min="0" max="99999999"></label>
              <label>数量<input data-field="count" type="number" min="1" max="65535"></label><label>补零<select data-field="pad">${[0,1,2,3,4].map(n => '<option>' + n + '</option>').join('')}</select></label>
            </div><p data-ui="number-note"></p>
          </section>
          <section>${sectionHeading('', '可选标题')}
            <input type="text" data-field="title" aria-label="可选标题" placeholder="输入剧名或封面标题（选填）">
            ${range('titleSize', '字号', 1, 20, 'titleColor')}${range('titleX', '中心 X', 0, 100)}${range('titleY', '基线 Y', 0, 100)}
            <p>标题居中，沿用所选字体。位置按图片宽高百分比计算。</p>
          </section>
          <section>${sectionHeading(3, '文字样式')}
            <div class="cover-presets" role="group" aria-label="集号文字样式">${Object.keys(styles).map(label => '<button data-preset="' + label + '">' + label + '</button>').join('')}</div>
            <label class="cover-field">字体<select data-field="font">${Object.entries(fonts).map(option).join('')}</select></label>
            ${range('size', '字号', 2, 38)}
            <div class="cover-ink"><label>字色<input type="color" data-field="color"></label>${range('spacing', '字距', -5, 30)}</div>
            <details class="cover-effects"><summary>文字效果 · 渐变 / 描边 / 阴影 / 辉光 / 底板</summary><div>
              ${Object.entries({gradient:'渐变',stroke:'描边',shadow:'阴影',glow:'辉光',plate:'底板'}).map(([key,label]) => '<label><input type="checkbox" data-field="' + key + '">' + label + '</label>').join('')}
            </div></details>
          </section>
          <section>${sectionHeading(4, '位置')}${range('x', '中心 X', 0, 100)}${range('y', '基线 Y', 0, 100)}</section>
        </div>
        <section class="cover-preview" aria-label="预览与导出">
          <div class="cover-preview-head"><h2>预览与导出</h2><label>格式<select data-field="format">${Object.entries(formats).map(option).join('')}</select></label></div>
          <div class="cover-export"><button data-action="single"></button><button data-action="zip">全部打包 ZIP</button></div>
          <p class="cover-export-note" data-ui="format-note"></p><div data-ui="progress" class="cover-progress" role="status" hidden></div>
          <div class="cover-stage"><div class="cover-empty" data-ui="empty"><svg class="im-icon" aria-hidden="true"><use href="#ic-image"/></svg><strong>上传背景图后这里显示封面预览</strong><span>左侧上传 → 调样式与位置 → 导出</span></div><canvas hidden aria-label="当前封面预览" data-ui="canvas"></canvas></div>
          <div class="cover-pages"><label>第<input type="number" min="1" data-field="page" aria-label="预览页码">张</label><button data-action="overview">批量总览</button></div>
        </section>
      </div>
      <dialog class="cover-dialog" aria-labelledby="cover-overview-title"><header><h2 id="cover-overview-title">批量总览</h2><button aria-label="关闭批量总览" data-action="close">×</button></header><div class="cover-grid"></div><footer><button data-action="prev">上一组</button><span data-ui="group"></span><button data-action="next">下一组</button></footer></dialog>`;
  }

  function render(content, { toast }) {
    const scope = window.IMCanvasProjectFiles?.projectListKey();
    if (!draft || account !== scope) {
      draft?.images.forEach(item => URL.revokeObjectURL(item.url));
      account = scope;
      draft = newDraft();
    }
    const state = draft;
    const root = document.createElement('div');
    root.className = 'cover-studio';
    root.dataset.panel = 'edit';
    root.innerHTML = markup();
    content.classList.add('cover-studio-content');
    content.append(root);
    const fields = Object.fromEntries([...root.querySelectorAll('[data-field]')].map(node => [node.dataset.field, node]));
    const ui = Object.fromEntries([...root.querySelectorAll('[data-ui]')].map(node => [node.dataset.ui, node]));
    const action = name => root.querySelector('[data-action="' + name + '"]');
    const picker = root.querySelector('[data-input="files"]');
    const upload = action('upload');
    const dialog = root.querySelector('dialog');
    let group = 0;
    let active = true;
    let reading = false;
    let exporting = false;
    let frame;
    const maxGroup = () => Math.ceil(state.count / 12) - 1;

    function syncFields() {
      Object.entries(fields).forEach(([key, field]) => {
        if (field.type === 'checkbox') field.checked = state[key];
        else field.value = state[key];
      });
    }
    function refresh() {
      const hasImages = state.images.length > 0;
      state.page = Math.max(1, Math.min(state.count, state.page));
      fields.page.max = state.count;
      if (document.activeElement !== fields.page) fields.page.value = state.page;
      ui.empty.hidden = hasImages;
      ui.canvas.hidden = !hasImages;
      ui['format-note'].textContent = formats[state.format].hint + '按背景原始尺寸导出，全部在本机处理。';
      ui['image-note'].textContent = (hasImages ? '已添加 ' + state.images.length + ' 张背景。' : '未上传背景。') + '单张背景供所有封面共用，多张按顺序循环使用。';
      const first = numberLabel(state, 1);
      const series = state.count === 1 ? first : first + ' – ' + numberLabel(state, state.count);
      ui['number-note'].textContent = '将生成 ' + state.count + ' 张' + (state.numbering ? '：' + series : '封面');
      action('single').textContent = '导出当前 ' + state.format.toUpperCase();
      action('single').disabled = action('zip').disabled = !hasImages || exporting || reading;
      action('overview').disabled = fields.page.disabled = !hasImages;
      fields.start.disabled = fields.prefix.disabled = fields.pad.disabled = !state.numbering;
      upload.disabled = reading;
      upload.querySelector('strong').textContent = reading ? '正在读取背景图…' : '点击或拖入背景图';
      root.querySelectorAll('[data-readout]').forEach(node => {
        const key = node.dataset.readout;
        node.value = state[key] + sliderUnit[key];
      });
      root.querySelectorAll('[data-preset]').forEach(node => node.setAttribute('aria-pressed', String(node.dataset.preset === state.preset)));
      cancelAnimationFrame(frame);
      if (hasImages) frame = requestAnimationFrame(() => paintCover(ui.canvas, state, state.page, 1440));
    }

    function thumbnails() {
      ui.backgrounds.replaceChildren();
      ui.backgrounds.hidden = !state.images.length;
      state.images.forEach((item, index) => {
        const thumb = document.createElement('div');
        const image = document.createElement('img');
        image.src = item.url;
        image.alt = item.name;
        image.title = item.name;
        const remove = document.createElement('button');
        remove.dataset.remove = index;
        remove.textContent = '×';
        remove.setAttribute('aria-label', '移除背景图 ' + item.name);
        thumb.append(image, remove);
        ui.backgrounds.append(thumb);
      });
    }

    async function addFiles(files) {
      if (reading || !files.length) return;
      reading = true;
      refresh();
      const valid = [];
      let failed = 0;
      for (const file of files) {
        if (!active) break;
        if (!/^image\/(jpeg|png|webp)$/i.test(file.type) && (file.type || !/\.(jpe?g|png|webp)$/i.test(file.name))) { failed++; continue; }
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.src = url;
        try {
          await image.decode();
          valid.push({ url, image, name: file.name });
        } catch { URL.revokeObjectURL(url); failed++; }
      }
      if (!active) { valid.forEach(item => URL.revokeObjectURL(item.url)); return; }
      state.images.push(...valid);
      if (valid.length && state.images.length > 1) state.count = state.images.length;
      reading = false;
      fields.count.value = state.count;
      thumbnails();
      refresh();
      if (failed) toast(failed + ' 个文件无法读取，请选择 JPG、PNG 或 WebP 图片。');
    }

    function overview() {
      const grid = root.querySelector('.cover-grid');
      grid.replaceChildren();
      const first = group * 12 + 1;
      for (let page = first; page <= Math.min(state.count, first + 11); page++) {
        const button = document.createElement('button');
        button.dataset.page = page;
        button.setAttribute('aria-pressed', String(page === state.page));
        const canvas = document.createElement('canvas');
        paintCover(canvas, state, page, 256);
        const text = document.createElement('span');
        text.textContent = state.numbering ? numberLabel(state, page) : '第 ' + page + ' 张';
        button.append(canvas, text);
        grid.append(button);
      }
      action('prev').disabled = group === 0;
      action('next').disabled = group >= maxGroup();
      ui.group.textContent = (group + 1) + ' / ' + (maxGroup() + 1) + ' 组';
    }

    async function exportCovers(batch) {
      if (exporting || !state.images.length) return;
      const snapshot = { ...state, images: state.images.slice() };
      const { format } = snapshot;
      const mime = formats[format].mime;
      const canvas = document.createElement('canvas');
      const zip = { files: [], directory: [], directorySize: 0, offset: 0 };
      exporting = true;
      ui.progress.hidden = false;
      refresh();
      try {
        const end = batch ? snapshot.count : snapshot.page;
        for (let page = batch ? 1 : snapshot.page; page <= end; page++) {
          if (!active) return;
          ui.progress.textContent = batch ? '正在打包 ' + page + ' / ' + end : '正在导出…';
          paintCover(canvas, snapshot, page);
          const blob = await new Promise(resolve => canvas.toBlob(resolve, mime, .93));
          if (!blob || blob.type !== mime) throw new Error('当前浏览器无法导出此格式或尺寸，请更换格式或背景图。');
          if (!active) return;
          const stem = snapshot.numbering ? numberLabel(snapshot, page) : '封面-' + page;
          const name = stem.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^[. ]+/, '') + '.' + format;
          if (batch) await addToZip(zip, name, blob);
          else download(blob, name);
        }
        if (batch && active) download(finishZip(zip), '批量封面.zip');
      } catch (error) {
        if (active) toast(error.message || '导出失败，请重试。');
      } finally {
        canvas.width = canvas.height = 1;
        exporting = false;
        if (active) { ui.progress.hidden = true; refresh(); }
      }
    }

    function input(event) {
      const field = event.target;
      const key = field.dataset.field;
      if (!key) return;
      let value = field.type === 'checkbox' ? field.checked : field.value;
      if (field.type === 'number' || field.type === 'range' || key === 'pad') {
        if (field.value === '' && event.type === 'input') return;
        const min = field.min === '' || field.min == null ? 0 : Number(field.min);
        const max = field.max === '' || field.max == null ? Number.MAX_SAFE_INTEGER : Number(field.max);
        value = Math.min(max, Math.max(min, Math.trunc(Number(field.value)) || 0));
        if (event.type === 'change') field.value = value;
      }
      state[key] = value;
      if (key === 'color' || key in effects) state.preset = '';
      refresh();
    }

    root.addEventListener('input', input);
    root.addEventListener('change', event => {
      if (event.target === picker) { addFiles([...picker.files]); picker.value = ''; }
      else input(event);
    });
    root.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.panel) {
        root.dataset.panel = button.dataset.panel;
        root.querySelectorAll('[data-panel]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      } else if (button.dataset.preset) {
        const preset = button.dataset.preset;
        Object.assign(state, effects, styles[preset], { preset });
        syncFields();
        refresh();
      } else if (button.dataset.remove != null) {
        const [item] = state.images.splice(Number(button.dataset.remove), 1);
        URL.revokeObjectURL(item.url);
        thumbnails();
        refresh();
        upload.focus();
      } else if (button.dataset.page) {
        fields.page.value = state.page = Number(button.dataset.page);
        dialog.close();
        refresh();
      } else {
        switch (button.dataset.action) {
          case 'upload': picker.click(); break;
          case 'single': exportCovers(false); break;
          case 'zip': exportCovers(true); break;
          case 'overview': group = Math.floor((state.page - 1) / 12); overview(); dialog.showModal(); break;
          case 'close': dialog.close(); break;
          case 'prev': group = Math.max(0, group - 1); overview(); break;
          case 'next': group = Math.min(maxGroup(), group + 1); overview(); break;
        }
      }
    });
    upload.addEventListener('dragover', event => { event.preventDefault(); upload.classList.add('dragging'); });
    upload.addEventListener('dragleave', () => upload.classList.remove('dragging'));
    upload.addEventListener('drop', event => {
      event.preventDefault();
      upload.classList.remove('dragging');
      addFiles([...event.dataTransfer.files]);
    });
    syncFields();
    thumbnails();
    refresh();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      if (dialog.open) dialog.close();
      content.classList.remove('cover-studio-content');
    };
  }

  window.IMCoverStudio = { render };
})();
