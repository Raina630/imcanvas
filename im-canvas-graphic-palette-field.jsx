import React from 'react';
import { Check } from 'lucide-react';
import { GRAPHIC_PALETTES, normalizeGraphicPaletteIds } from './im-canvas-graphic-palettes.js';

export function GraphicPaletteField({ paletteIds = [], onChange, disabled = false }) {
  const selected = normalizeGraphicPaletteIds(paletteIds);
  return <section className="dc-palette-field" aria-labelledby="dc-palette-label">
    <div className="dc-palette-heading">
      <div><h4 id="dc-palette-label">模板配色</h4><p>点击选择配色，每种配色对应一组图文</p></div>
    </div>
    <div className="dc-palette-grid" role="group" aria-labelledby="dc-palette-label" aria-describedby={!selected.length ? 'dc-palette-error' : undefined}>
      {GRAPHIC_PALETTES.map(palette => {
        const checked = selected.includes(palette.id);
        return <button type="button" role="checkbox" aria-checked={checked} aria-label={palette.name} disabled={disabled}
          className={'dc-palette-card' + (checked ? ' is-selected' : '')} key={palette.id}
          style={{ '--palette-bg': palette.background, '--palette-text': palette.text, '--palette-accent': palette.accent, '--palette-title': palette.title,
            '--palette-header': palette.headerBackground, '--palette-header-text': palette.headerText,
            '--palette-surface': palette.surface, '--palette-surface-alt': palette.surfaceAlt, '--palette-label': palette.labelBackground,
            '--palette-border': palette.border }}
          onClick={() => onChange?.(normalizeGraphicPaletteIds(checked ? selected.filter(id => id !== palette.id) : [...selected, palette.id]))}>
          <span className="dc-palette-preview" aria-hidden="true">
            <span className="dc-palette-preview-title">车型金融对比</span>
            <span className="dc-palette-preview-table">
              {['对比维度', '车型 A', '车型 B', '车型 C', '金融方案', '—', '—', '—', '月供', '—', '—', '—'].map((cell, index) =>
                <span key={index} className={index < 4 ? 'is-header' : index % 4 === 0 ? 'is-label' : ''}>{cell}</span>)}
            </span>
          </span>
          <span className="dc-palette-card-caption"><span className="dc-palette-swatches" aria-hidden="true"><i /><i /><i /></span><strong>{palette.name}</strong></span>
          <span className="dc-palette-check" aria-hidden="true">{checked && <Check size={13} strokeWidth={3} />}</span>
        </button>;
      })}
    </div>
    {!selected.length && <p id="dc-palette-error" className="dc-field-error" role="alert">请至少选择一种模板配色。</p>}
  </section>;
}
