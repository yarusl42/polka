import { useState } from "react";
import { toast } from "sonner";
import { Check, RotateCcw, Search, X, Banknote } from "lucide-react";
import { ProductImage } from "@/components/ProductArt";
import { EmptyState, ErrorState, FieldError, ListSkeleton, ReturnBadge } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { pickupApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { cn, fmtDate, money } from "@/lib/utils";
import { reasonText } from "@/lib/messages";
import { t } from "@/i18n";

type Row = NonNullable<Awaited<ReturnType<typeof pickupApi.returns>>>[number];
const TABS = [
  { key: "inspect", label: t("pickup.returns.inspect"), match: (r: Row) => r.status === "requested" },
  { key: "refund", label: t("pickup.returns.awaitingRefund"), match: (r: Row) => r.status === "accepted" },
  { key: "closed", label: t("pickup.returns.closed"), match: (r: Row) => r.status === "refunded" || r.status === "rejected" },
];

export default function PickupReturns() {
  const { data, loading, error, refetch } = useQuery(() => pickupApi.returns(), []);
  const [tab, setTab] = useState("inspect");
  const [q, setQ] = useState("");
  const [decision, setDecision] = useState<{ row: Row; kind: "accept" | "reject" } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const activeTab = TABS.find((x) => x.key === tab)!;
  const rows = (data ?? []).filter((r) => activeTab.match(r) && (!q || `${r.number} ${r.orderNumber} ${r.customerName}`.toLowerCase().includes(q.toLowerCase())));

  async function refund(r: Row) {
    setBusy(r.id);
    try { await pickupApi.processReturn(r.id, "refund", ""); toast.success(t("pickup.returns.refunded", { amount: money(r.amount), paymentMethod: r.paymentMethod })); } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink">{t("pickup.returns.returns")}</h1>
      <p className="mb-4 text-sm text-muted-foreground">{t("pickup.returns.inspectItemTogetherCustomer")}</p>
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="flex gap-1 rounded-xl bg-background p-1">
          {TABS.map((x) => (
            <button key={x.key} onClick={() => setTab(x.key)} className={cn("flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium", tab === x.key ? "bg-[#0E3B36] text-white" : "text-muted-foreground hover:bg-muted")}>
              {x.label} <span className="rounded-full bg-black/10 px-1.5 text-xs">{(data ?? []).filter(x.match).length}</span>
            </button>
          ))}
        </div>
        <div className="relative min-w-[240px] flex-1">
          <Search className="absolute start-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("pickup.returns.returnOrderNumberCustomer")} className="h-12 ps-11 text-base" aria-label={t("pickup.returns.searchReturns")} />
        </div>
      </div>
      {error && <ErrorState error={error} onRetry={refetch} />}
      {loading && <ListSkeleton rows={3} />}
      {data && !rows.length && <EmptyState icon={RotateCcw} title={t("pickup.returns.nothingHere")} description={tab === "inspect" ? t("pickup.returns.newReturnRequestsPoint") : undefined} className="bg-background" />}
      <div className="space-y-3">
        {rows.map((r) => (
          <article key={r.id} className="rounded-2xl bg-background p-5">
            <div className="flex flex-wrap items-start gap-4">
              <span className="h-24 w-24 shrink-0 overflow-hidden rounded-xl"><ProductImage src={r.item.image} alt="" /></span>
              <div className="min-w-[220px] flex-1">
                <div className="flex flex-wrap items-center gap-2"><p className="text-lg font-bold">{r.number}</p><ReturnBadge status={r.status} /></div>
                <p className="font-medium">{r.item.title}</p>
                <p className="text-sm text-muted-foreground">{t("pickup.returns.pcsSeller", { value: r.item.variantLabel || t("pickup.returns.standard"), qty: r.qty, amount: money(r.amount), sellerName: r.sellerName })}</p>
                <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                  <div><dt className="inline text-muted-foreground">{t("pickup.returns.customer")}{" "}</dt><dd className="inline font-medium">{r.customerName}</dd> <span className="text-muted-foreground">{r.customerPhone}</span></div>
                  <div><dt className="inline text-muted-foreground">{t("pickup.returns.originalOrder")}{" "}</dt><dd className="inline font-medium">{r.orderNumber}</dd>{r.orderCollectedAt && <span className="text-muted-foreground"> {" "}{t("pickup.returns.collected", { orderCollectedAt: fmtDate(r.orderCollectedAt) })}</span>}</div>
                  <div><dt className="inline text-muted-foreground">{t("pickup.returns.reason")}{" "}</dt><dd className="inline font-medium">{reasonText(r.reason)}</dd></div>
                  <div><dt className="inline text-muted-foreground">{t("pickup.returns.request")}{" "}</dt><dd className="inline">{fmtDate(r.createdAt, true)}</dd></div>
                </dl>
                {r.comment && <p className="mt-2 rounded-lg bg-muted px-3 py-2 text-sm">“{r.comment}”</p>}
                {r.decisionNote && <p className="mt-2 text-sm text-muted-foreground">{t("pickup.returns.inspectionComment", { decisionNote: r.decisionNote })}</p>}
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto">
                {r.status === "requested" && (
                  <>
                    <Button size="lg" className="h-14 bg-emerald-600 text-base hover:bg-emerald-700" onClick={() => setDecision({ row: r, kind: "accept" })}><Check /> {" "}{t("pickup.returns.receive")}</Button>
                    <Button size="lg" variant="outline" className="h-14 text-base text-destructive hover:text-destructive" onClick={() => setDecision({ row: r, kind: "reject" })}><X /> {" "}{t("pickup.returns.reject")}</Button>
                  </>
                )}
                {r.status === "accepted" && <Button size="lg" className="h-14 bg-[#0E3B36] text-base hover:bg-[#0B302C]" loading={busy === r.id} onClick={() => refund(r)}><Banknote /> {" "}{t("pickup.returns.refund", { amount: money(r.amount) })}</Button>}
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
          <DialogTitle>{accept ? t("pickup.returns.acceptReturnedItem") : t("pickup.returns.rejectReturn")}</DialogTitle>
          <DialogDescription>{decision?.row.number} · {decision?.row.item.title}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="note">{accept ? t("pickup.returns.inspectionCommentOptional") : t("pickup.returns.rejectionReason")}</Label>
          <Textarea id="note" value={note} onChange={(e) => { setNote(e.target.value); setErr(""); }} placeholder={accept ? t("pickup.returns.exampleOriginalPackagingNo") : t("pickup.returns.exampleSignsWearTags")} aria-invalid={!!err} />
          <FieldError>{err}</FieldError>
          {!accept && <div className="flex flex-wrap gap-1.5 pt-1">{[t("pickup.returns.signsUse"), t("pickup.returns.noTagsPackaging"), t("pickup.returns.notItemOrder"), t("pickup.returns.returnPeriodExpired")].map((s) => <button key={s} type="button" onClick={() => setNote(s)} className="rounded-full border px-2.5 py-1 text-xs hover:bg-muted">{s}</button>)}</div>}
        </div>
        {accept && <p className="rounded-lg bg-muted px-3 py-2 text-sm">{t("pickup.returns.afterAcceptingRefund")}{" "}<b>{money(decision!.row.amount)}</b> {" "}{t("pickup.returns.itemGoesBackSeller", { paymentMethod: decision!.row.paymentMethod })}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={close}>{t("pickup.returns.cancel")}</Button>
          <Button
            loading={busy}
            className={accept ? "bg-emerald-600 hover:bg-emerald-700" : "bg-destructive hover:bg-destructive/90"}
            onClick={async () => {
              if (!accept && !note.trim()) return setErr(t("pickup.returns.enterReasonRejectReturn"));
              setBusy(true);
              try {
                await pickupApi.processReturn(decision!.row.id, decision!.kind, note);
                toast.success(accept ? t("pickup.returns.returnAcceptedNowRefund") : t("pickup.returns.returnRejectedCustomerHas"));
                close();
              } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
            }}
          >
            {accept ? t("pickup.returns.acceptReturn") : t("pickup.returns.rejectReturn2")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
