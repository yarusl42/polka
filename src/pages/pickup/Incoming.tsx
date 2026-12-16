import { useState } from "react";
import { toast } from "sonner";
import { PackageCheck, Search, Truck } from "lucide-react";
import { ProductImage } from "@/components/ProductArt";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { pickupApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { cn, fmtDate } from "@/lib/utils";
import { t } from "@/i18n";

export default function PickupIncoming() {
  const { data, loading, error, refetch } = useQuery(() => pickupApi.incoming(), []);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const rows = (data ?? []).filter((r) => !q || `${r.number} ${r.trackingNumber} ${r.customerName}`.toLowerCase().includes(q.trim().toLowerCase()));
  const visibleSel = sel.filter((id) => rows.some((r) => r.fulfillmentId === id));

  async function receive(ids: string[]) {
    setBusy(ids.length > 1 ? "many" : ids[0]);
    try {
      const n = await pickupApi.receiveMany(ids);
      toast.success(t("pickup.incoming.parcelsReceivedCustomersAlready", { n }));
      setSel((s) => s.filter((x) => !ids.includes(x)));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-ink">{t("pickup.incoming.incomingDeliveries")}</h1><p className="text-sm text-muted-foreground">{t("pickup.incoming.parcelsThatSellersShipped")}</p></div>
        <Button size="lg" className="bg-[#0E3B36] hover:bg-[#0B302C]" disabled={!visibleSel.length} loading={busy === "many"} onClick={() => receive(visibleSel)}><PackageCheck /> {" "}{t("pickup.incoming.receiveSelected", { length: visibleSel.length })}</Button>
      </div>
      <div className="relative mb-3">
        <Search className="absolute start-4 top-1/2 h-6 w-6 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("pickup.incoming.orderTrackingNumber")} className="h-14 rounded-xl ps-14 text-lg" aria-label={t("pickup.incoming.searchIncomingParcels")} autoFocus />
      </div>
      {error && <ErrorState error={error} onRetry={refetch} />}
      {loading && <ListSkeleton rows={4} />}
      {data && !rows.length && <EmptyState icon={Truck} title={q ? t("pickup.incoming.parcelNotFound") : t("pickup.incoming.noParcelsTransit")} description={q ? t("pickup.incoming.checkNumberTryAgain") : t("pickup.incoming.parcelsAppearHereSoon")} className="bg-background" />}
      {rows.length > 0 && (
        <div className="space-y-2">
          <label className="flex items-center gap-3 px-2 py-1 text-sm font-medium">
            <Checkbox checked={rows.every((r) => sel.includes(r.fulfillmentId)) ? true : visibleSel.length ? "indeterminate" : false} onCheckedChange={(v) => setSel(v ? rows.map((r) => r.fulfillmentId) : [])} /> {" "}{t("pickup.incoming.selectAll", { length: rows.length })}</label>
          {rows.map((r) => {
            const checked = sel.includes(r.fulfillmentId);
            return (
              <div key={r.fulfillmentId} className={cn("flex flex-wrap items-center gap-4 rounded-2xl border-2 bg-background p-4", checked ? "border-[#0E3B36]" : "border-transparent")}>
                <Checkbox className="h-6 w-6" aria-label={t("pickup.incoming.select", { number: r.number })} checked={checked} onCheckedChange={(v) => setSel((s) => (v ? [...s, r.fulfillmentId] : s.filter((x) => x !== r.fulfillmentId)))} />
                <div className="min-w-[180px] flex-1">
                  <p className="text-lg font-bold">{r.number}</p>
                  <p className="text-sm text-muted-foreground">{t("pickup.incoming.trackingNumber", { trackingNumber: r.trackingNumber, sellerName: r.sellerName })}</p>
                  <p className="text-sm text-muted-foreground">{t("pickup.incoming.shipped", { customerName: r.customerName, shippedAt: fmtDate(r.shippedAt, true), value: r.parcelsInOrder > 1 && t("pickup.incoming.n1Parcels", { parcelsInOrder: r.parcelsInOrder }) })}</p>
                </div>
                <div className="flex gap-1.5">{r.items.slice(0, 4).map((i, k) => <span key={k} className="h-14 w-14 overflow-hidden rounded-lg" title={`${i.title} ×${i.qty}`}><ProductImage src={i.image} alt={i.title} /></span>)}</div>
                <span className="text-sm text-muted-foreground">{t("pickup.incoming.pcs", { itemsCount: r.itemsCount })}</span>
                <Button size="lg" className="h-14 min-w-[150px] bg-[#0E3B36] text-base hover:bg-[#0B302C]" loading={busy === r.fulfillmentId} disabled={!!busy} onClick={() => receive([r.fulfillmentId])}><PackageCheck className="!size-5" /> {" "}{t("pickup.incoming.receive")}</Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
