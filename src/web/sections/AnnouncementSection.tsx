import { Prose } from './Placeholder';
import type { AnnouncementProps } from './props';

export function AnnouncementSection({ props }: { props: AnnouncementProps }) {
  return (
    <div className="card announcement">
      <h2>
        <Prose text={props.title} />
      </h2>
      <p>
        <Prose text={props.body} />
      </p>
    </div>
  );
}
