import { Prose } from './Placeholder';
import type { FaqProps } from './props';

export function FaqSection({ props }: { props: FaqProps }) {
  return (
    <div className="card">
      <h2>
        <Prose text={props.heading} />
      </h2>
      <ul className="faq">
        {props.questions.map((q) => (
          <li key={q.id}>
            <details>
              <summary>
                <Prose text={q.question} />
              </summary>
              <p>
                <Prose text={q.answer} />
              </p>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
