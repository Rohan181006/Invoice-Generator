"use client";

import {
  Building2,
  Compass,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type NavItem = {
  href: string;
  label: string;
};

function iconForHref(href: string) {
  switch (href) {
    case "/dashboard":
      return LayoutDashboard;
    case "/invoices/new":
      return FilePlus2;
    case "/invoices":
      return FileText;
    case "/tax-bill":
      return FileSpreadsheet;
    case "/recipients":
      return Users;
    case "/settings/company":
      return Building2;
    case "/onboarding":
      return Sparkles;
    default:
      return Compass;
  }
}

/**
 * Provides a cursor-following ambient spotlight, a hover-expanding floating
 * quick-navigation dock, and a Ctrl+K / Cmd+K command palette across the app.
 */
export function InteractiveWorkspace({ links }: { links: NavItem[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const auraRef = useRef<HTMLDivElement>(null);
  const [dockOpen, setDockOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const quickRoutes = useMemo(() => {
    const items: Array<NavItem & { description: string }> = [
      ...links.map((item) => ({
        ...item,
        description: `Go to ${item.label.toLowerCase()}`,
      })),
      {
        href: "/invoices/new",
        label: "New invoice",
        description: "Create a new tax invoice",
      },
      {
        href: "/recipients/new",
        label: "New recipient",
        description: "Add a customer profile",
      },
    ];
    const seen = new Set<string>();
    return items.filter((item) => {
      if (seen.has(item.href)) {
        return false;
      }
      seen.add(item.href);
      return true;
    });
  }, [links]);

  const filteredRoutes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return quickRoutes;
    }
    return quickRoutes.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.href.toLowerCase().includes(q),
    );
  }, [query, quickRoutes]);

  // Smooth cursor-following ambient glow without triggering React re-renders.
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finePointer = window.matchMedia("(pointer: fine)").matches;
    if (reduced || !finePointer) {
      return;
    }

    let targetX = window.innerWidth / 2;
    let targetY = window.innerHeight / 2;
    let currentX = targetX;
    let currentY = targetY;
    let frameId = 0;

    const tick = () => {
      currentX += (targetX - currentX) * 0.18;
      currentY += (targetY - currentY) * 0.18;
      if (auraRef.current) {
        auraRef.current.style.transform = `translate3d(${currentX - 240}px, ${currentY - 240}px, 0)`;
      }
      frameId = window.requestAnimationFrame(tick);
    };

    const onPointerMove = (event: PointerEvent) => {
      targetX = event.clientX;
      targetY = event.clientY;
      if (auraRef.current && auraRef.current.style.opacity !== "1") {
        auraRef.current.style.opacity = "1";
      }
    };

    const onPointerLeave = () => {
      if (auraRef.current) {
        auraRef.current.style.opacity = "0";
      }
    };

    frameId = window.requestAnimationFrame(tick);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("mouseleave", onPointerLeave);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("mouseleave", onPointerLeave);
    };
  }, []);

  // Global Ctrl+K / Cmd+K shortcut for instant navigation anywhere.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        setQuery("");
        setActiveIndex(0);
      } else if (event.key === "Escape") {
        setPaletteOpen(false);
        setDockOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (paletteOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 10);
    }
  }, [paletteOpen]);

  const currentLabel =
    quickRoutes.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
      ?.label ?? "Navigate";

  return (
    <>
      {/* Cursor-following ambient spotlight */}
      <div
        ref={auraRef}
        aria-hidden="true"
        className="no-print pointer-events-none fixed left-0 top-0 z-10 h-[480px] w-[480px] rounded-full opacity-0 transition-opacity duration-300"
        style={{
          background:
            "radial-gradient(circle, color-mix(in srgb, var(--leaf) 15%, transparent) 0%, color-mix(in srgb, var(--leaf) 5%, transparent) 38%, transparent 70%)",
        }}
      />

      {/* Hover-activated floating quick navigation dock */}
      <div
        className="no-print fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2"
        onMouseLeave={() => setDockOpen(false)}
      >
        {dockOpen && (
          <div className="w-64 origin-bottom-right rounded-xl border bg-card p-2 shadow-xl">
            <div className="mb-1.5 flex items-center justify-between px-2 py-1 text-xs font-medium text-muted-foreground">
              <span>Quick navigate</span>
              <button
                type="button"
                onClick={() => {
                  setDockOpen(false);
                  setPaletteOpen(true);
                }}
                className="rounded border px-1.5 py-0.5 text-[10px] hover:bg-accent hover:text-accent-foreground"
              >
                Ctrl+K
              </button>
            </div>
            <div className="space-y-0.5">
              {quickRoutes.map((item) => {
                const Icon = iconForHref(item.href);
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setDockOpen(false)}
                    className={cn(
                      "group flex items-center justify-between rounded-lg px-2.5 py-2 text-sm transition-all duration-150",
                      active
                        ? "bg-primary font-medium text-primary-foreground"
                        : "text-foreground hover:translate-x-1 hover:bg-accent hover:text-accent-foreground",
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    <span className="text-xs opacity-0 transition-opacity group-hover:opacity-70">→</span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        <button
          type="button"
          onMouseEnter={() => setDockOpen(true)}
          onClick={() => setPaletteOpen(true)}
          aria-label="Quick navigation menu"
          className={cn(
            "flex items-center gap-2 rounded-full border bg-card px-4 py-2.5 text-sm font-medium shadow-lg transition-all duration-200 hover:scale-105 hover:border-primary/60 hover:shadow-xl",
            dockOpen && "border-primary bg-primary text-primary-foreground",
          )}
        >
          <Compass className={cn("h-4 w-4 transition-transform duration-300", dockOpen && "rotate-45")} />
          <span>{currentLabel}</span>
          <kbd
            className={cn(
              "hidden rounded border px-1.5 py-0.5 text-[10px] sm:inline-block",
              dockOpen
                ? "border-primary-foreground/30 text-primary-foreground"
                : "text-muted-foreground",
            )}
          >
            Ctrl+K
          </kbd>
        </button>
      </div>

      {/* Ctrl+K Interactive Command Palette */}
      {paletteOpen && (
        <div
          className="no-print fixed inset-0 z-[100] flex items-start justify-center bg-[var(--scrim)] pt-24 backdrop-blur-sm"
          onClick={() => setPaletteOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-xl border bg-card shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b px-4 py-3">
              <Search className="h-4 w-4 text-muted-foreground" />
              <input
                ref={searchInputRef}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setActiveIndex((idx) =>
                      filteredRoutes.length === 0 ? 0 : (idx + 1) % filteredRoutes.length,
                    );
                  } else if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setActiveIndex((idx) =>
                      filteredRoutes.length === 0
                        ? 0
                        : (idx - 1 + filteredRoutes.length) % filteredRoutes.length,
                    );
                  } else if (event.key === "Enter" && filteredRoutes[activeIndex]) {
                    event.preventDefault();
                    router.push(filteredRoutes[activeIndex].href);
                    setPaletteOpen(false);
                  }
                }}
                placeholder="Jump to any page or action..."
                className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
              <button
                type="button"
                onClick={() => setPaletteOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-accent"
                aria-label="Close quick navigation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto p-2">
              {filteredRoutes.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                  No matching destination.
                </p>
              ) : (
                filteredRoutes.map((item, index) => {
                  const Icon = iconForHref(item.href);
                  const selected = index === activeIndex;
                  return (
                    <button
                      key={item.href}
                      type="button"
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => {
                        router.push(item.href);
                        setPaletteOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm transition-colors",
                        selected ? "bg-primary text-primary-foreground" : "hover:bg-accent",
                      )}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>
                          <span className="block font-medium">{item.label}</span>
                          <span
                            className={cn(
                              "block text-xs",
                              selected ? "text-primary-foreground/80" : "text-muted-foreground",
                            )}
                          >
                            {item.description}
                          </span>
                        </span>
                      </span>
                      <span className="text-xs opacity-75">↵</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
