import { useState } from "react";
import { Search, History as HistoryIcon } from "lucide-react";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/common";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { pickupApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import type { PickupOperationType } from "@/lib/db/schema";
import { cn, fmtDate } from "@/lib/utils";

export const OP_LABEL: Record<PickupOperationType, string> = { received: "Приём", collected: "Выдача", return_accepted: "Возврат принят", return_rejected: "Возврат отклонён", cancelled: "Отменённая операция" };
const TONE = { received: "info", collected: "success", return_accepted: "warning", return_rejected: "danger", cancelled: "neutral" } as const;
const FILTERS: { key: "all" | PickupOperationType | "returns"; label: string }[] = [
  { key: "all", label: "Все" }, { key: "received", label: "Приём" }, { key: "collected", label: "Выдача" }, { key: "returns", label: "Возвраты" }, { key: "cancelled", label: "Отменённые" },
];

export default function PickupHistory() {
  const { data, loading, error, refetch } = useQuery(() => pickupApi.history(), []);
  const [q, setQ] = useState("");
  const [f, setF] = useState<(typeof FILTERS)[number]["key"]>("all");
  const [limit, setLimit] = useState(60);
  const rows = (data ?? []).filter((o) => (f === "all" || o.type === f || (f === "returns" && o.type.startsWith("return"))) && (!q || `${o.orderNumber} ${o.note} ${o.customerName}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold text-ink">История операций</h1>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[260px] flex-1">
          <Search className="absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по номеру заказа, покупателю или комментарию" className="h-12 pl-11 text-base" aria-label="Поиск по истории" />
        </div>
        <div className="flex gap-1 rounded-xl bg-background p-1">
          {FILTERS.map((x) => <button key={x.key} onClick={() => setF(x.key)} className={cn("rounded-lg px-3 py-2 text-sm font-medium", f === x.key ? "bg-[#0E3B36] text-white" : "text-muted-foreground hover:bg-muted")}>{x.label}</button>)}
        </div>
      </div>
      <div className="rounded-xl border bg-background">
        {error && <div className="p-4"><ErrorState error={error} onRetry={refetch} /></div>}
        {loading && <div className="p-4"><ListSkeleton rows={8} /></div>}
        {data && !rows.length && <div className="p-4"><EmptyState icon={HistoryIcon} title="Операции не найдены" /></div>}
        {rows.length > 0 && (
          <Table>
            <TableHeader><TableRow><TableHead>Время</TableHead><TableHead>Операция</TableHead><TableHead>Заказ</TableHead><TableHead className="hidden md:table-cell">Покупатель</TableHead><TableHead className="hidden md:table-cell">Подробности</TableHead><TableHead className="hidden lg:table-cell">Оператор</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.slice(0, limit).map((o) => (
                <TableRow key={o.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDate(o.createdAt, true)}</TableCell>
                  <TableCell><Badge tone={TONE[o.type]} dot>{OP_LABEL[o.type]}</Badge></TableCell>
                  <TableCell className="font-medium">{o.orderNumber}</TableCell>
                  <TableCell className="hidden md:table-cell">{o.customerName}</TableCell>
                  <TableCell className="hidden max-w-[280px] truncate text-muted-foreground md:table-cell">{o.note}</TableCell>
                  <TableCell className="hidden text-muted-foreground lg:table-cell">{o.operatorName}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {rows.length > limit && <button className="w-full border-t p-3 text-sm font-medium text-[#0E7C70] hover:bg-muted" onClick={() => setLimit(limit + 100)}>Показать ещё (осталось {rows.length - limit})</button>}
      </div>
    </div>
  );
}
