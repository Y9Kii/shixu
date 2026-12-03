import { afterEach, expect, test, vi } from "vitest";
import { act, renderHook, fireEvent } from "@testing-library/react";
import { useTodayInShanghai } from "./useToday";
afterEach(() => vi.useRealTimers());
test("an open app advances today across Shanghai midnight", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-24T15:59:59.990Z"));
  const { result } = renderHook(useTodayInShanghai);
  expect(result.current).toBe("2026-10-24");
  act(() => vi.advanceTimersByTime(40));
  expect(result.current).toBe("2026-10-25");
});
test("resuming after sleep refreshes the calendar immediately", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-24T15:00:00Z"));
  const { result } = renderHook(useTodayInShanghai);
  vi.setSystemTime(new Date("2026-10-26T01:00:00Z"));
  act(() => {
    fireEvent.focus(window);
  });
  expect(result.current).toBe("2026-10-26");
});
