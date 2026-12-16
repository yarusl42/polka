import { useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { BarChart3, ExternalLink, Menu, MessageSquare, Package, RotateCcw, Settings2, ShoppingBag, Users, Wallet, Plus } from "lucide-react";
import { Dialog, SheetContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/common";
import { NotificationBell } from "@/components/app/NotificationBell";
import { AccountMenu } from "@/components/app/AccountMenu";
import { LanguageSwitcher } from "@/components/app/LanguageSwitcher";
import { messagesApi, sellerApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { cn } from "@/lib/utils";
import { t } from "@/i18n";

function SideNav({ onNavigate }: { onNavigate?: () => void }) {
  const { data: orders } = useQuery(() => sellerApi.orders(), []);
  const { data: returns } = useQuery(() => sellerApi.returns(), []);
  const { data: profile } = useQuery(() => sellerApi.store(), []);
  const { data: unread } = useQuery(() => messagesApi.unread(), []);
  const owner = profile?.role === "owner";
  const needs = orders?.filter((o) => ["placed", "confirmed", "packed"].includes(o.status)).length ?? 0;
  const openReturns = returns?.filter((r) => r.status === "requested" || r.status === "accepted").length ?? 0;
  const items = [
    { to: "/seller", label: t("layouts.sellerLayout.overview"), icon: BarChart3, end: true },
    { to: "/seller/products", label: t("layouts.sellerLayout.products"), icon: Package },
    { to: "/seller/orders", label: t("layouts.sellerLayout.orders"), icon: ShoppingBag, count: needs },
    { to: "/seller/returns", label: t("layouts.sellerLayout.returns"), icon: RotateCcw, count: openReturns },
    { to: "/seller/messages", label: t("msg.messages"), icon: MessageSquare, count: unread?.seller ?? 0 },
    ...(owner ? [{ to: "/seller/finance", label: t("layouts.sellerLayout.finance"), icon: Wallet }] : []),
    { to: "/seller/team", label: t("team.title"), icon: Users },
    { to: "/seller/settings", label: t("layouts.sellerLayout.settings"), icon: Settings2 },
  ];
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 py-5">
        <Logo />
        <p className="mt-1 text-xs font-medium text-muted-foreground">{t("layouts.sellerLayout.sellerDashboard")}</p>
      </div>
      {profile && (
        <div className="mx-3 mb-3 flex items-center gap-3 rounded-xl border bg-background p-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg text-sm font-bold text-white" style={{ background: profile.color }}>{profile.name[0]}</span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{profile.name}</p>
            <p className="truncate text-xs text-muted-foreground">{profile.city}</p>
          </div>
        </div>
      )}
      <div className="px-3 pb-3">
        <Button asChild className="w-full" onClick={onNavigate}><Link to="/seller/products/new"><Plus /> {" "}{t("layouts.sellerLayout.newProduct")}</Link></Button>
      </div>
      <nav className="flex-1 space-y-0.5 px-3" aria-label={t("layouts.sellerLayout.seller")}>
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
          <ExternalLink className="h-4 w-4" /> {" "}{t("layouts.sellerLayout.viewStorefront")}</Link>
      </div>
    </div>
  );
}

export default function SellerLayout() {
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
          <DialogTitle className="sr-only">{t("layouts.sellerLayout.sellerNavigation")}</DialogTitle>
          <SideNav onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Dialog>
    </div>
  );
}
