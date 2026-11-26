import type { ReactNode } from 'react';

interface ListEditorProps<T extends { id: string }> {
  items: T[];
  onChange(items: T[]): void;
  /** A blank item to append. */
  makeItem(): T;
  /** Singular noun for buttons, e.g. "photo". */
  noun: string;
  renderItem(item: T, update: (patch: Partial<T>) => void): ReactNode;
}

/** Add / remove / edit a list of id'd items (gallery photos, menu categories and items). No reordering. */
export function ListEditor<T extends { id: string }>({ items, onChange, makeItem, noun, renderItem }: ListEditorProps<T>) {
  return (
    <div className="list-editor">
      {items.map((item, i) => (
        <div key={item.id} className="list-item">
          {renderItem(item, (patch) => onChange(items.map((it) => (it.id === item.id ? { ...it, ...patch } : it))))}
          <button type="button" className="btn btn-danger" onClick={() => onChange(items.filter((it) => it.id !== item.id))} aria-label={`Remove ${noun} ${i + 1}`}>
            Remove {noun}
          </button>
        </div>
      ))}
      <button type="button" className="btn btn-secondary" onClick={() => onChange([...items, makeItem()])}>
        + Add {noun}
      </button>
    </div>
  );
}
