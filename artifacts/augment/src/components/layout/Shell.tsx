import { Link, useLocation } from "wouter";
import { BookOpen, Home, Library, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export function Shell({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();

  const links = [
    { href: "/", label: "Workbench", icon: Home },
    { href: "/sessions", label: "Reading Table", icon: Library },
  ];

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="w-64 border-r border-border bg-card/50 flex flex-col hidden md:flex">
        <div className="p-6 pb-2">
          <div className="flex items-center gap-3 font-serif text-lg font-medium text-primary">
            <BookOpen className="w-5 h-5" />
            <span>XanaNode</span>
          </div>
        </div>
        <nav className="flex-1 px-4 py-6 space-y-1">
          {links.map((link) => {
            const active = location === link.href || (link.href !== "/" && location.startsWith(link.href));
            return (
              <Link key={link.href} href={link.href} className={cn(
                "flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors",
                active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}>
                <link.icon className="w-4 h-4" />
                {link.label}
              </Link>
            );
          })}
          <div className="pt-6 mt-6 border-t border-border">
            <Link href="/sessions/new" className="flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium bg-muted text-foreground hover:bg-primary/10 transition-colors">
              <Plus className="w-4 h-4" />
              New Session
            </Link>
          </div>
        </nav>
      </aside>
      <main className="flex-1 flex flex-col min-w-0">
        {children}
      </main>
    </div>
  );
}
