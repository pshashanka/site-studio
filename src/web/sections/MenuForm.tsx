import { Field } from '../components/Field';
import { ListEditor } from '../components/ListEditor';
import type { EditProps, MenuCategory, MenuProps } from './props';

function CategoryFields({ category, update }: { category: MenuCategory; update(patch: Partial<MenuCategory>): void }) {
  return (
    <>
      <Field label="Category name" value={category.name} onChange={(name) => update({ name })} />
      <ListEditor
        items={category.items}
        onChange={(items) => update({ items })}
        makeItem={() => ({ id: crypto.randomUUID(), name: '', description: '', price: null })}
        noun="item"
        renderItem={(item, updateItem) => (
          <>
            <Field label="Item name" value={item.name} onChange={(name) => updateItem({ name })} />
            <Field label="Description" value={item.description} onChange={(description) => updateItem({ description })} />
            <Field
              label="Price"
              kind="price"
              placeholder="Not set yet"
              value={item.price}
              onChange={(price) => updateItem({ price: price === '' ? null : price })}
            />
          </>
        )}
      />
    </>
  );
}

export function MenuForm({ value, onChange }: EditProps<MenuProps>) {
  return (
    <>
      <Field label="Heading" value={value.heading} onChange={(heading) => onChange({ ...value, heading })} />
      <ListEditor
        items={value.categories}
        onChange={(categories) => onChange({ ...value, categories })}
        makeItem={() => ({ id: crypto.randomUUID(), name: '', items: [] })}
        noun="category"
        renderItem={(category, update) => <CategoryFields category={category} update={update} />}
      />
    </>
  );
}
