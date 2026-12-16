import { useState } from "react";
import { toast } from "sonner";
import { Banknote, Landmark, Percent, Wallet, TrendingUp, Clock } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ConfirmAction, ErrorState, PageHeader, StatCard } from "@/components/common";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { sellerApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { compactMoney, fmtDate, money } from "@/lib/utils";
import { transactionText } from "@/lib/messages";
import { fmtMonth } from "@/lib/utils";
import { isRtl, t } from "@/i18n";

const TYPE_LABEL = { sale: t("seller.finance.sale"), commission: t("seller.finance.commission"), refund: t("seller.finance.customerRefund"), commission_refund: t("seller.finance.commissionRefund"), payout: t("seller.finance.payout"), dispute_refund: t("seller.finance.disputeRefund") } as const;

export default function SellerFinance() {
  const { data: f, loading, error, refetch } = useQuery(() => sellerApi.finance(), []);
  const [type, setType] = useState("all");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(50);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  const txs = (f?.transactions ?? []).filter((tx) => (type === "all" || tx.type === type) && (!q || transactionText(tx).toLowerCase().includes(q.toLowerCase())));
  return (
    <div>
      <PageHeader
        title={t("seller.finance.finance")}
        description={t("seller.finance.commissionWithheldEachCollected", { round: Math.round((f?.commissionRate ?? 0.1) * 100), value: f?.payoutBank ?? "", value2: f?.payoutAccountLast4 ?? "" })}
        actions={
          <ConfirmAction
            trigger={<Button disabled={!f || f.pending <= 0}><Landmark /> {" "}{t("seller.finance.requestPayout", { value: f && f.pending > 0 ? money(f.pending) : "" })}</Button>}
            title={t("seller.finance.requestPayout2")}
            description={f ? t("seller.finance.sentAccount", { pending: money(f.pending), payoutBank: f.payoutBank, payoutAccountLast4: f.payoutAccountLast4 }) : ""}
            confirmLabel={t("seller.finance.sendPayout")}
            onConfirm={async () => {
              try { const amt = await sellerApi.requestPayout(); toast.success(t("seller.finance.payoutSent", { amt: money(amt) })); } catch (e) { toast.error((e as Error).message); }
            }}
          />
        }
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        {loading || !f ? Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-[110px] rounded-xl" />) : (
          <>
            <StatCard label={t("seller.finance.sales")} value={money(f.gross, { cents: false })} icon={TrendingUp} hint={t("seller.finance.collectedOrders")} />
            <StatCard label={t("seller.finance.marketplaceCommission")} value={money(f.commission, { cents: false })} icon={Percent} />
            <StatCard label={t("seller.finance.returns")} value={money(f.refunds, { cents: false })} icon={Banknote} />
            <StatCard label={t("seller.finance.netRevenue")} value={money(f.net, { cents: false })} icon={Wallet} tone="brand" />
            <StatCard label={t("seller.finance.availablePayout")} value={money(f.pending)} icon={Clock} tone="warning" />
            <StatCard label={t("seller.finance.paidOut")} value={money(f.paidOut, { cents: false })} icon={Landmark} tone="success" />
          </>
        )}
      </div>
      <Card className="mt-4">
        <CardHeader><CardTitle>{t("seller.finance.salesCommissionMonth")}</CardTitle></CardHeader>
        <CardContent className="h-[260px] ps-0">
          {f ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={f.monthly.map((m) => ({ ...m, month: fmtMonth(m.month) }))} margin={{ left: 8, right: 8 }} barGap={2}>
                <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                <XAxis reversed={isRtl()} dataKey="month" tickLine={false} axisLine={false} fontSize={12} stroke="hsl(var(--muted-foreground))" />
                <YAxis orientation={isRtl() ? "right" : "left"} tickLine={false} axisLine={false} fontSize={11} width={52} tickFormatter={compactMoney} stroke="hsl(var(--muted-foreground))" />
                <Tooltip formatter={(v: number) => money(v)} cursor={{ fill: "hsl(var(--muted))" }} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="gross" name={t("seller.finance.sales")} fill="hsl(var(--ink))" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="commission" name={t("seller.finance.commission")} fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          ) : <Skeleton className="ms-5 h-full" />}
        </CardContent>
      </Card>
      <div className="mt-4 rounded-xl border bg-background">
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <p className="me-auto font-semibold">{t("seller.finance.operationsHistory")}</p>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("seller.finance.searchOrderNumber")} className="w-[220px]" aria-label={t("seller.finance.searchTransactions")} />
          <Select value={type} onValueChange={setType}>
            <SelectTrigger className="w-[180px]" aria-label={t("seller.finance.type")}><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">{t("seller.finance.allTypes")}</SelectItem>{Object.entries(TYPE_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <Table>
          <TableHeader><TableRow><TableHead>{t("seller.finance.date")}</TableHead><TableHead>{t("seller.finance.description")}</TableHead><TableHead>{t("seller.finance.type")}</TableHead><TableHead>{t("seller.finance.status")}</TableHead><TableHead className="text-end">{t("seller.finance.amount")}</TableHead></TableRow></TableHeader>
          <TableBody>
            {txs.slice(0, limit).map((tx) => (
              <TableRow key={tx.id}>
                <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDate(tx.createdAt)}</TableCell>
                <TableCell>{transactionText(tx)}</TableCell>
                <TableCell><Badge tone={tx.type === "sale" ? "success" : tx.type === "payout" ? "info" : tx.type === "refund" || tx.type === "dispute_refund" ? "danger" : "neutral"}>{TYPE_LABEL[tx.type]}</Badge></TableCell>
                <TableCell><Badge tone={tx.status === "pending" ? "warning" : "neutral"} dot>{tx.status === "pending" ? t("seller.finance.pending") : t("seller.finance.completed")}</Badge></TableCell>
                <TableCell className={`text-end font-medium tabular-nums ${tx.amount < 0 ? "" : "text-success"}`}>{tx.amount > 0 ? "+" : ""}{money(tx.amount)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {txs.length > limit && <div className="border-t p-3 text-center"><Button variant="ghost" size="sm" onClick={() => setLimit(limit + 100)}>{t("seller.finance.showMoreLeft", { value: txs.length - limit })}</Button></div>}
        {!txs.length && f && <p className="p-6 text-center text-sm text-muted-foreground">{t("seller.finance.noTransactionsFound")}</p>}
      </div>
    </div>
  );
}
