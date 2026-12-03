import { useRef } from 'react';
import { render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useDishReviewMotion } from './useDishReviewMotion';

function Example({ complete }: { complete: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  useDishReviewMotion(root, String(complete), complete ? [] : ['chicken']);
  return <div ref={root}><div id="dish-review-chicken" className="recipe-ingredient">{complete ? '已计入' : '待补'}</div><section className="cookbook-nutrition">营养结果</section></div>;
}
const originalAnimate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
beforeEach(() => Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: vi.fn() }));
afterEach(() => {
  vi.unstubAllGlobals(); vi.restoreAllMocks();
  if (originalAnimate) Object.defineProperty(HTMLElement.prototype, 'animate', originalAnimate);
  else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
});
it('honors reduced motion while committing the completed ingredient', () => {
  const animate = vi.fn();
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
  vi.spyOn(HTMLElement.prototype, 'animate').mockImplementation(animate);
  const view = render(<Example complete={false} />);
  view.rerender(<Example complete />);
  expect(view.getByText('已计入')).toBeVisible();
  expect(animate).not.toHaveBeenCalled();
});
it('fades the resolved note only after a completed state is committed, and cancels on unmount', () => {
  const cancel = vi.fn();
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
  const animate = vi.spyOn(HTMLElement.prototype, 'animate').mockReturnValue({ cancel } as unknown as Animation);
  const view = render(<Example complete={false} />);
  expect(animate).not.toHaveBeenCalled();
  view.rerender(<Example complete />);
  expect(animate).toHaveBeenCalledWith(expect.any(Array), { duration: 220, easing: 'ease-out' });
  view.unmount();
  expect(cancel).toHaveBeenCalled();
});

it('starts completion layout motion from the current expanded detail layout', () => {
  let resized: (() => void) | undefined;
  let nutritionTop = 100;
  const disconnect = vi.fn();
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resized = callback; }
    observe() {}
    disconnect = disconnect;
  });
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return { top: this.classList.contains('cookbook-nutrition') ? nutritionTop : 0 } as DOMRect;
  });
  const animate = vi.spyOn(HTMLElement.prototype, 'animate').mockReturnValue({ cancel: vi.fn() } as unknown as Animation);
  const view = render(<Example complete={false} />);
  nutritionTop = 300; // A child disclosure changed layout without rerendering its parent.
  resized?.();
  nutritionTop = 250; // Committing the resolved issue removes 50px of content.
  view.rerender(<Example complete />);
  expect(animate).toHaveBeenCalledWith([{ transform: 'translateY(50px)' }, { transform: 'translateY(0)' }], expect.objectContaining({ duration: 220 }));
  view.unmount();
  expect(disconnect).toHaveBeenCalled();
});
