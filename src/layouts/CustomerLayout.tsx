import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Heart, Home, LayoutGrid, Package, Search, ShoppingCart, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/common";
import { ProductImage } from "@/components/ProductArt";
import { NotificationBell } from "@/components/app/NotificationBell";
import { RoleSwitcher, ROLE_META } from "@/components/app/RoleSwitcher";
import { useSession } from "@/components/app/session";
import { cartApi, catalogApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { cn, money } from "@/lib/utils";

function SearchBox({ className, autoFocus, onDone }: { className?: string; autoFocus?: boolean; onDone?: () => void }) {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const loc = useLocation();
  const [q, setQ] = useState(loc.pathname === "/catalog" ? params.get("q") ?? "" : "");
  const [open, setOpen] = useState(false);
  const [debounced, setDebounced] = useState(q);
  const wrap = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 150);
    return () => clearTimeout(t);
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
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
      <input
        value={q}
        autoFocus={autoFocus}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="Искать товары, бренды и категории"
        aria-label="Поиск товаров"
        className="h-12 w-full rounded-xl border-2 border-primary bg-background pl-11 pr-24 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-4 focus-visible:ring-primary/15"
      />
      {q && (
        <button type="button" aria-label="Очистить поиск" className="absolute right-[78px] top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" onClick={() => setQ("")}>
          <X className="h-4 w-4" />
        </button>
      )}
      <Button type="submit" className="absolute right-1.5 top-1/2 h-9 -translate-y-1/2 rounded-lg px-4">Найти</Button>
      {open && q.trim() && suggestions && suggestions.length > 0 && (
        <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 overflow-hidden rounded-xl border bg-popover shadow-xl">
          {suggestions.map((s) => (
            <Link key={s.id} to={`/product/${s.id}`} onClick={() => { setOpen(false); onDone?.(); }} className="flex items-center gap-3 px-3 py-2 hover:bg-muted">
              <span className="h-10 w-10 shrink-0 overflow-hidden rounded-md"><ProductImage src={s.image} alt="" /></span>
              <span className="flex-1 truncate text-sm">{s.title}</span>
              <span className="text-sm font-semibold">{money(s.price)}</span>
            </Link>
          ))}
          <button type="submit" className="w-full border-t px-3 py-2.5 text-left text-sm font-medium text-primary hover:bg-muted">Все результаты по запросу «{q.trim()}»</button>
        </div>
      )}
    </form>
  );
}

export default function CustomerLayout() {
  const { user } = useSession();
  const isCustomer = user?.role === "customer";
  const { data: cartCount } = useQuery(() => (isCustomer ? cartApi.count() : Promise.resolve(0)), [isCustomer]);
  const { data: categories } = useQuery(() => catalogApi.categories(), []);
  const [mobileSearch, setMobileSearch] = useState(false);
  const loc = useLocation();
  const [params] = useSearchParams();
  const activeCat = loc.pathname === "/catalog" ? params.get("category") : null;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {user && !isCustomer && (
        <div className="bg-ink px-4 py-2 text-center text-xs text-white sm:text-sm">
          Вы просматриваете маркетплейс в роли «<b>{ROLE_META[user.role].label}</b>». Чтобы покупать, войдите как покупатель.{" "}
          <Link to={ROLE_META[user.role].home} className="font-semibold underline underline-offset-2">Вернуться в кабинет</Link>
        </div>
      )}
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur">
        <div className="container flex h-16 items-center gap-3 md:h-[72px] md:gap-5">
          <Link to="/" aria-label="Polka, главная" className="shrink-0"><Logo /></Link>
          <Button asChild variant="ink" className="hidden h-12 rounded-xl px-4 md:inline-flex">
            <Link to="/catalog"><LayoutGrid /> Каталог</Link>
          </Button>
          <SearchBox className="hidden flex-1 md:block" />
          <div className="ml-auto flex items-center gap-0.5 md:ml-0">
            <Button variant="ghost" size="icon" className="md:hidden" aria-label="Поиск" onClick={() => setMobileSearch(true)}>
              <Search className="!size-5" />
            </Button>
            {isCustomer && (
              <>
                <HeaderIcon to="/account/orders" icon={Package} label="Заказы" className="hidden md:flex" />
                <HeaderIcon to="/favorites" icon={Heart} label="Избранное" className="hidden md:flex" />
                <HeaderIcon to="/cart" icon={ShoppingCart} label="Корзина" count={cartCount} className="hidden md:flex" />
              </>
            )}
            {user && <NotificationBell />}
            <RoleSwitcher />
          </div>
        </div>
        {mobileSearch && (
          <div className="container flex items-center gap-2 pb-3 md:hidden">
            <SearchBox className="flex-1" autoFocus onDone={() => setMobileSearch(false)} />
            <Button variant="ghost" size="sm" onClick={() => setMobileSearch(false)}>Отмена</Button>
          </div>
        )}
        <nav aria-label="Категории" className="container flex gap-1 overflow-x-auto pb-2 scrollbar-none">
          {categories?.map((c) => (
            <Link
              key={c.id}
              to={`/catalog?category=${c.slug}`}
              className={cn("whitespace-nowrap rounded-full px-3 py-1.5 text-sm transition-colors hover:bg-muted", activeCat === c.slug ? "bg-ink text-white hover:bg-ink" : "text-muted-foreground")}
            >
              {c.name}
            </Link>
          ))}
          <Link to="/catalog?onSale=1" className="whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium text-sale hover:bg-muted">Скидки</Link>
        </nav>
      </header>

      <main className="flex-1 pb-24 md:pb-10">
        <Outlet />
      </main>

      <footer className="hidden border-t bg-muted/40 md:block">
        <div className="container grid gap-8 py-10 text-sm md:grid-cols-4">
          <div>
            <Logo />
            <p className="mt-3 text-muted-foreground">Маркетплейс с пунктами выдачи в каждом квартале. Прототип для демонстрации партнёрам и инвесторам.</p>
          </div>
          {[
            ["Покупателям", ["Как работает выдача", "Возврат за 14 дней", "Способы оплаты"]],
            ["Продавцам", ["Начать продавать", "Комиссия и выплаты", "Как отгружать заказы"]],
            ["Партнёрам ПВЗ", ["Открыть пункт Polka", "Памятка оператора", "Поддержка партнёров"]],
          ].map(([h, links]) => (
            <div key={h as string}>
              <p className="font-semibold">{h as string}</p>
              <ul className="mt-3 space-y-2 text-muted-foreground">{(links as string[]).map((l) => <li key={l}>{l}</li>)}</ul>
            </div>
          ))}
        </div>
      </footer>

      <nav aria-label="Главное меню" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-background pb-safe md:hidden">
        <BottomItem to="/" icon={Home} label="Главная" end />
        <BottomItem to="/catalog" icon={LayoutGrid} label="Каталог" />
        <BottomItem to="/cart" icon={ShoppingCart} label="Корзина" count={isCustomer ? cartCount : 0} />
        <BottomItem to="/favorites" icon={Heart} label="Избранное" />
        <BottomItem to="/account" icon={User} label="Профиль" />
      </nav>
    </div>
  );
}

function HeaderIcon({ to, icon: Icon, label, count, className }: { to: string; icon: React.ComponentType<{ className?: string }>; label: string; count?: number; className?: string }) {
  return (
    <NavLink to={to} className={({ isActive }) => cn("relative flex flex-col items-center gap-0.5 rounded-lg px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground", isActive && "text-foreground", className)}>
      <Icon className="h-5 w-5" />
      {label}
      {!!count && <span className="absolute right-1.5 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-white">{count}</span>}
    </NavLink>
  );
}

function BottomItem({ to, icon: Icon, label, count, end }: { to: string; icon: React.ComponentType<{ className?: string }>; label: string; count?: number; end?: boolean }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => cn("relative flex flex-col items-center gap-0.5 py-2 text-[11px]", isActive ? "text-primary" : "text-muted-foreground")}>
      <Icon className="h-6 w-6" />
      {label}
      {!!count && <span className="absolute left-1/2 top-1 ml-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-white">{count}</span>}
    </NavLink>
  );
}
