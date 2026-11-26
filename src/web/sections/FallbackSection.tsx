import type { Section } from '../../shared';

/** Shown for a section type this build doesn't know (e.g. written by a newer version). */
export function FallbackSection({ section }: { section: Section }) {
  return (
    <div className="card fallback">
      <p>This section ("{section.type}") can't be shown by this version of the editor. You can still move or delete it.</p>
    </div>
  );
}
