import { useRef, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, AlertTriangle, PackageSearch, User, Delete } from "lucide-react";
import { ProductImage } from "@/components/ProductArt";
import { ConfirmAction, StatusBadge } from "@/components/common";
import { Button } from "@/components/ui/button";
import { ordersApi, pickupApi, type OrderView } from "@/lib/api";
import { cn, fmtDate, money } from "@/lib/utils";

export default function PickupIssue() {
  const [code, setCode] = useState("");
  const [order, setOrder] = useState<OrderView | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function lookup(value = code) {
    if (!/^\d{6}$/.test(value)) return setErr("Введите все шесть цифр кода получения");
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
        <h1 className="text-xl font-bold text-ink">Выдача заказа</h1>
        <p className="text-sm text-muted-foreground">Попросите покупателя назвать код из приложения.</p>
        <form onSubmit={(e) => { e.preventDefault(); lookup(); }} className="mt-4">
          <label htmlFor="code" className="sr-only">Код получения</label>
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
            <button type="button" onClick={reset} className="h-16 rounded-xl text-sm font-medium text-muted-foreground hover:bg-muted">Очистить</button>
            <button type="button" onClick={() => press("0")} className="h-16 rounded-xl bg-muted text-2xl font-semibold hover:bg-muted/70">0</button>
            <button type="button" aria-label="Стереть цифру" onClick={() => setCode(code.slice(0, -1))} className="flex h-16 items-center justify-center rounded-xl hover:bg-muted"><Delete className="h-6 w-6" /></button>
          </div>
          <Button type="submit" size="xl" className="mt-3 w-full bg-[#0E3B36] hover:bg-[#0B302C]" loading={busy}><PackageSearch /> Найти заказ</Button>
        </form>
      </section>

      <section className="min-h-[300px] rounded-2xl bg-background p-5">
        {done && (
          <div className="flex h-full flex-col items-center justify-center gap-4 py-10 text-center">
            <CheckCircle2 className="h-20 w-20 text-emerald-600" />
            <div><p className="text-2xl font-bold">Заказ {done} выдан</p><p className="text-muted-foreground">Статус обновлён для покупателя и продавца.</p></div>
            <Button size="xl" onClick={reset}>Следующий покупатель</Button>
          </div>
        )}
        {!done && !order && (
          <div className="flex h-full flex-col items-center justify-center gap-3 py-10 text-center text-muted-foreground">
            <PackageSearch className="h-14 w-14" />
            <p>Здесь появятся данные заказа после ввода кода.</p>
          </div>
        )}
        {!done && order && (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm text-muted-foreground">Заказ</p>
                <p className="text-3xl font-bold text-ink">{order.number}</p>
              </div>
              <StatusBadge status={order.status} className="px-3 py-1 text-sm" />
            </div>
            <div className="mt-4 flex items-center gap-3 rounded-xl bg-muted p-4">
              <User className="h-8 w-8 text-muted-foreground" />
              <div><p className="text-lg font-semibold">{order.customer.name}</p><p className="text-sm text-muted-foreground">{order.customer.phone} · оплачено {money(order.total)}</p></div>
            </div>
            {order.status === "collected" || order.collectedAt ? (
              <div className="mt-4 flex items-start gap-3 rounded-xl bg-amber-50 p-4 text-amber-900"><AlertTriangle className="h-6 w-6 shrink-0" /><div><p className="font-semibold">Уже выдан</p><p className="text-sm">Этот заказ выдан {fmtDate(order.collectedAt!, true)}. Не выдавайте его повторно.</p></div></div>
            ) : order.status !== "ready" ? (
              <div className="mt-4 flex items-start gap-3 rounded-xl bg-amber-50 p-4 text-amber-900"><AlertTriangle className="h-6 w-6 shrink-0" /><div><p className="font-semibold">Не готов к выдаче</p><p className="text-sm">{parcels.length > 1 ? `Прибыло посылок: ${arrived} из ${parcels.length}.` : "Посылка ещё не прибыла в этот пункт."} Попросите покупателя дождаться уведомления.</p></div></div>
            ) : order.overdue ? (
              <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">Срок хранения истёк. Сегодня заказ ещё можно выдать.</p>
            ) : null}
            <ul className="mt-4 divide-y rounded-xl border">
              {order.items.map((i) => (
                <li key={i.id} className="flex items-center gap-4 p-3">
                  <span className="h-16 w-16 shrink-0 overflow-hidden rounded-lg"><ProductImage src={i.image} alt="" /></span>
                  <div className="min-w-0 flex-1"><p className="font-medium">{i.title}</p><p className="text-sm text-muted-foreground">{i.variantLabel || "Стандарт"}</p></div>
                  <span className="text-lg font-bold">×{i.qty}</span>
                </li>
              ))}
            </ul>
            <div className="mt-5 flex flex-wrap gap-2">
              {canIssue && (
                <ConfirmAction
                  trigger={<Button size="xl" className="flex-1 bg-emerald-600 hover:bg-emerald-700"><CheckCircle2 /> Подтвердить выдачу</Button>}
                  title={`Выдать заказ ${order.number}?`}
                  description={`${order.itemsCount} шт. для ${order.customer.name}. Убедитесь, что код совпадает с кодом в телефоне покупателя.`}
                  confirmLabel="Подтвердить выдачу"
                  onConfirm={async () => {
                    try {
                      const n = await ordersApi.collect(order.id);
                      setDone(n);
                      setOrder(null);
                      setCode("");
                      toast.success(`Заказ ${n} выдан`);
                    } catch (e) {
                      toast.error((e as Error).message);
                    }
                  }}
                />
              )}
              {canIssue && (
                <ConfirmAction
                  trigger={<Button size="xl" variant="outline">Покупатель отказался</Button>}
                  title="Записать отменённую выдачу?"
                  description="Заказ останется на хранении, а попытка выдачи попадёт в историю операций."
                  confirmLabel="Записать"
                  onConfirm={async () => { await pickupApi.logCancelledOperation(order.id, "Покупатель отказался на стойке"); toast.success("Записано в историю"); reset(); }}
                />
              )}
              <Button size="xl" variant="ghost" onClick={reset}>Новый поиск</Button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
