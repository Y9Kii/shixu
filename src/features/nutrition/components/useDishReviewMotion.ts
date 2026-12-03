import { useLayoutEffect, useRef, type RefObject } from 'react';

const motionNodes = '.recipe-ingredient, .cookbook-nutrition, .cookbook-review-actions';
const nodeKey = (node: HTMLElement) => node.id || (node.classList.contains('cookbook-nutrition') ? 'nutrition' : 'actions');
function translationY(node: HTMLElement) {
  const transform = getComputedStyle(node).transform;
  return transform && transform !== 'none' && typeof DOMMatrixReadOnly === 'function'
    ? new DOMMatrixReadOnly(transform).m42 : 0;
}

/** Animate committed layout only. Nutrition and live-region nodes remain untouched. */
export function useDishReviewMotion(root: RefObject<HTMLElement | null>, signature: string, missingIds: string[]) {
  const previous = useRef(new Map<string, number>());
  const missing = useRef(new Set<string>());
  const running = useRef<Animation[]>([]);
  useLayoutEffect(() => () => {
    running.current.forEach(animation => animation.cancel());
  }, []);
  const enabled = signature !== '';
  useLayoutEffect(() => {
    if (!enabled || !root.current || typeof ResizeObserver === 'undefined') return;
    // Child disclosures resize without rerendering RecipeEditor. Cache their settled
    // layout, excluding our in-flight transform, before the next calculation update.
    const observer = new ResizeObserver(() => {
      const next = new Map<string, number>();
      root.current?.querySelectorAll<HTMLElement>(motionNodes).forEach(node => {
        next.set(nodeKey(node), node.getBoundingClientRect().top + window.scrollY - translationY(node));
      });
      previous.current = next;
    });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [root, enabled]);
  useLayoutEffect(() => {
    const visual = new Map(previous.current);
    root.current?.querySelectorAll<HTMLElement>(motionNodes).forEach(node => {
      const key = nodeKey(node);
      const oldTop = visual.get(key);
      if (oldTop !== undefined) visual.set(key, oldTop + translationY(node));
    });
    running.current.forEach(animation => animation.cancel());
    running.current = [];
    if (!signature) { previous.current.clear(); missing.current.clear(); return; }
    const nodes = root.current?.querySelectorAll<HTMLElement>(motionNodes);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const next = new Map<string, number>();
    nodes?.forEach(node => {
      const key = nodeKey(node);
      const top = node.getBoundingClientRect().top + window.scrollY;
      next.set(key, top);
      if (!reduced && typeof node.animate === 'function') {
        const oldTop = visual.get(key);
        if (oldTop !== undefined && Math.abs(oldTop - top) > 1) {
          running.current.push(node.animate([{ transform: `translateY(${oldTop - top}px)` }, { transform: 'translateY(0)' }],
            { duration: 220, easing: 'cubic-bezier(.2,.65,.3,1)' }));
        }
        const id = node.id.replace('dish-review-', '');
        if (missing.current.has(id) && !missingIds.includes(id)) {
          const color = getComputedStyle(node).getPropertyValue('--cookbook-note-ink').trim();
          running.current.push(node.animate([{ boxShadow: `inset 2px 0 ${color}` }, { boxShadow: 'inset 2px 0 transparent' }], { duration: 220, easing: 'ease-out' }));
        }
      }
    });
    previous.current = next;
    missing.current = new Set(missingIds);
  }, [root, signature]);
}
