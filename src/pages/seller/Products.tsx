import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Archive, Eye, EyeOff, MoreHorizontal, Package, Pencil, Plus, Search, ExternalLink } from "lucide-react";
import { ProductImage } from "@/components/ProductArt";
import { ConfirmAction, EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { sellerApi } from "@/lib/api";
import { useQuery } from "@/hooks/useApi";
import type { Product } from "@/lib/db/schema";
import { cn, discountPct, money, plural } from "@/lib/utils";

const STATUS_TONE = { published: "success", draft: "neutral", archived: "danger" } as const;

export default function SellerProducts() {
  const { data, loading, error, refetch } = useQuery(() => sellerApi.products(), []);
  const { data: categories } = useQuery(() => sellerApi.categories(), []);
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("active");
  const [cat, setCat] = useState("all");
  const [stock, setStock] = useState("all");
  const [selected, setSelected] = useState<string[]>([]);

  const rows = useMemo(() => (data ?? []).filter((p) => {
    if (q && !`${p.title} ${p.brand}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (status === "active" ? p.status === "archived" : status !== "all" && p.status !== status) return false;
    if (cat !== "all" && p.categoryId !== cat) return false;
    if (stock === "low" && !p.lowStock) return false;
    if (stock === "out" && p.available > 0) return false;
    return true;
  }), [data, q, status, cat, stock]);

  async function setStatusFor(ids: string[], s: Product["status"]) {
    try {
      await sellerApi.setStatus(ids, s);
      toast.success(`${s === "published" ? "Опубликовано" : s === "draft" ? "Снято с публикации" : "Отправлено в архив"}: ${plural(ids.length, "товар", "товара", "товаров")}`);
      setSelected([]);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const counts = { all: data?.length ?? 0, published: data?.filter((p) => p.status === "published").length ?? 0, low: data?.filter((p) => p.lowStock).length ?? 0 };
  const allChecked = rows.length > 0 && rows.every((r) => selected.includes(r.id));

  return (
    <div>
      <PageHeader title="Товары" description={`Опубликовано ${counts.published} из ${counts.all} · заканчиваются: ${counts.low}`} actions={<Button asChild><Link to="/seller/products/new"><Plus /> Новый товар</Link></Button>} />
      <div className="rounded-xl border bg-background">
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по названию или бренду" className="pl-9" aria-label="Поиск товаров" />
          </div>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-[150px]" aria-label="Статус"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="active">Все активные</SelectItem><SelectItem value="published">Опубликованные</SelectItem><SelectItem value="draft">Не опубликованные</SelectItem><SelectItem value="archived">Архив</SelectItem><SelectItem value="all">Все</SelectItem></SelectContent>
          </Select>
          <Select value={cat} onValueChange={setCat}>
            <SelectTrigger className="w-[170px]" aria-label="Категория"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">Все категории</SelectItem>{categories?.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={stock} onValueChange={setStock}>
            <SelectTrigger className="w-[140px]" aria-label="Остаток"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">Любой остаток</SelectItem><SelectItem value="low">Заканчиваются</SelectItem><SelectItem value="out">Нет в наличии</SelectItem></SelectContent>
          </Select>
        </div>
        {selected.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b bg-muted/50 px-3 py-2 text-sm">
            <span className="font-medium">Выбрано: {selected.length}</span>
            <Button size="sm" variant="outline" onClick={() => setStatusFor(selected, "published")}><Eye /> Опубликовать</Button>
            <Button size="sm" variant="outline" onClick={() => setStatusFor(selected, "draft")}><EyeOff /> Снять с публикации</Button>
            <ConfirmAction trigger={<Button size="sm" variant="outline" className="text-destructive"><Archive /> В архив</Button>} title={`Отправить в архив: ${plural(selected.length, "товар", "товара", "товаров")}?`} description="Товары в архиве скрыты с маркетплейса и из этого списка. Существующие заказы это не затронет, товары можно будет восстановить." destructive confirmLabel="В архив" onConfirm={() => setStatusFor(selected, "archived")} />
            <Button size="sm" variant="ghost" onClick={() => setSelected([])}>Сбросить</Button>
          </div>
        )}
        {error && <div className="p-4"><ErrorState error={error} onRetry={refetch} /></div>}
        {loading && <div className="p-4"><ListSkeleton rows={6} /></div>}
        {data && !rows.length && <div className="p-4"><EmptyState icon={Package} title="Товары не найдены" description="Измените фильтры или создайте новый товар." action={<Button asChild variant="outline"><Link to="/seller/products/new">Новый товар</Link></Button>} /></div>}
        {rows.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10"><Checkbox aria-label="Выбрать все" checked={allChecked ? true : selected.length ? "indeterminate" : false} onCheckedChange={(v) => setSelected(v ? rows.map((r) => r.id) : [])} /></TableHead>
                <TableHead>Товар</TableHead>
                <TableHead>Статус</TableHead>
                <TableHead className="text-right">Цена</TableHead>
                <TableHead className="text-right">Доступно</TableHead>
                <TableHead className="hidden text-right md:table-cell">Резерв</TableHead>
                <TableHead className="hidden text-right lg:table-cell">Продано</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((p) => (
                <TableRow key={p.id} data-state={selected.includes(p.id) ? "selected" : undefined} className="cursor-pointer" onClick={() => nav(`/seller/products/${p.id}`)}>
                  <TableCell onClick={(e) => e.stopPropagation()}><Checkbox aria-label={`Выбрать ${p.title}`} checked={selected.includes(p.id)} onCheckedChange={(v) => setSelected((s) => (v ? [...s, p.id] : s.filter((x) => x !== p.id)))} /></TableCell>
                  <TableCell>
                    <div className="flex min-w-[220px] items-center gap-3">
                      <span className="h-11 w-11 shrink-0 overflow-hidden rounded-md"><ProductImage src={p.image} alt="" /></span>
                      <div className="min-w-0"><p className="line-clamp-1 font-medium">{p.title}</p><p className="text-xs text-muted-foreground">{p.categoryName} · {plural(p.variantsCount, "вариант", "варианта", "вариантов")}</p></div>
                    </div>
                  </TableCell>
                  <TableCell><Badge tone={STATUS_TONE[p.status]} dot>{({ published: "Опубликован", draft: "Не опубликован", archived: "В архиве" } as Record<string, string>)[p.status] ?? p.status}</Badge></TableCell>
                  <TableCell className="text-right tabular-nums">
                    <span className="font-medium">{money(p.price)}</span>
                    {discountPct(p.price, p.originalPrice) > 0 && <span className="block text-xs text-sale">−{discountPct(p.price, p.originalPrice)}%</span>}
                  </TableCell>
                  <TableCell className={cn("text-right tabular-nums", p.available <= 0 ? "font-semibold text-destructive" : p.lowStock ? "font-semibold text-amber-700" : "")}>{p.available}{p.lowStock && p.available > 0 && <span className="block text-[11px] font-normal">мало у варианта</span>}</TableCell>
                  <TableCell className="hidden text-right tabular-nums text-muted-foreground md:table-cell">{p.reserved}</TableCell>
                  <TableCell className="hidden text-right tabular-nums text-muted-foreground lg:table-cell">{p.sold.toLocaleString()}</TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={`Действия: ${p.title}`}><MoreHorizontal /></Button></DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => nav(`/seller/products/${p.id}`)}><Pencil /> Изменить</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => nav(`/product/${p.id}`)}><ExternalLink /> Открыть на витрине</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {p.status !== "published" && <DropdownMenuItem onSelect={() => setStatusFor([p.id], "published")}><Eye /> {p.status === "archived" ? "Восстановить и опубликовать" : "Опубликовать"}</DropdownMenuItem>}
                        {p.status === "published" && <DropdownMenuItem onSelect={() => setStatusFor([p.id], "draft")}><EyeOff /> Снять с публикации</DropdownMenuItem>}
                        {p.status !== "archived" && <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setStatusFor([p.id], "archived")}><Archive /> В архив</DropdownMenuItem>}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
