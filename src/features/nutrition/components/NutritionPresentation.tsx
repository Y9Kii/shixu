import { createContext, useContext, useLayoutEffect, useRef, useState } from "react";

// Presentation only: source units, saved facts and calculation contracts stay unchanged.
export const ChineseNutritionPresentation = createContext(false);
export const useChineseNutrition = () => useContext(ChineseNutritionPresentation);
export function nutritionUnit(unit: string, chinese: boolean) {
  return chinese ? unit === "kcal" ? "千卡" : unit === "g" ? "克" : unit === "ml" ? "毫升" : unit : unit;
}

// Actual DOM overflow changes with fonts and available width, not the number of digits.
export function useNumberOverflow(text: string, enabled = true) {
  const numberRef = useRef<HTMLSpanElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  useLayoutEffect(() => {
    const node = numberRef.current;
    if (!enabled || !node) { setOverflowing(false); return; }
    let active = true;
    const measure = () => {
      if (active) setOverflowing(node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 1);
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    observer?.observe(node);
    window.addEventListener("resize", measure);
    document.fonts?.addEventListener("loadingdone", measure);
    void document.fonts?.ready.then(measure);
    return () => {
      active = false;
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      document.fonts?.removeEventListener("loadingdone", measure);
    };
  }, [text, enabled]);
  return { numberRef, overflowing };
}
