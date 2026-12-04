import { Field } from '../components/Field';
import { ListEditor } from '../components/ListEditor';
import type { EditProps, FeaturesProps } from './props';

export function FeaturesForm({ value, onChange }: EditProps<FeaturesProps>) {
  return (
    <>
      <Field label="Heading" value={value.heading} onChange={(heading) => onChange({ ...value, heading })} />
      <ListEditor
        items={value.features}
        onChange={(features) => onChange({ ...value, features })}
        makeItem={() => ({ id: crypto.randomUUID(), title: '', body: '' })}
        noun="feature"
        renderItem={(feature, update) => (
          <>
            <Field label="Title" value={feature.title} onChange={(title) => update({ title })} />
            <Field label="Text" kind="textarea" autoGrow value={feature.body} onChange={(body) => update({ body })} />
          </>
        )}
      />
    </>
  );
}
