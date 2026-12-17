import React, { useState } from 'react';
import { Check, Ruler } from 'lucide-react';
import { maxImageGenerationCount } from './im-canvas-generation-draft.js';

const comics = ['现代平涂', '主流超英', 'Spider-Verse', '黑色犯罪noir', '复古波普·干净', '复古波普·印刷', 'Arcane厚涂'];
const styleGroups = {
  真人写实: ['日系清新', '影棚商业·伦勃朗光', '电影感人物', '黄金时刻', '自然光纪实', '清透美肤'],
  '美式漫画·人物': comics,
  '美式漫画·场景': comics,
  电影影视: ['青橙电影·人物', '青橙电影·场景', '新黑色·霓虹雨夜'],
  动漫二次元: ['日系赛璐璐（动画）', '新海诚式（光之人物）', '新海诚式（光之场景）', '国漫古风（东方人物）', '国漫古风（东方场景）'],
  '3D与CGI': ['皮克斯/迪士尼3D·人物', '皮克斯/迪士尼3D·场景', 'Q版三头身手办·人物', 'Q版三头身手办·场景'],
  产品商业摄影: ['电商白底精修', '奢品柔光质感'],
  插画美术: ['通透水彩', '影视概念设计'],
  氛围复古美学: ['胶片复古·人物', '胶片复古·场景', '港风复古']
};
const categories = Object.keys(styleGroups);
const presets = ['1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16', '2:1', '7:10', '1600:600', '1080:1920'];
const resolutions = ['1K', '2K', '4K'];
const pixelBudgets = { '1K': 1280 * 720, '2K': 2560 * 1440, '4K': 3840 * 2160 };
const legacyStyles = ['真人写实', '电影质感', '3D 渲染', '插画风格'];
export const imageViewPresets = ['无', '新版真人三视图', '人物三视图', '非人类主体三视图'];
const customImageStyleKey = 'imCanvas.imageStyles.v1';
const customImageStyleLimit = 40;
export const imageSettings = {
  model: { label: '模型', options: ['Nano Banana 2 Lite', 'Nano Banana Pro', 'Nano Banana 2', 'Seedream 5.0 Lite', 'Whee'] },
  resolution: { label: '分辨率', options: resolutions },
  aspectRatio: { label: '宽高比', options: [...presets, '自定义'] },
  style: { label: '风格' },
  framing: { label: '景别', options: ['自适应', '远景', '全景', '中景', '近景', '特写'] },
  angle: { label: '机位', options: ['自适应', '平视', '俯视', '仰视', '鸟瞰'] }
};

function ratioPart(value, fallback) {
  return Number.isSafeInteger(value) && value > 0 && value <= 10000 ? value : fallback;
}

export function resolveImageSettings(saved = {}) {
  const value = saved || {};
  const customStyle = value.styleCategory === '我的风格' && typeof value.customStyleId === 'string' &&
    value.customStyleId && typeof value.style === 'string' && value.style.trim();
  const category = categories.find(name => name === value.styleCategory && styleGroups[name].includes(value.style))
    || categories.find(name => styleGroups[name].includes(value.style));
  const option = (key, fallback) => imageSettings[key].options.includes(value[key]) ? value[key] : fallback;
  const aspectRatio = ['21:9', '自适应'].includes(value.aspectRatio) ? value.aspectRatio : option('aspectRatio', '16:9');
  return {
    model: option('model', imageSettings.model.options[0]), resolution: option('resolution', '2K'), aspectRatio,
    ...(aspectRatio === '自定义' && { customWidth: ratioPart(value.customWidth, 16), customHeight: ratioPart(value.customHeight, 9) }),
    style: customStyle || category || legacyStyles.includes(value.style) ? value.style : '自适应',
    ...(customStyle ? {
      styleCategory: '我的风格', customStyleId: value.customStyleId,
      stylePrompt: typeof value.stylePrompt === 'string' ? value.stylePrompt : '',
      negativePrompt: typeof value.negativePrompt === 'string' ? value.negativePrompt : ''
    } : category && { styleCategory: category }),
    viewPreset: imageViewPresets.includes(value.viewPreset) ? value.viewPreset : '无',
    framing: option('framing', '自适应'), angle: option('angle', '自适应')
  };
}

function readCustomImageStyles() {
  try {
    const saved = JSON.parse(localStorage.getItem(customImageStyleKey) || '[]');
    if (!Array.isArray(saved)) return [];
    return saved.filter(item => item && typeof item.id === 'string' && typeof item.name === 'string' &&
      item.name.trim() && typeof item.prompt === 'string' && item.prompt.trim())
      .slice(0, customImageStyleLimit)
      .map(item => ({ id:item.id, name:item.name.trim(), prompt:item.prompt.trim(),
        negativePrompt:typeof item.negativePrompt === 'string' ? item.negativePrompt.trim() : '' }));
  } catch { return []; }
}

function writeCustomImageStyles(styles) {
  try {
    localStorage.setItem(customImageStyleKey, JSON.stringify(styles));
    return true;
  } catch { return false; }
}

function styleId() {
  return globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
}

export function ImageStyleChoices({ settings, onChange, onClose }) {
  const [customStyles, setCustomStyles] = useState(readCustomImageStyles);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [prompt, setPrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('');
  const [error, setError] = useState('');

  function clearStyle() {
    const { styleCategory, customStyleId, stylePrompt, negativePrompt: _negativePrompt, ...rest } = settings;
    onChange({ ...rest, style: '自适应' });
    onClose();
  }

  function chooseStyle(style, category) {
    if (settings.styleCategory === category && settings.style === style) { clearStyle(); return; }
    const { customStyleId, stylePrompt, negativePrompt: _negativePrompt, ...rest } = settings;
    onChange({ ...rest, style, styleCategory: category });
    onClose();
  }

  function chooseCustomStyle(item) {
    if (settings.customStyleId === item.id) { clearStyle(); return; }
    onChange({ ...settings, style:item.name, styleCategory:'我的风格', customStyleId:item.id,
      stylePrompt:item.prompt, negativePrompt:item.negativePrompt });
    onClose();
  }

  function createStyle(event) {
    event.preventDefault();
    const nextName = name.trim(), nextPrompt = prompt.trim(), nextNegativePrompt = negativePrompt.trim();
    if (!nextName || !nextPrompt) { setError('请填写风格名称和风格提示词。'); return; }
    if (customStyles.some(item => item.name.localeCompare(nextName, undefined, { sensitivity:'accent' }) === 0)) {
      setError('我的风格中已存在同名风格。'); return;
    }
    const next = [{ id:styleId(), name:nextName, prompt:nextPrompt, negativePrompt:nextNegativePrompt }, ...customStyles]
      .slice(0, customImageStyleLimit);
    if (!writeCustomImageStyles(next)) { setError('保存失败，请检查浏览器的本地存储空间。'); return; }
    setCustomStyles(next);
    setCreating(false);
    setName(''); setPrompt(''); setNegativePrompt(''); setError('');
  }

  if (creating) return <form className="im-style-create-form" onSubmit={createStyle}>
    <strong>新建风格</strong>
    <label>风格名称<input autoFocus required maxLength={48} value={name} onChange={event => setName(event.target.value)} placeholder="例如：柔和胶片感" /></label>
    <label>风格提示词<textarea required maxLength={4000} rows={5} value={prompt} onChange={event => setPrompt(event.target.value)} placeholder="描述要应用的画面质感、色彩和光线…" /></label>
    <label>负面词（可选）<textarea maxLength={2000} rows={3} value={negativePrompt} onChange={event => setNegativePrompt(event.target.value)} placeholder="描述需要避免的效果…" /></label>
    {error && <p className="im-style-form-error" role="alert">{error}</p>}
    <div className="im-style-form-actions">
      <button type="button" onClick={() => { setCreating(false); setError(''); }}>取消</button>
      <button type="submit">保存风格</button>
    </div>
  </form>;

  return <>
    <div className="im-style-groups">
      <button type="button" className="im-style-create" onClick={() => { setCreating(true); setError(''); }}>＋ 新建风格</button>
      {customStyles.length > 0 && <fieldset>
        <legend>我的风格</legend>
        <div className="im-style-options">
          {customStyles.map(item => <button type="button" key={item.id} aria-pressed={settings.customStyleId === item.id}
            title={item.prompt} onClick={() => chooseCustomStyle(item)}>
            {item.name}{settings.customStyleId === item.id && <Check size={13} aria-hidden="true" />}
          </button>)}
        </div>
      </fieldset>}
      {categories.map(category => <fieldset key={category}>
        <legend>{category}</legend>
        <div className="im-style-options">
          {styleGroups[category].map(style => {
            const chosen = settings.styleCategory === category && settings.style === style;
            return <button type="button" key={style} aria-pressed={chosen} onClick={() => chooseStyle(style, category)}>
              {style}{chosen && <Check size={13} aria-hidden="true" />}
            </button>;
          })}
        </div>
      </fieldset>)}
    </div>
    {settings.style !== '自适应' && <button className="im-style-clear" type="button" onClick={clearStyle}>清除风格</button>}
  </>;
}

export function ImageViewChoices({ settings, onChange, onClose }) {
  return <div className="im-view-options" role="group" aria-label="选择视图排版">
    {imageViewPresets.map(viewPreset => <button type="button" key={viewPreset} aria-pressed={settings.viewPreset === viewPreset}
      onClick={() => {
        onChange({ ...settings, viewPreset });
        onClose();
      }}>{viewPreset}</button>)}
  </div>;
}

export function imageDimensions(settings) {
  if (settings.aspectRatio === '自适应') return null;
  const [w, h] = settings.aspectRatio === '自定义' ? [settings.customWidth, settings.customHeight] : settings.aspectRatio.split(':').map(Number);
  const seedream = settings.model === 'Seedream 5.0 Lite';
  const minPixels = seedream ? 2560 * 1440 : 1;
  const pixels = Math.max(minPixels, pixelBudgets[settings.resolution]);
  let a = w, b = h;
  if (seedream && w / h > 16) { a = 16; b = 1; }
  if (seedream && h / w > 16) { a = 1; b = 16; }
  let divisor = a, remainder = b;
  while (remainder) [divisor, remainder] = [remainder, divisor % remainder];
  const rw = a / divisor, rh = b / divisor;
  const factor = Math.sqrt(pixels / (rw * rh));
  if (factor >= 1) {
    const scale = Math.max(Math.round(factor), Math.ceil(Math.sqrt(minPixels / (rw * rh))));
    return [rw * scale, rh * scale];
  }
  const width = Math.max(1, Math.round(rw * factor));
  return [width, Math.max(1, Math.round(rh * factor), Math.ceil(minPixels / width))];
}

export function RatioGlyph({ ratio, size = 19 }) {
  const [width, height] = ratio.split(':').map(Number);
  const scale = size / Math.max(width, height);
  return <span className="im-ratio-glyph" aria-hidden="true"><i style={{ width: width * scale, height: height * scale }} /></span>;
}

function RatioInput({ label, value, onChange }) {
  const [typed, setTyped] = useState(null);
  return <input type="number" aria-label={label} min="1" max="10000" step="1" value={typed ?? value}
    onChange={event => {
      setTyped(event.target.value);
      const n = event.target.valueAsNumber;
      if (ratioPart(n, null) !== null) onChange(n);
    }} onBlur={() => setTyped(null)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />;
}

export function ImageSettingsFields({ settings, onChange, quantity, onQuantityChange, imageLayout = false }) {
  const dimensions = imageDimensions(settings);
  const choices = [...presets, '自定义'];
  if (!choices.includes(settings.aspectRatio)) choices.push(settings.aspectRatio);
  return <>
    <fieldset><legend>分辨率</legend><div className="im-setting-segments">
      {resolutions.map(r => <button type="button" key={r} aria-pressed={settings.resolution === r}
        onClick={() => onChange({ ...settings, resolution: r })}>{r}</button>)}
    </div></fieldset>
    <fieldset><legend>宽高比</legend><div className="im-ratio-grid">
      {choices.map(ratio => <button type="button" key={ratio} title={ratio} aria-pressed={ratio === settings.aspectRatio}
        onClick={() => onChange(resolveImageSettings({ ...settings, aspectRatio: ratio }))}>
        {ratio === '自定义'
          ? imageLayout ? <img src="assets/image-node/ruler.svg" alt="" /> : <Ruler size={18} aria-hidden="true" />
          : ratio !== '自适应' && <RatioGlyph ratio={ratio} size={imageLayout ? 18 : undefined} />}<span>{ratio}</span>
      </button>)}
    </div>
    {settings.aspectRatio === '自定义' && <div className="im-custom-ratio">
      <RatioInput label="自定义比例宽" value={settings.customWidth} onChange={customWidth => onChange({ ...settings, customWidth })} />
      <span>∶</span><RatioInput label="自定义比例高" value={settings.customHeight} onChange={customHeight => onChange({ ...settings, customHeight })} />
    </div>}
    <p className="im-setting-note">使用参考图时，{imageLayout ? '输出比例以参考图为主，输出比例可能与所选比例有偏差。' : '生成结果的宽高比可能与所选比例有偏差。'}</p></fieldset>
    <fieldset><legend>尺寸</legend><output className="im-image-dimensions" aria-label="输出尺寸">{dimensions?.join(' × ') || '跟随参考图'}</output>
      <p className="im-setting-note">{imageLayout ? '根据「分辨率 + 宽高比」自动计算' : '根据分辨率和宽高比自动计算'}
        {settings.model === 'Seedream 5.0 Lite' ? '。尺寸已适配 Seedream 的像素范围和宽高比限制。' : !imageLayout && '。'}</p></fieldset>
    <fieldset><legend>生成张数</legend><label className="im-setting-slider">
      <input type="range" aria-label="生成张数" min="1" max={maxImageGenerationCount} value={quantity} onChange={event => onQuantityChange(event.target.valueAsNumber)} />
      <span>{quantity} 张</span></label></fieldset>
  </>;
}
