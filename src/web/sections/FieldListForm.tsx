import type { ComponentType } from 'react';
import { Field, type FieldKind } from '../components/Field';
import type { EditProps } from './props';

export interface FieldDef {
  key: string;
  label: string;
  kind?: FieldKind;
  /** A protected fact: an empty box saves as "unknown" (null), shown as a chip on the page. */
  protectedFact?: boolean;
}

type Values = Record<string, string | null>;

/** The shared edit form: a labelled input per field. Hero, About, Announcement and Contact are just field lists. */
export function fieldListForm<P extends Values>(fields: FieldDef[]): ComponentType<EditProps<P>> {
  return function FieldListForm({ value, onChange }) {
    return (
      <>
        {fields.map(({ key, label, kind, protectedFact }) => (
          <Field
            key={key}
            label={label}
            kind={kind}
            value={value[key] ?? null}
            placeholder={protectedFact ? 'Not set yet' : undefined}
            onChange={(text) => onChange({ ...value, [key]: protectedFact && text === '' ? null : text } as P)}
          />
        ))}
      </>
    );
  };
}
