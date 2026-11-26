import { Prose } from './Placeholder';
import type { AboutProps } from './props';

export function AboutSection({ props }: { props: AboutProps }) {
  return (
    <div className="card">
      <h2>
        <Prose text={props.heading} />
      </h2>
      <p>
        <Prose text={props.body} />
      </p>
    </div>
  );
}
