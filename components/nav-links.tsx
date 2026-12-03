"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export function NavLinks({ links }: { links: { href: string; label: string }[] }) {
  const pathname = usePathname();
  const containerRef = useRef<HTMLDivElement>(null);
  const activeIndicatorRef = useRef<HTMLSpanElement>(null);
  const hoverIndicatorRef = useRef<HTMLSpanElement>(null);
  const linkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [hoveredHref, setHoveredHref] = useState<string | null>(null);

  const activeHref =
    links.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))?.href ??
    null;

  const positionPill = useCallback(
    (pillEl: HTMLSpanElement | null, href: string | null) => {
      if (!pillEl) {
        return;
      }
      if (!href) {
        pillEl.style.opacity = "0";
        return;
      }
      const el = linkRefs.current[href];
      const container = containerRef.current;
      if (!el || !container) {
        return;
      }
      const containerRect = container.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      pillEl.style.transform = `translateX(${elRect.left - containerRect.left + container.scrollLeft}px)`;
      pillEl.style.width = `${elRect.width}px`;
      pillEl.style.opacity = "1";
    },
    [],
  );

  useEffect(() => {
    positionPill(activeIndicatorRef.current, activeHref);
  }, [activeHref, positionPill]);

  useEffect(() => {
    const targetHover = hoveredHref && hoveredHref !== activeHref ? hoveredHref : null;
    positionPill(hoverIndicatorRef.current, targetHover);
  }, [hoveredHref, activeHref, positionPill]);

  useEffect(() => {
    const onResize = () => {
      positionPill(activeIndicatorRef.current, activeHref);
      const targetHover = hoveredHref && hoveredHref !== activeHref ? hoveredHref : null;
      positionPill(hoverIndicatorRef.current, targetHover);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [activeHref, hoveredHref, positionPill]);

  return (
    <div
      ref={containerRef}
      onMouseLeave={() => setHoveredHref(null)}
      className="relative flex items-center gap-1 sm:gap-2"
    >
      {/* Persistent pill on the active route */}
      <span
        ref={activeIndicatorRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 h-full rounded-md bg-primary opacity-0 transition-all duration-200 ease-out"
      />
      {/* Secondary sliding hover pill that follows the cursor across links */}
      <span
        ref={hoverIndicatorRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 h-full rounded-md bg-primary/20 opacity-0 transition-all duration-200 ease-out"
      />
      {links.map((item) => {
        const active = item.href === activeHref;
        const hovered = item.href === hoveredHref;
        return (
          <Link
            key={item.href}
            ref={(node) => {
              linkRefs.current[item.href] = node;
            }}
            href={item.href}
            aria-current={active ? "page" : undefined}
            onMouseEnter={() => setHoveredHref(item.href)}
            onFocus={() => setHoveredHref(item.href)}
            onBlur={() => setHoveredHref(null)}
            className={cn(
              "relative z-10 shrink-0 rounded-md px-3 py-2 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "font-medium text-primary-foreground"
                : hovered
                  ? "text-sidebar-foreground"
                  : "text-sidebar-muted hover:text-sidebar-foreground",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
