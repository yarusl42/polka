import { useRef, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, AlertTriangle, PackageSearch, User, Delete } from "lucide-react";
import { ProductImage } from "@/components/ProductArt";
import { ConfirmAction, StatusBadge } from "@/components/common";
import { Button } from "@/components/ui/button";
import { pickupApi, type OrderView } from "@/lib/api";
import { cn, fmtDate, money } from "@/lib/utils";
import { t } from "@/i18n";

export default function PickupIssue() {
  const [code, setCode] = useState("");
  const [order, setOrder] = useState<OrderView | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function lookup(value = code) {
    if (!/^\d{6}$/.test(value)) return setErr(t("pickup.issue.enterAllSixDigits"));
    setBusy(true);
    setErr("");
    setDone(null);
    try {
      setOrder(await pickupApi.lookup(value));
    } catch (e) {
      setOrder(null);
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function reset() {
    setCode(""); setOrder(null); setErr(""); setDone(null);
    setTimeout(() => inputRef.current?.focus(), 0);
  }
  const press = (d: string) => {
    if (code.length >= 6) return;
    const next = code + d;
    setCode(next);
    setErr("");
    if (next.length === 6) lookup(next);
  };

  const parcels = order?.fulfillments.filter((f) => f.status !== "cancelled") ?? [];
  const arrived = parcels.filter((f) => f.status === "ready").length;
  const canIssue = order?.status === "ready";

  return (
    <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
      <section className="rounded-2xl bg-background p-5">
        <h1 className="text-xl font-bold text-ink">{t("pickup.issue.handOverOrder")}</h1>
        <p className="text-sm text-muted-foreground">{t("pickup.issue.askCustomerReadCode")}</p>
        <form onSubmit={(e) => { e.preventDefault(); lookup(); }} className="mt-4">
          <label htmlFor="code" className="sr-only">{t("pickup.issue.pickupCode")}</label>
          <input
            ref={inputRef}
            id="code"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            value={code}
            onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 6); setCode(v); setErr(""); if (v.length === 6) lookup(v); }}
            placeholder="••••••"
            className={cn("h-20 w-full rounded-xl border-2 bg-muted/40 text-center font-mono text-5xl font-bold tracking-[0.3em] outline-none focus:border-[#0E3B36]", err && "border-destructive")}
            aria-invalid={!!err}
            aria-describedby="code-err"
          />
          <p id="code-err" role="alert" className="mt-2 min-h-5 text-sm font-medium text-destructive">{err}</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => <button type="button" key={d} onClick={() => press(d)} className="h-16 rounded-xl bg-muted text-2xl font-semibold hover:bg-muted/70 active:bg-[#0E3B36] active:text-white">{d}</button>)}
            <button type="button" onClick={reset} className="h-16 rounded-xl text-sm font-medium text-muted-foreground hover:bg-muted">{t("pickup.issue.clear")}</button>
            <button type="button" onClick={() => press("0")} className="h-16 rounded-xl bg-muted text-2xl font-semibold hover:bg-muted/70">0</button>
            <button type="button" aria-label={t("pickup.issue.deleteDigit")} onClick={() => setCode(code.slice(0, -1))} className="flex h-16 items-center justify-center rounded-xl hover:bg-muted"><Delete className="h-6 w-6" /></button>
          </div>
          <Button type="submit" size="xl" className="mt-3 w-full bg-[#0E3B36] hover:bg-[#0B302C]" loading={busy}><PackageSearch /> {" "}{t("pickup.issue.findOrder")}</Button>
        </form>
      </section>

      <section className="min-h-[300px] rounded-2xl bg-background p-5">
        {done && (
          <div className="flex h-full flex-col items-center justify-center gap-4 py-10 text-center">
            <CheckCircle2 className="h-20 w-20 text-emerald-600" />
            <div><p className="text-2xl font-bold">{t("pickup.issue.orderHandedOver", { done })}</p><p className="text-muted-foreground">{t("pickup.issue.statusUpdatedCustomerSeller")}</p></div>
            <Button size="xl" onClick={reset}>{t("pickup.issue.nextCustomer")}</Button>
          </div>
        )}
        {!done && !order && (
          <div className="flex h-full flex-col items-center justify-center gap-3 py-10 text-center text-muted-foreground">
            <PackageSearch className="h-14 w-14" />
            <p>{t("pickup.issue.orderDetailsAppearHere")}</p>
          </div>
        )}
        {!done && order && (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm text-muted-foreground">{t("pickup.issue.order")}</p>
                <p className="text-3xl font-bold text-ink">{order.number}</p>
              </div>
              <StatusBadge status={order.status} className="px-3 py-1 text-sm" />
            </div>
            <div className="mt-4 flex items-center gap-3 rounded-xl bg-muted p-4">
              <User className="h-8 w-8 text-muted-foreground" />
              <div><p className="text-lg font-semibold">{order.customer.name}</p><p className="text-sm text-muted-foreground">{t("pickup.issue.paid", { phone: order.customer.phone, total: money(order.total) })}</p></div>
            </div>
            {order.status === "collected" || order.collectedAt ? (
              <div className="mt-4 flex items-start gap-3 rounded-xl bg-amber-50 p-4 text-amber-900"><AlertTriangle className="h-6 w-6 shrink-0" /><div><p className="font-semibold">{t("pickup.issue.alreadyHandedOver")}</p><p className="text-sm">{t("pickup.issue.orderWasHandedOver", { collectedAt: fmtDate(order.collectedAt!, true) })}</p></div></div>
            ) : order.status !== "ready" ? (
              <div className="mt-4 flex items-start gap-3 rounded-xl bg-amber-50 p-4 text-amber-900"><AlertTriangle className="h-6 w-6 shrink-0" /><div><p className="font-semibold">{t("pickup.issue.notReadyPickup")}</p><p className="text-sm">{t("pickup.issue.askCustomerWaitNotification", { value: parcels.length > 1 ? t("pickup.issue.parcelsArrived", { arrived, length: parcels.length }) : t("pickup.issue.parcelHasNotArrived") })}</p></div></div>
            ) : order.overdue ? (
              <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{t("pickup.issue.storagePeriodHasExpired")}</p>
            ) : null}
            <ul className="mt-4 divide-y rounded-xl border">
              {order.items.map((i) => (
                <li key={i.id} className="flex items-center gap-4 p-3">
                  <span className="h-16 w-16 shrink-0 overflow-hidden rounded-lg"><ProductImage src={i.image} alt="" /></span>
                  <div className="min-w-0 flex-1"><p className="font-medium">{i.title}</p><p className="text-sm text-muted-foreground">{i.variantLabel || t("pickup.issue.standard")}</p></div>
                  <span className="text-lg font-bold">×{i.qty}</span>
                </li>
              ))}
            </ul>
            <div className="mt-5 flex flex-wrap gap-2">
              {canIssue && (
                <ConfirmAction
                  trigger={<Button size="xl" className="flex-1 bg-emerald-600 hover:bg-emerald-700"><CheckCircle2 /> {" "}{t("pickup.issue.confirmHandover")}</Button>}
                  title={t("pickup.issue.handOverOrder2", { number: order.number })}
                  description={t("pickup.issue.pcsMakeSureCode", { itemsCount: order.itemsCount, name: order.customer.name })}
                  confirmLabel={t("pickup.issue.confirmHandover")}
                  onConfirm={async () => {
                    try {
                      const n = await pickupApi.collect(order.id);
                      setDone(n);
                      setOrder(null);
                      setCode("");
                      toast.success(t("pickup.issue.orderHandedOver2", { n }));
                    } catch (e) {
                      toast.error((e as Error).message);
                    }
                  }}
                />
              )}
              {canIssue && (
                <ConfirmAction
                  trigger={<Button size="xl" variant="outline">{t("pickup.issue.customerRefused")}</Button>}
                  title={t("pickup.issue.recordCancelledHandover")}
                  description={t("pickup.issue.orderStaysStorageHandover")}
                  confirmLabel={t("pickup.issue.record")}
                  onConfirm={async () => { await pickupApi.logCancelledOperation(order.id, t("pickup.issue.customerRefusedCounter")); toast.success(t("pickup.issue.recordedHistory")); reset(); }}
                />
              )}
              <Button size="xl" variant="ghost" onClick={reset}>{t("pickup.issue.newSearch")}</Button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
