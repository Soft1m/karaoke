"use client";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/components/ui";

/**
 * One line of LCD text that scrolls only when it does not fit (the classic player title ticker).
 * Static and truncated when it fits or when the user prefers reduced motion.
 */
export function Marquee({ children, className }: { children: string; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(false);

  useEffect(() => {
    const measure = () => {
      if (box.current && text.current) setOverflow(text.current.scrollWidth > box.current.clientWidth + 1);
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, [children]);

  return (
    <span ref={box} className={cn("marquee block overflow-hidden whitespace-nowrap", overflow && "is-overflowing", className)}>
      <span className="marquee-track inline-flex">
        <span ref={text} className="pr-12">
          {children}
        </span>
        {overflow && (
          <span aria-hidden className="pr-12">
            {children}
          </span>
        )}
      </span>
    </span>
  );
}
