import { useEffect } from 'react';

/**
 * Publishes the visible area as CSS variables so bottom sheets stay above the iOS keyboard:
 * --vv-height is the height not covered by the keyboard, --kb-inset how far the keyboard
 * pushes up from the bottom of the layout viewport. Without visualViewport the CSS falls back to dvh.
 */
export function useVisualViewport(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const root = document.documentElement.style;
      root.setProperty('--vv-height', `${vv.height}px`);
      root.setProperty('--kb-inset', `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
}
