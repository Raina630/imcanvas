import React from 'react';

/** Public-library human card with independent detail, selection and voice controls. */
export function PublicHumanCard({ human, voice, checked = false, disabled = false, order,
  onToggle, onPreview, selectable = true, playing = false, loading = false, onPreviewVoice }) {
  const name = human.name;
  const portrait = human.preview || human.photos?.half || human.avatar || human.face;
  const canPreview = Boolean(voice?.src || voice?.voiceSrc || voice?.voiceFileId || human.voiceSrc || human.voiceFileId);
  const toggle = () => { if (!disabled) onToggle?.(human.id); };
  return <article className="imm-card imm-public-person" data-public-person={human.id} data-selected={checked}>
    <button type="button" className="oral-human-image-trigger" aria-label={'查看' + name + '详情'}
      aria-haspopup="dialog" onClick={() => onPreview?.(human, voice)}>
      <span className="imm-face"><img src={portrait} alt="" loading="lazy" /></span>
    </button>
    {selectable && <input type="radio" name="oral-human-choice" value={human.id} className="oral-human-check" aria-label={'选择' + name}
      checked={checked} disabled={disabled} onChange={toggle} />}
    {checked && Number.isSafeInteger(order) && order > 0 && <span className="oral-human-order">脚本 {order}</span>}
    <div className="imm-card-text"><div className="imm-public-name">
      <button className="imm-public-preview" type="button" aria-label={'查看' + name + '详情'}
        aria-haspopup="dialog" onClick={() => onPreview?.(human, voice)}>{name}</button>
    </div>
      <button className={'imm-public-voice' + (playing ? ' is-playing' : '') + (loading ? ' is-loading' : '')}
        type="button" aria-label={(playing || loading ? '暂停试听' : '试听') + name + '的音色'}
        aria-pressed={playing} aria-busy={loading || undefined} disabled={!canPreview}
        title={canPreview ? voice?.name || human.voice || '试听音色' : '暂无可用音色'}
        onClick={event => { event.stopPropagation(); onPreviewVoice?.(human, voice); }}>
        <img src={'assets/workspace/public-person-' + (playing ? 'pause' : 'play') + '.svg'} alt="" />
        <span>{loading ? '加载中…' : playing ? '播放中...' : '试听音色'}</span>
      </button>
    </div>
  </article>;
}
