import { useState } from "react";
import { Link } from "react-router-dom";
import { Boxes, Search } from "lucide-react";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/common";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { pickupApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { fmtDate, fmtDay } from "@/lib/utils";
import { t } from "@/i18n";

export default function PickupStorage() {
  const { data, loading, error, refetch } = useQuery(() => pickupApi.awaiting(), []);
  const [q, setQ] = useState("");
  const rows = (data ?? []).filter((r) => !q || `${r.number} ${r.customerName}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-ink">{t("pickup.storage.storage")}</h1><p className="text-sm text-muted-foreground">{t("pickup.storage.ordersReadyPickupOldest")}</p></div>
        <Button asChild size="lg" className="bg-[#0E3B36] hover:bg-[#0B302C]"><Link to="/pickup/issue">{t("pickup.storage.handOverCode")}</Link></Button>
      </div>
      <div className="relative mb-3">
        <Search className="absolute start-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("pickup.storage.orderNumberCustomerName")} className="h-12 ps-12 text-base" aria-label={t("pickup.storage.searchStorage")} />
      </div>
      <div className="rounded-xl border bg-background">
        {error && <div className="p-4"><ErrorState error={error} onRetry={refetch} /></div>}
        {loading && <div className="p-4"><ListSkeleton /></div>}
        {data && !rows.length && <div className="p-4"><EmptyState icon={Boxes} title={t("pickup.storage.storageEmpty")} description={t("pickup.storage.receivedParcelsWaitingCustomers")} /></div>}
        {rows.length > 0 && (
          <Table>
            <TableHeader><TableRow><TableHead>{t("pickup.storage.cell")}</TableHead><TableHead>{t("pickup.storage.order")}</TableHead><TableHead>{t("pickup.storage.customer")}</TableHead><TableHead>{t("pickup.storage.arrived")}</TableHead><TableHead>{t("pickup.storage.storeUntil")}</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.orderId}>
                  <TableCell><span className="rounded-md bg-[#0E3B36] px-2 py-1 font-mono text-sm font-semibold text-white">{r.cell}</span></TableCell>
                  <TableCell className="font-medium">{r.number}<p className="text-xs font-normal text-muted-foreground">{t("pickup.storage.pcs", { itemsCount: r.itemsCount })}</p></TableCell>
                  <TableCell>{r.customerName}</TableCell>
                  <TableCell className="text-muted-foreground">{fmtDate(r.readyAt, true)}</TableCell>
                  <TableCell>{r.overdue ? <Badge tone="danger" dot>{t("pickup.storage.overdueSince", { storageUntil: fmtDay(r.storageUntil) })}</Badge> : <span className="text-sm">{fmtDay(r.storageUntil)}</span>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{t("pickup.storage.pickupCodesNotShown")}</p>
    </div>
  );
}
