import { Prose } from './Placeholder';
import type { HeroProps } from './props';

export function HeroSection({ props }: { props: HeroProps }) {
  return (
    <header className="hero">
      <h1>
        <Prose text={props.headline} />
      </h1>
      <p>
        <Prose text={props.subheadline} />
      </p>
    </header>
  );
}
