import { Known, Prose } from './Placeholder';
import type { ContactProps } from './props';

export function ContactSection({ props }: { props: ContactProps }) {
  return (
    <div className="card">
      <h2>
        <Prose text={props.heading} />
      </h2>
      <dl className="facts">
        <dt>Address</dt>
        <dd>
          <Known value={props.address} missing="address" />
        </dd>
        <dt>Phone</dt>
        <dd>
          <Known value={props.phone} missing="phone" />
        </dd>
        <dt>Email</dt>
        <dd>
          <Known value={props.email} missing="email" />
        </dd>
      </dl>
    </div>
  );
}
