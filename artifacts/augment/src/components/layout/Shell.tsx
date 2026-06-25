import { Link, useLocation } from "wouter";
import { BookOpen, Home, Library, Plus, Menu, X, PanelLeftClose, PanelLeft, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { ApiKeyModal } from "@/components/ApiKeyModal";

export function Shell({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const storedKey = localStorage.getItem("xana_api_key") ?? "";
  const hasKey = Boolean(storedKey);
  const modeLabel = storedKey === "replit" ? "Replit AI mode" : storedKey ? "AI mode (your key)" : "Local NLP mode";

  const links = [
    { href: "/", label: "Workbench", icon: Home },
    { href: "/sessions", label: "Reading Table", icon: Library },
  ];

  const NavLinks = ({ onClick, showLabels = true }: { onClick?: () => void; showLabels?: boolean }) => (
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
            title={!showLabels ? link.label : undefined}
            className={cn(
              "flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-all duration-150",
              collapsed ? "justify-center px-2" : "",
              active
                ? "bg-[var(--xana-accent-soft)] text-[var(--xana-accent)] border border-[var(--xana-accent-border)]"
                : "text-[var(--xana-text-muted)] hover:bg-white/5 hover:text-[var(--xana-text)]"
            )}
          >
            <link.icon className="w-4 h-4 flex-none" />
            {showLabels && link.label}
          </Link>
        );
      })}
      <div className={cn("pt-4 mt-4 border-t border-[var(--xana-panel-border)]", collapsed && "flex justify-center")}>
        <Link
          href="/sessions/new"
          onClick={onClick}
          title={collapsed ? "New Session" : undefined}
          className={cn(
            "flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium bg-[var(--xana-accent)] text-[#04201a] hover:bg-[#6be0ca] transition-colors",
            collapsed ? "px-2 justify-center" : ""
          )}
        >
          <Plus className="w-4 h-4 flex-none" />
          {!collapsed && "New Session"}
        </Link>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen" style={{ background: "var(--xana-bg)", color: "var(--xana-text)" }}>
      <ApiKeyModal open={settingsOpen} onOpenChange={setSettingsOpen} />

      {/* Desktop sidebar */}
      <aside
        className="hidden md:flex flex-none flex-col border-r transition-all duration-200"
        style={{
          width: collapsed ? 56 : 240,
          background: "var(--xana-panel-bg)",
          borderColor: "var(--xana-panel-border)",
          backdropFilter: "blur(12px)",
        }}
      >
        {/* Branding + collapse toggle */}
        <div className={cn("flex items-center border-b", collapsed ? "justify-center py-4" : "justify-between px-4 py-3.5")}
          style={{ borderColor: "var(--xana-panel-border)" }}
        >
          {!collapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <BookOpen className="w-4 h-4 flex-none" style={{ color: "var(--xana-accent)" }} />
              <div className="min-w-0">
                <span
                  className="text-sm font-semibold block leading-none"
                  style={{ fontFamily: "var(--app-font-serif)", color: "var(--xana-accent)" }}
                >
                  XanaNode
                </span>
                <span className="text-[0.65rem]" style={{ color: "var(--xana-text-muted)" }}>Augment</span>
              </div>
            </div>
          )}
          {collapsed && (
            <BookOpen className="w-4 h-4" style={{ color: "var(--xana-accent)" }} />
          )}
          {!collapsed && (
            <button
              onClick={() => setCollapsed(true)}
              className="p-1.5 rounded-md transition-colors flex-none"
              style={{ color: "var(--xana-text-muted)" }}
              title="Collapse sidebar"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <button
            onClick={() => setCollapsed(false)}
            className="mx-auto mt-3 p-1.5 rounded-md transition-colors"
            style={{ color: "var(--xana-text-muted)" }}
            title="Expand sidebar"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
        )}

        <nav className={cn("flex-1 px-2 py-4 space-y-1", collapsed && "flex flex-col items-center")}>
          <NavLinks showLabels={!collapsed} />
        </nav>

        {/* Settings footer */}
        <div
          className={cn("flex-none border-t px-2 py-3", collapsed ? "flex justify-center" : "")}
          style={{ borderColor: "var(--xana-panel-border)" }}
        >
          <button
            onClick={() => setSettingsOpen(true)}
            title="Extraction settings"
            className={cn(
              "flex items-center gap-2.5 px-3 py-2 rounded-md text-xs transition-colors w-full",
              collapsed ? "justify-center px-2" : "",
              "text-[var(--xana-text-muted)] hover:bg-white/5 hover:text-[var(--xana-text)]"
            )}
          >
            <div className="relative flex-none">
              <Settings className="w-4 h-4" />
              {hasKey && (
                <span
                  className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full"
                  style={{ background: "var(--xana-accent)" }}
                />
              )}
            </div>
            {!collapsed && (
              <span>{modeLabel}</span>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <div
        className="md:hidden fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-4 border-b"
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
        <div className="flex items-center gap-1">
          <button
            onClick={() => setSettingsOpen(true)}
            className="p-2 rounded-md relative"
            style={{ color: "var(--xana-text-muted)" }}
            aria-label="Settings"
          >
            <Settings className="w-4 h-4" />
            {hasKey && (
              <span
                className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
                style={{ background: "var(--xana-accent)" }}
              />
            )}
          </button>
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="p-2 rounded-md"
            style={{ color: "var(--xana-text-muted)" }}
            aria-label="Toggle menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-40" onClick={() => setMobileOpen(false)}>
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
      <main className="flex-1 flex flex-col min-w-0 min-h-0 md:pt-0 pt-[52px]" style={{ height: "100vh" }}>
        {children}
      </main>
    </div>
  );
}
