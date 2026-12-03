import { useEffect, useState } from "react";
import { todayInShanghai } from "./dates";
export function useTodayInShanghai() {
  const [today, setToday] = useState(() => todayInShanghai(new Date()));
  useEffect(() => {
    let timer = 0;
    function refresh() {
      const now = new Date(),
        day = todayInShanghai(now);
      setToday(day);
      window.clearTimeout(timer);
      const nextMidnight = Date.parse(`${day}T00:00:00+08:00`) + 86_400_000;
      timer = window.setTimeout(
        refresh,
        Math.max(1, nextMidnight - now.getTime() + 20),
      );
    }
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return today;
}
