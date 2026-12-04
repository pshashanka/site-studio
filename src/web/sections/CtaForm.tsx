import { Field } from '../components/Field';
import type { CtaProps, EditProps } from './props';

export function CtaForm({ value, onChange }: EditProps<CtaProps>) {
  return (
    <>
      <Field label="Heading" value={value.heading} onChange={(heading) => onChange({ ...value, heading })} />
      <Field label="Text" kind="textarea" autoGrow value={value.body} onChange={(body) => onChange({ ...value, body })} />
      <Field label="Button text" value={value.buttonLabel} onChange={(buttonLabel) => onChange({ ...value, buttonLabel })} />
      <Field label="Button link" placeholder="https://, mailto:, tel: or #" value={value.buttonHref} onChange={(buttonHref) => onChange({ ...value, buttonHref })} />
    </>
  );
}
