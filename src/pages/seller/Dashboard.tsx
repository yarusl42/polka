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
import { compactMoney, money, relTime } from "@/lib/utils";
import { fmtShortDay } from "@/lib/utils";
import { Plus } from "lucide-react";
import { isRtl, t } from "@/i18n";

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
  const chart = (d?.chart ?? []).map((c) => ({ ...c, label: fmtShortDay(c.date) }));
  const label = { "7d": t("seller.dashboard.last7Days"), "30d": t("seller.dashboard.last30Days"), "90d": t("seller.dashboard.last90Days"), all: t("seller.dashboard.allTime") }[range];
  return (
    <div>
      <PageHeader
        title={t("seller.dashboard.overview")}
        description={t("seller.dashboard.figuresBasedRealOrders", { label })}
        actions={
          <Tabs value={range} onValueChange={(v) => setRange(v as Range)}>
            <TabsList>
              <TabsTrigger value="7d">{t("seller.dashboard.n7Days")}</TabsTrigger>
              <TabsTrigger value="30d">{t("seller.dashboard.n30Days")}</TabsTrigger>
              <TabsTrigger value="90d">{t("seller.dashboard.n90Days")}</TabsTrigger>
              <TabsTrigger value="all">{t("seller.dashboard.allTime2")}</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      />
      {error && <ErrorState error={error} onRetry={refetch} />}
      {d && d.products === 0 && (
        <div className="mb-4 flex flex-col gap-3 rounded-xl border bg-background p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-semibold">{t("seller.dashboard.storeOpenAddFirst")}</p>
            <p className="text-sm text-muted-foreground">{t("seller.dashboard.publishedProductsAppearCatalog")}</p>
          </div>
          <Button asChild><Link to="/seller/products/new"><Plus /> {" "}{t("seller.dashboard.newProduct")}</Link></Button>
        </div>
      )}
      {d && d.needsAction > 0 && (
        <Link to="/seller/orders" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
          <span><b>{t("seller.dashboard.other", { count: d.needsAction })}</b> {" "}{t("seller.dashboard.confirmationPackingShipping")}</span>
          <span className="font-medium text-primary">{t("seller.dashboard.goOrders")}</span>
        </Link>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {loading || !d ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-[118px] rounded-xl" />) : (
          <>
            <StatCard label={t("seller.dashboard.revenue")} value={money(d.revenue, { cents: false })} delta={range !== "all" ? pct(d.revenue, d.prevRevenue) : null} hint={range !== "all" ? t("seller.dashboard.vsPreviousPeriod") : undefined} icon={Banknote} tone="brand" className="col-span-2 lg:col-span-1" />
            <StatCard label={t("seller.dashboard.orders")} value={d.orders} delta={range !== "all" ? pct(d.orders, d.prevOrders) : null} icon={ShoppingBag} />
            <StatCard label={t("seller.dashboard.completed")} value={d.completed} hint={t("seller.dashboard.collectedCustomers")} icon={CheckCircle2} tone="success" />
            <StatCard label={t("seller.dashboard.progress")} value={d.pending} hint={t("seller.dashboard.beingDelivered")} icon={Clock} tone="warning" />
            <StatCard label={t("seller.dashboard.averageOrder")} value={money(d.aov)} delta={range !== "all" ? pct(d.aov, d.prevAov) : null} icon={TrendingUp} />
          </>
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader><CardTitle>{t("seller.dashboard.revenue")}</CardTitle><p className="text-sm text-muted-foreground">{t("seller.dashboard.excludingCancelledOrders", { value: d && d.chart.length > 45 ? t("seller.dashboard.week") : t("seller.dashboard.day") })}</p></CardHeader>
          <CardContent className="h-[260px] ps-0">
            {d ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chart} margin={{ left: 8, right: 8, top: 4 }}>
                  <defs><linearGradient id="rev" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="hsl(var(--primary))" stopOpacity={0.22} /><stop offset="1" stopColor="hsl(var(--primary))" stopOpacity={0} /></linearGradient></defs>
                  <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                  <XAxis reversed={isRtl()} dataKey="label" tickLine={false} axisLine={false} fontSize={11} minTickGap={24} stroke="hsl(var(--muted-foreground))" />
                  <YAxis orientation={isRtl() ? "right" : "left"} tickLine={false} axisLine={false} fontSize={11} width={52} tickFormatter={compactMoney} stroke="hsl(var(--muted-foreground))" />
                  <Tooltip content={<ChartTooltip fmt={(v) => t("seller.dashboard.revenue2", { v: money(v) })} />} cursor={{ stroke: "hsl(var(--muted-foreground))", strokeDasharray: 3 }} />
                  <Area type="monotone" dataKey="revenue" name={t("seller.dashboard.revenue")} stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#rev)" activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} />
                </AreaChart>
              </ResponsiveContainer>
            ) : <Skeleton className="ms-5 h-full" />}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("seller.dashboard.sales")}</CardTitle><p className="text-sm text-muted-foreground">{t("seller.dashboard.unitsSold", { value: d && d.chart.length > 45 ? t("seller.dashboard.perWeek") : t("seller.dashboard.perDay") })}</p></CardHeader>
          <CardContent className="h-[260px] ps-0">
            {d ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} margin={{ left: 8, right: 8, top: 4 }}>
                  <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                  <XAxis reversed={isRtl()} dataKey="label" tickLine={false} axisLine={false} fontSize={11} minTickGap={24} stroke="hsl(var(--muted-foreground))" />
                  <YAxis orientation={isRtl() ? "right" : "left"} tickLine={false} axisLine={false} fontSize={11} width={32} allowDecimals={false} stroke="hsl(var(--muted-foreground))" />
                  <Tooltip content={<ChartTooltip fmt={(v) => t("seller.dashboard.pcs", { v })} />} cursor={{ fill: "hsl(var(--muted))" }} />
                  <Bar dataKey="units" name={t("seller.dashboard.unitsSold")} fill="hsl(var(--ink))" radius={[4, 4, 0, 0]} maxBarSize={18} />
                </BarChart>
              </ResponsiveContainer>
            ) : <Skeleton className="ms-5 h-full" />}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>{t("seller.dashboard.bestSellers")}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {d?.bestSellers.length === 0 && <p className="text-sm text-muted-foreground">{t("seller.dashboard.noSalesPeriod")}</p>}
            {d?.bestSellers.map((b, i) => (
              <Link key={b.id} to={`/seller/products/${b.id}`} className="flex items-center gap-3">
                <span className="w-4 text-sm text-muted-foreground">{i + 1}</span>
                <span className="h-10 w-10 shrink-0 overflow-hidden rounded-md"><ProductImage src={b.image} alt="" /></span>
                <span className="min-w-0 flex-1"><span className="line-clamp-1 text-sm font-medium">{b.title}</span><span className="text-xs text-muted-foreground">{t("seller.dashboard.pcs2", { units: b.units })}</span></span>
                <span className="text-sm font-semibold tabular-nums">{money(b.revenue, { cents: false })}</span>
              </Link>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0"><CardTitle className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" /> {" "}{t("seller.dashboard.runningLow")}</CardTitle>{d && <Badge tone="warning">{d.lowStock.length}</Badge>}</CardHeader>
          <CardContent className="space-y-3">
            {d?.lowStock.length === 0 && <p className="text-sm text-muted-foreground">{t("seller.dashboard.allProductsWellStocked")}</p>}
            {d?.lowStock.map((l) => (
              <Link key={l.variantId} to={`/seller/products/${l.productId}`} className="flex items-center gap-3">
                <span className="h-10 w-10 shrink-0 overflow-hidden rounded-md"><ProductImage src={l.image} alt="" /></span>
                <span className="min-w-0 flex-1"><span className="line-clamp-1 text-sm font-medium">{l.title}</span><span className="text-xs text-muted-foreground">{l.variant}</span></span>
                <Badge tone={l.available <= 0 ? "danger" : "warning"}>{l.available <= 0 ? t("seller.dashboard.none") : t("seller.dashboard.left", { available: l.available })}</Badge>
              </Link>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0"><CardTitle>{t("seller.dashboard.recentOrders")}</CardTitle><Button asChild variant="link" size="sm" className="h-auto p-0"><Link to="/seller/orders">{t("seller.dashboard.allOrders")}</Link></Button></CardHeader>
          <CardContent className="space-y-1">
            {d?.recent.map((r) => (
              <Link key={r.orderId} to={`/seller/orders/${r.orderId}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted">
                <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{r.number}</span><span className="text-xs text-muted-foreground">{r.customerName} · {relTime(r.createdAt)}</span></span>
                <span className="text-end"><span className="block text-sm font-semibold tabular-nums">{money(r.total)}</span><StatusBadge status={r.status} /></span>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
