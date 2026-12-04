import { Prose } from './Placeholder';
import type { TestimonialsProps } from './props';

export function TestimonialsSection({ props }: { props: TestimonialsProps }) {
  return (
    <div className="card">
      <h2>
        <Prose text={props.heading} />
      </h2>
      <ul className="testimonials">
        {props.testimonials.map((t) => (
          <li key={t.id}>
            <blockquote>
              <Prose text={t.quote} />
            </blockquote>
            <footer>
              <strong>{t.author || 'A customer'}</strong>
              {t.role && <span>{t.role}</span>}
            </footer>
          </li>
        ))}
      </ul>
    </div>
  );
}
