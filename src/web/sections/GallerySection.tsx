import { Prose } from './Placeholder';
import type { GalleryProps } from './props';

/** Photos are drawn as neutral tiles: the demo never loads remote images, and uploads are out of scope. */
export function GallerySection({ props }: { props: GalleryProps }) {
  return (
    <div className="card">
      <h2>
        <Prose text={props.heading} />
      </h2>
      <div className="gallery">
        {props.images.map((image) => (
          <figure key={image.id}>
            <div className="tile" role="img" aria-label={image.alt}>
              <span>{image.alt || 'Photo'}</span>
            </div>
            {image.caption && (
              <figcaption>
                <Prose text={image.caption} />
              </figcaption>
            )}
          </figure>
        ))}
      </div>
    </div>
  );
}
