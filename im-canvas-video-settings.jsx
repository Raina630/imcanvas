import { RatioGlyph, resolveImageSettings } from './im-canvas-image-settings.jsx';
import React, { useId, useState } from 'react';

const modes = {
  文生视频: '仅使用提示词生成视频。',
  图生视频: '以参考图片作为起始画面，按提示词生成后续镜头。',
  首尾帧: '按顺序使用两张参考图片，分别作为首帧和尾帧。',
  参考生视频: '结合参考素材和提示词生成视频。'
};
const qualityOptions = ['480p', '720p', '1080p', '4K'];
const minDuration = 4;
const maxDuration = 15;

export const videoSettings = {
  model: { label: '模型', options: ['Seedance-2.5', 'Seedance 2.0 Mini', 'Seedance 2.0', 'Seedance 2.0 Fast'] },
  referenceMode: { label: '模式', options: Object.keys(modes) },
  resolution: { label: '分辨率', options: qualityOptions },
  aspectRatio: { label: '尺寸', options: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', '自适应'] },
  duration: { label: '秒数' },
  sound: { label: '声音' }
};

function durationInRange(number) {
  return Math.min(maxDuration, Math.max(minDuration, Math.round(number)));
}

export function resolveVideoSettings(saved) {
  const value = saved || {};
  const mode = value.referenceMode === '全能参考' ? '参考生视频' : value.referenceMode;
  const duration = Number(value.duration);
  const imageStyle = resolveImageSettings(value);
  const style = Object.fromEntries(['style', 'styleCategory', 'customStyleId', 'stylePrompt', 'negativePrompt']
    .filter(key => imageStyle[key] !== undefined).map(key => [key, imageStyle[key]]));
  return {
    ...style,
    model: videoSettings.model.options.includes(value.model) ? value.model : videoSettings.model.options[0],
    referenceMode: videoSettings.referenceMode.options.includes(mode) ? mode : '文生视频',
    resolution: qualityOptions.includes(value.resolution) ? value.resolution : '720p',
    aspectRatio: videoSettings.aspectRatio.options.includes(value.aspectRatio) ? value.aspectRatio : '16:9',
    duration: value.duration != null && value.duration !== '' && Number.isFinite(duration) ? durationInRange(duration) : 6,
    sound: value.sound !== false,
    watermark: value.watermark === true
  };
}

export function VideoSettingsFields({ settings, onChange }) {
  const [typedSeconds, setTypedSeconds] = useState(null);
  const modeHint = useId();
  const durationFill = `${100 * (settings.duration - minDuration) / (maxDuration - minDuration)}%`;
  function choose(key, next) {
    if (settings[key] !== next) onChange({ ...settings, [key]: next });
  }
  function commitSeconds() {
    if (typedSeconds !== null && typedSeconds !== '' && Number.isFinite(Number(typedSeconds))) {
      choose('duration', durationInRange(Number(typedSeconds)));
    }
    setTypedSeconds(null);
  }

  return <>
    <fieldset aria-describedby={modeHint}>
      <legend>模式</legend>
      <div className="im-setting-segments im-video-modes">{videoSettings.referenceMode.options.map(mode =>
        <button key={mode} type="button" aria-pressed={settings.referenceMode === mode}
          onClick={() => choose('referenceMode', mode)}>{mode}</button>
      )}</div>
      <p id={modeHint} className="im-setting-note" aria-live="polite">{modes[settings.referenceMode]}</p>
    </fieldset>
    <fieldset>
      <legend>分辨率</legend>
      <div className="im-setting-segments im-video-qualities">{qualityOptions.map(quality =>
        <button key={quality} type="button"
          aria-pressed={settings.resolution === quality} onClick={() => choose('resolution', quality)}>{quality}</button>
      )}</div>
    </fieldset>
    <fieldset>
      <legend>比例</legend>
      <div className="im-ratio-grid im-video-ratios">{videoSettings.aspectRatio.options.map(ratio =>
        <button key={ratio} type="button" aria-pressed={settings.aspectRatio === ratio}
          onClick={() => choose('aspectRatio', ratio)}>
          {ratio !== '自适应' && <RatioGlyph ratio={ratio} />}<span>{ratio}</span>
        </button>
      )}</div>
    </fieldset>
    <fieldset>
      <legend>时长</legend>
      <div className="im-video-duration">
        <input type="range" aria-label="视频秒数滑块" min={minDuration} max={maxDuration} step={1}
          value={settings.duration} style={{ '--im-video-duration-fill': durationFill }} aria-valuetext={settings.duration + ' 秒'}
          onChange={event => { setTypedSeconds(null); choose('duration', event.target.valueAsNumber); }} />
        <label className="im-video-duration-input">
          <input type="number" aria-label="视频秒数" min={minDuration} max={maxDuration} step={1}
            value={typedSeconds ?? settings.duration} onBlur={commitSeconds}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }}
            onChange={event => {
              const number = event.target.valueAsNumber;
              setTypedSeconds(event.target.value);
              if (Number.isInteger(number) && number >= minDuration && number <= maxDuration) choose('duration', number);
            }} />
          <span>秒</span>
        </label>
      </div>
    </fieldset>
    <fieldset>
      <legend>输出</legend>
      <div className="im-video-output">
        <label><span>生成声音</span><input type="checkbox" role="switch" checked={settings.sound}
          onChange={event => choose('sound', event.target.checked)} /></label>
        <label><span>添加水印</span><input type="checkbox" role="switch" checked={settings.watermark}
          onChange={event => choose('watermark', event.target.checked)} /></label>
      </div>
    </fieldset>
  </>;
}
