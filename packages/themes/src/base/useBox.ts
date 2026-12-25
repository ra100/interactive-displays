import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import type { Box } from "../strategy.ts";

// Unmeasured (tests, no ResizeObserver) a drawing is laid out for this box and scaled to fit.
const UNMEASURED: Box = { width: 480, height: 270 };

// The size of an element in whole CSS pixels, for drawings laid out to fill their box. Undefined until it is measured,
// just before the first paint, so nothing is laid out for a size it will not have.
export const useBox = (): [RefObject<HTMLDivElement | null>, Box | undefined] => {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | undefined>(() => (typeof ResizeObserver === "undefined" ? UNMEASURED : undefined));
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return undefined;
    const measure = () => {
      const width = Math.round(element.clientWidth);
      const height = Math.round(element.clientHeight);
      if (width > 0 && height > 0) setBox((last) => (last?.width === width && last.height === height ? last : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, box];
};
