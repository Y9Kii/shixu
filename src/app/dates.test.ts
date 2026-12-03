import { expect, test } from "vitest";
import { todayInShanghai } from "./dates";
test("Shanghai day changes at 16:00 UTC instead of UTC midnight", () => {
  expect(todayInShanghai(new Date("2026-10-24T16:01:00Z"))).toBe("2026-10-25");
  expect(todayInShanghai(new Date("2026-10-24T15:59:00Z"))).toBe("2026-10-24");
});
