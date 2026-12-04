import { Field } from '../components/Field';
import { ListEditor } from '../components/ListEditor';
import type { EditProps, FaqProps } from './props';

export function FaqForm({ value, onChange }: EditProps<FaqProps>) {
  return (
    <>
      <Field label="Heading" value={value.heading} onChange={(heading) => onChange({ ...value, heading })} />
      <ListEditor
        items={value.questions}
        onChange={(questions) => onChange({ ...value, questions })}
        makeItem={() => ({ id: crypto.randomUUID(), question: '', answer: '' })}
        noun="question"
        renderItem={(q, update) => (
          <>
            <Field label="Question" value={q.question} onChange={(question) => update({ question })} />
            <Field label="Answer" kind="textarea" autoGrow value={q.answer} onChange={(answer) => update({ answer })} />
          </>
        )}
      />
    </>
  );
}
