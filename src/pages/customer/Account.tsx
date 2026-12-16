import { useEffect, useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { toast } from "sonner";
import { CreditCard, Heart, MapPin, Package, RotateCcw, Star, Trash2, User, Wallet, ChevronRight } from "lucide-react";
import { ProductImage } from "@/components/ProductArt";
import { Avatar, ConfirmAction, EmptyState, ErrorState, FieldError, ListSkeleton, OrderProgress, ReturnBadge, StatusBadge } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ordersApi, profileApi, type OrderView } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { useSession } from "@/components/app/session";
import { cn, fmtDate, fmtDay, money, plural } from "@/lib/utils";

const NAV = [
  { to: "/account", label: "Обзор", icon: User, end: true },
  { to: "/account/orders", label: "Заказы", icon: Package },
  { to: "/account/returns", label: "Возвраты", icon: RotateCcw },
  { to: "/favorites", label: "Избранное", icon: Heart },
  { to: "/account/pickup-points", label: "Пункты выдачи", icon: MapPin },
  { to: "/account/payments", label: "Способы оплаты", icon: CreditCard },
  { to: "/account/profile", label: "Личные данные", icon: User },
];

export function AccountLayout() {
  const { user } = useSession();
  return (
    <div className="container py-6">
      <div className="grid gap-6 md:grid-cols-[230px_1fr]">
        <aside className="hidden md:block">
          {user && (
            <div className="mb-4 flex items-center gap-3">
              <Avatar name={user.name} color={user.avatarColor} className="h-11 w-11" />
              <div className="min-w-0"><p className="truncate font-semibold">{user.name}</p><p className="truncate text-xs text-muted-foreground">{user.email}</p></div>
            </div>
          )}
          <nav className="space-y-0.5" aria-label="Профиль">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm", isActive ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
                <n.icon className="h-4 w-4" /> {n.label}
              </NavLink>
            ))}
          </nav>
        </aside>
        <div className="min-w-0"><Outlet /></div>
      </div>
    </div>
  );
}

export function AccountOverview() {
  const { user } = useSession();
  const { data: orders, loading } = useQuery(() => ordersApi.mine(), []);
  const { data: reviewables } = useQuery(() => ordersApi.reviewables(), []);
  const active = orders?.filter((o) => ["placed", "confirmed", "packed", "shipped", "ready"].includes(o.status)) ?? [];
  const ready = active.filter((o) => o.status === "ready");
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 md:hidden">
        {user && <Avatar name={user.name} color={user.avatarColor} className="h-12 w-12" />}
        <div><p className="text-lg font-bold">{user?.name}</p><p className="text-sm text-muted-foreground">{user?.email}</p></div>
      </div>
      <h1 className="hidden text-2xl font-bold text-ink md:block">Здравствуйте, {user?.name.split(" ")[0]}!</h1>
      {ready.map((o) => (
        <Link key={o.id} to={`/account/orders/${o.id}`} className="flex flex-col gap-3 rounded-2xl bg-primary p-5 text-white sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm text-white/80">Заказ {o.number} ждёт вас: {o.pickupPoint.name}</p>
            <p className="mt-1 text-lg font-semibold">Назовите этот код на стойке</p>
          </div>
          <span className="font-mono text-4xl font-bold tracking-[0.2em]">{o.pickupCode}</span>
        </Link>
      ))}
      <section>
        <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Активные заказы</h2><Link to="/account/orders" className="text-sm text-primary hover:underline">Все заказы</Link></div>
        {loading && <ListSkeleton rows={2} />}
        {!loading && !active.length && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Сейчас активных заказов нет.</p>}
        <div className="space-y-3">{active.map((o) => <OrderCard key={o.id} o={o} />)}</div>
      </section>
      {!!reviewables?.length && (
        <section className="rounded-2xl border p-5">
          <h2 className="flex items-center gap-2 font-semibold"><Star className="h-5 w-5 text-amber-500" /> Оцените покупки</h2>
          <p className="mt-1 text-sm text-muted-foreground">Ждут вашего отзыва: {plural(reviewables.length, "товар", "товара", "товаров")}.</p>
          <div className="mt-3 flex gap-3 overflow-x-auto">
            {reviewables.map((i) => (
              <Link key={i.id} to={`/account/orders/${i.orderId}`} className="w-28 shrink-0">
                <span className="block aspect-square overflow-hidden rounded-xl"><ProductImage src={i.image} alt={i.title} /></span>
                <span className="mt-1 line-clamp-2 block text-xs">{i.title}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
      <div className="grid gap-3 sm:grid-cols-2 md:hidden">
        {NAV.slice(1).map((n) => (
          <Link key={n.to} to={n.to} className="flex items-center gap-3 rounded-xl border p-4 text-sm font-medium"><n.icon className="h-5 w-5 text-muted-foreground" /> <span className="flex-1">{n.label}</span><ChevronRight className="h-4 w-4 text-muted-foreground" /></Link>
        ))}
      </div>
    </div>
  );
}

export function OrderCard({ o }: { o: OrderView }) {
  return (
    <Link to={`/account/orders/${o.id}`} className="block rounded-2xl border p-4 transition-colors hover:border-foreground/25">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold">{o.number}</p>
          <p className="text-xs text-muted-foreground">{fmtDate(o.createdAt)} · {plural(o.itemsCount, "товар", "товара", "товаров")} · {money(o.total)}</p>
        </div>
        <StatusBadge status={o.status} />
      </div>
      <div className="mt-3 flex gap-2 overflow-hidden">
        {o.items.slice(0, 6).map((i) => <span key={i.id} className="h-14 w-12 shrink-0 overflow-hidden rounded-md"><ProductImage src={i.image} alt={i.title} /></span>)}
      </div>
      {!["cancelled", "collected", "refunded", "return_requested", "return_accepted", "return_rejected"].includes(o.status) && (
        <div className="mt-3">
          <OrderProgress status={o.status} />
          <p className="mt-2 text-xs text-muted-foreground">
            {o.status === "ready" ? <>Код получения <b className="font-mono text-foreground">{o.pickupCode}</b> · хранится до {fmtDay(o.storageUntil!)}</> : <>Ожидается к {fmtDay(o.estimatedDelivery)}, {o.pickupPoint.name}</>}
            {o.fulfillments.length > 1 && ` · прибыло посылок: ${o.fulfillments.filter((f) => f.status === "ready").length} из ${o.fulfillments.filter((f) => f.status !== "cancelled").length}`}
          </p>
        </div>
      )}
    </Link>
  );
}

export function OrdersPage() {
  const { data, loading, error, refetch } = useQuery(() => ordersApi.mine(), []);
  const [tab, setTab] = useState("active");
  const filtered = (data ?? []).filter((o) =>
    tab === "active" ? ["placed", "confirmed", "packed", "shipped", "ready"].includes(o.status) : tab === "done" ? ["collected", "return_requested", "return_accepted", "return_rejected", "refunded"].includes(o.status) : tab === "cancelled" ? o.status === "cancelled" : true
  );
  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold text-ink">Заказы</h1>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="max-w-full justify-start overflow-x-auto">
          <TabsTrigger value="active">Активные</TabsTrigger>
          <TabsTrigger value="done">Завершённые</TabsTrigger>
          <TabsTrigger value="cancelled">Отменённые</TabsTrigger>
          <TabsTrigger value="all">Все</TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="mt-4 space-y-3">
        {error && <ErrorState error={error} onRetry={refetch} />}
        {loading && <ListSkeleton rows={3} />}
        {data && !filtered.length && <EmptyState icon={Package} title="Здесь пока пусто" description="Здесь появятся ваши заказы." action={<Button asChild variant="outline"><Link to="/catalog">За покупками</Link></Button>} />}
        {filtered.map((o) => <OrderCard key={o.id} o={o} />)}
      </div>
    </div>
  );
}

export function ReturnsPage() {
  const { data, loading, error, refetch } = useQuery(() => ordersApi.myReturns(), []);
  return (
    <div>
      <h1 className="mb-1 text-2xl font-bold text-ink">Возвраты</h1>
      <p className="mb-4 text-sm text-muted-foreground">Оформить возврат можно в течение 14 дней после получения заказа. Принесите товар на проверку в тот же пункт выдачи.</p>
      {error && <ErrorState error={error} onRetry={refetch} />}
      {loading && <ListSkeleton rows={2} />}
      {data && !data.length && <EmptyState icon={RotateCcw} title="Заявок на возврат нет" description="Оформить возврат можно на странице заказа после его получения." />}
      <div className="space-y-3">
        {data?.map((r) => (
          <Link key={r.id} to={`/account/orders/${r.orderId}`} className="flex gap-3 rounded-2xl border p-4 hover:border-foreground/25">
            <span className="h-16 w-14 shrink-0 overflow-hidden rounded-lg"><ProductImage src={r.item.image} alt="" /></span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{r.number} · {r.orderNumber}</p><ReturnBadge status={r.status} /></div>
              <p className="line-clamp-1 text-sm">{r.item.title}</p>
              <p className="text-xs text-muted-foreground">{r.reason} · {money(r.amount)} · {fmtDate(r.createdAt)}</p>
              {r.decisionNote && <p className="mt-1 text-xs text-muted-foreground">Комментарий пункта выдачи: {r.decisionNote}</p>}
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function ProfilePage() {
  const { user } = useSession();
  const [form, setForm] = useState({ name: "", phone: "", email: "" });
  const [err, setErr] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (user) setForm({ name: user.name, phone: user.phone, email: user.email }); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="max-w-lg">
      <h1 className="mb-4 text-2xl font-bold text-ink">Личные данные</h1>
      <form
        noValidate
        className="space-y-4 rounded-2xl border p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          const v: Record<string, string> = {};
          if (form.name.trim().length < 2) v.name = "Укажите имя и фамилию";
          if (!/^\S+@\S+\.\S+$/.test(form.email)) v.email = "Введите корректный email";
          if (form.phone && !/^[+\d][\d\s()-]{6,}$/.test(form.phone)) v.phone = "Введите корректный номер телефона";
          setErr(v);
          if (Object.keys(v).length) return;
          setSaving(true);
          try { await profileApi.update(form); toast.success("Профиль обновлён"); } catch (er) { toast.error((er as Error).message); } finally { setSaving(false); }
        }}
      >
        {(["name", "email", "phone"] as const).map((k) => (
          <div key={k} className="space-y-1.5">
            <Label htmlFor={k}>{{ name: "Имя и фамилия", email: "Email", phone: "Телефон" }[k]}</Label>
            <Input id={k} value={form[k]} aria-invalid={!!err[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
            <FieldError>{err[k]}</FieldError>
          </div>
        ))}
        <Button type="submit" loading={saving}>Сохранить изменения</Button>
      </form>
    </div>
  );
}

export function PickupPointsPage() {
  const { user } = useSession();
  const { data: points, loading } = useQuery(() => profileApi.pickupPoints(), []);
  if (loading || !points || !user) return <ListSkeleton rows={3} />;
  const saved = user.savedPickupPointIds;
  return (
    <div>
      <h1 className="mb-1 text-2xl font-bold text-ink">Пункты выдачи</h1>
      <p className="mb-4 text-sm text-muted-foreground">Сохранённые пункты показываются первыми при оформлении заказа. Основной выбирается автоматически.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {points.map((p) => {
          const isSaved = saved.includes(p.id);
          const isDefault = user.defaultPickupPointId === p.id;
          return (
            <div key={p.id} className={cn("rounded-2xl border p-4", isDefault && "border-primary")}>
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold">{p.name}</p>
                {isDefault && <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">Основной</span>}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{p.address}, {p.city}</p>
              <p className="text-xs text-muted-foreground">{p.hours} · хранение {p.storageDays} дней · доставка {p.deliveryDays}–{p.deliveryDays + 1} дня</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {!isDefault && <Button size="sm" variant="outline" onClick={async () => { await profileApi.setPickupPoints(saved.includes(p.id) ? saved : [...saved, p.id], p.id); toast.success("Основной пункт выдачи изменён"); }}>Сделать основным</Button>}
                {isSaved && !isDefault && <Button size="sm" variant="ghost" onClick={() => profileApi.setPickupPoints(saved.filter((x) => x !== p.id))}>Убрать</Button>}
                {!isSaved && <Button size="sm" variant="ghost" onClick={() => profileApi.setPickupPoints([...saved, p.id])}>Сохранить</Button>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PaymentsPage() {
  const { data, loading } = useQuery(() => profileApi.paymentMethods(), []);
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState({ number: "", name: "", expiry: "" });
  const [err, setErr] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  return (
    <div className="max-w-xl">
      <div className="mb-4 flex items-center justify-between"><h1 className="text-2xl font-bold text-ink">Способы оплаты</h1><Button onClick={() => setOpen(true)}>Добавить карту</Button></div>
      {loading && <ListSkeleton rows={2} />}
      <div className="space-y-2">
        {data?.map((m) => (
          <div key={m.id} className="flex items-center gap-3 rounded-xl border p-4">
            <span className="flex h-10 w-14 items-center justify-center rounded-md bg-muted">{m.kind === "wallet" ? <Wallet className="h-5 w-5" /> : <CreditCard className="h-5 w-5" />}</span>
            <div className="flex-1"><p className="font-medium">{m.label}</p>{m.isDefault && <p className="text-xs text-primary">Основная</p>}</div>
            {!m.isDefault && <Button size="sm" variant="outline" onClick={() => profileApi.setDefaultPaymentMethod(m.id)}>Сделать основным</Button>}
            <ConfirmAction trigger={<Button size="icon-sm" variant="ghost" aria-label={`Удалить ${m.label}`}><Trash2 /></Button>} title="Удалить способ оплаты?" description={m.label} destructive confirmLabel="Удалить" onConfirm={async () => { await profileApi.removePaymentMethod(m.id); toast.success("Способ оплаты удалён"); }} />
          </div>
        ))}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">Все способы оплаты демонстрационные. Реальные данные карт не сохраняются и не списываются.</p>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Новая карта</DialogTitle></DialogHeader>
          <form
            noValidate
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const v: Record<string, string> = {};
              const digits = card.number.replace(/\D/g, "");
              if (digits.length < 13 || digits.length > 19) v.number = "Введите номер карты из 13–19 цифр";
              if (!card.name.trim()) v.name = "Укажите имя владельца карты";
              if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(card.expiry)) v.expiry = "Формат ММ/ГГ";
              setErr(v);
              if (Object.keys(v).length) return;
              setSaving(true);
              try { await profileApi.addCard(card); toast.success("Карта добавлена"); setOpen(false); setCard({ number: "", name: "", expiry: "" }); } catch (er) { toast.error((er as Error).message); } finally { setSaving(false); }
            }}
          >
            <div className="space-y-1.5"><Label htmlFor="pn">Номер карты</Label><Input id="pn" inputMode="numeric" value={card.number} aria-invalid={!!err.number} onChange={(e) => setCard({ ...card, number: e.target.value.replace(/[^\d ]/g, "") })} /><FieldError>{err.number}</FieldError></div>
            <div className="space-y-1.5"><Label htmlFor="pnm">Имя владельца</Label><Input id="pnm" value={card.name} aria-invalid={!!err.name} onChange={(e) => setCard({ ...card, name: e.target.value })} /><FieldError>{err.name}</FieldError></div>
            <div className="space-y-1.5"><Label htmlFor="pex">Срок действия</Label><Input id="pex" placeholder="ММ/ГГ" value={card.expiry} aria-invalid={!!err.expiry} onChange={(e) => { let v = e.target.value.replace(/\D/g, "").slice(0, 4); if (v.length > 2) v = v.slice(0, 2) + "/" + v.slice(2); setCard({ ...card, expiry: v }); }} /><FieldError>{err.expiry}</FieldError></div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)}>Отмена</Button><Button type="submit" loading={saving}>Добавить карту</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
