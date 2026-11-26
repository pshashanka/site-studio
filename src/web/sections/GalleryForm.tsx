import { Field } from '../components/Field';
import { ListEditor } from '../components/ListEditor';
import type { EditProps, GalleryProps } from './props';

export function GalleryForm({ value, onChange }: EditProps<GalleryProps>) {
  return (
    <>
      <Field label="Heading" value={value.heading} onChange={(heading) => onChange({ ...value, heading })} />
      <ListEditor
        items={value.images}
        onChange={(images) => onChange({ ...value, images })}
        // Uploads are out of scope: a new photo is a labelled placeholder tile.
        makeItem={() => ({ id: crypto.randomUUID(), src: 'placeholder', alt: '', caption: '' })}
        noun="photo"
        renderItem={(image, update) => (
          <>
            <Field label="What the photo shows" value={image.alt} onChange={(alt) => update({ alt })} />
            <Field label="Caption" value={image.caption} onChange={(caption) => update({ caption })} />
          </>
        )}
      />
    </>
  );
}
