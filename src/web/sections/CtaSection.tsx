import { Prose } from './Placeholder';
import type { CtaProps } from './props';

export function CtaSection({ props }: { props: CtaProps }) {
  return (
    <div className="cta">
      <h2>
        <Prose text={props.heading} />
      </h2>
      {props.body && (
        <p>
          <Prose text={props.body} />
        </p>
      )}
      {props.buttonLabel && (
        <a className="cta-button" href={props.buttonHref || undefined}>
          {props.buttonLabel}
        </a>
      )}
    </div>
  );
}
