"use client";

import { useEffect, useRef } from "react";

// Move only the scrollable navigation strip, preserving the page's scroll position.
export function useActiveNavScroll(key: string) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current;
    if (!nav) return;
    function centerActive() {
      if (!nav || nav.scrollWidth <= nav.clientWidth + 1) return;
      const active = nav.querySelector<HTMLElement>('[aria-current="page"]');
      if (!active) return;
      const item = active.getBoundingClientRect();
      const strip = nav.getBoundingClientRect();
      nav.scrollBy({ left: item.left - strip.left - (strip.width - item.width) / 2, behavior: "instant" });
    }
    centerActive();
    const observer = new ResizeObserver(centerActive);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [key]);
  return ref;
}
