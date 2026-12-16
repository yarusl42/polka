import { useState } from "react";
import { Search, History as HistoryIcon } from "lucide-react";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/common";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { pickupApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import type { PickupOperationType } from "@/lib/types";
import { cn, fmtDate } from "@/lib/utils";
import { operationText } from "@/lib/messages";
import { t } from "@/i18n";

export const OP_LABEL: Record<PickupOperationType, string> = { received: t("pickup.history.received"), collected: t("pickup.history.handover"), return_accepted: t("pickup.history.returnAccepted"), return_rejected: t("pickup.history.returnRejected"), refunded: t("pickup.history.moneyRefunded"), cancelled: t("pickup.history.cancelledOperation") };
const TONE = { received: "info", collected: "success", return_accepted: "warning", return_rejected: "danger", refunded: "success", cancelled: "neutral" } as const;
const FILTERS: { key: "all" | PickupOperationType | "returns"; label: string }[] = [
  { key: "all", label: t("pickup.history.all") }, { key: "received", label: t("pickup.history.received") }, { key: "collected", label: t("pickup.history.handover") }, { key: "returns", label: t("pickup.history.returns") }, { key: "cancelled", label: t("pickup.history.cancelled") },
];

export default function PickupHistory() {
  const { data, loading, error, refetch } = useQuery(() => pickupApi.history(), []);
  const [q, setQ] = useState("");
  const [f, setF] = useState<(typeof FILTERS)[number]["key"]>("all");
  const [limit, setLimit] = useState(60);
  const rows = (data ?? []).filter((o) => (f === "all" || o.type === f || (f === "returns" && (o.type.startsWith("return") || o.type === "refunded"))) && (!q || `${o.orderNumber} ${operationText(o)} ${o.customerName}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold text-ink">{t("pickup.history.operationsHistory")}</h1>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[260px] flex-1">
          <Search className="absolute start-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("pickup.history.searchOrderNumberCustomer")} className="h-12 ps-11 text-base" aria-label={t("pickup.history.searchHistory")} />
        </div>
        <div className="flex gap-1 rounded-xl bg-background p-1">
          {FILTERS.map((x) => <button key={x.key} onClick={() => setF(x.key)} className={cn("rounded-lg px-3 py-2 text-sm font-medium", f === x.key ? "bg-[#0E3B36] text-white" : "text-muted-foreground hover:bg-muted")}>{x.label}</button>)}
        </div>
      </div>
      <div className="rounded-xl border bg-background">
        {error && <div className="p-4"><ErrorState error={error} onRetry={refetch} /></div>}
        {loading && <div className="p-4"><ListSkeleton rows={8} /></div>}
        {data && !rows.length && <div className="p-4"><EmptyState icon={HistoryIcon} title={t("pickup.history.noOperationsFound")} /></div>}
        {rows.length > 0 && (
          <Table>
            <TableHeader><TableRow><TableHead>{t("pickup.history.time")}</TableHead><TableHead>{t("pickup.history.operation")}</TableHead><TableHead>{t("pickup.history.order")}</TableHead><TableHead className="hidden md:table-cell">{t("pickup.history.customer")}</TableHead><TableHead className="hidden md:table-cell">{t("pickup.history.details")}</TableHead><TableHead className="hidden lg:table-cell">{t("pickup.history.operator")}</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.slice(0, limit).map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDate(o.createdAt, true)}</TableCell>
                  <TableCell><Badge tone={TONE[o.type]} dot>{OP_LABEL[o.type]}</Badge></TableCell>
                  <TableCell className="font-medium">{o.orderNumber}</TableCell>
                  <TableCell className="hidden md:table-cell">{o.customerName}</TableCell>
                  <TableCell className="hidden max-w-[280px] truncate text-muted-foreground md:table-cell">{operationText(o)}</TableCell>
                  <TableCell className="hidden text-muted-foreground lg:table-cell">{o.operatorName}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {rows.length > limit && <button className="w-full border-t p-3 text-sm font-medium text-[#0E7C70] hover:bg-muted" onClick={() => setLimit(limit + 100)}>{t("pickup.history.showMoreLeft", { value: rows.length - limit })}</button>}
      </div>
    </div>
  );
}
