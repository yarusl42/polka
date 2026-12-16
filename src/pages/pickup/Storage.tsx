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

export default function PickupStorage() {
  const { data, loading, error, refetch } = useQuery(() => pickupApi.awaiting(), []);
  const [q, setQ] = useState("");
  const rows = (data ?? []).filter((r) => !q || `${r.number} ${r.customerName}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-ink">На хранении</h1><p className="text-sm text-muted-foreground">Заказы, готовые к выдаче, сначала самые старые. У просроченных истёк срок хранения.</p></div>
        <Button asChild size="lg" className="bg-[#0E3B36] hover:bg-[#0B302C]"><Link to="/pickup/issue">Выдать по коду</Link></Button>
      </div>
      <div className="relative mb-3">
        <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Номер заказа или имя покупателя" className="h-12 pl-12 text-base" aria-label="Поиск на хранении" />
      </div>
      <div className="rounded-xl border bg-background">
        {error && <div className="p-4"><ErrorState error={error} onRetry={refetch} /></div>}
        {loading && <div className="p-4"><ListSkeleton /></div>}
        {data && !rows.length && <div className="p-4"><EmptyState icon={Boxes} title="На хранении пусто" description="Здесь появятся принятые посылки, которые ждут покупателей." /></div>}
        {rows.length > 0 && (
          <Table>
            <TableHeader><TableRow><TableHead>Ячейка</TableHead><TableHead>Заказ</TableHead><TableHead>Покупатель</TableHead><TableHead>Прибыл</TableHead><TableHead>Хранить до</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.orderId}>
                  <TableCell><span className="rounded-md bg-[#0E3B36] px-2 py-1 font-mono text-sm font-semibold text-white">{r.cell}</span></TableCell>
                  <TableCell className="font-medium">{r.number}<p className="text-xs font-normal text-muted-foreground">{r.itemsCount} шт.</p></TableCell>
                  <TableCell>{r.customerName}</TableCell>
                  <TableCell className="text-muted-foreground">{fmtDate(r.readyAt, true)}</TableCell>
                  <TableCell>{r.overdue ? <Badge tone="danger" dot>Просрочен с {fmtDay(r.storageUntil)}</Badge> : <span className="text-sm">{fmtDay(r.storageUntil)}</span>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Коды получения операторам не показываются: покупатель называет код на стойке.</p>
    </div>
  );
}
