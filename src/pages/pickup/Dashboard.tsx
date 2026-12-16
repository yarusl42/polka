import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, PackageSearch, RotateCcw, Truck, Boxes, ArrowRight } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ErrorState, StatCard } from "@/components/common";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { pickupApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import { fmtDate, relTime } from "@/lib/utils";
import { useNavigate } from "react-router-dom";
import { OP_LABEL } from "./History";
import { operationText } from "@/lib/messages";
import { isRtl, t } from "@/i18n";

export default function PickupDashboard() {
  const { data: d, loading, error, refetch } = useQuery(() => pickupApi.dashboard(), []);
  const nav = useNavigate();
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  return (
    <div className="space-y-5">
      <div className="grid gap-3 md:grid-cols-2">
        <Link to="/pickup/issue" className="flex items-center gap-5 rounded-2xl bg-[#0E3B36] p-6 text-white transition-colors hover:bg-[#0B302C]">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#5EEAD4] text-[#0E3B36]"><PackageSearch className="h-8 w-8" /></span>
          <span><span className="block text-2xl font-bold">{t("pickup.dashboard.handOverOrder")}</span><span className="text-white/70">{t("pickup.dashboard.enterCustomerSSix")}</span></span>
          <ArrowRight className="ms-auto h-6 w-6 rtl:-scale-x-100" />
        </Link>
        <Link to="/pickup/incoming" className="flex items-center gap-5 rounded-2xl border-2 border-[#0E3B36] bg-background p-6 transition-colors hover:bg-white">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#0E3B36]/10 text-[#0E3B36]"><Truck className="h-8 w-8" /></span>
          <span><span className="block text-2xl font-bold text-ink">{t("pickup.dashboard.receiveParcels")}</span><span className="text-muted-foreground">{d ? t("pickup.dashboard.expected", { expected: d.expected }) : "…"}</span></span>
          <ArrowRight className="ms-auto h-6 w-6 rtl:-scale-x-100" />
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {loading || !d ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-[118px] rounded-xl" />) : (
          <>
            <StatCard label={t("pickup.dashboard.expectedDeliveries")} value={d.expected} icon={Truck} onClick={() => nav("/pickup/incoming")} />
            <StatCard label={t("pickup.dashboard.awaitingPickup")} value={d.awaiting} icon={Boxes} tone="brand" onClick={() => nav("/pickup/storage")} />
            <StatCard label={t("pickup.dashboard.handedOverToday")} value={d.collectedToday} icon={CheckCircle2} tone="success" hint={t("pickup.dashboard.receivedToday", { receivedToday: d.receivedToday })} onClick={() => nav("/pickup/history")} />
            <StatCard label={t("pickup.dashboard.returnsInspect")} value={d.pendingReturns} icon={RotateCcw} tone="warning" onClick={() => nav("/pickup/returns")} />
            <StatCard label={t("pickup.dashboard.overdueOrders")} value={d.overdue} icon={AlertTriangle} tone={d.overdue ? "danger" : "default"} hint={t("pickup.dashboard.storagePeriodDays", { storageDays: d.point.storageDays })} onClick={() => nav("/pickup/storage")} />
          </>
        )}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <section className="rounded-2xl border bg-background p-5">
          <h2 className="font-semibold">{t("pickup.dashboard.last7Days")}</h2>
          <div className="mt-3 h-[220px]">
            {d ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={d.week} barGap={2}>
                  <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                  <XAxis reversed={isRtl()} dataKey="label" tickLine={false} axisLine={false} fontSize={12} stroke="hsl(var(--muted-foreground))" />
                  <YAxis orientation={isRtl() ? "right" : "left"} tickLine={false} axisLine={false} fontSize={11} width={28} allowDecimals={false} stroke="hsl(var(--muted-foreground))" />
                  <Tooltip cursor={{ fill: "hsl(var(--muted))" }} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="received" name={t("pickup.dashboard.receivedChart")} fill="#0E3B36" radius={[4, 4, 0, 0]} maxBarSize={22} />
                  <Bar dataKey="collected" name={t("pickup.dashboard.collectedChart")} fill="#2DD4BF" radius={[4, 4, 0, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            ) : <Skeleton className="h-full" />}
          </div>
        </section>
        <section className="rounded-2xl border bg-background p-5">
          <div className="flex items-center justify-between"><h2 className="font-semibold">{t("pickup.dashboard.recentOperations")}</h2><Link to="/pickup/history" className="text-sm font-medium text-[#0E7C70] hover:underline">{t("pickup.dashboard.history")}</Link></div>
          <ul className="mt-3 divide-y">
            {d?.recent.map((o) => (
              <li key={o.id} className="flex items-center gap-3 py-2.5 text-sm">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${o.type === "collected" ? "bg-emerald-500" : o.type === "received" ? "bg-[#0E3B36]" : o.type === "cancelled" ? "bg-gray-400" : "bg-amber-500"}`} />
                <span className="min-w-0 flex-1"><span className="font-medium">{OP_LABEL[o.type]}</span> · {o.orderNumber} <span className="block truncate text-xs text-muted-foreground">{operationText(o)}</span></span>
                <span className="whitespace-nowrap text-xs text-muted-foreground" title={fmtDate(o.createdAt, true)}>{relTime(o.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {d && d.overdueList.length > 0 && (
        <section className="rounded-2xl border border-red-200 bg-red-50/60 p-5">
          <h2 className="flex items-center gap-2 font-semibold text-red-800"><AlertTriangle className="h-5 w-5" /> {" "}{t("pickup.dashboard.overdueStoragePeriodHas")}</h2>
          <p className="mt-1 text-sm text-red-900/80">{t("pickup.dashboard.contactCustomerReturnThese")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {d.overdueList.map((o) => <Button key={o.orderId} variant="outline" size="sm" className="bg-background" onClick={() => nav("/pickup/storage")}>{t("pickup.dashboard.cell", { number: o.number, customerName: o.customerName, cell: o.cell })}</Button>)}
          </div>
        </section>
      )}
    </div>
  );
}
