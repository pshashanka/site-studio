import { Prose } from './Placeholder';
import type { FeaturesProps } from './props';

export function FeaturesSection({ props }: { props: FeaturesProps }) {
  return (
    <div className="card">
      <h2>
        <Prose text={props.heading} />
      </h2>
      <ul className="features">
        {props.features.map((feature) => (
          <li key={feature.id}>
            <h3>
              <Prose text={feature.title} />
            </h3>
            <p>
              <Prose text={feature.body} />
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
