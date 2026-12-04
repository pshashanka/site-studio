import { Field } from '../components/Field';
import { ListEditor } from '../components/ListEditor';
import type { EditProps, TestimonialsProps } from './props';

export function TestimonialsForm({ value, onChange }: EditProps<TestimonialsProps>) {
  return (
    <>
      <Field label="Heading" value={value.heading} onChange={(heading) => onChange({ ...value, heading })} />
      <ListEditor
        items={value.testimonials}
        onChange={(testimonials) => onChange({ ...value, testimonials })}
        makeItem={() => ({ id: crypto.randomUUID(), quote: '', author: '', role: '' })}
        noun="quote"
        renderItem={(t, update) => (
          <>
            <Field label="Quote" kind="textarea" autoGrow value={t.quote} onChange={(quote) => update({ quote })} />
            <Field label="Who said it" value={t.author} onChange={(author) => update({ author })} />
            <Field label="Their role (optional)" value={t.role} onChange={(role) => update({ role })} />
          </>
        )}
      />
    </>
  );
}
