import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Clock, Banknote, ShoppingBag, TrendingUp } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ProductImage } from "@/components/ProductArt";
import { ErrorState, PageHeader, StatCard, StatusBadge } from "@/components/common";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { sellerApi, type Range } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { compactMoney, money, plural, relTime } from "@/lib/utils";

const pct = (a: number, b: number) => (b ? ((a - b) / b) * 100 : null);

export function ChartTooltip({ active, payload, label, fmt }: { active?: boolean; payload?: { value: number; name: string }[]; label?: string; fmt: (v: number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-background px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium">{label}</p>
      {payload.map((p) => <p key={p.name} className="tabular-nums">{fmt(p.value)}</p>)}
    </div>
  );
}

export default function SellerDashboard() {
  const [range, setRange] = useState<Range>("30d");
  const { data: d, loading, error, refetch } = useQuery(() => sellerApi.dashboard(range), [range]);
  const label = { "7d": "последние 7 дней", "30d": "последние 30 дней", "90d": "последние 90 дней", all: "всё время" }[range];
  return (
    <div>
      <PageHeader
        title="Сводка"
        description={`Показатели за ${label}, рассчитаны по реальным заказам.`}
        actions={
          <Tabs value={range} onValueChange={(v) => setRange(v as Range)}>
            <TabsList>
              <TabsTrigger value="7d">7 дней</TabsTrigger>
              <TabsTrigger value="30d">30 дней</TabsTrigger>
              <TabsTrigger value="90d">90 дней</TabsTrigger>
              <TabsTrigger value="all">Всё время</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      />
      {error && <ErrorState error={error} onRetry={refetch} />}
      {d && d.needsAction > 0 && (
        <Link to="/seller/orders" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
          <span><b>{plural(d.needsAction, "заказ ждёт", "заказа ждут", "заказов ждут")}</b> подтверждения, упаковки или отправки.</span>
          <span className="font-medium text-primary">К заказам →</span>
        </Link>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {loading || !d ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-[118px] rounded-xl" />) : (
          <>
            <StatCard label="Выручка" value={money(d.revenue, { cents: false })} delta={range !== "all" ? pct(d.revenue, d.prevRevenue) : null} hint={range !== "all" ? "к прошлому периоду" : undefined} icon={Banknote} tone="brand" className="col-span-2 lg:col-span-1" />
            <StatCard label="Заказы" value={d.orders} delta={range !== "all" ? pct(d.orders, d.prevOrders) : null} icon={ShoppingBag} />
            <StatCard label="Завершено" value={d.completed} hint="получены покупателями" icon={CheckCircle2} tone="success" />
            <StatCard label="В работе" value={d.pending} hint="в процессе доставки" icon={Clock} tone="warning" />
            <StatCard label="Средний чек" value={money(d.aov)} delta={range !== "all" ? pct(d.aov, d.prevAov) : null} icon={TrendingUp} />
          </>
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader><CardTitle>Выручка</CardTitle><p className="text-sm text-muted-foreground">{d && d.chart.length > 45 ? "По неделям" : "По дням"}, без отменённых заказов</p></CardHeader>
          <CardContent className="h-[260px] pl-0">
            {d ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={d.chart} margin={{ left: 8, right: 8, top: 4 }}>
                  <defs><linearGradient id="rev" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="hsl(var(--primary))" stopOpacity={0.22} /><stop offset="1" stopColor="hsl(var(--primary))" stopOpacity={0} /></linearGradient></defs>
                  <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} minTickGap={24} stroke="hsl(var(--muted-foreground))" />
                  <YAxis tickLine={false} axisLine={false} fontSize={11} width={52} tickFormatter={compactMoney} stroke="hsl(var(--muted-foreground))" />
                  <Tooltip content={<ChartTooltip fmt={(v) => `Выручка ${money(v)}`} />} cursor={{ stroke: "hsl(var(--muted-foreground))", strokeDasharray: 3 }} />
                  <Area type="monotone" dataKey="revenue" name="Revenue" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#rev)" activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} />
                </AreaChart>
              </ResponsiveContainer>
            ) : <Skeleton className="ml-5 h-full" />}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Продажи</CardTitle><p className="text-sm text-muted-foreground">Продано штук {d && d.chart.length > 45 ? "в неделю" : "в день"}</p></CardHeader>
          <CardContent className="h-[260px] pl-0">
            {d ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={d.chart} margin={{ left: 8, right: 8, top: 4 }}>
                  <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} minTickGap={24} stroke="hsl(var(--muted-foreground))" />
                  <YAxis tickLine={false} axisLine={false} fontSize={11} width={32} allowDecimals={false} stroke="hsl(var(--muted-foreground))" />
                  <Tooltip content={<ChartTooltip fmt={(v) => `${v} шт.`} />} cursor={{ fill: "hsl(var(--muted))" }} />
                  <Bar dataKey="units" name="Units" fill="hsl(var(--ink))" radius={[4, 4, 0, 0]} maxBarSize={18} />
                </BarChart>
              </ResponsiveContainer>
            ) : <Skeleton className="ml-5 h-full" />}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Лидеры продаж</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {d?.bestSellers.length === 0 && <p className="text-sm text-muted-foreground">За этот период продаж нет.</p>}
            {d?.bestSellers.map((b, i) => (
              <Link key={b.id} to={`/seller/products/${b.id}`} className="flex items-center gap-3">
                <span className="w-4 text-sm text-muted-foreground">{i + 1}</span>
                <span className="h-10 w-10 shrink-0 overflow-hidden rounded-md"><ProductImage src={b.image} alt="" /></span>
                <span className="min-w-0 flex-1"><span className="line-clamp-1 text-sm font-medium">{b.title}</span><span className="text-xs text-muted-foreground">{b.units} шт.</span></span>
                <span className="text-sm font-semibold tabular-nums">{money(b.revenue, { cents: false })}</span>
              </Link>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0"><CardTitle className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" /> Заканчиваются</CardTitle>{d && <Badge tone="warning">{d.lowStock.length}</Badge>}</CardHeader>
          <CardContent className="space-y-3">
            {d?.lowStock.length === 0 && <p className="text-sm text-muted-foreground">Всех товаров достаточно.</p>}
            {d?.lowStock.map((l) => (
              <Link key={l.variantId} to={`/seller/products/${l.productId}`} className="flex items-center gap-3">
                <span className="h-10 w-10 shrink-0 overflow-hidden rounded-md"><ProductImage src={l.image} alt="" /></span>
                <span className="min-w-0 flex-1"><span className="line-clamp-1 text-sm font-medium">{l.title}</span><span className="text-xs text-muted-foreground">{l.variant}</span></span>
                <Badge tone={l.available <= 0 ? "danger" : "warning"}>{l.available <= 0 ? "Нет" : `Осталось ${l.available}`}</Badge>
              </Link>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0"><CardTitle>Последние заказы</CardTitle><Button asChild variant="link" size="sm" className="h-auto p-0"><Link to="/seller/orders">Все заказы</Link></Button></CardHeader>
          <CardContent className="space-y-1">
            {d?.recent.map((r) => (
              <Link key={r.orderId} to={`/seller/orders/${r.orderId}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted">
                <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{r.number}</span><span className="text-xs text-muted-foreground">{r.customerName} · {relTime(r.createdAt)}</span></span>
                <span className="text-right"><span className="block text-sm font-semibold tabular-nums">{money(r.total)}</span><StatusBadge status={r.status} /></span>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
