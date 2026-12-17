import { fillExample, promptExamples } from './im-canvas-prompt-examples.js';
import React from 'react';

const mp3Rates = [8000, 16000, 24000, 32000, 44100, 48000];
const rawRates = [8000, 16000, 24000, 32000, 40000, 44100, 48000];
const rates = { MP3: mp3Rates, WAV: rawRates, Opus: [48000], PCM: rawRates };
export const audioModel = '火山音频2 · seed-audio-1.0';
export const audioVoices = ['Alloy', 'Echo', 'Fable', 'Onyx', 'Nova', 'Shimmer'];
export const audioInstructionPlaceholder = '例如：自然、温暖、适合旁白。';
const legacyVoicePrefix = new RegExp('^音色：(' + audioVoices.join('|') + ')(?:。|$)', 'u');
export const rateLabel = rate => rate / 1000 + 'k';

function bounded(value, min, max, fallback) {
  return Number.isFinite(value) && value >= min && value <= max ? value : fallback;
}

export function resolveAudioSettings(saved, defaults) {
  const value = { ...defaults, ...saved };
  // Earlier nodes stored the selected voice at the start of the instruction.
  const legacy = !saved?.voice && typeof saved?.voiceInstruction === 'string' && saved.voiceInstruction.match(legacyVoicePrefix);
  const instruction = typeof value.voiceInstruction === 'string' ? value.voiceInstruction : '';
  const format = Object.hasOwn(rates, value.format) ? value.format : 'MP3';
  const validRates = rates[format];
  return { model: audioModel, format,
    sampleRate: validRates.includes(value.sampleRate) ? value.sampleRate : validRates.includes(24000) ? 24000 : validRates[0],
    speed: bounded(value.speed, 0.5, 2, 1), volume: bounded(value.volume, -50, 100, 0),
    pitch: bounded(value.pitch, -12, 12, 0), voice: legacy?.[1] || value.voice || 'Alloy',
    voiceInstruction: legacy ? instruction.slice(legacy[0].length) : instruction };
}

export function AudioSettingsFields({ settings, onChange }) {
  const [speedDraft, setSpeedDraft] = React.useState(null);
  function set(key, value) {
    onChange(resolveAudioSettings({ ...settings, [key]: value }));
  }
  const choices = (key, options, label = String, supported = options) => <div className="im-setting-segments">
    {options.map(value => <button key={value} type="button" disabled={!supported.includes(value)} aria-pressed={value === settings[key]}
      onClick={() => set(key, value)}>{label(value)}</button>)}
  </div>;
  const slider = (key, label, min, max, hint) => <fieldset><legend>{label}</legend><label className="im-setting-slider">
    <input type="range" aria-label={label} min={min} max={max} value={settings[key]}
      style={{ '--audio-slider-progress': `${(settings[key] - min) / (max - min) * 100}%` }} onChange={event => set(key, event.target.valueAsNumber)} />
    <span>{settings[key]}</span></label><p className="im-setting-note">{hint}</p></fieldset>;
  return <>
    <fieldset><legend>格式</legend>{choices('format', Object.keys(rates))}</fieldset>
    <fieldset><legend>采样率</legend>{choices('sampleRate', settings.format === 'WAV' || settings.format === 'PCM' ? rawRates : mp3Rates, rateLabel, rates[settings.format])}
      <p className="im-setting-note">采样率越高音质越好、文件越大。不同输出格式可选的档位不同（换格式后会自动落到该格式的合法值）。</p></fieldset>
    <fieldset><legend>语速</legend>
      {choices('speed', [.75, 1, 1.25, 1.5], speed => speed + 'x')}
      <input className="im-audio-speed-input" type="number" aria-label="语速" min="0.5" max="2" step="0.01"
        value={speedDraft ?? settings.speed} onBlur={() => setSpeedDraft(null)} onChange={event => {
          const input = event.currentTarget;
          setSpeedDraft(input.value);
          if (input.value && input.validity.valid) set('speed', input.valueAsNumber);
        }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
    </fieldset>
    {slider('volume', '音量', -50, 100, '0 = 不调整；-50 是半音量，100 是双倍音量。')}
    {slider('pitch', '音调', -12, 12, '0 = 不调整；数值越大音调越高。')}
    <label className="im-audio-instruction">声音指令<textarea rows="3" aria-label="声音指令" placeholder={audioInstructionPlaceholder}
      value={settings.voiceInstruction}
      onClick={event => fillExample(event, settings.voiceInstruction, promptExamples.voiceInstruction, value => set('voiceInstruction', value))}
      onChange={event => set('voiceInstruction', event.target.value)} /></label>
  </>;
}
