import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Heart, Home, LayoutGrid, Package, Search, ShoppingCart, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/common";
import { ProductImage } from "@/components/ProductArt";
import { NotificationBell } from "@/components/app/NotificationBell";
import { AccountMenu } from "@/components/app/AccountMenu";
import { LanguageSwitcher } from "@/components/app/LanguageSwitcher";
import { CurrencySwitcher } from "@/components/app/CurrencySwitcher";
import { categoryName } from "@/lib/categories";
import { useSession } from "@/components/app/session";
import { cartApi, catalogApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { cn, money } from "@/lib/utils";
import { t } from "@/i18n";

function SearchBox({ className, autoFocus, onDone }: { className?: string; autoFocus?: boolean; onDone?: () => void }) {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const loc = useLocation();
  const [q, setQ] = useState(loc.pathname === "/catalog" ? params.get("q") ?? "" : "");
  const [open, setOpen] = useState(false);
  const [debounced, setDebounced] = useState(q);
  const wrap = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(q), 150);
    return () => clearTimeout(timer);
  }, [q]);
  useEffect(() => {
    if (loc.pathname !== "/catalog") setQ("");
    else setQ(params.get("q") ?? "");
  }, [loc.pathname, params]);
  const { data: suggestions } = useQuery(() => catalogApi.suggestions(debounced), [debounced]);
  useEffect(() => {
    const h = (e: MouseEvent) => wrap.current && !wrap.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  return (
    <form
      ref={wrap}
      role="search"
      className={cn("relative", className)}
      onSubmit={(e) => {
        e.preventDefault();
        setOpen(false);
        onDone?.();
        nav(`/catalog?q=${encodeURIComponent(q.trim())}`);
      }}
    >
      <Search className="pointer-events-none absolute start-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
      <input
        value={q}
        autoFocus={autoFocus}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder={t("layouts.customerLayout.searchProductsBrandsCategories")}
        aria-label={t("layouts.customerLayout.productSearch")}
        className="h-12 w-full rounded-xl border-2 border-primary bg-background ps-11 pe-24 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-4 focus-visible:ring-primary/15"
      />
      {q && (
        <button type="button" aria-label={t("layouts.customerLayout.clearSearch")} className="absolute end-[78px] top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" onClick={() => setQ("")}>
          <X className="h-4 w-4" />
        </button>
      )}
      <Button type="submit" className="absolute end-1.5 top-1/2 h-9 -translate-y-1/2 rounded-lg px-4">{t("layouts.customerLayout.search")}</Button>
      {open && q.trim() && suggestions && suggestions.length > 0 && (
        <div className="absolute start-0 end-0 top-[calc(100%+6px)] z-50 overflow-hidden rounded-xl border bg-popover shadow-xl">
          {suggestions.map((s) => (
            <Link key={s.id} to={`/product/${s.id}`} onClick={() => { setOpen(false); onDone?.(); }} className="flex items-center gap-3 px-3 py-2 hover:bg-muted">
              <span className="h-10 w-10 shrink-0 overflow-hidden rounded-md"><ProductImage src={s.image} alt="" /></span>
              <span className="flex-1 truncate text-sm">{s.title}</span>
              <span className="text-sm font-semibold">{money(s.price)}</span>
            </Link>
          ))}
          <button type="submit" className="w-full border-t px-3 py-2.5 text-start text-sm font-medium text-primary hover:bg-muted">{t("layouts.customerLayout.allResults", { trim: q.trim() })}</button>
        </div>
      )}
    </form>
  );
}

export default function CustomerLayout() {
  const { user } = useSession();
  const isCustomer = !!user;
  const { data: cartCount } = useQuery(() => (isCustomer ? cartApi.count() : Promise.resolve(0)), [user?.id]);
  const { data: categories } = useQuery(() => catalogApi.categories(), []);
  const [mobileSearch, setMobileSearch] = useState(false);
  const loc = useLocation();
  const [params] = useSearchParams();
  const activeCat = loc.pathname === "/catalog" ? params.get("category") : null;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="container flex h-16 items-center gap-3 md:h-[72px] md:gap-5">
          <Link to="/" aria-label={t("layouts.customerLayout.polkaHome")} className="shrink-0"><Logo /></Link>
          <Button asChild variant="ink" className="hidden h-12 rounded-xl px-4 md:inline-flex">
            <Link to="/catalog"><LayoutGrid /> {" "}{t("layouts.customerLayout.catalog")}</Link>
          </Button>
          <SearchBox className="hidden flex-1 md:block" />
          <div className="ms-auto flex items-center gap-0.5 md:ms-0">
            <Button variant="ghost" size="icon" className="md:hidden" aria-label={t("layouts.customerLayout.search2")} onClick={() => setMobileSearch(true)}>
              <Search className="!size-5" />
            </Button>
            {isCustomer && (
              <>
                <HeaderIcon to="/account/orders" icon={Package} label={t("layouts.customerLayout.orders")} className="hidden md:flex" />
                <HeaderIcon to="/favorites" icon={Heart} label={t("layouts.customerLayout.favorites")} className="hidden md:flex" />
                <HeaderIcon to="/cart" icon={ShoppingCart} label={t("layouts.customerLayout.cart")} count={cartCount} className="hidden md:flex" />
              </>
            )}
            <CurrencySwitcher className="hidden sm:flex" />
            <LanguageSwitcher className="hidden sm:flex" />
            {user && <NotificationBell />}
            <AccountMenu />
          </div>
        </div>
        {mobileSearch && (
          <div className="container flex items-center gap-2 pb-3 md:hidden">
            <SearchBox className="flex-1" autoFocus onDone={() => setMobileSearch(false)} />
            <Button variant="ghost" size="sm" onClick={() => setMobileSearch(false)}>{t("layouts.customerLayout.cancel")}</Button>
          </div>
        )}
        <nav aria-label={t("layouts.customerLayout.categories")} className="container flex gap-1 overflow-x-auto pb-2 scrollbar-none">
          {categories?.map((c) => (
            <Link
              key={c.id}
              to={`/catalog?category=${c.slug}`}
              className={cn("whitespace-nowrap rounded-full px-3 py-1.5 text-sm transition-colors hover:bg-muted", activeCat === c.slug ? "bg-ink text-white hover:bg-ink" : "text-muted-foreground")}
            >
              {categoryName(c.slug)}
            </Link>
          ))}
          <Link to="/catalog?onSale=1" className="whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium text-sale hover:bg-muted">{t("layouts.customerLayout.deals")}</Link>
        </nav>
      </header>

      <main className="flex-1 pb-24 md:pb-10">
        <Outlet />
      </main>

      <footer className="hidden border-t bg-muted/40 md:block">
        <div className="container grid gap-8 py-10 text-sm md:grid-cols-4">
          <div>
            <Logo />
            <p className="mt-3 text-muted-foreground">{t("layouts.customerLayout.marketplaceIndependentStoresOrder")}</p>
            <div className="mt-3 -ms-2 flex gap-1">
              <LanguageSwitcher />
              <CurrencySwitcher />
            </div>
          </div>
          <FooterCol title={t("layouts.customerLayout.shoppers")} links={[["/catalog", t("layouts.customerLayout.catalog")], ["/account/orders", t("layouts.customerLayout.myOrders")], ["/account/returns", t("layouts.customerLayout.returns")]]} />
          <FooterCol title={t("layouts.customerLayout.sellers")} links={[["/seller/onboarding", t("layouts.customerLayout.openStore")], ["/seller", t("layouts.customerLayout.sellerDashboard")]]} />
          <FooterCol title={t("layouts.customerLayout.partners")} links={[["/pickup/onboarding", t("layouts.customerLayout.openPickupPoint")], ["/pickup/join", t("layouts.customerLayout.joinInviteCode")], ["/pickup", t("layouts.customerLayout.pickupPointDashboard")]]} />
        </div>
      </footer>

      <nav aria-label={t("layouts.customerLayout.mainMenu")} className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-background pb-safe md:hidden">
        <BottomItem to="/" icon={Home} label={t("layouts.customerLayout.home")} end />
        <BottomItem to="/catalog" icon={LayoutGrid} label={t("layouts.customerLayout.catalog")} />
        <BottomItem to="/cart" icon={ShoppingCart} label={t("layouts.customerLayout.cart")} count={isCustomer ? cartCount : 0} />
        <BottomItem to="/favorites" icon={Heart} label={t("layouts.customerLayout.favorites")} />
        <BottomItem to="/account" icon={User} label={t("layouts.customerLayout.profile")} />
      </nav>
    </div>
  );
}

function HeaderIcon({ to, icon: Icon, label, count, className }: { to: string; icon: React.ComponentType<{ className?: string }>; label: string; count?: number; className?: string }) {
  return (
    <NavLink to={to} className={({ isActive }) => cn("relative flex flex-col items-center gap-0.5 rounded-lg px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground", isActive && "text-foreground", className)}>
      <Icon className="h-5 w-5" />
      {label}
      {!!count && <span className="absolute end-1.5 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-white">{count}</span>}
    </NavLink>
  );
}

function BottomItem({ to, icon: Icon, label, count, end }: { to: string; icon: React.ComponentType<{ className?: string }>; label: string; count?: number; end?: boolean }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => cn("relative flex flex-col items-center gap-0.5 py-2 text-[11px]", isActive ? "text-primary" : "text-muted-foreground")}>
      <Icon className="h-6 w-6" />
      {label}
      {!!count && <span className="absolute start-1/2 top-1 ms-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-white">{count}</span>}
    </NavLink>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <p className="font-semibold">{title}</p>
      <ul className="mt-3 space-y-2 text-muted-foreground">
        {links.map(([to, label]) => (
          <li key={to}><Link to={to} className="hover:text-foreground hover:underline">{label}</Link></li>
        ))}
      </ul>
    </div>
  );
}
