"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Interactive card surface with a cursor-following radial spotlight glow.
 * Pointer updates are throttled via requestAnimationFrame and disabled for touch pointers.
 */
export function SpotlightCard({
  children,
  className,
  interactive = false,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const rafRef = React.useRef<number | null>(null);
  const coordsRef = React.useRef({ x: 0, y: 0 });

  React.useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "touch") {
      return;
    }
    const el = ref.current;
    if (!el) {
      return;
    }
    const rect = el.getBoundingClientRect();
    coordsRef.current.x = event.clientX - rect.left;
    coordsRef.current.y = event.clientY - rect.top;

    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        const target = ref.current;
        if (target) {
          target.style.setProperty("--spot-x", `${coordsRef.current.x}px`);
          target.style.setProperty("--spot-y", `${coordsRef.current.y}px`);
        }
      });
    }
    props.onPointerMove?.(event);
  }

  return (
    <div
      ref={ref}
      onPointerMove={handlePointerMove}
      className={cn(
        "spotlight-card group relative overflow-hidden rounded-[18px] border border-border bg-card text-card-foreground shadow-soft transition-all duration-200",
        interactive && "cursor-pointer hover:-translate-y-0.5 hover:border-foreground/25 hover:shadow-popover",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
