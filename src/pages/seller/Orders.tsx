import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, ShoppingBag } from "lucide-react";
import { ProductImage } from "@/components/ProductArt";
import { EmptyState, ErrorState, ListSkeleton, PageHeader, StatusBadge } from "@/components/common";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { sellerApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { cn, fmtDate, money } from "@/lib/utils";
import { SellerActionButton } from "./actions";
import { t } from "@/i18n";

const TABS = [
  { key: "action", label: t("seller.orders.needAction"), match: (s: string) => ["placed", "confirmed", "packed"].includes(s) },
  { key: "transit", label: t("seller.orders.transit"), match: (s: string) => ["shipped", "ready"].includes(s) },
  { key: "completed", label: t("seller.orders.completed"), match: (s: string) => s === "collected" },
  { key: "cancelled", label: t("seller.orders.cancelled"), match: (s: string) => s === "cancelled" },
  { key: "all", label: t("seller.orders.all"), match: () => true },
];

export default function SellerOrders() {
  const { data, loading, error, refetch } = useQuery(() => sellerApi.orders(), []);
  const nav = useNavigate();
  const [tab, setTab] = useState("action");
  const [q, setQ] = useState("");
  const [pp, setPp] = useState("all");
  const points = useMemo(() => [...new Set((data ?? []).map((o) => o.pickupPointName))].sort(), [data]);
  const activeTab = TABS.find((x) => x.key === tab)!;
  const rows = (data ?? []).filter((o) => activeTab.match(o.status) && (pp === "all" || o.pickupPointName === pp) && (!q || `${o.number} ${o.customerName} ${o.items.map((i) => i.title).join(" ")}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <div>
      <PageHeader title={t("seller.orders.orders")} description={t("seller.orders.onlyItemsStoreShown")} />
      <div className="mb-3 flex gap-1 overflow-x-auto scrollbar-none">
        {TABS.map((x) => {
          const n = (data ?? []).filter((o) => x.match(o.status)).length;
          return (
            <button key={x.key} onClick={() => setTab(x.key)} className={cn("flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium", tab === x.key ? "bg-ink text-white" : "text-muted-foreground hover:bg-background")}>
              {x.label} <span className={cn("rounded-full px-1.5 text-xs", tab === x.key ? "bg-white/20" : "bg-muted")}>{n}</span>
            </button>
          );
        })}
      </div>
      <div className="rounded-xl border bg-background">
        <div className="flex flex-wrap gap-2 border-b p-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("seller.orders.searchOrderNumberCustomer")} className="ps-9" aria-label={t("seller.orders.searchOrders")} />
          </div>
          <Select value={pp} onValueChange={setPp}>
            <SelectTrigger className="w-[230px]" aria-label={t("seller.orders.pickupPoint")}><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">{t("seller.orders.allPickupPoints")}</SelectItem>{points.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {error && <div className="p-4"><ErrorState error={error} onRetry={refetch} /></div>}
        {loading && <div className="p-4"><ListSkeleton rows={6} /></div>}
        {data && !rows.length && <div className="p-4"><EmptyState icon={ShoppingBag} title={tab === "action" ? t("seller.orders.allCaughtUp") : t("seller.orders.noOrders")} description={tab === "action" ? t("seller.orders.newOrdersThatNeed") : t("seller.orders.tryAnotherTabSearch")} /></div>}
        {rows.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("seller.orders.order")}</TableHead>
                <TableHead>{t("seller.orders.products")}</TableHead>
                <TableHead className="hidden md:table-cell">{t("seller.orders.customerPoint")}</TableHead>
                <TableHead>{t("seller.orders.status")}</TableHead>
                <TableHead className="text-end">{t("seller.orders.amount")}</TableHead>
                <TableHead className="text-end">{t("seller.orders.nextStep")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.slice(0, 200).map((o) => (
                <TableRow key={o.fulfillmentId} className="cursor-pointer" onClick={() => nav(`/seller/orders/${o.orderId}`)}>
                  <TableCell><p className="font-medium">{o.number}</p><p className="text-xs text-muted-foreground">{fmtDate(o.createdAt, true)}</p></TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <div className="flex -space-x-2">{o.items.slice(0, 3).map((i, k) => <span key={k} className="h-9 w-9 overflow-hidden rounded-md border-2 border-background"><ProductImage src={i.image} alt="" /></span>)}</div>
                      <span className="hidden max-w-[220px] text-xs text-muted-foreground lg:line-clamp-2">{o.items.map((i) => `${i.title}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(", ")}</span>
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell"><p className="text-sm">{o.customerName}</p><p className="text-xs text-muted-foreground">{o.pickupPointName.replace(t("seller.orders.polkaPoint"), "")}</p></TableCell>
                  <TableCell><div className="flex flex-col items-start gap-1"><StatusBadge status={o.status} />{o.hasReturn && <Badge tone="warning">{t("seller.orders.return")}</Badge>}</div></TableCell>
                  <TableCell className="text-end font-medium tabular-nums">{money(o.total)}</TableCell>
                  <TableCell className="text-end"><SellerActionButton fulfillmentId={o.fulfillmentId} status={o.status} size="sm" /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {rows.length > 200 && <p className="border-t p-3 text-center text-xs text-muted-foreground">{t("seller.orders.showingLatest200Orders", { length: rows.length })}</p>}
      </div>
    </div>
  );
}
