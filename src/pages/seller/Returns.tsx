import { useState } from "react";
import { Link } from "react-router-dom";
import { RotateCcw } from "lucide-react";
import { ProductImage } from "@/components/ProductArt";
import { EmptyState, ErrorState, ListSkeleton, PageHeader, ReturnBadge, StatCard } from "@/components/common";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { sellerApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { fmtDate, money } from "@/lib/utils";
import { reasonText } from "@/lib/messages";
import { t } from "@/i18n";

export default function SellerReturns() {
  const { data, loading, error, refetch } = useQuery(() => sellerApi.returns(), []);
  const [tab, setTab] = useState("open");
  const rows = (data ?? []).filter((r) => (tab === "open" ? r.status === "requested" || r.status === "accepted" : tab === "closed" ? r.status === "refunded" || r.status === "rejected" : true));
  const refunded = (data ?? []).filter((r) => r.status === "refunded").reduce((a, r) => a + r.amount, 0);
  return (
    <div>
      <PageHeader title={t("seller.returns.returns")} description={t("seller.returns.returnsInspectedDecidedPickup")} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label={t("seller.returns.openRequests")} value={(data ?? []).filter((r) => r.status === "requested").length} tone="warning" />
        <StatCard label={t("seller.returns.acceptedAwaitingRefund")} value={(data ?? []).filter((r) => r.status === "accepted").length} />
        <StatCard label={t("seller.returns.refunded")} value={money(refunded, { cents: false })} />
        <StatCard label={t("seller.returns.rejected")} value={(data ?? []).filter((r) => r.status === "rejected").length} />
      </div>
      <Tabs value={tab} onValueChange={setTab}><TabsList><TabsTrigger value="open">{t("seller.returns.open")}</TabsTrigger><TabsTrigger value="closed">{t("seller.returns.closed")}</TabsTrigger><TabsTrigger value="all">{t("seller.returns.all")}</TabsTrigger></TabsList></Tabs>
      <div className="mt-3 rounded-xl border bg-background">
        {error && <div className="p-4"><ErrorState error={error} onRetry={refetch} /></div>}
        {loading && <div className="p-4"><ListSkeleton /></div>}
        {data && !rows.length && <div className="p-4"><EmptyState icon={RotateCcw} title={t("seller.returns.noReturns")} /></div>}
        {rows.length > 0 && (
          <Table>
            <TableHeader><TableRow><TableHead>{t("seller.returns.return")}</TableHead><TableHead>{t("seller.returns.product")}</TableHead><TableHead className="hidden md:table-cell">{t("seller.returns.reason")}</TableHead><TableHead>{t("seller.returns.status")}</TableHead><TableHead className="text-end">{t("seller.returns.amount")}</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell><p className="font-medium">{r.number}</p><Link to={`/seller/orders/${r.orderId}`} className="text-xs text-primary hover:underline">{r.orderNumber}</Link><p className="text-xs text-muted-foreground">{fmtDate(r.createdAt)}</p></TableCell>
                  <TableCell><div className="flex min-w-[200px] items-center gap-2"><span className="h-10 w-10 shrink-0 overflow-hidden rounded-md"><ProductImage src={r.item.image} alt="" /></span><span className="line-clamp-2 text-sm">{r.item.title}</span></div></TableCell>
                  <TableCell className="hidden max-w-[260px] md:table-cell"><p className="text-sm">{reasonText(r.reason)}</p>{r.comment && <p className="line-clamp-2 text-xs text-muted-foreground">“{r.comment}”</p>}{r.decisionNote && <p className="text-xs text-muted-foreground">{t("seller.returns.point", { decisionNote: r.decisionNote })}</p>}</TableCell>
                  <TableCell><ReturnBadge status={r.status} /><p className="mt-1 text-xs text-muted-foreground">{r.pickupPointName.replace(t("seller.returns.polkaPoint"), "")}</p></TableCell>
                  <TableCell className="text-end font-medium tabular-nums">{money(r.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
