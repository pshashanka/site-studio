import { useState } from 'react';
import { Field } from '../components/Field';
import { ListEditor } from '../components/ListEditor';
import type { EditProps, MenuCategory, MenuProps } from './props';

interface CategoryProps {
  category: MenuCategory;
  expanded: boolean;
  onToggle(): void;
  update(patch: Partial<MenuCategory>): void;
}

function CategoryFields({ category, expanded, onToggle, update }: CategoryProps) {
  const count = category.items.length;
  return (
    <>
      <button type="button" className="category-toggle" aria-expanded={expanded} onClick={onToggle}>
        <span className="category-title">{category.name || 'New category'}</span>
        <span className="category-count">
          {count} {count === 1 ? 'item' : 'items'}
        </span>
        <span aria-hidden="true">{expanded ? '⌃' : '⌄'}</span>
      </button>
      {expanded && (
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
                <Field label="Description" kind="textarea" autoGrow value={item.description} onChange={(description) => updateItem({ description })} />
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
      )}
    </>
  );
}

/** Categories start collapsed except the first; a category added later opens expanded. */
export function MenuForm({ value, onChange }: EditProps<MenuProps>) {
  const [collapsed, setCollapsed] = useState(() => new Set(value.categories.slice(1).map((c) => c.id)));
  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <>
      <Field label="Heading" value={value.heading} onChange={(heading) => onChange({ ...value, heading })} />
      <ListEditor
        items={value.categories}
        onChange={(categories) => onChange({ ...value, categories })}
        makeItem={() => ({ id: crypto.randomUUID(), name: '', items: [] })}
        noun="category"
        isCollapsed={(category) => collapsed.has(category.id)}
        renderItem={(category, update) => (
          <CategoryFields category={category} expanded={!collapsed.has(category.id)} onToggle={() => toggle(category.id)} update={update} />
        )}
      />
    </>
  );
}
