import { useState } from 'react';
import { A2UI_COMPONENTS, A2UI_PRESETS, type A2UIComponent, type A2UINode } from '../../shared/sections/a2ui';
import { Field } from '../components/Field';
import { ListEditor } from '../components/ListEditor';
import type { A2UIProps, EditProps } from './props';

const LABEL: Record<A2UIComponent, string> = {
  heading: 'Heading',
  text: 'Text',
  paragraph: 'Paragraph',
  button: 'Button',
  image: 'Image',
  divider: 'Divider',
  stat: 'Stat',
  list: 'List',
  row: 'Row',
  column: 'Column',
  card: 'Card',
};

const CONTAINERS: A2UIComponent[] = ['row', 'column', 'card'];

function blankNode(component: A2UIComponent): A2UINode {
  const base = { id: crypto.randomUUID() };
  switch (component) {
    case 'heading':
      return { ...base, component, props: { text: '' } } as A2UINode;
    case 'text':
      return { ...base, component, props: { text: '' } } as A2UINode;
    case 'paragraph':
      return { ...base, component, props: { text: '' } } as A2UINode;
    case 'button':
      return { ...base, component, props: { label: '', href: '', variant: 'primary' } } as A2UINode;
    case 'image':
      return { ...base, component, props: { src: 'placeholder', alt: '', caption: '' } } as A2UINode;
    case 'divider':
      return { ...base, component, props: {} } as A2UINode;
    case 'stat':
      return { ...base, component, props: { value: '', label: '' } } as A2UINode;
    case 'list':
      return { ...base, component, props: { items: [] } } as A2UINode;
    case 'row':
    case 'column':
      return { ...base, component, props: { children: [] } } as A2UINode;
    case 'card':
      return { ...base, component, props: { title: '', children: [] } } as A2UINode;
  }
}

function NodeEditor({ node, onChange }: { node: A2UINode; onChange(next: A2UINode | null): void }) {
  const setProps = (patch: Record<string, unknown>) => onChange({ ...node, props: { ...(node.props as Record<string, unknown>), ...patch } } as A2UINode);
  const setComponent = (component: A2UIComponent) => onChange({ ...blankNode(component), id: node.id });

  return (
    <div className="a2-node">
      <div className="a2-node-head">
        <select aria-label="Component type" value={node.component} onChange={(e) => setComponent(e.target.value as A2UIComponent)}>
          {A2UI_COMPONENTS.map((c) => (
            <option key={c} value={c}>
              {LABEL[c]}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-danger" aria-label="Remove component" onClick={() => onChange(null)}>
          Remove
        </button>
      </div>

      <div className="a2-node-body">
        {(node.component === 'heading' || node.component === 'text' || node.component === 'paragraph') && (
          <Field
            label={LABEL[node.component]}
            kind={node.component === 'paragraph' ? 'textarea' : 'text'}
            autoGrow={node.component === 'paragraph'}
            value={node.props.text}
            onChange={(text) => setProps({ text })}
          />
        )}
        {node.component === 'button' && (
          <>
            <Field label="Button text" value={node.props.label} onChange={(label) => setProps({ label })} />
            <Field label="Link" placeholder="https://, mailto:, tel: or #" value={node.props.href} onChange={(href) => setProps({ href })} />
            <label className="field">
              <span className="field-label">Style</span>
              <select value={node.props.variant} onChange={(e) => setProps({ variant: e.target.value })}>
                <option value="primary">Primary</option>
                <option value="secondary">Secondary</option>
              </select>
            </label>
          </>
        )}
        {node.component === 'image' && (
          <>
            <Field label="What the photo shows" value={node.props.alt} onChange={(alt) => setProps({ alt })} />
            <Field label="Caption" value={node.props.caption} onChange={(caption) => setProps({ caption })} />
          </>
        )}
        {node.component === 'stat' && (
          <>
            <Field label="Value" value={node.props.value} onChange={(value) => setProps({ value })} />
            <Field label="Label" value={node.props.label} onChange={(label) => setProps({ label })} />
          </>
        )}
        {node.component === 'list' && (
          <ListEditor
            items={node.props.items}
            onChange={(items) => setProps({ items })}
            makeItem={() => ({ id: crypto.randomUUID(), title: '', description: '' })}
            noun="list item"
            renderItem={(item, update) => (
              <>
                <Field label="Title" value={item.title} onChange={(title) => update({ title })} />
                <Field label="Description" kind="textarea" autoGrow value={item.description} onChange={(description) => update({ description })} />
              </>
            )}
          />
        )}
        {node.component === 'card' && <Field label="Card title (optional)" value={node.props.title ?? ''} onChange={(title) => setProps({ title })} />}
        {CONTAINERS.includes(node.component) && (
          <ChildrenEditor children={(node.props as { children: A2UINode[] }).children} onChange={(children) => setProps({ children })} />
        )}
      </div>
    </div>
  );
}

function ChildrenEditor({ children, onChange }: { children: A2UINode[]; onChange(children: A2UINode[]): void }) {
  return (
    <div className="a2-children">
      {children.map((child, i) => (
        <NodeEditor
          key={child.id}
          node={child}
          onChange={(next) => onChange(next === null ? children.filter((_, j) => j !== i) : children.map((c, j) => (j === i ? next : c)))}
        />
      ))}
      <div className="a2-add">
        {(['row', 'column', 'card', 'text', 'heading', 'stat', 'button', 'image', 'list', 'divider'] as A2UIComponent[]).map((c) => (
          <button key={c} type="button" className="btn btn-secondary" onClick={() => onChange([...children, blankNode(c)])}>
            + {LABEL[c]}
          </button>
        ))}
      </div>
    </div>
  );
}

export function A2UIForm({ value, onChange }: EditProps<A2UIProps>) {
  const [preset, setPreset] = useState('');
  const applyPreset = (name: string) => {
    const p = A2UI_PRESETS.find((x) => x.name === name);
    if (!p) return;
    setPreset('');
    onChange({ ...value, nodes: p.build() });
  };

  return (
    <>
      <Field label="Heading" value={value.heading} onChange={(heading) => onChange({ ...value, heading })} />
      <label className="field">
        <span className="field-label">Start from a preset</span>
        <select
          value={preset}
          onChange={(e) => {
            setPreset(e.target.value);
            if (e.target.value) applyPreset(e.target.value);
          }}
        >
          <option value="">Custom</option>
          {A2UI_PRESETS.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <ChildrenEditor children={value.nodes} onChange={(nodes) => onChange({ ...value, nodes })} />
    </>
  );
}
