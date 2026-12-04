import type { A2UINode, A2UIProps } from './props';
import { Prose } from './Placeholder';

/** Renders an A2UI-style component tree. Unknown components render nothing rather than crash. */
function Node({ node }: { node: A2UINode }) {
  switch (node.component) {
    case 'heading':
      return (
        <h3 className="a2-heading">
          <Prose text={node.props.text} />
        </h3>
      );
    case 'text':
      return (
        <span className="a2-text">
          <Prose text={node.props.text} />
        </span>
      );
    case 'paragraph':
      return (
        <p className="a2-paragraph">
          <Prose text={node.props.text} />
        </p>
      );
    case 'button':
      return node.props.label ? (
        <a className={`a2-button a2-button--${node.props.variant}`} href={node.props.href || undefined}>
          {node.props.label}
        </a>
      ) : null;
    case 'image':
      return (
        <figure className="a2-image">
          <div className="tile" role="img" aria-label={node.props.alt}>
            <span>{node.props.alt || 'Photo'}</span>
          </div>
          {node.props.caption && (
            <figcaption>
              <Prose text={node.props.caption} />
            </figcaption>
          )}
        </figure>
      );
    case 'divider':
      return <hr className="a2-divider" />;
    case 'stat':
      return (
        <div className="a2-stat">
          <strong>{node.props.value || '—'}</strong>
          <span>
            <Prose text={node.props.label} />
          </span>
        </div>
      );
    case 'list':
      return (
        <ul className="a2-list">
          {node.props.items.map((item) => (
            <li key={item.id}>
              <strong>
                <Prose text={item.title} />
              </strong>
              {item.description && (
                <span>
                  <Prose text={item.description} />
                </span>
              )}
            </li>
          ))}
        </ul>
      );
    case 'row':
      return (
        <div className="a2-row">
          {node.props.children.map((child) => (
            <Node key={child.id} node={child} />
          ))}
        </div>
      );
    case 'column':
      return (
        <div className="a2-column">
          {node.props.children.map((child) => (
            <Node key={child.id} node={child} />
          ))}
        </div>
      );
    case 'card':
      return (
        <div className="a2-card">
          {node.props.title && (
            <h4>
              <Prose text={node.props.title} />
            </h4>
          )}
          {node.props.children.map((child) => (
            <Node key={child.id} node={child} />
          ))}
        </div>
      );
    default:
      return null;
  }
}

export function A2UISection({ props }: { props: A2UIProps }) {
  return (
    <div className="card">
      <h2>
        <Prose text={props.heading} />
      </h2>
      <div className="a2ui">
        {props.nodes.map((node) => (
          <Node key={node.id} node={node} />
        ))}
      </div>
    </div>
  );
}
