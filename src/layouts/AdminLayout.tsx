import { useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { ExternalLink, Gavel, LayoutDashboard, LifeBuoy, Menu, Settings2, ShieldAlert, Store, Users, Warehouse } from "lucide-react";
import { Dialog, DialogTitle, SheetContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/common";
import { NotificationBell } from "@/components/app/NotificationBell";
import { AccountMenu } from "@/components/app/AccountMenu";
import { LanguageSwitcher } from "@/components/app/LanguageSwitcher";
import { adminApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { cn } from "@/lib/utils";
import { t } from "@/i18n";

function SideNav({ onNavigate }: { onNavigate?: () => void }) {
  const { data: o } = useQuery(() => adminApi.overview(), []);
  const items = [
    { to: "/admin", label: t("admin.nav.overview"), icon: LayoutDashboard, end: true },
    { to: "/admin/stores", label: t("admin.nav.stores"), icon: Store, count: o?.pendingStores },
    { to: "/admin/points", label: t("admin.nav.points"), icon: Warehouse, count: o?.pendingPoints },
    { to: "/admin/moderation", label: t("admin.nav.moderation"), icon: ShieldAlert, count: o?.openReports },
    { to: "/admin/disputes", label: t("admin.nav.disputes"), icon: Gavel, count: o?.openDisputes },
    { to: "/admin/support", label: t("admin.nav.support"), icon: LifeBuoy, count: o?.openSupport },
    { to: "/admin/users", label: t("admin.nav.users"), icon: Users },
    { to: "/admin/settings", label: t("admin.nav.settings"), icon: Settings2 },
  ];
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 py-5">
        <Logo />
        <p className="mt-1 text-xs font-medium text-muted-foreground">{t("admin.nav.title")}</p>
      </div>
      <nav className="flex-1 space-y-0.5 px-3" aria-label={t("admin.nav.title")}>
        {items.map((it) => (
          <NavLink key={it.to} to={it.to} end={it.end} onClick={onNavigate} className={({ isActive }) => cn("flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors", isActive ? "bg-ink text-white" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
            <it.icon className="h-[18px] w-[18px]" />
            <span className="flex-1">{it.label}</span>
            {!!it.count && <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-white">{it.count}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="border-t p-3">
        <Link to="/" onClick={onNavigate} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
          <ExternalLink className="h-4 w-4" /> {t("layouts.sellerLayout.viewStorefront")}
        </Link>
      </div>
    </div>
  );
}

export default function AdminLayout() {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen bg-muted/40 lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-screen border-e bg-background lg:block">
        <SideNav />
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur md:px-6">
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label={t("layouts.sellerLayout.openMenu")} onClick={() => setOpen(true)}><Menu className="!size-5" /></Button>
          <span className="lg:hidden"><Logo /></span>
          <div className="ms-auto flex items-center gap-1">
            <LanguageSwitcher />
            <NotificationBell />
            <AccountMenu />
          </div>
        </header>
        <main className="mx-auto max-w-[1280px] p-4 pb-24 md:p-6 md:pb-16">
          <Outlet />
        </main>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="p-0">
          <DialogTitle className="sr-only">{t("admin.nav.title")}</DialogTitle>
          <SideNav onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Dialog>
    </div>
  );
}
