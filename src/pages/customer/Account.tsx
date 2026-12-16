import { useEffect, useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { toast } from "sonner";
import { CreditCard, Heart, KeyRound, MapPin, Package, RotateCcw, Star, Trash2, User, ChevronRight, MonitorSmartphone, MessageSquare, LifeBuoy } from "lucide-react";
import { Inbox } from "@/components/messages/Inbox";
import { SupportDialog } from "@/components/messages/Dialogs";
import { ProductImage } from "@/components/ProductArt";
import { Avatar, ConfirmAction, EmptyState, ErrorState, FieldError, ListSkeleton, OrderProgress, ReturnBadge, StatusBadge } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { authApi, catalogApi, ordersApi, profileApi, type OrderView } from "@/lib/api";
import { PasswordInput, passwordProblem, PASSWORD_HINT } from "@/pages/Auth";
import { todayHours } from "@/lib/hours";
import { useQuery } from "@/hooks/useApi";
import { useSession } from "@/components/app/session";
import { cn, fmtDate, fmtDay, money } from "@/lib/utils";
import { reasonText } from "@/lib/messages";
import { t } from "@/i18n";

const NAV = [
  { to: "/account", label: t("customer.account.overview"), icon: User, end: true },
  { to: "/account/orders", label: t("customer.account.orders"), icon: Package },
  { to: "/account/returns", label: t("customer.account.returns"), icon: RotateCcw },
  { to: "/account/messages", label: t("msg.messages"), icon: MessageSquare },
  { to: "/favorites", label: t("customer.account.favorites"), icon: Heart },
  { to: "/account/pickup-points", label: t("customer.account.pickupPoints"), icon: MapPin },
  { to: "/account/payments", label: t("customer.account.paymentMethods"), icon: CreditCard },
  { to: "/account/profile", label: t("customer.account.personalDetails"), icon: User },
  { to: "/account/security", label: t("customer.account.passwordSign"), icon: KeyRound },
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
          <nav className="space-y-0.5" aria-label={t("customer.account.profile")}>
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
      <h1 className="hidden text-2xl font-bold text-ink md:block">{t("customer.account.hello", { value: user?.name.split(" ")[0] })}</h1>
      {ready.map((o) => (
        <Link key={o.id} to={`/account/orders/${o.id}`} className="flex flex-col gap-3 rounded-2xl bg-primary p-5 text-white sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm text-white/80">{t("customer.account.orderWaiting", { number: o.number, name: o.pickupPoint.name })}</p>
            <p className="mt-1 text-lg font-semibold">{t("customer.account.giveCodeCounter")}</p>
          </div>
          <span className="font-mono text-4xl font-bold tracking-[0.2em]">{o.pickupCode}</span>
        </Link>
      ))}
      <section>
        <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">{t("customer.account.activeOrders")}</h2><Link to="/account/orders" className="text-sm text-primary hover:underline">{t("customer.account.allOrders")}</Link></div>
        {loading && <ListSkeleton rows={2} />}
        {!loading && !active.length && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{t("customer.account.haveNoActiveOrders")}</p>}
        <div className="space-y-3">{active.map((o) => <OrderCard key={o.id} o={o} />)}</div>
      </section>
      {!!reviewables?.length && (
        <section className="rounded-2xl border p-5">
          <h2 className="flex items-center gap-2 font-semibold"><Star className="h-5 w-5 text-amber-500" /> {" "}{t("customer.account.ratePurchases")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("customer.account.waitingReviewOther", { length: reviewables.length })}</p>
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
          <Link key={n.to} to={n.to} className="flex items-center gap-3 rounded-xl border p-4 text-sm font-medium"><n.icon className="h-5 w-5 text-muted-foreground" /> <span className="flex-1">{n.label}</span><ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" /></Link>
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
          <p className="text-xs text-muted-foreground">{fmtDate(o.createdAt)} · {t("customer.account.other", { count: o.itemsCount })} · {money(o.total)}</p>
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
            {o.status === "ready" ? <>{t("customer.account.pickupCode")}{" "}<b className="font-mono text-foreground">{o.pickupCode}</b> {" "}{t("customer.account.storedUntil", { storageUntil: fmtDay(o.storageUntil!) })}</> : <>{t("customer.account.expected", { estimatedDelivery: fmtDay(o.estimatedDelivery), name: o.pickupPoint.name })}</>}
            {o.fulfillments.length > 1 && t("customer.account.parcelsArrived", { length: o.fulfillments.filter((f) => f.status === "ready").length, length2: o.fulfillments.filter((f) => f.status !== "cancelled").length })}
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
      <h1 className="mb-4 text-2xl font-bold text-ink">{t("customer.account.orders")}</h1>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="max-w-full justify-start overflow-x-auto">
          <TabsTrigger value="active">{t("customer.account.active")}</TabsTrigger>
          <TabsTrigger value="done">{t("customer.account.completed")}</TabsTrigger>
          <TabsTrigger value="cancelled">{t("customer.account.cancelled")}</TabsTrigger>
          <TabsTrigger value="all">{t("customer.account.all")}</TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="mt-4 space-y-3">
        {error && <ErrorState error={error} onRetry={refetch} />}
        {loading && <ListSkeleton rows={3} />}
        {data && !filtered.length && <EmptyState icon={Package} title={t("customer.account.nothingHereYet")} description={t("customer.account.ordersAppearHere")} action={<Button asChild variant="outline"><Link to="/catalog">{t("customer.account.startShopping")}</Link></Button>} />}
        {filtered.map((o) => <OrderCard key={o.id} o={o} />)}
      </div>
    </div>
  );
}

export function ReturnsPage() {
  const { data, loading, error, refetch } = useQuery(() => ordersApi.myReturns(), []);
  return (
    <div>
      <h1 className="mb-1 text-2xl font-bold text-ink">{t("customer.account.returns")}</h1>
      <p className="mb-4 text-sm text-muted-foreground">{t("customer.account.requestReturnWithin14")}</p>
      {error && <ErrorState error={error} onRetry={refetch} />}
      {loading && <ListSkeleton rows={2} />}
      {data && !data.length && <EmptyState icon={RotateCcw} title={t("customer.account.noReturnRequests")} description={t("customer.account.requestReturnOrderPage")} />}
      <div className="space-y-3">
        {data?.map((r) => (
          <Link key={r.id} to={`/account/orders/${r.orderId}`} className="flex gap-3 rounded-2xl border p-4 hover:border-foreground/25">
            <span className="h-16 w-14 shrink-0 overflow-hidden rounded-lg"><ProductImage src={r.item.image} alt="" /></span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{r.number} · {r.orderNumber}</p><ReturnBadge status={r.status} /></div>
              <p className="line-clamp-1 text-sm">{r.item.title}</p>
              <p className="text-xs text-muted-foreground">{reasonText(r.reason)} · {money(r.amount)} · {fmtDate(r.createdAt)}</p>
              {r.decisionNote && <p className="mt-1 text-xs text-muted-foreground">{t("customer.account.pickupPointComment", { decisionNote: r.decisionNote })}</p>}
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
      <h1 className="mb-4 text-2xl font-bold text-ink">{t("customer.account.personalDetails")}</h1>
      <form
        noValidate
        className="space-y-4 rounded-2xl border p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          const v: Record<string, string> = {};
          if (form.name.trim().length < 2) v.name = t("customer.account.enterFirstLastName");
          if (!/^\S+@\S+\.\S+$/.test(form.email)) v.email = t("customer.account.enterValidEmail");
          if (form.phone && !/^[+\d][\d\s()-]{6,}$/.test(form.phone)) v.phone = t("customer.account.enterValidPhoneNumber");
          setErr(v);
          if (Object.keys(v).length) return;
          setSaving(true);
          try { await profileApi.update({ name: form.name, email: form.email, phone: form.phone }); toast.success(t("customer.account.profileUpdated")); } catch (er) { toast.error((er as Error).message); } finally { setSaving(false); }
        }}
      >
        {(["name", "email", "phone"] as const).map((k) => (
          <div key={k} className="space-y-1.5">
            <Label htmlFor={k}>{{ name: t("customer.account.fullName"), email: "Email", phone: t("customer.account.phone") }[k]}</Label>
            <Input id={k} value={form[k]} aria-invalid={!!err[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
            <FieldError>{err[k]}</FieldError>
          </div>
        ))}
        <Button type="submit" loading={saving}>{t("customer.account.saveChanges")}</Button>
      </form>
    </div>
  );
}

export function PickupPointsPage() {
  const { user } = useSession();
  const { data: points, loading } = useQuery(() => catalogApi.pickupPoints(), []);
  if (loading || !points || !user) return <ListSkeleton rows={3} />;
  const saved = user.savedPickupPointIds;
  if (!points.length) return <EmptyState icon={MapPin} title={t("customer.account.noPickupPointsYet")} description={t("customer.account.soonPartnersOpenPickup")} />;
  return (
    <div>
      <h1 className="mb-1 text-2xl font-bold text-ink">{t("customer.account.pickupPoints")}</h1>
      <p className="mb-4 text-sm text-muted-foreground">{t("customer.account.savedPointsShownFirst")}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {points.map((p) => {
          const isSaved = saved.includes(p.id);
          const isDefault = user.defaultPickupPointId === p.id;
          return (
            <div key={p.id} className={cn("rounded-2xl border p-4", isDefault && "border-primary")}>
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold">{p.name}</p>
                {isDefault && <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">{t("customer.account.main")}</span>}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{p.address}, {p.city}</p>
              <p className="text-xs text-muted-foreground">{t("customer.account.storageOther", { value: todayHours(p.hours) ? t("customer.account.today", { todayHours: todayHours(p.hours) }) : t("customer.account.closedToday"), storageDays: p.storageDays })}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {!isDefault && <Button size="sm" variant="outline" onClick={async () => { await profileApi.setPickupPoints(saved.includes(p.id) ? saved : [...saved, p.id], p.id); toast.success(t("customer.account.mainPickupPointChanged")); }}>{t("customer.account.makeMain")}</Button>}
                {isSaved && !isDefault && <Button size="sm" variant="ghost" onClick={() => profileApi.setPickupPoints(saved.filter((x) => x !== p.id))}>{t("customer.account.remove")}</Button>}
                {!isSaved && <Button size="sm" variant="ghost" onClick={() => profileApi.setPickupPoints([...saved, p.id])}>{t("customer.account.save")}</Button>}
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
      <div className="mb-4 flex items-center justify-between"><h1 className="text-2xl font-bold text-ink">{t("customer.account.paymentMethods")}</h1><Button onClick={() => setOpen(true)}>{t("customer.account.addCard")}</Button></div>
      {loading && <ListSkeleton rows={2} />}
      <div className="space-y-2">
        {data?.map((m) => (
          <div key={m.id} className="flex items-center gap-3 rounded-xl border p-4">
            <span className="flex h-10 w-14 items-center justify-center rounded-md bg-muted"><CreditCard className="h-5 w-5" /></span>
            <div className="flex-1"><p className="font-medium">{m.label}</p><p className="text-xs text-muted-foreground">{m.holder} · {m.expiry}{m.isDefault && <span className="text-primary"> {" "}{t("customer.account.default")}</span>}</p></div>
            {!m.isDefault && <Button size="sm" variant="outline" onClick={() => profileApi.setDefaultPaymentMethod(m.id)}>{t("customer.account.makeMain")}</Button>}
            <ConfirmAction trigger={<Button size="icon-sm" variant="ghost" aria-label={t("customer.account.delete", { label: m.label })}><Trash2 /></Button>} title={t("customer.account.deletePaymentMethod")} description={m.label} destructive confirmLabel={t("customer.account.delete2")} onConfirm={async () => { await profileApi.removePaymentMethod(m.id); toast.success(t("customer.account.paymentMethodDeleted")); }} />
          </div>
        ))}
      </div>
      {!loading && !data?.length && <EmptyState icon={CreditCard} title={t("customer.account.noSavedCards")} description={t("customer.account.saveCardCheckoutAdd")} />}
      <p className="mt-4 text-xs text-muted-foreground">{t("customer.account.weOnlyStoreLast")}</p>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t("customer.account.newCard")}</DialogTitle></DialogHeader>
          <form
            noValidate
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const v: Record<string, string> = {};
              const digits = card.number.replace(/\D/g, "");
              if (digits.length < 13 || digits.length > 19) v.number = t("customer.account.enterCardNumber13");
              if (!card.name.trim()) v.name = t("customer.account.enterCardholderName");
              if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(card.expiry)) v.expiry = t("customer.account.formatMmYy");
              setErr(v);
              if (Object.keys(v).length) return;
              setSaving(true);
              try { await profileApi.addCard(card); toast.success(t("customer.account.cardAdded")); setOpen(false); setCard({ number: "", name: "", expiry: "" }); } catch (er) { toast.error((er as Error).message); } finally { setSaving(false); }
            }}
          >
            <div className="space-y-1.5"><Label htmlFor="pn">{t("customer.account.cardNumber")}</Label><Input id="pn" inputMode="numeric" value={card.number} aria-invalid={!!err.number} onChange={(e) => setCard({ ...card, number: e.target.value.replace(/[^\d ]/g, "") })} /><FieldError>{err.number}</FieldError></div>
            <div className="space-y-1.5"><Label htmlFor="pnm">{t("customer.account.cardholderName")}</Label><Input id="pnm" value={card.name} aria-invalid={!!err.name} onChange={(e) => setCard({ ...card, name: e.target.value })} /><FieldError>{err.name}</FieldError></div>
            <div className="space-y-1.5"><Label htmlFor="pex">{t("customer.account.expiryDate")}</Label><Input id="pex" placeholder={t("customer.account.mmYy")} value={card.expiry} aria-invalid={!!err.expiry} onChange={(e) => { let v = e.target.value.replace(/\D/g, "").slice(0, 4); if (v.length > 2) v = v.slice(0, 2) + "/" + v.slice(2); setCard({ ...card, expiry: v }); }} /><FieldError>{err.expiry}</FieldError></div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)}>{t("customer.account.cancel")}</Button><Button type="submit" loading={saving}>{t("customer.account.addCard")}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function SecurityPage() {
  const { data: sessions, loading } = useQuery(() => authApi.sessions(), []);
  const [form, setForm] = useState({ current: "", password: "", confirm: "" });
  const [err, setErr] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const others = sessions?.filter((x) => !x.current).length ?? 0;
  return (
    <div className="max-w-xl space-y-8">
      <section>
        <h1 className="mb-1 text-2xl font-bold text-ink">{t("customer.account.passwordSign")}</h1>
        <p className="mb-4 text-sm text-muted-foreground">{t("customer.account.afterChangePasswordWe")}</p>
        <form
          noValidate
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const v: Record<string, string> = {};
            if (!form.current) v.current = t("customer.account.enterCurrentPassword");
            const pw = passwordProblem(form.password);
            if (pw) v.password = pw;
            if (form.confirm !== form.password) v.confirm = t("customer.account.passwordsDoNotMatch");
            setErr(v);
            if (Object.keys(v).length) return;
            setSaving(true);
            try {
              await authApi.changePassword(form.current, form.password);
              toast.success(t("customer.account.passwordChanged"));
              setForm({ current: "", password: "", confirm: "" });
            } catch (er) {
              setErr({ current: (er as Error).message });
            } finally {
              setSaving(false);
            }
          }}
        >
          <div className="space-y-1.5"><Label htmlFor="cur">{t("customer.account.currentPassword")}</Label><PasswordInput id="cur" autoComplete="current-password" value={form.current} aria-invalid={!!err.current} onChange={(e) => setForm({ ...form, current: e.target.value })} /><FieldError>{err.current}</FieldError></div>
          <div className="space-y-1.5"><Label htmlFor="npw">{t("customer.account.newPassword")}</Label><PasswordInput id="npw" autoComplete="new-password" value={form.password} aria-invalid={!!err.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />{err.password ? <FieldError>{err.password}</FieldError> : <p className="text-xs text-muted-foreground">{PASSWORD_HINT}</p>}</div>
          <div className="space-y-1.5"><Label htmlFor="cpw">{t("customer.account.repeatNewPassword")}</Label><PasswordInput id="cpw" autoComplete="new-password" value={form.confirm} aria-invalid={!!err.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} /><FieldError>{err.confirm}</FieldError></div>
          <Button type="submit" loading={saving}>{t("customer.account.changePassword")}</Button>
        </form>
      </section>
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{t("customer.account.activeSessions")}</h2>
          {others > 0 && (
            <ConfirmAction
              trigger={<Button size="sm" variant="outline">{t("customer.account.signOutOtherDevices")}</Button>}
              title={t("customer.account.endOtherSessions")}
              description={t("customer.account.staySignedOnlyDevice")}
              confirmLabel={t("customer.account.endSessions")}
              onConfirm={async () => { await authApi.revokeOtherSessions(); toast.success(t("customer.account.otherSessionsEnded")); }}
            />
          )}
        </div>
        {loading && <ListSkeleton rows={2} />}
        <ul className="space-y-2">
          {sessions?.map((x) => (
            <li key={x.id} className="flex items-center gap-3 rounded-xl border p-3">
              <MonitorSmartphone className="h-5 w-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{describeAgent(x.userAgent)}</p>
                <p className="text-xs text-muted-foreground">{t("customer.account.lastActive", { lastSeenAt: fmtDate(x.lastSeenAt, true), value: x.ip ? ` · ${x.ip}` : "" })}</p>
              </div>
              {x.current && <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">{t("customer.account.device")}</span>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function describeAgent(ua: string) {
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : t("customer.account.browser");
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} · ${os}` : browser;
}

/** Conversations with stores, support and disputes. */
export function MessagesPage() {
  const [support, setSupport] = useState(false);
  return (
    <>
      <Inbox
        scope="customer"
        basePath="/account/messages"
        title={t("msg.messages")}
        emptyTitle={t("msg.emptyCustomer")}
        emptyText={t("msg.emptyCustomerHint")}
        actions={<Button size="sm" variant="outline" onClick={() => setSupport(true)}><LifeBuoy /> {t("msg.writeSupport")}</Button>}
      />
      {support && <SupportDialog open onOpenChange={setSupport} />}
    </>
  );
}
