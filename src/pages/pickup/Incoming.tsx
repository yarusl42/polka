import { useState } from "react";
import { toast } from "sonner";
import { PackageCheck, Search, Truck } from "lucide-react";
import { ProductImage } from "@/components/ProductArt";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ordersApi, pickupApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { cn, fmtDate } from "@/lib/utils";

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
      const n = ids.length === 1 ? (await ordersApi.fulfillmentAction(ids[0], "receive"), 1) : await ordersApi.receiveMany(ids);
      toast.success(`Принято посылок: ${n}. Покупатели уже видят коды получения.`);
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
        <div><h1 className="text-2xl font-bold text-ink">Входящие поставки</h1><p className="text-sm text-muted-foreground">Посылки, которые продавцы отправили в этот пункт. Отсканируйте или найдите посылку и подтвердите приём.</p></div>
        <Button size="lg" className="bg-[#0E3B36] hover:bg-[#0B302C]" disabled={!visibleSel.length} loading={busy === "many"} onClick={() => receive(visibleSel)}><PackageCheck /> Принять выбранные ({visibleSel.length})</Button>
      </div>
      <div className="relative mb-3">
        <Search className="absolute left-4 top-1/2 h-6 w-6 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Номер заказа или трек-номер" className="h-14 rounded-xl pl-14 text-lg" aria-label="Поиск входящих посылок" autoFocus />
      </div>
      {error && <ErrorState error={error} onRetry={refetch} />}
      {loading && <ListSkeleton rows={4} />}
      {data && !rows.length && <EmptyState icon={Truck} title={q ? "Посылка не найдена" : "Посылок в пути нет"} description={q ? "Проверьте номер и попробуйте ещё раз." : "Посылки появятся здесь, как только продавец отправит их в этот пункт."} className="bg-background" />}
      {rows.length > 0 && (
        <div className="space-y-2">
          <label className="flex items-center gap-3 px-2 py-1 text-sm font-medium">
            <Checkbox checked={rows.every((r) => sel.includes(r.fulfillmentId)) ? true : visibleSel.length ? "indeterminate" : false} onCheckedChange={(v) => setSel(v ? rows.map((r) => r.fulfillmentId) : [])} /> Выбрать все ({rows.length})
          </label>
          {rows.map((r) => {
            const checked = sel.includes(r.fulfillmentId);
            return (
              <div key={r.fulfillmentId} className={cn("flex flex-wrap items-center gap-4 rounded-2xl border-2 bg-background p-4", checked ? "border-[#0E3B36]" : "border-transparent")}>
                <Checkbox className="h-6 w-6" aria-label={`Выбрать ${r.number}`} checked={checked} onCheckedChange={(v) => setSel((s) => (v ? [...s, r.fulfillmentId] : s.filter((x) => x !== r.fulfillmentId)))} />
                <div className="min-w-[180px] flex-1">
                  <p className="text-lg font-bold">{r.number}</p>
                  <p className="text-sm text-muted-foreground">Трек-номер {r.trackingNumber} · от {r.sellerName}</p>
                  <p className="text-sm text-muted-foreground">Для: {r.customerName} · отправлено {fmtDate(r.shippedAt, true)}{r.parcelsInOrder > 1 && ` · 1 из ${r.parcelsInOrder} посылок`}</p>
                </div>
                <div className="flex gap-1.5">{r.items.slice(0, 4).map((i, k) => <span key={k} className="h-14 w-14 overflow-hidden rounded-lg" title={`${i.title} ×${i.qty}`}><ProductImage src={i.image} alt={i.title} /></span>)}</div>
                <span className="text-sm text-muted-foreground">{r.itemsCount} шт.</span>
                <Button size="lg" className="h-14 min-w-[150px] bg-[#0E3B36] text-base hover:bg-[#0B302C]" loading={busy === r.fulfillmentId} disabled={!!busy} onClick={() => receive([r.fulfillmentId])}><PackageCheck className="!size-5" /> Принять</Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
