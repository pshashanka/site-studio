import { DAYS } from '../../shared';
import { DAY_NAMES, formatTime } from '../format';
import { Chip, Prose } from './Placeholder';
import type { DayHours, HoursProps } from './props';

function When({ day }: { day: DayHours }) {
  if (day.closed) return <>Closed</>;
  return (
    <>
      {day.open ? formatTime(day.open) : <Chip>[time?]</Chip>} – {day.close ? formatTime(day.close) : <Chip>[time?]</Chip>}
    </>
  );
}

export function HoursSection({ props }: { props: HoursProps }) {
  return (
    <div className="card">
      <h2>
        <Prose text={props.heading} />
      </h2>
      <table className="hours">
        <tbody>
          {DAYS.map((day) => (
            <tr key={day} className={props.days[day]?.closed ? 'is-closed' : undefined}>
              <th scope="row">{DAY_NAMES[day]}</th>
              <td>{props.days[day] ? <When day={props.days[day]} /> : <Chip>[time?]</Chip>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {props.note && (
        <p className="note">
          <Prose text={props.note} />
        </p>
      )}
    </div>
  );
}
