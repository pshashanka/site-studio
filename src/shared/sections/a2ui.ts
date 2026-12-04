import { z } from 'zod';
import { bodyText, itemId, LIMITS, titleText, type SectionModule } from './common';

/**
 * An A2UI-inspired component tree: a small catalogue of layout and content
 * primitives the owner (or the assistant) composes into a custom section.
 * Nodes are nested (containers hold their children inline), so list-item id
 * reassignment never breaks a cross-reference.
 */

export const A2UI_COMPONENTS = [
  'heading',
  'text',
  'paragraph',
  'button',
  'image',
  'divider',
  'stat',
  'list',
  'row',
  'column',
  'card',
] as const;
export type A2UIComponent = (typeof A2UI_COMPONENTS)[number];

interface A2UINodeBase {
  id: string;
}

export interface A2UIHeadingNode extends A2UINodeBase {
  component: 'heading';
  props: { text: string };
}
export interface A2UITextNode extends A2UINodeBase {
  component: 'text';
  props: { text: string };
}
export interface A2UIParagraphNode extends A2UINodeBase {
  component: 'paragraph';
  props: { text: string };
}
export interface A2UIButtonNode extends A2UINodeBase {
  component: 'button';
  props: { label: string; href: string; variant: 'primary' | 'secondary' };
}
export interface A2UIImageNode extends A2UINodeBase {
  component: 'image';
  props: { src: string; alt: string; caption: string };
}
export interface A2UIDividerNode extends A2UINodeBase {
  component: 'divider';
  props: Record<string, never>;
}
export interface A2UIStatNode extends A2UINodeBase {
  component: 'stat';
  props: { value: string; label: string };
}
export interface A2UIListNode extends A2UINodeBase {
  component: 'list';
  props: { items: { id: string; title: string; description: string }[] };
}
export interface A2UIRowNode extends A2UINodeBase {
  component: 'row';
  props: { children: A2UINode[] };
}
export interface A2UIColumnNode extends A2UINodeBase {
  component: 'column';
  props: { children: A2UINode[] };
}
export interface A2UICardNode extends A2UINodeBase {
  component: 'card';
  props: { title?: string; children: A2UINode[] };
}

export type A2UINode =
  | A2UIHeadingNode
  | A2UITextNode
  | A2UIParagraphNode
  | A2UIButtonNode
  | A2UIImageNode
  | A2UIDividerNode
  | A2UIStatNode
  | A2UIListNode
  | A2UIRowNode
  | A2UIColumnNode
  | A2UICardNode;

export interface A2UIProps {
  heading: string;
  nodes: A2UINode[];
}

const listItem = z.strictObject({
  id: itemId,
  title: z.string().max(LIMITS.name),
  description: z.string().max(LIMITS.line),
});

const childrenOf = () => z.array(a2uiNode).max(24);

const a2uiNode: z.ZodType<A2UINode> = z.lazy(() =>
  z.discriminatedUnion('component', [
    z.strictObject({ id: itemId, component: z.literal('heading'), props: z.strictObject({ text: titleText }) }),
    z.strictObject({ id: itemId, component: z.literal('text'), props: z.strictObject({ text: z.string().max(LIMITS.line) }) }),
    z.strictObject({ id: itemId, component: z.literal('paragraph'), props: z.strictObject({ text: bodyText }) }),
    z.strictObject({
      id: itemId,
      component: z.literal('button'),
      props: z.strictObject({ label: z.string().max(LIMITS.name), href: z.string().max(LIMITS.fact * 5), variant: z.enum(['primary', 'secondary']) }),
    }),
    z.strictObject({
      id: itemId,
      component: z.literal('image'),
      props: z.strictObject({ src: z.string().max(LIMITS.fact * 5), alt: z.string().max(LIMITS.line), caption: z.string().max(LIMITS.line) }),
    }),
    z.strictObject({ id: itemId, component: z.literal('divider'), props: z.strictObject({}) }),
    z.strictObject({ id: itemId, component: z.literal('stat'), props: z.strictObject({ value: z.string().max(LIMITS.name), label: z.string().max(LIMITS.name) }) }),
    z.strictObject({ id: itemId, component: z.literal('list'), props: z.strictObject({ items: z.array(listItem).max(LIMITS.listItems) }) }),
    z.strictObject({ id: itemId, component: z.literal('row'), props: z.strictObject({ children: childrenOf() }) }),
    z.strictObject({ id: itemId, component: z.literal('column'), props: z.strictObject({ children: childrenOf() }) }),
    z.strictObject({ id: itemId, component: z.literal('card'), props: z.strictObject({ title: z.string().max(LIMITS.title).optional(), children: childrenOf() }) }),
  ]) as z.ZodType<A2UINode>,
);

const schema = z.strictObject({
  heading: titleText,
  nodes: z.array(a2uiNode).max(40),
});

const node = (component: A2UIComponent, props: Record<string, unknown>): A2UINode =>
  ({ id: crypto.randomUUID(), component, props }) as A2UINode;

export const A2UI_PRESETS: { name: string; build: () => A2UINode[] }[] = [
  {
    name: 'Stats row',
    build: () => [
      node('row', {
        children: [
          node('stat', { value: '7', label: 'Days a week' }),
          node('stat', { value: '5:00 am', label: 'First bake' }),
          node('stat', { value: '2012', label: 'Since' }),
        ],
      }),
    ],
  },
  {
    name: 'Two columns',
    build: () => [
      node('row', {
        children: [
          node('column', {
            children: [node('heading', { text: 'The headline' }), node('paragraph', { text: '' })],
          }),
          node('column', {
            children: [node('heading', { text: 'Another point' }), node('paragraph', { text: '' })],
          }),
        ],
      }),
    ],
  },
  {
    name: 'Card with button',
    build: () => [
      node('card', {
        title: 'A highlight',
        children: [
          node('paragraph', { text: '' }),
          node('button', { label: 'Learn more', href: '', variant: 'primary' }),
        ],
      }),
    ],
  },
];

export const a2uiSection = {
  type: 'a2ui',
  label: 'A2UI block',
  schemaVersion: 1,
  schema,
  defaults: (): A2UIProps => ({
    heading: 'Custom block',
    nodes: [
      node('row', {
        children: [
          node('column', {
            children: [node('heading', { text: 'A headline' }), node('paragraph', { text: 'A short line of supporting text.' })],
          }),
          node('button', { label: 'Learn more', href: '', variant: 'primary' }),
        ],
      }),
    ],
  }),
} satisfies SectionModule<typeof schema>;
