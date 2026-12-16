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

const TYPE_LABEL = { sale: "Продажа", commission: "Комиссия", refund: "Возврат покупателю", commission_refund: "Возврат комиссии", payout: "Выплата" } as const;

export default function SellerFinance() {
  const { data: f, loading, error, refetch } = useQuery(() => sellerApi.finance(), []);
  const [type, setType] = useState("all");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(50);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  const txs = (f?.transactions ?? []).filter((t) => (type === "all" || t.type === type) && (!q || t.description.toLowerCase().includes(q.toLowerCase())));
  return (
    <div>
      <PageHeader
        title="Финансы"
        description={`Демонстрационные расчёты. Комиссия ${Math.round((f?.commissionRate ?? 0.1) * 100)}% с каждого полученного заказа, выплаты идут на счёт •••• 7731.`}
        actions={
          <ConfirmAction
            trigger={<Button disabled={!f || f.pending <= 0}><Landmark /> Запросить выплату {f && f.pending > 0 ? money(f.pending) : ""}</Button>}
            title="Запросить выплату?"
            description={f ? `${money(f.pending)} будет отправлено на банковский счёт •••• 7731. Перевод демонстрационный.` : ""}
            confirmLabel="Отправить выплату"
            onConfirm={async () => {
              try { const amt = await sellerApi.requestPayout(); toast.success(`Выплата ${money(amt)} отправлена`); } catch (e) { toast.error((e as Error).message); }
            }}
          />
        }
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        {loading || !f ? Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-[110px] rounded-xl" />) : (
          <>
            <StatCard label="Продажи" value={money(f.gross, { cents: false })} icon={TrendingUp} hint="полученные заказы" />
            <StatCard label="Комиссия маркетплейса" value={money(f.commission, { cents: false })} icon={Percent} />
            <StatCard label="Возвраты" value={money(f.refunds, { cents: false })} icon={Banknote} />
            <StatCard label="Чистая выручка" value={money(f.net, { cents: false })} icon={Wallet} tone="brand" />
            <StatCard label="К выплате" value={money(f.pending)} icon={Clock} tone="warning" />
            <StatCard label="Выплачено" value={money(f.paidOut, { cents: false })} icon={Landmark} tone="success" />
          </>
        )}
      </div>
      <Card className="mt-4">
        <CardHeader><CardTitle>Продажи и комиссия по месяцам</CardTitle></CardHeader>
        <CardContent className="h-[260px] pl-0">
          {f ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={f.monthly} margin={{ left: 8, right: 8 }} barGap={2}>
                <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={12} stroke="hsl(var(--muted-foreground))" />
                <YAxis tickLine={false} axisLine={false} fontSize={11} width={52} tickFormatter={compactMoney} stroke="hsl(var(--muted-foreground))" />
                <Tooltip formatter={(v: number) => money(v)} cursor={{ fill: "hsl(var(--muted))" }} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="gross" name="Gross sales" fill="hsl(var(--ink))" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="commission" name="Commission" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          ) : <Skeleton className="ml-5 h-full" />}
        </CardContent>
      </Card>
      <div className="mt-4 rounded-xl border bg-background">
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <p className="mr-auto font-semibold">История операций</p>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по номеру заказа" className="w-[220px]" aria-label="Поиск операций" />
          <Select value={type} onValueChange={setType}>
            <SelectTrigger className="w-[180px]" aria-label="Тип"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">Все типы</SelectItem>{Object.entries(TYPE_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <Table>
          <TableHeader><TableRow><TableHead>Дата</TableHead><TableHead>Описание</TableHead><TableHead>Тип</TableHead><TableHead>Статус</TableHead><TableHead className="text-right">Сумма</TableHead></TableRow></TableHeader>
          <TableBody>
            {txs.slice(0, limit).map((t) => (
              <TableRow key={t.id}>
                <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDate(t.createdAt)}</TableCell>
                <TableCell>{t.description}</TableCell>
                <TableCell><Badge tone={t.type === "sale" ? "success" : t.type === "payout" ? "info" : t.type === "refund" ? "danger" : "neutral"}>{TYPE_LABEL[t.type]}</Badge></TableCell>
                <TableCell><Badge tone={t.status === "pending" ? "warning" : "neutral"} dot>{t.status === "pending" ? "Ожидает" : "Проведено"}</Badge></TableCell>
                <TableCell className={`text-right font-medium tabular-nums ${t.amount < 0 ? "" : "text-success"}`}>{t.amount > 0 ? "+" : ""}{money(t.amount)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {txs.length > limit && <div className="border-t p-3 text-center"><Button variant="ghost" size="sm" onClick={() => setLimit(limit + 100)}>Показать ещё (осталось {txs.length - limit})</Button></div>}
        {!txs.length && f && <p className="p-6 text-center text-sm text-muted-foreground">Операций не найдено.</p>}
      </div>
    </div>
  );
}
