import { useId } from 'react';
import { DAYS } from '../../shared';
import { Field } from '../components/Field';
import { DAY_NAMES } from '../format';
import type { DayHours, EditProps, HoursProps } from './props';

function DayRow({ name, day, onChange }: { name: string; day: DayHours; onChange(day: DayHours): void }) {
  const id = useId();
  return (
    <fieldset className="day-row">
      <legend>{name}</legend>
      <label className="check" htmlFor={`${id}-closed`}>
        <input id={`${id}-closed`} type="checkbox" checked={day.closed} onChange={(e) => onChange({ ...day, closed: e.target.checked })} />
        Closed
      </label>
      {!day.closed && (
        <div className="times">
          <TimeInput caption="Opens" label={`${name} opens`} value={day.open} onChange={(open) => onChange({ ...day, open })} />
          <TimeInput caption="Closes" label={`${name} closes`} value={day.close} onChange={(close) => onChange({ ...day, close })} />
        </div>
      )}
    </fieldset>
  );
}

function TimeInput({ caption, label, value, onChange }: { caption: string; label: string; value: string | null; onChange(value: string | null): void }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{caption}</label>
      <input id={id} type="time" aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} />
    </div>
  );
}

export function HoursForm({ value, onChange }: EditProps<HoursProps>) {
  return (
    <>
      <Field label="Heading" value={value.heading} onChange={(heading) => onChange({ ...value, heading })} />
      {DAYS.map((key) => (
        <DayRow
          key={key}
          name={DAY_NAMES[key]!}
          day={value.days[key]!}
          onChange={(day) => onChange({ ...value, days: { ...value.days, [key]: day } })}
        />
      ))}
      <Field label="Note (optional)" kind="textarea" value={value.note} onChange={(note) => onChange({ ...value, note })} />
    </>
  );
}
