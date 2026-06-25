import { Link, useLocation } from "wouter";
import { BookOpen, Home, Library, Plus, Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useState } from "react";

export function Shell({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const links = [
    { href: "/", label: "Workbench", icon: Home },
    { href: "/sessions", label: "Reading Table", icon: Library },
  ];

  const NavLinks = ({ onClick }: { onClick?: () => void }) => (
    <>
      {links.map((link) => {
        const active =
          location === link.href ||
          (link.href !== "/" && location.startsWith(link.href));
        return (
          <Link
            key={link.href}
            href={link.href}
            onClick={onClick}
            className={cn(
              "flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-all duration-150",
              active
                ? "bg-[var(--xana-accent-soft)] text-[var(--xana-accent)] border border-[var(--xana-accent-border)]"
                : "text-[var(--xana-text-muted)] hover:bg-white/5 hover:text-[var(--xana-text)]"
            )}
          >
            <link.icon className="w-4 h-4 flex-none" />
            {link.label}
          </Link>
        );
      })}
      <div className="pt-4 mt-4 border-t border-[var(--xana-panel-border)]">
        <Link
          href="/sessions/new"
          onClick={onClick}
          className="flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium bg-[var(--xana-accent)] text-[#04201a] hover:bg-[#6be0ca] transition-colors"
        >
          <Plus className="w-4 h-4 flex-none" />
          New Session
        </Link>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen" style={{ background: "var(--xana-bg)", color: "var(--xana-text)" }}>
      {/* Desktop sidebar */}
      <aside
        className="hidden md:flex w-60 flex-none flex-col border-r"
        style={{
          background: "var(--xana-panel-bg)",
          borderColor: "var(--xana-panel-border)",
          backdropFilter: "blur(12px)",
        }}
      >
        <div className="p-5 pb-3">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5" style={{ color: "var(--xana-accent)" }} />
            <span
              className="text-lg font-semibold tracking-tight"
              style={{ fontFamily: "var(--app-font-serif)", color: "var(--xana-accent)" }}
            >
              XanaNode
            </span>
          </div>
          <p className="text-xs mt-1" style={{ color: "var(--xana-text-muted)" }}>
            Augment
          </p>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          <NavLinks />
        </nav>
      </aside>

      {/* Mobile top bar */}
      <div
        className="md:hidden fixed top-0 left-0 right-0 z-50 h-13 flex items-center justify-between px-4 border-b"
        style={{
          height: 52,
          background: "rgba(5,7,10,0.96)",
          borderColor: "var(--xana-panel-border)",
          backdropFilter: "blur(16px)",
        }}
      >
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4" style={{ color: "var(--xana-accent)" }} />
          <span
            className="text-base font-semibold"
            style={{ fontFamily: "var(--app-font-serif)", color: "var(--xana-accent)" }}
          >
            XanaNode
          </span>
        </div>
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="p-2 rounded-md"
          style={{ color: "var(--xana-text-muted)" }}
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-40"
          onClick={() => setMobileOpen(false)}
        >
          <div className="absolute inset-0" style={{ background: "rgba(5,7,10,0.7)" }} />
          <nav
            className="absolute top-[52px] left-0 bottom-0 w-64 p-4 space-y-1 border-r"
            style={{
              background: "var(--xana-panel-bg)",
              borderColor: "var(--xana-panel-border)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <NavLinks onClick={() => setMobileOpen(false)} />
          </nav>
        </div>
      )}

      {/* Main content */}
      <main className="flex-1 flex flex-col min-w-0 md:pt-0 pt-[52px]">
        {children}
      </main>
    </div>
  );
}
