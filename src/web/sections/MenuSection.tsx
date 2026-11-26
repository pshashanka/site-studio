import { formatPrice } from '../format';
import { Chip, Prose } from './Placeholder';
import type { MenuProps } from './props';

export function MenuSection({ props }: { props: MenuProps }) {
  return (
    <div className="card">
      <h2>
        <Prose text={props.heading} />
      </h2>
      {props.categories.map((category) => (
        <div key={category.id} className="menu-category">
          <h3>
            <Prose text={category.name} />
          </h3>
          <ul>
            {category.items.map((item) => (
              <li key={item.id}>
                <div className="menu-line">
                  <span className="menu-name">
                    <Prose text={item.name} />
                  </span>
                  <span className="menu-price">{item.price === null ? <Chip>[price?]</Chip> : formatPrice(item.price)}</span>
                </div>
                {item.description && (
                  <p className="menu-desc">
                    <Prose text={item.description} />
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
