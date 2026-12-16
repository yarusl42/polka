import { useState } from "react";
import { toast } from "sonner";
import { Check, RotateCcw, Search, X, Banknote } from "lucide-react";
import { ProductImage } from "@/components/ProductArt";
import { EmptyState, ErrorState, FieldError, ListSkeleton, ReturnBadge } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ordersApi, pickupApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { cn, fmtDate, money } from "@/lib/utils";

type Row = NonNullable<Awaited<ReturnType<typeof pickupApi.returns>>>[number];
const TABS = [
  { key: "inspect", label: "На проверку", match: (r: Row) => r.status === "requested" },
  { key: "refund", label: "Ждут возврата денег", match: (r: Row) => r.status === "accepted" },
  { key: "closed", label: "Закрытые", match: (r: Row) => r.status === "refunded" || r.status === "rejected" },
];

export default function PickupReturns() {
  const { data, loading, error, refetch } = useQuery(() => pickupApi.returns(), []);
  const [tab, setTab] = useState("inspect");
  const [q, setQ] = useState("");
  const [decision, setDecision] = useState<{ row: Row; kind: "accept" | "reject" } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const t = TABS.find((x) => x.key === tab)!;
  const rows = (data ?? []).filter((r) => t.match(r) && (!q || `${r.number} ${r.orderNumber} ${r.customerName}`.toLowerCase().includes(q.toLowerCase())));

  async function refund(r: Row) {
    setBusy(r.id);
    try { await ordersApi.processReturn(r.id, "refund", ""); toast.success(`${money(r.amount)} возвращено на ${r.paymentMethod}`); } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink">Возвраты</h1>
      <p className="mb-4 text-sm text-muted-foreground">Проверьте товар вместе с покупателем, затем примите или отклоните возврат. За принятый товар деньги вернутся на исходный способ оплаты.</p>
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="flex gap-1 rounded-xl bg-background p-1">
          {TABS.map((x) => (
            <button key={x.key} onClick={() => setTab(x.key)} className={cn("flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium", tab === x.key ? "bg-[#0E3B36] text-white" : "text-muted-foreground hover:bg-muted")}>
              {x.label} <span className="rounded-full bg-black/10 px-1.5 text-xs">{(data ?? []).filter(x.match).length}</span>
            </button>
          ))}
        </div>
        <div className="relative min-w-[240px] flex-1">
          <Search className="absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Номер возврата или заказа, покупатель" className="h-12 pl-11 text-base" aria-label="Поиск возвратов" />
        </div>
      </div>
      {error && <ErrorState error={error} onRetry={refetch} />}
      {loading && <ListSkeleton rows={3} />}
      {data && !rows.length && <EmptyState icon={RotateCcw} title="Здесь пусто" description={tab === "inspect" ? "Здесь появятся новые заявки на возврат в этот пункт." : undefined} className="bg-background" />}
      <div className="space-y-3">
        {rows.map((r) => (
          <article key={r.id} className="rounded-2xl bg-background p-5">
            <div className="flex flex-wrap items-start gap-4">
              <span className="h-24 w-24 shrink-0 overflow-hidden rounded-xl"><ProductImage src={r.item.image} alt="" /></span>
              <div className="min-w-[220px] flex-1">
                <div className="flex flex-wrap items-center gap-2"><p className="text-lg font-bold">{r.number}</p><ReturnBadge status={r.status} /></div>
                <p className="font-medium">{r.item.title}</p>
                <p className="text-sm text-muted-foreground">{r.item.variantLabel || "Стандарт"} · {r.qty} шт. · {money(r.amount)} · продавец {r.sellerName}</p>
                <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                  <div><dt className="inline text-muted-foreground">Покупатель: </dt><dd className="inline font-medium">{r.customerName}</dd> <span className="text-muted-foreground">{r.customerPhone}</span></div>
                  <div><dt className="inline text-muted-foreground">Исходный заказ: </dt><dd className="inline font-medium">{r.orderNumber}</dd>{r.orderCollectedAt && <span className="text-muted-foreground"> · получен {fmtDate(r.orderCollectedAt)}</span>}</div>
                  <div><dt className="inline text-muted-foreground">Причина: </dt><dd className="inline font-medium">{r.reason}</dd></div>
                  <div><dt className="inline text-muted-foreground">Заявка: </dt><dd className="inline">{fmtDate(r.createdAt, true)}</dd></div>
                </dl>
                {r.comment && <p className="mt-2 rounded-lg bg-muted px-3 py-2 text-sm">“{r.comment}”</p>}
                {r.decisionNote && <p className="mt-2 text-sm text-muted-foreground">Комментарий проверки: {r.decisionNote}</p>}
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto">
                {r.status === "requested" && (
                  <>
                    <Button size="lg" className="h-14 bg-emerald-600 text-base hover:bg-emerald-700" onClick={() => setDecision({ row: r, kind: "accept" })}><Check /> Принять</Button>
                    <Button size="lg" variant="outline" className="h-14 text-base text-destructive hover:text-destructive" onClick={() => setDecision({ row: r, kind: "reject" })}><X /> Отклонить</Button>
                  </>
                )}
                {r.status === "accepted" && <Button size="lg" className="h-14 bg-[#0E3B36] text-base hover:bg-[#0B302C]" loading={busy === r.id} onClick={() => refund(r)}><Banknote /> Вернуть {money(r.amount)}</Button>}
              </div>
            </div>
          </article>
        ))}
      </div>
      <DecisionDialog decision={decision} onClose={() => setDecision(null)} />
    </div>
  );
}

function DecisionDialog({ decision, onClose }: { decision: { row: Row; kind: "accept" | "reject" } | null; onClose: () => void }) {
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const close = () => { setNote(""); setErr(""); onClose(); };
  const accept = decision?.kind === "accept";
  return (
    <Dialog open={!!decision} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{accept ? "Принять возвращённый товар?" : "Отклонить возврат?"}</DialogTitle>
          <DialogDescription>{decision?.row.number} · {decision?.row.item.title}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="note">{accept ? "Комментарий проверки (необязательно)" : "Причина отказа"}</Label>
          <Textarea id="note" value={note} onChange={(e) => { setNote(e.target.value); setErr(""); }} placeholder={accept ? "Например: оригинальная упаковка, без следов использования" : "Например: есть следы носки, бирки сняты"} aria-invalid={!!err} />
          <FieldError>{err}</FieldError>
          {!accept && <div className="flex flex-wrap gap-1.5 pt-1">{["Следы использования", "Нет бирок или упаковки", "Не тот товар из заказа", "Истёк срок возврата"].map((s) => <button key={s} type="button" onClick={() => setNote(s)} className="rounded-full border px-2.5 py-1 text-xs hover:bg-muted">{s}</button>)}</div>}
        </div>
        {accept && <p className="rounded-lg bg-muted px-3 py-2 text-sm">После приёма верните <b>{money(decision!.row.amount)}</b> на {decision!.row.paymentMethod}. Товар вернётся на склад продавца.</p>}
        <DialogFooter>
          <Button variant="outline" onClick={close}>Отмена</Button>
          <Button
            loading={busy}
            className={accept ? "bg-emerald-600 hover:bg-emerald-700" : "bg-destructive hover:bg-destructive/90"}
            onClick={async () => {
              if (!accept && !note.trim()) return setErr("Чтобы отклонить возврат, укажите причину");
              setBusy(true);
              try {
                await ordersApi.processReturn(decision!.row.id, decision!.kind, note);
                toast.success(accept ? "Возврат принят. Теперь верните деньги." : "Возврат отклонён. Покупатель получил уведомление.");
                close();
              } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
            }}
          >
            {accept ? "Принять возврат" : "Отклонить возврат"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
