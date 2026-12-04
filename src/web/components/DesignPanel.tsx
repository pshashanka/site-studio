import { useEffect, useState } from 'react';
import { COLOR_PRESETS, FONT_KEYS, type FontKey, type Theme } from '../../shared';
import { useStudio } from '../state';
import { applyTheme, FONT_NAMES } from '../theme';
import { Sheet } from './Sheet';

const COLOR_FIELDS: { key: keyof Pick<Theme, 'accent' | 'background' | 'surface' | 'surface2' | 'text' | 'muted'>; label: string }[] = [
  { key: 'accent', label: 'Accent' },
  { key: 'background', label: 'Background' },
  { key: 'surface', label: 'Cards' },
  { key: 'surface2', label: 'Tint' },
  { key: 'text', label: 'Text' },
  { key: 'muted', label: 'Muted' },
];

/** The site design panel: colours, fonts, corners, spacing, width and density. Previews live, saves on Done. */
export function DesignPanel() {
  const { state, actions } = useStudio();
  const open = state.designOpen;
  const [draft, setDraft] = useState<Theme>(state.page.theme);

  useEffect(() => {
    if (open) setDraft(state.page.theme);
  }, [open, state.page.theme]);

  if (!open) return null;

  const patch = (next: Partial<Theme>) => {
    const updated = { ...draft, ...next };
    setDraft(updated);
    applyTheme(updated);
  };

  const close = () => {
    applyTheme(state.page.theme);
    actions.setDesignOpen(false);
  };

  return (
    <Sheet
      title="Design"
      onClose={close}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              actions.setDesignOpen(false);
              void actions.updateTheme(draft);
            }}
          >
            Save design
          </button>
        </>
      }
    >
      <div className="design-fieldset">
        <h3>Palette</h3>
        <div className="palette">
          {COLOR_PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              className="palette-swatch"
              aria-label={preset.name}
              title={preset.name}
              onClick={() => patch({ ...preset.colors })}
            >
              <i style={{ background: preset.colors.accent }} />
              <i style={{ background: preset.colors.background }} />
              <i style={{ background: preset.colors.surface }} />
            </button>
          ))}
        </div>
        <div className="color-grid">
          {COLOR_FIELDS.map(({ key, label }) => (
            <label key={key} className="color-field">
              <span>{label}</span>
              <input type="color" value={draft[key]} onChange={(e) => patch({ [key]: e.target.value })} />
              <input type="text" value={draft[key]} onChange={(e) => patch({ [key]: e.target.value })} aria-label={`${label} hex`} />
            </label>
          ))}
        </div>
      </div>

      <div className="design-fieldset">
        <h3>Typography</h3>
        <div className="design-row">
          <label className="field">
            <span className="field-label">Heading font</span>
            <select value={draft.headingFont} onChange={(e) => patch({ headingFont: e.target.value as FontKey })}>
              {FONT_KEYS.map((k) => (
                <option key={k} value={k}>
                  {FONT_NAMES[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Body font</span>
            <select value={draft.bodyFont} onChange={(e) => patch({ bodyFont: e.target.value as FontKey })}>
              {FONT_KEYS.map((k) => (
                <option key={k} value={k}>
                  {FONT_NAMES[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="design-fieldset">
        <h3>Layout</h3>
        <Range label="Corner radius" min={0} max={24} value={draft.radius} onChange={(radius) => patch({ radius })} />
        <Range label="Section spacing" min={8} max={64} value={draft.gap} onChange={(gap) => patch({ gap })} />
        <Range label="Page width" min={480} max={1200} step={20} value={draft.maxWidth} onChange={(maxWidth) => patch({ maxWidth })} />
        <div className="segmented">
          <span className="field-label">Density</span>
          <div className="segmented-options">
            <button type="button" className={draft.density === 'comfortable' ? 'is-active' : ''} onClick={() => patch({ density: 'comfortable' })}>
              Comfortable
            </button>
            <button type="button" className={draft.density === 'compact' ? 'is-active' : ''} onClick={() => patch({ density: 'compact' })}>
              Compact
            </button>
          </div>
        </div>
      </div>
    </Sheet>
  );
}

function Range({ label, min, max, step = 1, value, onChange }: { label: string; min: number; max: number; step?: number; value: number; onChange: (n: number) => void }) {
  return (
    <label className="range">
      <span className="field-label">
        {label} <em>{value}px</em>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}
